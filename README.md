# DAVEX LEARN

DAVEX LEARN is a skill-based learning and competency development platform. It is designed around two application roles: **Admin / Instructor** and **Student**.

The supplied transparent logo lives at `client/public/DAVEXTEXTLOGO.png` and is shown in the compact navigation bar. `VITE_BRAND_LOGO_PATH=/DAVEXTEXTLOGO.png` selects the image; no duplicate DAVEX text wordmark is rendered.

## Technology

- **Client:** React, Vite, Tailwind CSS, React Router, TanStack Query, React Hook Form, Zod, Lucide React, Recharts
- **API:** Node.js, Express (ES modules), Mongoose, Zod
- **Deploy:** Render (static client and Node API)
- **Database:** MongoDB; local API startup does not require MongoDB

## Implemented in this foundation

- Administrator and student sign-in with role-scoped credentials.
- One-time learner activation, admin-issued activation-code reissue, password-reset codes, and password hashing.
- Short-lived access cookies, rotating refresh credentials, and server-side session revocation.
- Initial administrator provisioning through a hidden-password interactive terminal prompt.
- Admin-only learner registration, generated unique admission numbers (`DVL-YYYY-123N`), a searchable/paginated roster, profile updates, account suspension/reactivation, and soft deletion. Existing six-or-more-digit admission numbers remain valid.
- Course creation and publishing, ordered modules, explicit student enrollment, and student course views.
- Admin-only PDF uploads smaller than 10 MB in private server storage; only enrolled students can view published course materials through an authenticated endpoint.
- Image-only project assignments and private JPEG/PNG/WebP submissions, version history, pending-review states, instructor grading/feedback, and revision requests.
- Assignment editing, student-visible submission version history, and editable course session schedules.
- Admin course editing and guarded deletion (courses with learner records cannot be deleted); instructors can mark ended sessions done, which are visually de-emphasized for students.
- Course-scoped student/instructor Q&A with authenticated access and four-second client polling.
- Request validation, origin checks on cookie-authenticated mutations, rate limiting, security headers, and private/no-store API responses.

New learner activation, password reset, and initial admin provisioning require a password of at least four characters containing uppercase and lowercase letters, a number, and a special character. Existing passwords remain usable for login.

The feature set is still incomplete: full learning paths/lesson progress, competency records, notifications, certificates, analytics, audit logging, external code delivery, and production object storage remain future phases. Do not use the app with real learner data until these workflows, operations, and security controls are complete and reviewed.

## Run locally

Requirements: Node.js 20+ and npm.

1. Copy `.env.example` to `.env`.
2. Set `MONGODB_URI` to your MongoDB connection string. On Windows, the API and setup scripts use IPv4 for Atlas connections to avoid Node selecting an unreachable IPv6 route. If you do not have MongoDB available yet, remove or leave out `MONGODB_URI` and continue in API-only mode; login, activation, registration, and the roster remain unavailable until the database is connected.
3. Generate an unpredictable signing key and set `ACCESS_TOKEN_SECRET` to at least 32 random bytes. For example, use `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"` and place its output in `.env`.
4. Install all root and client/server workspace dependencies with `npm install` from the project root. This also installs `concurrently`, fixing the `npm run dev` command.
5. Start the API and client with `npm run dev`. The API uses port 4000 locally by default; its watcher only monitors `server/src`.
6. Open the Vite URL printed in the terminal. The API health check is at `http://127.0.0.1:4000/api/v1/health`.
7. In an interactive terminal, run `npm run provision-admin -w server` and follow the prompts to create the first administrator. The initial administrator cannot be created through public registration.
8. Optional: from the project root, run `npm run seed -w server`; from the `server` folder, run `npm run seed`. Type `SEED` to add fictional pending-activation students to the dedicated `*-dev` MongoDB database. An administrator must already exist. Each new learner's one-time code is printed once to the local terminal. The script refuses to run outside development mode or against a database whose name does not end in `-dev`.

Without `MONGODB_URI`, the API runs in API-only mode so the health check and client shell can be developed. Authentication and learner endpoints return a service-unavailable error until MongoDB is configured. The API connects to MongoDB and initializes required indexes before listening. Keep the local ignored `.env` private; never commit database credentials or signing secrets.

Tests can be run with `npm test`.

## Available API routes

All endpoints are under `/api/v1`. Authenticated mutations require the configured browser `Origin`; admin endpoints require an active administrator session.

