import validator from 'validator';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { config } from '../config/env.js';
import { ApiError, asyncHandler, isUniqueViolation, isUuid, parseAddress } from '../utils/http.js';
import { toAppointment, toDoctor } from '../utils/mappers.js';
import { removeImage, saveImage } from '../utils/storage.js';
import { sendDoctorWelcomeEmail } from '../utils/email.js';

const validDegrees = ['MBBS', 'MD', 'DO', 'BDS', 'MS', 'DNB', 'FCPS', 'PhD', 'DM'];

// Constant-time comparison so login timing never reveals how much of a credential matched.
const safeEqual = (a, b) => {
  const hashA = crypto.createHash('sha256').update(String(a)).digest();
  const hashB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
};

const parseFees = (value) => {
  const fees = Number(value);
  if (!Number.isFinite(fees) || fees < 0) throw new ApiError(400, 'Fees must be a valid number');
  return fees;
};

const assertUuid = (value, label) => {
  if (!isUuid(value)) throw new ApiError(400, `Invalid ${label}`);
};

// POST /api/admin/login
export const loginAdmin = asyncHandler(async (req, res) => {
  const { email = '', password = '' } = req.body || {};
  const emailOk = safeEqual(email, config.adminEmail);
  const passwordOk = safeEqual(password, config.adminPassword);

  if (!emailOk || !passwordOk) throw new ApiError(401, 'Invalid credentials');

  const token = jwt.sign({ role: 'admin', email: config.adminEmail }, config.jwtSecret, { expiresIn: '7d' });
  res.json({ success: true, token });
});

