import 'dotenv/config';

const isProduction = process.env.NODE_ENV === 'production';

const required = ['DATABASE_URL', 'JWT_SECRET', 'ADMIN_EMAIL', 'ADMIN_PASSWORD'];
const missing = required.filter((name) => !process.env[name]);
if (missing.length > 0) {
  throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
}

if (process.env.JWT_SECRET.length < 32) {
  if (isProduction) {
    throw new Error('JWT_SECRET must be at least 32 characters in production');
  }
  console.warn('Warning: JWT_SECRET is shorter than 32 characters. Use a longer secret before deploying.');
}

const port = Number(process.env.PORT || 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

const clientUrls = (process.env.CLIENT_URLS || '')
  .split(',')
  .map((url) => url.trim().replace(/\/+$/, ''))
  .filter(Boolean);

if (isProduction && clientUrls.length === 0) {
  throw new Error('CLIENT_URLS must list your frontend and admin URLs in production');
}

const cloudinaryConfigured = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET
);

if (isProduction && !cloudinaryConfigured) {
  throw new Error('Cloudinary credentials are required in production (uploads on server disk are lost on redeploy)');
}

export const config = {
  isProduction,
  port,
  clientUrls,
  databaseUrl: process.env.DATABASE_URL,
  databaseSsl: process.env.DATABASE_SSL === 'true',
  jwtSecret: process.env.JWT_SECRET,
  adminEmail: process.env.ADMIN_EMAIL,
  adminPassword: process.env.ADMIN_PASSWORD,
  cloudinaryConfigured,
  emailConfigured: Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASS),
};
