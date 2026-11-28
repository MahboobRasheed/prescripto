import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { config } from '../config/env.js';
import { ApiError, asyncHandler, isUuid, parseAddress } from '../utils/http.js';
import { toAppointment, toDoctor, toReview } from '../utils/mappers.js';

// GET /api/doctor/list  (public)
export const doctorList = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM doctors ORDER BY created_at DESC');
  res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
  res.json({ success: true, doctors: rows.map(toDoctor) });
});

// GET /api/doctor/get-slots/:id  (public) -> { 'YYYY-MM-DD': ['10:00', ...] }
export const getDoctorSlots = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isUuid(id)) throw new ApiError(400, 'Invalid doctor ID');

  const doctor = await query('SELECT 1 FROM doctors WHERE id = $1', [id]);
  if (!doctor.rows[0]) throw new ApiError(404, 'Doctor not found');

  const { rows } = await query(
    `SELECT slot_date, array_agg(slot_time ORDER BY slot_time) AS times
       FROM appointments
      WHERE doc_id = $1 AND cancelled = FALSE
        AND slot_date >= to_char((now() AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD')
      GROUP BY slot_date`,
    [id]
  );

  const slotsBooked = {};
  for (const row of rows) slotsBooked[row.slot_date] = row.times;
  res.json({ success: true, slots_booked: slotsBooked });
});

// GET /api/doctor/:id/reviews  (public)
export const getDoctorReviews = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isUuid(id)) throw new ApiError(400, 'Invalid doctor ID');
  const { rows } = await query('SELECT * FROM reviews WHERE doctor_id = $1 ORDER BY created_at DESC LIMIT 50', [id]);
  res.json({ success: true, reviews: rows.map(toReview) });
});

// POST /api/doctor/login
export const loginDoctor = asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) throw new ApiError(400, 'Email and password are required');

  const { rows } = await query('SELECT id, password FROM doctors WHERE lower(email) = $1', [
    String(email).trim().toLowerCase(),
  ]);
  const doctor = rows[0];
  const isMatch = doctor ? await bcrypt.compare(String(password), doctor.password) : false;
  if (!isMatch) throw new ApiError(401, 'Invalid credentials');

  const token = jwt.sign({ id: doctor.id, role: 'doctor' }, config.jwtSecret, { expiresIn: '7d' });
  res.json({ success: true, token });
});

// GET /api/doctor/dashboard
export const getDoctorDashboard = asyncHandler(async (req, res) => {
  const [doctorResult, statsResult, latestResult] = await Promise.all([
    query('SELECT * FROM doctors WHERE id = $1', [req.docId]),
    query(
      `SELECT COUNT(*)::int AS appointments,
              COUNT(*) FILTER (WHERE NOT cancelled AND NOT is_completed)::int AS upcoming,
              COUNT(*) FILTER (WHERE NOT cancelled AND is_completed)::int AS completed,
              COUNT(*) FILTER (WHERE cancelled)::int AS cancelled,
              COUNT(DISTINCT user_id)::int AS patients,
              COALESCE(SUM(amount) FILTER (
                WHERE NOT cancelled AND (is_completed OR payment)
              ), 0) AS earnings
         FROM appointments WHERE doc_id = $1`,
      [req.docId]
    ),
    query('SELECT * FROM appointments WHERE doc_id = $1 ORDER BY booked_at DESC LIMIT 6', [req.docId]),
  ]);

  const doctor = doctorResult.rows[0];
  if (!doctor) throw new ApiError(404, 'Doctor not found');
  const stats = statsResult.rows[0];

  res.json({
    success: true,
    dashboardData: {
      doctorName: doctor.name,
      speciality: doctor.speciality,
      available: doctor.available,
      rating: doctor.rating || 0,
      reviewCount: doctor.review_count || 0,
      earnings: stats.earnings,
      appointments: stats.appointments,
      upcoming: stats.upcoming,
      completed: stats.completed,
      cancelled: stats.cancelled,
      patients: stats.patients,
      latestAppointments: latestResult.rows.map(toAppointment),
    },
  });
});

