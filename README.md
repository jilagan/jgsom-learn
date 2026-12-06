# JGSOM Executive Learning

Learning platform for JGSOM centers (BRC, BUILD and others) and their corporate clients.

- Frontend: React + Vite, deployed to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`.
- Backend: Supabase project `sdezvgwldlojltmbawil` (shared with the ITE Request Form app). All LMS tables are prefixed `lms_`.
- Live: https://jilagan.github.io/jgsom-learn/

## Model

| Concept | Table | Notes |
|---|---|---|
| Center | `lms_centers` | BRC, BUILD. Staff are managers or facilitators (`lms_center_staff`). |
| Client organization | `lms_orgs` | Accent color themes the top bar for its learners. |
| Person | `lms_people` | Registered by email before first sign-in. `is_admin` = platform admin. |
| Program | `lms_programs` → `lms_modules` → `lms_items` | Items: reading, file, link, live session, quiz, assignment, discussion. |
| Cohort | `lms_cohorts` | A program run for one client. Per-cohort dates and meeting links in `lms_cohort_items`. |
| Enrollment | `lms_enrollments` | Role per cohort: learner, facilitator, observer (client HR). |
| Activity | `lms_progress`, `lms_quiz_attempts`, `lms_submissions`, `lms_posts`, `lms_attendance`, `lms_announcements` | |

## Security

- Invite-only. Sign-in is a one-time code emailed by the `lms-auth` edge function to registered people only; the reply is identical for unknown emails. Rate-limited per email and IP.
- Row-level security on every table. Access is decided in Postgres (`lms_*` security-definer functions), not in the browser.
- Quiz answer keys sit in `lms_quiz_keys`, readable only by program managers. Grading runs in `lms_submit_quiz`.
- Learners cannot change grades; trigger guards block role, grade and ownership changes.
- Private storage bucket `lms` with path-based policies; downloads use 5-minute signed URLs.
- Optional TOTP two-step verification. Staff with a verified factor must use it (aal2) for any staff action.
- Audit log of people, staff, enrollment, program, cohort and grade changes.
- Content Security Policy, sanitized Markdown, CSV export guarded against formula injection, sign-out after 60 idle minutes.

## Edge functions

Source in `supabase/functions`. Mail goes out through the Gmail account already connected to the project (`settings` row 1).

- `lms-auth` (public): emails a sign-in code.
- `lms-notify` (signed-in staff): enrollment notices and announcements.
