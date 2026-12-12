# Xacador API (backend)

Free exam practice for students of Nigerian universities, polytechnics and colleges of education.
Stack: Node/Express, MongoDB (users and activity only), deploy on Render. Frontend on Vercel.

## Data safety (read first)
- The `users` collection is reused as-is. Premium/coupon/payment code was deleted, but those fields stay in the database untouched.
- Never run `$unset`, `replaceOne` or any migration on `users`.
- Take an Atlas backup/snapshot before the first deploy. Deploy as a NEW Render service first and test, then switch the frontend.
- Existing students sign in with their old username or email. On first sign-in they are sent to onboarding (name, institution, level, faculty, department) and their scores and history stay attached.

## Where things live
| What | Where |
|---|---|
| Course catalog (every course, topics) | `data/catalog.json` (file in the project) |
| Questions (one file per course) | `data/questions/<courseKey>.json` + `_index.json` |
| Textbook links (optional) | `data/textbooks.json` |
| Institutions, faculties, departments | `data/institutions.json`, `faculties.json`, `departments.json` |
| Users, attempts, topic stats, reports, support, ratings | MongoDB |

Questions are NOT in the database. Render's disk resets on restart, so only the files committed in the repo are used.
Adding questions = run the script locally, commit, push, Render redeploys (1 to 3 minutes).

## Adding questions
1. Write a batch file: `{ "courseKey": "GST111", "questions": [ { "topicId": "GST111-T01", "text": "...", "options": ["A","B","C","D"], "answer": "B", "explanation": "...", "images": [{"url":"https://...","alt":""}] } ] }`
2. `node scripts/add-questions.js batch.json --ai` checks structure, math/chemistry syntax, 70% duplicates and (with `--ai`) asks Groq to review. Passing questions are written to `data/questions/GST111.json` with ids like `GST111.0001`. Rejected ones go to `batch.rejected.json`. Add `--accept-warnings` to keep warned ones, `--dry` to only check.
3. Commit and push. The admin page also has a Check tool that returns the same clean JSON.
Math: `$x^2$`, `$$\int_0^1 x\,dx$$`. Chemistry: `[[smiles:CCO]]`. Images: upload in the admin page (Cloudinary) and paste the https link.

## Catalog
`npm run build-catalog` builds `data/catalog.json` from `data/source/ccmas-parsed.json` (parsed from the NUC CCMAS PDFs). The current file is a DRAFT: replace/rebuild after review. Semester = odd course number first semester, even second (SIWES etc. = long vacation). Codes used by different courses (e.g. ARC 101) become separate entries and the app asks the student to choose. See `data/source/code-conflicts.txt`.

## Sign-in
Email + password, or Google (set `GOOGLE_CLIENT_ID`). No email verification. Onboarding (`PUT /api/auth/onboarding`) collects name, institution (or Other), level, faculty, department (or typed). Password reset uses a security question collected at onboarding (password sign-ups).
Referral code = first 3 letters of the name + random letters/digits, link = `FRONTEND_URL/auth.html?ref=<code>`. The referrer is credited when the referred student finishes onboarding.

## Setup
1. `cp .env.example .env` and fill it in. 2. `npm install` 3. `npm start` (super admin is created from SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD). 4. `npm test`.

## Main endpoints
auth: /api/auth/{register,login,google,me,onboarding,profile,password,forgot/*,account}
catalog: /api/catalog/{institutions,faculties,departments,search,course}
practice: /api/practice/{start,check,submit,retry-mistakes}
history: /api/history/{attempts,weak-topics,overview,attempts/:id/mistakes}
Nox AI: /api/nox/{explain,chat,study-plan}
students: /api/{report,rate,support,support/mine,referral,leaderboard,notifications}
admin: /api/admin/* (login, courses, questions/check, reports, support, notify, stats, upload-image, admins)

## Known gaps
- The catalog covers university CCMAS courses only. Polytechnic (NBTE) and college of education (NCCE) curricula are not loaded yet.
- Institution list is a starter list; students can type their own under Other.
- Old password-reset answers are stored lowercase in plain text (legacy); hash them on next reset.
- Email device-verification from the old app was dropped; one active session per account.
