# LIFESAVER – Blood Donor Finder Website

A privacy-first blood donor finder platform built with **HTML5, CSS3, Vanilla JavaScript (ES6+), Vercel Serverless Functions, Google Apps Script**, and a **single Google Spreadsheet** (`BloodData` tab).

No frontend frameworks (no React, Next.js, Vue, Angular, or TypeScript).

---

## Project Structure

```text
index.html                  Homepage
find-donors.html            Public donor search & contact-request modal
register-donor.html         Donor registration form
blood-request.html          Emergency blood request form
about.html                  Mission, privacy, and medical eligibility standards
contact.html                Helplines, data deletion guidance, and contact form

admin/
  login.html                Secure admin sign-in (with one-time preview setup)
  dashboard.html            Statistics, blood group chart, reports & CSV export
  donors.html               Donor management (search, filter, status, delete)
  requests.html             Blood request & donor contact request management

css/
  style.css                 Core medical design system
  responsive.css            Breakpoints for desktop, laptop, tablet, Android, iPhone
  admin.css                 Admin workspace layout & data grid styles

js/
  api.js                    ES6+ API client, CSRF header, safe DOM builder
  main.js                   Navigation, live homepage stats & recent requests
  donors.js                 Find Donors filtering & contact request modal
  registration.js           Donor registration validation & confirmation
  requests.js               Blood request submission & confirmation
  admin.js                  Admin auth, dashboard, donors, requests & reports

api/
  _lib/security.js          Validation, rate limiting, CSRF, scrypt hashing, cookies
  _lib/store.js             Google Apps Script proxy (+ empty preview memory fallback)
  donors.js                 GET search/stats · POST register donor
  requests.js               GET anonymized requests · POST blood request
  contact.js                POST donor contact request
  admin.js                  Auth, dashboard, CRUD, reports & CSV export

google-apps-script/
  Code.gs                   Complete Apps Script backend for BloodData tab

server.js                   Local Express preview server (port 3000)
vercel.json                 Vercel headers & API rewrites
.env.example                Required environment variable names
```

---

## 1. Google Sheets Setup (One Spreadsheet, 4 Dedicated Tabs)

1. Create **one** Google Spreadsheet in Google Drive and copy its ID from the URL:
   `https://docs.google.com/spreadsheets/d/YOUR_SPREADSHEET_ID/edit`
2. Paste `google-apps-script/Code.gs` into **Extensions → Apps Script** and run `initializeAllSheets()` once (or let `ping` create them automatically). These **4 tabs** with bold frozen headers are created automatically inside the same spreadsheet:
   - **`Donors`** — Donor registrations (`Become a Donor` / `Find Donors`)
   - **`BloodRequests`** — Emergency blood requests (`Blood Requests`)
   - **`ContactRequests`** — Private donor contact requests (`Find Donors → Request Contact`)
   - **`ContactMessages`** — General messages submitted on the `Contact` page
3. *(Optional)* If you previously stored rows inside a single `BloodData` tab, run `migrateFromBloodData()` once inside Apps Script to copy those rows into the 4 tabs safely without duplicates.

---

## 2. Google Apps Script Backend Deployment