| Method | Route | Access |
| --- | --- | --- |
| `GET` | `/health` | Public readiness check |
| `POST` | `/auth/login` | Public; sets session cookies |
| `POST` | `/auth/activate` | Public; one-time admission activation |
| `POST` | `/auth/reset-password` | Public; one-time admin-issued reset code |
| `POST` | `/auth/refresh` | Refresh cookie |
| `POST` | `/auth/logout` | Current refresh cookie; a signed access cookie also permits logout after a concurrent refresh |
| `GET` | `/auth/me` | Active session |
| `POST` | `/admin/students` | Admin; returns the activation code once |
| `GET` | `/admin/students` | Admin; searchable, filtered, paginated roster |
| `POST` | `/admin/students/:studentId/activation-code` | Admin; reissue code for pending activation |
| `POST` | `/admin/students/:studentId/password-reset-code` | Admin; issue a one-time reset code |
| `PATCH` | `/admin/students/:studentId` | Admin; update student profile |
| `PATCH` | `/admin/students/:studentId/status` | Admin; activate or suspend an activated student |
| `DELETE` | `/admin/students/:studentId` | Admin; soft-delete and revoke sessions |
| `GET`, `POST` | `/admin/courses` | Admin; list or create courses |
| `PATCH` | `/admin/courses/:courseId` | Admin; update and publish/unpublish a course |
| `DELETE` | `/admin/courses/:courseId` | Admin; delete a course only when it has no enrollments or learning records |
| `POST` | `/admin/courses/:courseId/modules` | Admin; add a module |
| `POST` | `/admin/courses/:courseId/modules/:moduleId/materials` | Admin; upload a PDF smaller than 10 MB |
| `PUT` | `/admin/courses/:courseId/enrollments` | Admin; assign a student |
| `DELETE` | `/admin/courses/:courseId/enrollments/:studentId` | Admin; remove a student |
| `GET` | `/student/courses` | Enrolled student; list published courses and module materials |
| `GET` | `/student/courses/:courseId/modules/:moduleId/materials/:materialId/view` | Enrolled student; stream a private PDF inline |
| `GET`, `POST` | `/admin/learning/assignments` | Admin; list or create projects |
| `PATCH` | `/admin/learning/assignments/:assignmentId` | Admin; update a project |
| `GET` | `/admin/learning/assignments/:assignmentId/submissions` | Admin; latest submission per student |
| `GET` | `/admin/learning/submissions/:submissionId/versions` | Admin; paginated submission version history |
| `PATCH` | `/admin/learning/submissions/:submissionId/review` | Admin; grade or request a revision |
| `GET` | `/admin/learning/submissions/:submissionId/image` | Admin; stream a private submitted image |
| `GET`, `POST` | `/admin/learning/schedules` | Admin; list or create course sessions |
| `PATCH` | `/admin/learning/schedules/:scheduleId` | Admin; update a course session |
| `PATCH` | `/admin/learning/schedules/:scheduleId/done` | Admin; mark an ended session done |
| `DELETE` | `/admin/learning/schedules/:scheduleId` | Admin; delete a course session |
| `GET`, `POST` | `/admin/learning/courses/:courseId/questions` | Admin; view questions or reply |
| `GET` | `/student/learning/assignments` | Student; published projects for enrolled courses |
| `GET` | `/student/learning/assignments/:assignmentId/submissions/versions` | Student; paginated history for their own submissions |
| `POST` | `/student/learning/assignments/:assignmentId/submissions` | Enrolled student; submit an image or requested revision |
| `GET` | `/student/learning/submissions/:submissionId/image` | Student owner; view their submitted image |
| `GET` | `/student/learning/schedules` | Student; schedules for enrolled courses |
| `GET`, `POST` | `/student/learning/courses/:courseId/questions` | Enrolled student; view, ask, or reply to a course question |

PDFs and project images are stored under `server/private-storage` by default and are excluded from Git. PDF files must be strictly smaller than 10 MB. Project submissions accept JPEG, PNG, or WebP images strictly smaller than 10 MB; unsupported formats such as SVG are rejected. Set `PRIVATE_STORAGE_DIR` to a persistent, private directory in deployment. The API does not expose storage paths or public file URLs. Browser viewing is access-controlled, but cannot prevent a learner from saving or capturing content displayed on their device; this is not DRM.

## Initial administrator

The first administrator is provisioned from the API host with `npm run provision-admin -w server` (from the project root) or `npm run provision-admin` (from `server`). The command accepts no credentials from command-line arguments and reads the password using a hidden interactive prompt. Only one administrator account can be created by this bootstrap path.

## Deployment

### Render client and API

The root `render.yaml` defines both Render services:

