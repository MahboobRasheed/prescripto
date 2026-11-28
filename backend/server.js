import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { config } from './config/env.js';
import { pool, query } from './config/db.js';
import { runMigrations } from './scripts/migrate.js';
import { uploadsDirectory } from './utils/storage.js';
import adminRouter from './routes/adminRoute.js';
import doctorRouter from './routes/doctorRoute.js';
import userRouter from './routes/userRoute.js';

const app = express();

// Render, Railway, Fly etc. sit behind a proxy; this makes rate limiting use the real client IP.
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(compression());

app.use(
  cors({
    origin: (origin, callback) => {
      // Same-origin tools (curl, health checks) send no Origin header.
      if (!origin) return callback(null, true);
      if (config.clientUrls.length === 0 && !config.isProduction) return callback(null, true);
      if (config.clientUrls.includes(origin.replace(/\/+$/, ''))) return callback(null, true);
      return callback(null, false);
    },
    allowedHeaders: ['Content-Type', 'Authorization', 'atoken', 'dtoken'],
    maxAge: 86400,
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ limit: '1mb', extended: true }));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please try again shortly.' },
});

// Brute-force protection for every sign-in / sign-up endpoint
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Please wait a few minutes and try again.' },
});

app.use('/api', apiLimiter);
app.use(['/api/user/login', '/api/user/register', '/api/doctor/login', '/api/admin/login'], authLimiter);

// Local-disk uploads exist only for development without Cloudinary
if (!config.cloudinaryConfigured) {
  app.use('/uploads', express.static(uploadsDirectory, { maxAge: '7d' }));
}

app.use('/api/admin', adminRouter);
app.use('/api/doctor', doctorRouter);
app.use('/api/user', userRouter);

app.get('/health', async (req, res) => {
  try {
    await query('SELECT 1');
    res.json({ success: true, status: 'ok', database: 'connected' });
  } catch {
    res.status(503).json({ success: false, status: 'unavailable', database: 'disconnected' });
  }
});

app.get('/', (req, res) => {
  res.send('API WORKING');
});

app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found' });
});

// Global error handler
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const isUploadError = err.name === 'MulterError' || err.message?.startsWith('Only images');
  const status = err.status || (isUploadError ? 400 : 500);

  if (status >= 500) console.error(`[${req.method} ${req.originalUrl}]`, err);

  // Never leak internal error text (SQL, stack, driver messages) to clients on server errors
  const message = status >= 500 ? 'Something went wrong. Please try again later.' : err.message;
  res.status(status).json({ success: false, message });
});

const startServer = async () => {
  await runMigrations();
  const server = app.listen(config.port, () => console.log(`Server started on port ${config.port}`));

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down...`);
    server.close(async () => {
      await pool.end().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
};

startServer().catch((error) => {
  console.error('Server startup failed:', error.message);
  process.exit(1);
});
