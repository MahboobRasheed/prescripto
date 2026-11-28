# Deployment guide

Architecture: **Vercel** (patient app + admin app) -> **Render** (API) -> **Neon** (PostgreSQL) + **Cloudinary** (images).
All four have free tiers. Free-tier limits change, so check each provider's pricing page.

## 0. Before you start
- Put the project on GitHub (the root `.gitignore` already excludes `.env` and `node_modules`).
- Never commit a real `.env` file.
- Generate a JWT secret (run once, keep the result private):
  ```bash
  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
  ```

## 1. PostgreSQL (Neon)
1. Create a project at https://neon.tech.
2. Copy the **connection string** (looks like `postgresql://user:pass@ep-xxxx.neon.tech/neondb?sslmode=require`).
3. That is your `DATABASE_URL`. Do **not** create tables by hand: the API creates them on start.

(Supabase or Render PostgreSQL work the same way - just use their connection string.)

## 2. Cloudinary (images)
1. Create a free account at https://cloudinary.com.
2. Dashboard -> copy **Cloud name**, **API key**, **API secret**.

## 3. Seed demo data (run once, from your own computer)
Render's free plan has no shell, so seed from your machine against the real database:
```bash
cd backend
npm install
# create backend/.env with DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD and the 3 CLOUDINARY_* values
npm run seed
```
It creates the tables, uploads the 15 doctor photos to Cloudinary and prints the demo doctor password. Save it.

## 4. API on Render
1. https://render.com -> **New -> Web Service** -> connect your GitHub repo.
2. Settings:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
3. Environment variables:

   | Name | Value |
   | --- | --- |
   | `NODE_ENV` | `production` |
   | `DATABASE_URL` | Neon connection string |
   | `JWT_SECRET` | the 96-character secret you generated |
   | `ADMIN_EMAIL` | your admin login email |
   | `ADMIN_PASSWORD` | a strong admin password |
   | `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | from Cloudinary |
   | `CLIENT_URLS` | set in step 6 (the two Vercel URLs) |
   | `EMAIL_USER` / `EMAIL_PASS` | optional (Gmail app password) |

4. Deploy. When it is live, open `https://YOUR-API.onrender.com/health` - you should see `{"success":true,"status":"ok","database":"connected"}`.

> Free Render services sleep after ~15 min idle, so the first request can take up to a minute. For a portfolio, ping `/health` every 5-10 minutes with a free monitor such as UptimeRobot, or upgrade the plan.

## 5. Frontends on Vercel (two separate projects)
Create the project twice from the same repo:

| Project | Root Directory | Framework | Env var |
| --- | --- | --- | --- |
| Patient app | `frontend` | Vite | `VITE_BACKEND_URL` = `https://YOUR-API.onrender.com` |
| Admin portal | `admin` | Vite | `VITE_BACKEND_URL` = `https://YOUR-API.onrender.com` |

Build command `npm run build`, output directory `dist` (Vercel detects both). `vercel.json` in each folder already handles page refreshes on sub-routes.

## 6. Connect everything (CORS)
Back on Render, set:
```
CLIENT_URLS=https://your-patient-app.vercel.app,https://your-admin-app.vercel.app
```
(no trailing slashes, comma-separated, exact URLs). Save - Render redeploys.

## 7. Go-live checklist
- [ ] `/health` returns `connected`
- [ ] Patient app: doctors load, register, book a slot, the same slot shows as taken
- [ ] Booking the same slot from a second account is rejected
- [ ] Admin login works (`ADMIN_EMAIL` / `ADMIN_PASSWORD`), dashboard loads
- [ ] Admin -> add a doctor with a photo -> image appears from `res.cloudinary.com`
- [ ] Doctor login (seed email + printed password) -> complete a visit with a prescription
- [ ] Patient sees the prescription and can leave a review

## Troubleshooting
| Symptom | Fix |
| --- | --- |
| Browser shows a CORS error | `CLIENT_URLS` must exactly match the Vercel URLs (https, no trailing `/`) |
| API crashes on start with "Missing required environment variables" | Add the variable named in the log |
| `self-signed certificate` / SSL error | Use the provider's URL with `sslmode=require`, or set `DATABASE_SSL=true` |
| Images missing after redeploy | Cloudinary keys are not set (local-disk uploads do not survive redeploys) |
| "Too many attempts" on login | Sign-in routes allow 20 tries per 15 minutes per IP |

## Rotate secrets
If a `.env` was ever shared, uploaded, or committed, rotate: `JWT_SECRET`, `ADMIN_PASSWORD`, database password, Cloudinary API secret, and the Gmail app password.