1. Open your Google Spreadsheet and click **Extensions → Apps Script**.
2. Replace the default code in `Code.gs` with the contents of `google-apps-script/Code.gs`.
3. Generate a strong shared secret (for example, `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
4. In Apps Script, open **Project Settings → Script Properties** and add:
   - `SPREADSHEET_ID`: Your Google Spreadsheet ID
   - `API_SECRET`: The random shared secret generated above
   - `ADMIN_EMAIL`: First admin email address
   - `ADMIN_EMAIL_2`: Second admin email address
   - `ADMIN_PASSWORD_1` *(optional)*: Password for Admin 1 when calling Apps Script directly
   - `ADMIN_PASSWORD_2` *(optional)*: Password for Admin 2 when calling Apps Script directly
5. Click **Deploy → New deployment**:
   - Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
6. Authorize permissions and copy the resulting **Web app URL** (`https://script.google.com/macros/s/.../exec`).

---

## 3. Environment Variable Setup (Vercel)

Set these environment variables in your Vercel project (**Settings → Environment Variables**) and in `.env` for local testing:

```env
GOOGLE_SCRIPT_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec
GOOGLE_SCRIPT_SECRET=YOUR_RANDOM_SHARED_SECRET
ADMIN_EMAIL=admin1@yourdomain.com
ADMIN_PASSWORD_HASH=scrypt:<saltHex>:<hashHex>
ADMIN_EMAIL_2=admin2@yourdomain.com
# Optional if Admin 2 uses the same password hash as ADMIN_PASSWORD_HASH:
ADMIN_PASSWORD_HASH_2=scrypt:<saltHex>:<hashHex>
```

### Generate `ADMIN_PASSWORD_HASH`

Run this command locally (replace `YourStrongPasswordHere` with a strong password):

```bash
node -e "const c=require('crypto');const p='YourStrongPasswordHere';const s=c.randomBytes(16).toString('hex');const h=c.scryptSync(p,s,64).toString('hex');console.log('scrypt:'+s+':'+h)"
```

Paste the full `scrypt:...` output into `ADMIN_PASSWORD_HASH`.

> **Preview Note:** In local preview when `ADMIN_EMAIL` and `ADMIN_PASSWORD_HASH` are not configured yet, `admin/login.html` displays a one-time setup form so you can claim a preview admin password (hashed with `scrypt` in server memory). Before sharing or deploying to Vercel, always configure `ADMIN_EMAIL` and `ADMIN_PASSWORD_HASH` in environment variables.

---

## 4. Deploying to Vercel

1. Push this repository to GitHub/GitLab/Bitbucket.
2. Import the repository into Vercel (Framework Preset: **Other**).
3. Add all 4 environment variables above (`GOOGLE_SCRIPT_URL`, `GOOGLE_SCRIPT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`).
4. Deploy. Vercel will serve the static HTML/CSS/JS files and run `api/donors.js`, `api/requests.js`, `api/contact.js`, and `api/admin.js` as serverless functions.

---

## 5. Local Development & Testing

```bash
npm install
npm run lint
npm run dev
```

Visit `http://localhost:3000`:

1. **Donor Registration (`register-donor.html`)**: Submit a donor with a valid 10-digit Indian mobile number (`6–9xxxxxxxxx`), age `18–65`, and consent checked. Verify you receive a `DNR-...` ID and that submitting the same mobile/email again is blocked.
2. **Find Donors (`find-donors.html`)**: Filter by Blood Group, State, District, City, and Area. Confirm only shortened display name, blood group, city, district, and availability are shown — **never** phone, email, or exact area. Click **Request Contact** to record a `CNT-...` contact request.
3. **Blood Requests (`blood-request.html`)**: Submit an emergency request and confirm you receive a `REQ-...` ID while the homepage shows only anonymized summary details (no patient name or requester mobile).
4. **Admin Dashboard (`admin/login.html`)**: Sign in (or claim your preview password if env vars are unset), verify KPI statistics, blood group distribution, city/monthly reports, CSV export, donor availability/deactivation/delete, and blood/contact request status updates.

---

## Security & Privacy Summary

- **No public PII exposure**: Donor mobile numbers, emails, and exact street areas, as well as patient names and requester mobile numbers, never appear in public endpoints or pages.
- **Server-side validation & XSS safety**: All API inputs are validated and sanitized server-side; frontend rendering uses safe DOM APIs (`textContent`) rather than `innerHTML`.
- **CSRF & session protection**: Admin authentication uses `scrypt` password hashing, HMAC-signed stateless `HttpOnly; Secure; SameSite=None; Partitioned` cookies, custom header/Origin CSRF checks, and per-IP rate limiting.
- **CSV formula safety**: Exported CSV cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` are escaped automatically.
- **Medical disclaimer**: Registration indicates willingness to help only; final eligibility must always be verified by qualified medical professionals and a licensed hospital blood bank.