// GET /api/doctor/appointments
export const getDoctorAppointments = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM appointments WHERE doc_id = $1 ORDER BY booked_at DESC LIMIT 150', [
    req.docId,
  ]);
  res.json({ success: true, appointments: rows.map(toAppointment) });
});

// PATCH /api/doctor/appointments/:id/complete  (optionally issues a digital prescription)
export const completeDoctorAppointment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isUuid(id)) throw new ApiError(400, 'Invalid appointment ID');

  const { diagnosis = '', medicines = [], notes = '', followUpDate = '' } = req.body || {};
  const cleanedMedicines = (Array.isArray(medicines) ? medicines : String(medicines).split('\n'))
    .map((medicine) => String(medicine).trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 30);

  const cleaned = {
    diagnosis: String(diagnosis).trim().slice(0, 1000),
    notes: String(notes).trim().slice(0, 2000),
    followUpDate: String(followUpDate).trim().slice(0, 30),
  };
  const hasPrescription = cleaned.diagnosis || cleanedMedicines.length > 0 || cleaned.notes || cleaned.followUpDate;
  const prescription = hasPrescription
    ? JSON.stringify({ ...cleaned, medicines: cleanedMedicines, issuedAt: new Date().toISOString() })
    : null;

  const { rows } = await query(
    `UPDATE appointments
        SET is_completed = TRUE, prescription = COALESCE($3::jsonb, prescription)
      WHERE id = $1 AND doc_id = $2 AND cancelled = FALSE
      RETURNING *`,
    [id, req.docId, prescription]
  );

  if (!rows[0]) {
    const existing = await query('SELECT cancelled FROM appointments WHERE id = $1 AND doc_id = $2', [id, req.docId]);
    if (!existing.rows[0]) throw new ApiError(404, 'Appointment not found');
    throw new ApiError(409, 'Cancelled appointments cannot be completed');
  }

  res.json({ success: true, message: 'Appointment completed', appointment: toAppointment(rows[0]) });
});

// PATCH /api/doctor/appointments/:id/cancel
export const cancelDoctorAppointment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!isUuid(id)) throw new ApiError(400, 'Invalid appointment ID');

  const updated = await query(
    `UPDATE appointments SET cancelled = TRUE
      WHERE id = $1 AND doc_id = $2 AND cancelled = FALSE AND is_completed = FALSE
      RETURNING id`,
    [id, req.docId]
  );
  if (updated.rowCount === 0) throw new ApiError(404, 'Upcoming appointment not found');

  res.json({ success: true, message: 'Appointment cancelled' });
});

// GET /api/doctor/profile
export const getDoctorProfile = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM doctors WHERE id = $1', [req.docId]);
  if (!rows[0]) throw new ApiError(404, 'Doctor not found');
  res.json({ success: true, profileData: toDoctor(rows[0]) });
});

// PATCH /api/doctor/profile
export const updateDoctorProfile = asyncHandler(async (req, res) => {
  const { fees, address, available, about } = req.body || {};

  const feesValue = fees !== undefined && Number.isFinite(Number(fees)) && Number(fees) >= 0 ? Number(fees) : null;
  const addressValue = address && typeof address === 'object' ? JSON.stringify(parseAddress(address)) : null;
  const availableValue = typeof available === 'boolean' ? available : null;
  const aboutValue = typeof about === 'string' && about.trim() ? about.trim().slice(0, 2000) : null;

  const { rows } = await query(
    `UPDATE doctors
        SET fees = COALESCE($2, fees),
            address = COALESCE($3::jsonb, address),
            available = COALESCE($4, available),
            about = COALESCE($5, about)
      WHERE id = $1
      RETURNING *`,
    [req.docId, feesValue, addressValue, availableValue, aboutValue]
  );
  if (!rows[0]) throw new ApiError(404, 'Doctor not found');

  res.json({ success: true, message: 'Profile updated', profileData: toDoctor(rows[0]) });
});
