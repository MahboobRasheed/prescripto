# Prescripto

Full-stack doctor appointment booking and clinic management platform.

| Part | Stack | Folder |
| --- | --- | --- |
| Patient web app | React 19, Vite, Tailwind CSS | `frontend/` |
| Admin & Doctor portal | React 19, Vite, Tailwind CSS | `admin/` |
| API | Node.js, Express, **PostgreSQL**, **Cloudinary** | `backend/` |

## Features

**Patients** - register / sign in, editable profile with photo, doctor directory with search, speciality / availability filters and sorting, live 7-day slot availability, booking with reason / symptoms, appointment history (Upcoming / Completed / Cancelled), one-click rescheduling and cancellation, digital prescriptions with print support, doctor reviews and star ratings (after a completed visit).

**Admin** - analytics dashboard (revenue, speciality demand, top doctors, recent bookings), appointment management, doctor management (add / edit / delete / availability).

**Doctors** - personal dashboard, appointment list, complete visits and issue digital prescriptions, editable profile.

## Engineering highlights

- **Double-booking is impossible by design**: a PostgreSQL partial unique index on `(doctor, date, time)` for non-cancelled appointments, so even simultaneous clicks cannot book the same slot.
- Dashboards are computed with SQL aggregates (one round trip each) instead of loading every row into Node.
- Images go to **Cloudinary** (resized on upload, delivered as WebP/AVIF via `f_auto,q_auto`).
- Hardened API: Helmet, CORS allow-list, rate limiting on all sign-in routes, constant-time admin credential check, generic 500 messages, bcrypt password hashing, JWT roles.
- Frontend: route-level code splitting, lazy-loaded images, vendor chunk caching, non-blocking fonts, optimized image assets.

## Run locally

Requirements: Node.js 18+, a PostgreSQL database (local install **or** a free [Neon](https://neon.tech) project), optionally a free Cloudinary account.

```bash
# 1) API
cd backend
cp .env.example .env        # then edit the values (DATABASE_URL, JWT_SECRET, ADMIN_*)
npm install
npm run dev                 # creates the tables automatically on first start
npm run seed                # optional: adds 15 demo doctors, prints their demo password

# 2) Patient app (new terminal)
cd frontend
cp .env.example .env
npm install
npm run dev                 # http://localhost:5173

# 3) Admin / doctor portal (new terminal)
cd admin
cp .env.example .env
npm install
npm run dev                 # http://localhost:5174
```

Without Cloudinary keys, uploads are stored in `backend/uploads` (development only). In production Cloudinary is mandatory.

## Production build check

```bash
cd frontend && npm run build
cd admin && npm run build
```

See **[DEPLOYMENT.md](./DEPLOYMENT.md)** for the step-by-step go-live guide (Neon + Cloudinary + Render + Vercel).
