import validator from 'validator';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query, withTransaction } from '../config/db.js';
import { config } from '../config/env.js';
import { ApiError, asyncHandler, isUniqueViolation, isUuid, parseAddress } from '../utils/http.js';
import { toAppointment, toDoctor, toReview, toUser } from '../utils/mappers.js';
import { removeImage, saveImage } from '../utils/storage.js';

const signUserToken = (id) => jwt.sign({ id }, config.jwtSecret, { expiresIn: '7d' });

const validateSlot = (slotDate, slotTime) => {
  const hasDateFormat = /^\d{4}-\d{2}-\d{2}$/.test(slotDate || '');
  const requestedDate = hasDateFormat ? new Date(`${slotDate}T00:00:00.000Z`) : null;
  const dateIsValid =
    requestedDate &&
    !Number.isNaN(requestedDate.getTime()) &&
    requestedDate.toISOString().slice(0, 10) === slotDate;

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const lastBookableDate = new Date(today);
  lastBookableDate.setUTCDate(lastBookableDate.getUTCDate() + 6);

  return Boolean(
    dateIsValid &&
      requestedDate >= today &&
      requestedDate <= lastBookableDate &&
      /^1[0-6]:(00|30)$/.test(slotTime || '')
  );
};

const assertValidSlot = (slotDate, slotTime) => {
  if (!validateSlot(slotDate, slotTime)) {
    throw new ApiError(400, 'Please select a valid appointment slot');
  }
};

// POST /api/user/register
export const registerUser = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) throw new ApiError(400, 'Missing Details');

  const normalizedEmail = String(email).trim().toLowerCase();
  if (!validator.isEmail(normalizedEmail)) throw new ApiError(400, 'Please enter a valid email');
  if (String(password).length < 8) throw new ApiError(400, 'Password must be at least 8 characters');
  if (String(password).length > 72) throw new ApiError(400, 'Password must be 72 characters or fewer');

  const hashedPassword = await bcrypt.hash(String(password), 10);

  try {
    const { rows } = await query(
      'INSERT INTO users (name, email, password) VALUES ($1, $2, $3) RETURNING id',
      [String(name).trim().slice(0, 100), normalizedEmail, hashedPassword]
    );
    res.status(201).json({ success: true, token: signUserToken(rows[0].id) });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ApiError(409, 'An account with this email already exists');
    throw error;
  }
});

// POST /api/user/login
export const loginUser = asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) throw new ApiError(400, 'Email and password are required');

  const { rows } = await query('SELECT id, password FROM users WHERE lower(email) = $1', [
    String(email).trim().toLowerCase(),
  ]);
  const user = rows[0];
  const isMatch = user ? await bcrypt.compare(String(password), user.password) : false;
  if (!isMatch) throw new ApiError(401, 'Invalid email or password');

  res.json({ success: true, token: signUserToken(user.id) });
});

// GET /api/user/get-profile
export const getProfile = asyncHandler(async (req, res) => {
  if (!isUuid(req.userId)) throw new ApiError(401, 'Invalid token');
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.userId]);
  if (!rows[0]) throw new ApiError(404, 'User not found');
  res.json({ success: true, userData: toUser(rows[0]) });
});

// POST /api/user/update-profile
export const updateProfile = asyncHandler(async (req, res) => {
  if (!isUuid(req.userId)) throw new ApiError(401, 'Invalid token');
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.userId]);
  const user = rows[0];
  if (!user) throw new ApiError(404, 'User not found');

  const { name, phone, address, dob, gender } = req.body || {};
  const parsedAddress = address ? parseAddress(address) : user.address;

  let image = user.image;
  if (req.file) image = await saveImage(req.file);

  const updated = await query(
    `UPDATE users
        SET name = $2, phone = $3, address = $4::jsonb, dob = $5, gender = $6, image = $7
      WHERE id = $1
      RETURNING *`,
    [
      req.userId,
      (name?.trim() || user.name).slice(0, 100),
      String(phone ?? user.phone).slice(0, 30),
      JSON.stringify(parsedAddress),
      String(dob ?? user.dob).slice(0, 30),
      gender || user.gender,
      image,
    ]
  );

  if (req.file && user.image && user.image !== image) await removeImage(user.image);

  res.json({ success: true, message: 'Profile Updated', userData: toUser(updated.rows[0]) });
});

// POST /api/user/book-appointment
export const bookAppointment = asyncHandler(async (req, res) => {
  const { docId, slotDate, slotTime, reason = '' } = req.body || {};
  if (!isUuid(docId)) throw new ApiError(400, 'Invalid doctor');
  assertValidSlot(slotDate, slotTime);

  const [userResult, doctorResult] = await Promise.all([
    query('SELECT * FROM users WHERE id = $1', [req.userId]),
    query('SELECT * FROM doctors WHERE id = $1', [docId]),
  ]);
  const user = userResult.rows[0];
  const doctor = doctorResult.rows[0];

  if (!user) throw new ApiError(401, 'User not found');
  if (!doctor) throw new ApiError(404, 'Doctor not found');
  if (!doctor.available) throw new ApiError(409, 'Doctor not available');

  try {
    // The partial unique index on (doc_id, slot_date, slot_time) makes double booking impossible,
    // even when two patients click the same slot at the same millisecond.
    await query(
      `INSERT INTO appointments
         (user_id, doc_id, slot_date, slot_time, user_data, doc_data, amount, booked_at, reason)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9)`,
      [
        req.userId,
        docId,
        slotDate,
        slotTime,
        JSON.stringify(toUser(user)),
        JSON.stringify(toDoctor(doctor)),
        doctor.fees,
        Date.now(),
        String(reason || '').trim().slice(0, 500),
      ]
    );
  } catch (error) {
    if (isUniqueViolation(error)) throw new ApiError(409, 'This appointment slot is no longer available');
    throw error;
  }

  res.status(201).json({ success: true, message: 'Appointment booked' });
});