- `davex-learn-api` is a Node web service. Render supplies `PORT`; port 4000 is only the local default.
- `davex-learn-client` is a static site built from the `client` workspace. Its rewrite rule supports React Router URLs.

Push the project to GitHub, then create a Render Blueprint and connect that repository. Set the Blueprint's prompted environment variables:

| Service | Variable | Value |
|---|---|---|
| API | `MONGODB_URI` | Production MongoDB connection URI |
| API | `ACCESS_TOKEN_SECRET` | New random secret of at least 32 bytes; do not reuse the development key |
| API | `CLIENT_ORIGIN` | Exact HTTPS URL Render assigns to `davex-learn-client` |
| Client | `VITE_API_BASE_URL` | API's HTTPS URL followed by `/api/v1` |

`VITE_API_BASE_URL` is used at build time, so redeploy the client after changing it. `VITE_BRAND_LOGO_PATH` is set by the Blueprint to the included public logo.

Production cookies are `Secure`; `COOKIE_SAME_SITE` defaults to `none` for the separate client/API origins. Browser privacy settings can block cross-site cookies on the default `*.onrender.com` domains. For reliable sign-in, attach custom client and API subdomains under the same registered domain, set `CLIENT_ORIGIN` to the client subdomain, set `VITE_API_BASE_URL` to the API subdomain, and configure `COOKIE_SAME_SITE=lax`. Keep both URLs HTTPS.

The client and API can therefore live in the same Render Blueprint and GitHub repository. The repository must exclude `.env`; configure deployment secrets only through Render's environment settings. The existing `vercel.json` can remain for an optional Vercel client deployment, but it is not used by the Render Blueprint.

## Security and verification notes

- Never place real secrets in frontend `VITE_*` variables; Vite embeds those values into public JavaScript bundles. `VITE_API_BASE_URL` and `VITE_BRAND_LOGO_PATH` are public configuration, not credentials. The dev API URL comes from the ignored root `.env`; it is not hardcoded into the app source.
- Keep `.env` local, use a unique random `ACCESS_TOKEN_SECRET`, and configure production Render environment variables through Render's dashboard.
- The development seed only adds fictional student data; it does not create a default user or password. Bootstrap the admin separately with the interactive `provision-admin` command.
- Activation and password reset codes are shown once in the signed-in admin session; deliver them to the learner over a secure channel. Lost codes can be reissued from the student roster.
- Project upload bytes are verified against supported image signatures and private files are streamed only to an authorized instructor or submission owner. Q&A polling uses the authenticated API; no public message endpoint is provided.
- `npm test`, `npm run build`, and `npm audit` should be run from the project root before publishing.

## Product roadmap

This roadmap is ordered to establish security and data integrity before learner-facing features. Each phase should be independently reviewable and deployable.

### Phase 0 — Foundation (started)

- Establish the MERN workspace, API health endpoint, neutral responsive client shell, environment conventions, and hosting manifests.
- Confirm brand assets, canonical GitHub repository, MongoDB hosting, and production domains.

### Phase 1 — Identity, admission, and access control

- Add verified external delivery for admin-issued activation and password-reset codes.
- Add audit events and administrative reporting for sensitive account operations.
- Add broader integration tests for concurrent activation, session rotation/revocation, admission uniqueness, and every student ownership boundary.

### Phase 2 — Skills and learning content

- Extend the initial course/module foundation into skills, learning paths, lessons, competencies, prerequisites, and archive states.
- Add module editing/reordering, learning objectives, progress tracking, and content authoring workflows.
- Replace local private PDF storage with private object storage for production; local development remains usable without it.

### Phase 3 — Practical work and assessment

- Extend the initial image-project submission/review flow with rubric definitions, formal assessment history, and richer revision policies.
- Add objective-question grading where appropriate; keep practical competency verification instructor-controlled.

### Phase 4 — Progress and communication

- Maintain historical competency and assessment events, separate from lesson completion.
- Add notifications, certificates, learner progress views, and useful instructor analytics.
- Add background processing only where asynchronous work is justified.

### Phase 5 — Production readiness

- Add OpenAPI documentation, structured logs, monitoring, backups/restore drills, malware scanning integration, performance indexes and load checks.
- Review privacy, accessibility, threat model, authorization boundaries and operational runbooks before production learner onboarding.

## Initial implementation boundary

The current application supports initial administrator provisioning, sign-in and account recovery, student account management, courses/modules/PDFs, image project submissions and instructor review, course schedules, and course Q&A. Full learning paths and progress, competencies, notifications, certificates, and analytics are not implemented yet. Render's default filesystem may be ephemeral; configure persistent private storage or an object store before relying on uploaded materials or projects in production.
