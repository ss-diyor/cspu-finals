# CSPU Finals — Academic Group Examination Platform

Professional academic group examination and final-exam preparation platform modeled on Telegram's `@QuizBot` group quiz workflow, built for **Cloudflare Workers & Pages** and **Supabase**.

## Features

- **Independent Academic Groups**: Fully isolated cohorts with separate sessions, OTP access codes, participant rosters, and historical analytics.
- **Dual Delivery Modes & Flexible Question Selection**:
  - **Real-Time Synchronized (`sync`)**: Shared waiting lobby with readiness confirmation, server-synchronized countdown timers, automatic answer reveal, live voter breakdown, and automatic progression between questions via Supabase Realtime.
  - **Self-Paced (`self_paced`)**: Students join with an OTP during the active window, work through each item on an individual timer, and contribute to the group's shared leaderboard and statistics.
  - **Question Count & 3 Selection Modes**: Choose how many questions students solve per session (e.g., 30, 40, or all) using (1) random draw from the full bank (`1..N`), (2) `1..K` preserving exact bank order, or (3) `1..K` shuffled randomly, plus optional per-student independent random sets in self-paced mode.
  - **Question Variants & Ticket Distribution**: Tag questions inside a single subject bank with variant labels (`I`, `II`, `III`, `IV`, or custom names), filter/search by variant in the editor, launch a session with all variants mixed or specific variants only, or enable **Ticket Assignment** in self-paced mode to evenly distribute one variant per student.
  - **Single-Choice Alternative Answers (OR Grading)**: When a single-choice question accepts multiple valid options (`allow_multiple = false` with 2+ correct options), selecting any accepted option earns full credit; multi-select questions continue using exact-set matching.
  - **Open Practice Mode (No OTP)**: Administrators can publish any subject quiz as Open Practice (`is_public = true`) so students can freely practice unlimited times without an OTP, with variant filters, custom question counts, all 3 question selection modes, timed/untimed study modes, and missed-question retry.
  - **Live Kahoot Arena (6-Digit PIN Classroom Mode)**: Inspired by `project-buzzin`, hosts launch live classroom games directly from any quiz in the bank with a 6-digit PIN, dedicated full-screen Projector Display (`/live/display/:pin`), 8 SVG player character avatars, tactile 4-color shape buzzer buttons (or hybrid full-text phone tiles), Buzzin speed + streak + 2x Double Points scoring, animated answer distribution bars, and a 3-step winner podium with confetti.
- **Responsive Exam Workspace & Light/Dark Theme**: Fixed bottom quiz action dock (`Submit Answer` / `Next Question`) prevents button shift across varying question lengths on both phones and desktops, paired with a wide 2-column desktop exam workspace and a persistent Light/Dark theme toggle.
- **Dual OTP Access Control**:
  - **Shared Group OTP** with optional expiration time and maximum participant cap.
  - **Single-Use Personal OTPs** with batch generation, optional student name/ID pre-assignment, and CSV export.
- **Full Poll & Quiz Settings**:
  - Show Who Voted, Allow Multiple Answers, Allow Revoting, Shuffle Options (deterministic per participant), Shuffle Questions, Default & Per-Question Timers, Session Close Deadline, Auto-Reveal When All Voted, and Educational Explanations with image/file attachments.
- **Bulk Question Importer**: Import questions directly from **Markdown (`.md`)**, **CSV (`.csv`)**, or **JSON (`.json`)** with live validation preview and downloadable templates.
- **Comprehensive Statistics & CSV Export**: `@QuizBot`-style ranking (correct count, points, total response speed), per-question accuracy and option distribution, most-missed questions, and UTF-8 CSV export.
- **Trilingual Academic UI**: Uzbek (Latin), English, and Russian.

---

## 1. Supabase Setup

1. Create a new project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in your Supabase Dashboard and execute the full contents of [`supabase/schema.sql`](supabase/schema.sql).
   - This creates all tables, indexes, Row Level Security (RLS) policies, `SECURITY DEFINER` RPC functions, Realtime publication for `session_pulse`, and the `quiz-assets` Storage bucket.
3. Create your Administrator account:
   - Go to **Authentication** and open **Users**.
   - Click **Add user** and create an email/password account for the Admin Panel.
   - Disable public self-signups under **Authentication / Providers / Email** if you only want dashboard-created admins.
   - Optional: to explicitly restrict admin access to specific user IDs, insert those IDs into `public.admin_profiles`.
4. Copy your **Project URL** and **anon public key** from **Project Settings / API**.

---

## 2. Cloudflare Workers & Pages Deployment

Connect the GitHub repository (`ss-diyor/cspu-finals`) in the Cloudflare Dashboard:

- **Framework preset**: `Vite` (or None)
- **Build command**: `npm run build`
- **Build output directory**: `dist`
- **Environment variables** (Production & Preview):
  - `VITE_SUPABASE_URL` = your Supabase Project URL
  - `VITE_SUPABASE_ANON_KEY` = your Supabase anon public key

This repository includes `wrangler.jsonc` configured with Cloudflare Workers Static Assets (`"not_found_handling": "single-page-application"`) so SPA routes like `/admin` work automatically.

---

## 3. Local Development

```bash
cp .env.example .env
# Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env
npm install
npm run dev
```

Without `.env` configured, the application starts in **Local Preview Mode** with pre-seeded sample groups, quizzes, and OTP codes (`SYNC-2026` and `SELF-2026`) stored in browser `localStorage`.