// POST /api/admin/add-doctor
export const addDoctor = asyncHandler(async (req, res) => {
  const { name, email, password, speciality, degree, experience, about, fees, address } = req.body || {};
  const imageFile = req.file;

  if (!name || !email || !password || !speciality || !degree || !experience || !about || !fees || !address || !imageFile) {
    throw new ApiError(400, 'Missing Details');
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  if (!validator.isEmail(normalizedEmail)) throw new ApiError(400, 'Please enter a valid email');
  if (String(password).length < 8) throw new ApiError(400, 'Password must be at least 8 characters');
  if (String(password).length > 72) throw new ApiError(400, 'Password must be 72 characters or fewer');
  if (!validDegrees.includes(degree)) throw new ApiError(400, 'Invalid degree selected');

  const parsedAddress = parseAddress(address);
  const parsedFees = parseFees(fees);

  const existing = await query('SELECT 1 FROM doctors WHERE lower(email) = $1', [normalizedEmail]);
  if (existing.rows[0]) throw new ApiError(409, 'Email already registered');

  const hashedPassword = await bcrypt.hash(String(password), 10);
  const imageUrl = await saveImage(imageFile);

  try {
    await query(
      `INSERT INTO doctors (name, email, password, image, speciality, degree, experience, about, fees, address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
      [
        String(name).trim(),
        normalizedEmail,
        hashedPassword,
        imageUrl,
        speciality,
        degree,
        String(experience),
        String(about).trim(),
        parsedFees,
        JSON.stringify(parsedAddress),
      ]
    );
  } catch (error) {
    await removeImage(imageUrl);
    if (isUniqueViolation(error)) throw new ApiError(409, 'Email already registered');
    throw error;
  }

  const emailSent = await sendDoctorWelcomeEmail(normalizedEmail, String(name).trim(), String(password));

  res.status(201).json({
    success: true,
    message: emailSent
      ? 'Doctor added and welcome email sent'
      : 'Doctor added (welcome email was skipped or could not be sent)',
  });
});

// GET /api/admin/doctors
export const getDoctors = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM doctors ORDER BY created_at DESC');
  res.json({ success: true, doctors: rows.map(toDoctor) });
});

// DELETE /api/admin/delete-doctor/:id
export const deleteDoctor = asyncHandler(async (req, res) => {
  assertUuid(req.params.id, 'doctor ID');
  const { rows } = await query('DELETE FROM doctors WHERE id = $1 RETURNING image', [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'Doctor not found');

  await removeImage(rows[0].image);
  res.json({ success: true, message: 'Doctor deleted successfully' });
});

// PATCH /api/admin/update-doctor/:id
export const updateDoctor = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertUuid(id, 'doctor ID');

  const { name, email, speciality, degree, experience, about, fees, address } = req.body || {};
  const imageFile = req.file;

  const current = await query('SELECT image FROM doctors WHERE id = $1', [id]);
  if (!current.rows[0]) throw new ApiError(404, 'Doctor not found');

  if (!name || !email || !speciality || !degree || !experience || !about || !fees || !address) {
    throw new ApiError(400, 'Missing Details');
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  if (!validator.isEmail(normalizedEmail)) throw new ApiError(400, 'Please enter a valid email');
  if (!validDegrees.includes(degree)) throw new ApiError(400, 'Invalid degree selected');

  const parsedAddress = parseAddress(address);
  const parsedFees = parseFees(fees);

  const newImageUrl = imageFile ? await saveImage(imageFile) : null;

  let updated;
  try {
    updated = await query(
      `UPDATE doctors
          SET name = $2, email = $3, speciality = $4, degree = $5, experience = $6,
              about = $7, fees = $8, address = $9::jsonb, image = COALESCE($10, image)
        WHERE id = $1
        RETURNING *`,
      [
        id,
        String(name).trim(),
        normalizedEmail,
        speciality,
        degree,
        String(experience),
        String(about).trim(),
        parsedFees,
        JSON.stringify(parsedAddress),
        newImageUrl,
      ]
    );
  } catch (error) {
    if (newImageUrl) await removeImage(newImageUrl);
    if (isUniqueViolation(error)) throw new ApiError(409, 'Email already registered');
    throw error;
  }

  if (newImageUrl) await removeImage(current.rows[0].image);

  res.json({ success: true, message: 'Doctor updated successfully', doctor: toDoctor(updated.rows[0]) });
});

// PATCH /api/admin/toggle-availability/:id
export const toggleAvailability = asyncHandler(async (req, res) => {
  assertUuid(req.params.id, 'doctor ID');
  const { rows } = await query('UPDATE doctors SET available = $2 WHERE id = $1 RETURNING *', [
    req.params.id,
    Boolean(req.body?.available),
  ]);
  if (!rows[0]) throw new ApiError(404, 'Doctor not found');
  res.json({ success: true, message: 'Availability updated successfully', doctor: toDoctor(rows[0]) });
});

// GET /api/admin/dashboard  (aggregated inside PostgreSQL instead of loading every row into Node)
export const getDashboardData = asyncHandler(async (req, res) => {
  const [doctorStats, patientCount, appointmentStats, specialityRows, topDoctorRows, recentRows] = await Promise.all([
    query(
      `SELECT COUNT(*)::int AS doctors,
              COUNT(*) FILTER (WHERE available)::int AS available_doctors,
              COALESCE(ROUND(AVG(rating) FILTER (WHERE review_count > 0), 1), 0) AS average_rating
         FROM doctors`
    ),
    query('SELECT COUNT(*)::int AS patients FROM users'),
    query(
      `SELECT COUNT(*)::int AS appointments,
              COUNT(*) FILTER (WHERE NOT cancelled AND NOT is_completed)::int AS upcoming,
              COUNT(*) FILTER (WHERE NOT cancelled AND is_completed)::int AS completed,
              COUNT(*) FILTER (WHERE cancelled)::int AS cancelled,
              COALESCE(SUM(amount) FILTER (WHERE NOT cancelled AND (payment OR is_completed)), 0) AS revenue
         FROM appointments`
    ),
    query(
      `SELECT COALESCE(doc_data->>'speciality', 'Other') AS speciality, COUNT(*)::int AS count
         FROM appointments
        GROUP BY 1 ORDER BY count DESC, speciality LIMIT 6`
    ),
    query(
      `SELECT doc_id, MAX(doc_data->>'name') AS name,
              COALESCE(MAX(doc_data->>'speciality'), 'Other') AS speciality, COUNT(*)::int AS bookings
         FROM appointments
        WHERE doc_id IS NOT NULL
        GROUP BY doc_id ORDER BY bookings DESC LIMIT 5`
    ),
    query('SELECT * FROM appointments ORDER BY booked_at DESC LIMIT 6'),
  ]);

  const doctors = doctorStats.rows[0];
  const appointments = appointmentStats.rows[0];

  res.json({
    success: true,
    dashboardData: {
      doctors: doctors.doctors,
      availableDoctors: doctors.available_doctors,
      patients: patientCount.rows[0].patients,
      appointments: appointments.appointments,
      upcomingAppointments: appointments.upcoming,
      completedAppointments: appointments.completed,
      cancelledAppointments: appointments.cancelled,
      revenue: appointments.revenue,
      averageRating: doctors.average_rating,
      specialityBreakdown: specialityRows.rows,
      topDoctors: topDoctorRows.rows.map((row) => ({
        docId: row.doc_id,
        name: row.name || 'Doctor',
        speciality: row.speciality,
        bookings: row.bookings,
      })),
      recentAppointments: recentRows.rows.map(toAppointment),
    },
  });
});

// GET /api/admin/appointments
export const getAppointments = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM appointments ORDER BY booked_at DESC LIMIT 200');
  res.json({ success: true, appointments: rows.map(toAppointment) });
});

// PATCH /api/admin/appointments/:id/complete
export const markAppointmentCompleted = asyncHandler(async (req, res) => {
  assertUuid(req.params.id, 'appointment ID');
  const updated = await query(
    `UPDATE appointments SET is_completed = TRUE
      WHERE id = $1 AND cancelled = FALSE AND is_completed = FALSE RETURNING id`,
    [req.params.id]
  );
  if (updated.rowCount === 0) {
    const { rows } = await query('SELECT cancelled FROM appointments WHERE id = $1', [req.params.id]);
    if (!rows[0]) throw new ApiError(404, 'Appointment not found');
    throw new ApiError(
      409,
      rows[0].cancelled ? 'Cancelled appointments cannot be completed' : 'Appointment is already completed'
    );
  }
  res.json({ success: true, message: 'Appointment marked as completed' });
});

// PATCH /api/admin/appointments/:id/cancel
export const cancelAppointmentAdmin = asyncHandler(async (req, res) => {
  assertUuid(req.params.id, 'appointment ID');
  const updated = await query(
    `UPDATE appointments SET cancelled = TRUE
      WHERE id = $1 AND cancelled = FALSE AND is_completed = FALSE RETURNING id`,
    [req.params.id]
  );
  if (updated.rowCount === 0) {
    const { rows } = await query('SELECT cancelled FROM appointments WHERE id = $1', [req.params.id]);
    if (!rows[0]) throw new ApiError(404, 'Appointment not found');
    throw new ApiError(
      409,
      rows[0].cancelled ? 'Appointment is already cancelled' : 'Completed appointments cannot be cancelled'
    );
  }
  res.json({ success: true, message: 'Appointment cancelled' });
});

// PATCH /api/admin/appointments/:id/pay
export const markAppointmentPaid = asyncHandler(async (req, res) => {
  assertUuid(req.params.id, 'appointment ID');
  const updated = await query(
    'UPDATE appointments SET payment = TRUE WHERE id = $1 AND cancelled = FALSE RETURNING id',
    [req.params.id]
  );
  if (updated.rowCount === 0) {
    const { rows } = await query('SELECT 1 FROM appointments WHERE id = $1', [req.params.id]);
    if (!rows[0]) throw new ApiError(404, 'Appointment not found');
    throw new ApiError(409, 'Cancelled appointments cannot be marked paid');
  }
  res.json({ success: true, message: 'Clinic payment recorded' });
});