// GET /api/user/my-appointments
export const getUserAppointments = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM appointments WHERE user_id = $1 ORDER BY booked_at DESC', [
    req.userId,
  ]);
  res.json({ success: true, appointments: rows.map(toAppointment) });
});

// POST /api/user/reschedule-appointment
export const rescheduleAppointment = asyncHandler(async (req, res) => {
  const { appointmentId, slotDate, slotTime } = req.body || {};
  if (!isUuid(appointmentId)) throw new ApiError(400, 'Invalid appointment');
  assertValidSlot(slotDate, slotTime);

  const { rows } = await query(
    `SELECT a.*, d.available AS doctor_available
       FROM appointments a
       LEFT JOIN doctors d ON d.id = a.doc_id
      WHERE a.id = $1`,
    [appointmentId]
  );
  const appointment = rows[0];

  if (!appointment) throw new ApiError(404, 'Appointment not found');
  if (appointment.user_id !== req.userId) throw new ApiError(403, 'You cannot reschedule this appointment');
  if (appointment.cancelled || appointment.is_completed) {
    throw new ApiError(409, 'Only upcoming appointments can be rescheduled');
  }
  if (appointment.slot_date === slotDate && appointment.slot_time === slotTime) {
    throw new ApiError(400, 'Please choose a different date or time');
  }
  if (!appointment.doctor_available) throw new ApiError(409, 'Selected slot is unavailable');

  try {
    const updated = await query(
      `UPDATE appointments
          SET slot_date = $2, slot_time = $3
        WHERE id = $1 AND cancelled = FALSE AND is_completed = FALSE
        RETURNING *`,
      [appointmentId, slotDate, slotTime]
    );
    if (!updated.rows[0]) throw new ApiError(409, 'Only upcoming appointments can be rescheduled');
    res.json({ success: true, message: 'Appointment rescheduled', appointment: toAppointment(updated.rows[0]) });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ApiError(409, 'Selected slot is unavailable');
    throw error;
  }
});

// POST /api/user/cancel-appointment
export const cancelAppointment = asyncHandler(async (req, res) => {
  const { appointmentId } = req.body || {};
  if (!isUuid(appointmentId)) throw new ApiError(400, 'Invalid appointment');

  const updated = await query(
    `UPDATE appointments SET cancelled = TRUE
      WHERE id = $1 AND user_id = $2 AND cancelled = FALSE AND is_completed = FALSE
      RETURNING id`,
    [appointmentId, req.userId]
  );

  if (updated.rowCount === 0) {
    const { rows } = await query('SELECT user_id, cancelled FROM appointments WHERE id = $1', [appointmentId]);
    const existing = rows[0];
    if (!existing) throw new ApiError(404, 'Appointment not found');
    if (existing.user_id !== req.userId) throw new ApiError(403, 'You cannot cancel this appointment');
    throw new ApiError(
      409,
      existing.cancelled ? 'Appointment already cancelled' : 'Completed appointments cannot be cancelled'
    );
  }

  // The slot is freed automatically: the unique index only covers non-cancelled appointments.
  res.json({ success: true, message: 'Appointment cancelled successfully' });
});

// POST /api/user/reviews  (only patients with a completed visit can review that doctor)
export const submitReview = asyncHandler(async (req, res) => {
  const { docId, rating, comment = '' } = req.body || {};
  const numericRating = Number(rating);

  if (!isUuid(docId)) throw new ApiError(400, 'Invalid doctor');
  if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
    throw new ApiError(400, 'Rating must be between 1 and 5');
  }

  const [doctorResult, userResult, visitResult] = await Promise.all([
    query('SELECT id FROM doctors WHERE id = $1', [docId]),
    query('SELECT name FROM users WHERE id = $1', [req.userId]),
    query(
      `SELECT 1 FROM appointments
        WHERE user_id = $1 AND doc_id = $2 AND is_completed = TRUE AND cancelled = FALSE LIMIT 1`,
      [req.userId, docId]
    ),
  ]);

  if (!doctorResult.rows[0]) throw new ApiError(404, 'Doctor not found');
  if (!userResult.rows[0]) throw new ApiError(401, 'User not found');
  if (!visitResult.rows[0]) throw new ApiError(403, 'You can review a doctor after a completed visit');

  const result = await withTransaction(async (client) => {
    const review = await client.query(
      `INSERT INTO reviews (doctor_id, user_id, user_name, rating, comment)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (doctor_id, user_id)
       DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment,
                     user_name = EXCLUDED.user_name, updated_at = now()
       RETURNING *`,
      [docId, req.userId, userResult.rows[0].name, numericRating, String(comment).trim().slice(0, 600)]
    );

    const stats = await client.query(
      `UPDATE doctors d
          SET rating = s.avg_rating, review_count = s.review_count
         FROM (
           SELECT COALESCE(ROUND(AVG(rating)::numeric, 1), 0) AS avg_rating, COUNT(*)::int AS review_count
             FROM reviews WHERE doctor_id = $1
         ) s
        WHERE d.id = $1
        RETURNING d.rating, d.review_count`,
      [docId]
    );

    return { review: review.rows[0], stats: stats.rows[0] };
  });

  res.json({
    success: true,
    message: 'Review saved',
    review: toReview(result.review),
    rating: result.stats.rating,
    reviewCount: result.stats.review_count,
  });
});

// POST /api/user/pay-appointment - online payment is not configured yet
export const payAppointment = (req, res) => {
  res.status(501).json({
    success: false,
    message: 'Online payment is not available yet. Please pay at your appointment.',
  });
};
