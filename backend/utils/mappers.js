// Database rows -> the exact JSON shape the React apps already expect (camelCase, `_id`).

export const toDoctor = (row) => ({
  _id: row.id,
  name: row.name,
  email: row.email,
  image: row.image,
  speciality: row.speciality,
  degree: row.degree,
  experience: row.experience,
  about: row.about,
  fees: row.fees,
  address: row.address,
  date: row.created_at,
  available: row.available,
  rating: row.rating,
  reviewCount: row.review_count,
});

export const toUser = (row) => ({
  _id: row.id,
  name: row.name,
  email: row.email,
  image: row.image,
  address: row.address,
  gender: row.gender,
  dob: row.dob,
  phone: row.phone,
});

export const toAppointment = (row) => ({
  _id: row.id,
  userId: row.user_id,
  docId: row.doc_id,
  slotDate: row.slot_date,
  slotTime: row.slot_time,
  userData: row.user_data,
  docData: row.doc_data,
  amount: row.amount,
  date: row.booked_at,
  cancelled: row.cancelled,
  payment: row.payment,
  isCompleted: row.is_completed,
  reason: row.reason,
  prescription: row.prescription,
});

export const toReview = (row) => ({
  _id: row.id,
  doctorId: row.doctor_id,
  userId: row.user_id,
  userName: row.user_name,
  rating: row.rating,
  comment: row.comment,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});
