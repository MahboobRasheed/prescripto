import nodemailer from 'nodemailer';
import { config } from '../config/env.js';

let transporter;
const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
    });
  }
  return transporter;
};

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

export const sendDoctorWelcomeEmail = async (doctorEmail, doctorName, password) => {
  if (!config.emailConfigured) return false;

  try {
    await getTransporter().sendMail({
      from: process.env.EMAIL_USER,
      to: doctorEmail,
      subject: 'Welcome to Prescripto - Doctor Account Created',
      html: `
        <h3>Hello Dr. ${escapeHtml(doctorName)},</h3>
        <p>Your doctor account has been created on Prescripto.</p>
        <p><strong>Email:</strong> ${escapeHtml(doctorEmail)}</p>
        <p><strong>Temporary password:</strong> ${escapeHtml(password)}</p>
        <p>Please sign in to the Doctor Portal and change your password.</p>
        <p>Best regards,<br/>The Prescripto Team</p>
      `,
    });
    return true;
  } catch (error) {
    console.error('Error sending welcome email:', error.message);
    return false;
  }
};
