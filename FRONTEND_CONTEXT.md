# Hozorban Smart Attendance System - Frontend Complete Context

> **Purpose**: Complete technical documentation for the React/Vite/Bootstrap frontend so other agents can understand, extend, or rebuild the UI layer without ambiguity.
>
> **Status**: reviewed against the current code on 2026-11-30 (۱۴۰۵/۰۹/۰۹).

---

## 1. Project Overview

| Aspect | Detail |
|--------|--------|
| **Product Name** | حضوربان (Hozorban) — Smart Attendance System |
| **Stack** | React 19, Vite 7, Bootstrap 5 (RTL), Bootstrap Icons, `@vladmandic/face-api` (face recognition), Web Audio API (voice), WebAuthn (`@simplewebauthn/browser`) |
| **Language** | Persian (RTL), JavaScript (ESM) |
| **Entry Point** | `src/main.jsx` → `src/App.jsx` |
| **Dev Server** | `npm run dev` (Vite, port 5173, proxies `/api` & `/uploads` to `http://localhost:8080`) |
| **Build** | `npm run build` → `dist/` |
| **State Management** | React hooks (`useState`, `useRef`, `useEffect`, `useMemo`, `useCallback`) + `localStorage` / `sessionStorage` as offline cache; **PostgreSQL via REST API is the source of truth** |
| **Authentication** | JWT in `sessionStorage` (`smart-attendance:api-token`), role-based nav (admin / teacher / student), faculty/platform admin levels, optional TOTP MFA for admins |
| **Routing** | Hash-based: `#/` landing, `#/login`, `#/app/<page>`, `#/portal`, `#/platform` |

---

## 2. Directory Structure

```
src/
├── main.jsx                    # App bootstrap, theme, error boundary
├── App.jsx                     # Root: auth/MFA/session, global state, hash routing, platform panel
├── styles.css                  # Complete design system (RTL, dark mode, responsive)
├── styles-home.css             # Landing-page styles
├── api/
│   ├── client.js               # Fetch wrapper, JWT, domain helpers (CRUD + bootstrap + MFA/platform)
│   └── adapter.js              # Server → frontend data mapping (bootstrap → UI shapes)
├── components/
│   ├── shared.jsx              # Reusable UI primitives (Icon, Badge, PanelTitle, StatCard, EmptyState, AppErrorBoundary)
│   ├── pages.jsx               # Admin/teacher page components (Dashboard, Students, Courses, attendance, reports, …)
│   ├── phase2.jsx              # Leave/objections, notifications, live sessions, registration, tickets
│   ├── Sessions.jsx            # Persian-calendar session scheduling UI
│   ├── Staff.jsx               # Teacher/manager management
│   ├── Exams.jsx · StudentExams.jsx  # Exam authoring/scheduling and student exam sheet (anti-cheat)
│   ├── FaceEvents.jsx          # Face recognition event review
│   ├── Platform.jsx            # System-operator panel (#/platform)
│   ├── MfaSettings.jsx         # TOTP enrollment/recovery codes
│   ├── JalaliDateInput.jsx     # Persian date picker (portal popover)
│   ├── Landing.jsx · LandingContent.jsx · LandingAnalytics.jsx  # Public landing page
│   └── TodaySessionPicker.jsx
├── calendar/jalali.js          # Jalali calendar helpers
├── face/
│   ├── liveness.js             # Eye-aspect-ratio blink liveness
│   ├── tracking.js · matching.js · enroll.js  # Face pipeline helpers
│   ├── descriptorCache.js      # Cached server descriptors
│   └── faceWorker.js · workerClient.js        # Off-main-thread face work
├── voice/
│   ├── VoiceAttendance.jsx     # Voice enrollment + recognition (fixed phrase, FFT features)
│   └── audioStore.js           # IndexedDB wrapper for audio clips / profiles
├── reports/exportAttendanceExcel.js  # Styled .xlsx export
├── sessions/attendanceWindow.js      # Session open/close timing rules
├── help/
│   ├── HelpChat.jsx            # In-app assistant chat panel
│   └── helpAssistant.js        # Local knowledge base + keyword scoring (offline answers)
└── audio/sfx.js                # UI sound effects
public/
├── models/                     # face-api model files
├── _headers                    # static-host security/cache headers
└── sw.js · offline.html        # service worker + offline page
```

---

## 3. Core Architecture

### 3.1 App.jsx — Central State & Orchestration
- **Single source of truth**: `loadFromServer({silent})` fetches `/api/bootstrap` → `adaptBootstrap()` → updates all React state.
- **Mutations** (add student, create course, mark attendance, upload photo, save voice, finalize session, settings) → call API helper → `loadFromServer({silent:true})` to refresh.
- **Offline fallback**: `localStorage` keys (`smart-attendance:students`, `:courses`, `:attendance`, `:sessions`, `:settings`, `:theme`) — used only before first successful bootstrap.
- **Role-based navigation**: `ROLE_PERMISSIONS` maps roles to allowed page IDs; faculty admin levels further restrict writes.
- **Login screen**: faculty selection + role + credentials; optional TOTP challenge after the password step; forced password change on first login. On success the panel URL is pushed so browser Back returns to `#/login` and ends the local session cleanly.
- **Platform panel**: `#/platform` uses a separate token and its own login/impersonation flow; leaving an impersonated faculty restores the platform token.
- **Offline/PWA**: service worker + `offline.html`; local caches are cleared on sign-out so a shared device does not leak the previous user's data.

### 3.2 API Layer (`src/api/`)
| File | Responsibility |
|------|----------------|
| `client.js` | `api()`, `signIn()`, `fetchBootstrap()`, domain helpers (`createStudent`, `uploadStudentPhoto`, `uploadMyPhoto`, `saveVoiceSample`, `createCourse`, `createSession`, `finalizeSession`, `upsertAttendance`, `saveSettingsPayload`, `migrateBrowserSnapshot`) |
| `adapter.js` | `adaptBootstrap(raw)` → `{students, courses, attendance, sessionHistory, settings, voiceProfiles}` — maps DB UUIDs to frontend string IDs (studentNumber), builds `faceImage`/`faceImages` arrays from `/uploads` URLs, converts voice samples to profile objects |

### 3.3 Data Shapes (Frontend)

```ts
// Student (frontend)
{
  id: string;              // studentNumber (e.g. "40123001")
  name: string;            // fullName
  major: string;
  term: string;
  phone: string;
  status: "فعال" | "غیرفعال";
  databaseId: string;      // UUID from DB
  faceImages: string[];    // URLs like "/uploads/students/<uuid>.png"
  faceImage: string;       // faceImages[0] || ""
}

// Course (frontend)
{
  id: string;              // code (e.g. "CS301")
  title: string;
  teacher: string;
  weekday: string;
  startTime: string;       // "HH:MM"
  endTime: string;
  time: string;            // formatted "شنبه، 10:00 تا 12:00"
  room: string;
  studentIds: string[];    // frontend student IDs
  count: number;
  databaseId: string;      // UUID
}

// Session (frontend, keyed by `${courseTitle}::${YYYY-MM-DD}`)
{
  id: string;              // same as key
  course: string;
  date: string;            // "YYYY-MM-DD"
  teacher: string;
  startTime, endTime: string;
  graceMinutes, openBeforeMinutes, closeAfterMinutes: number;
  started: boolean;
  finalized: boolean;
  cancelled: boolean;
  status: "scheduled"|"started"|"finalized"|"cancelled";
  studentIds: string[];
  databaseId: string;      // UUID
  audit: AuditEntry[];
}

// Attendance Record (frontend)
{
  id: string;              // frontend student ID
  name: string;
  course: string;
  sessionId: string;       // session key
  sessionDate: string;
  time: string;            // "HH:MM" or "—"
  status: "حاضر"|"تأخیر"|"غایب"|"غیبت موجه"|"خروج زودهنگام"|"ثبت‌نشده";
  method: "manual"|"face"|"voice"|"class_camera"|"system";
  history: HistoryEntry[];
  databaseId: string;      // UUID from attendance_records
  databaseSessionId: string; // UUID
}
```

---

## 4. Pages / Views (from `pages.jsx` + `Sessions.jsx`)

| Page ID | Component | Purpose |
|---------|-----------|---------|
| `dashboard` | `Dashboard` | Stats cards, today attendance donut, latest records, quick actions, active courses strip |
| `students` | `Students` | Searchable table, add/edit/delete (admin), photo upload trigger |
| `courses` | `Courses` | Grid of course cards + modal form to create (code, title, teacher, room, weekday, time, student picker) |
| `sessions` | `Sessions` | Persian calendar (Jalali), schedule new sessions, filter by course, open/start/finalize |
| `manual` | `ManualAttendance` | Table with filter (course, search), per-row status buttons (حاضر/تأخیر/غایب/غیبت موجه/خروج زودهنگام), reason field, CSV export |
| `face` | `FaceAttendance` (variant="face") | Webcam face recognition: model loading, reference descriptor build, live scan, liveness (blink), auto-mark attendance |
| `class-camera` | `FaceAttendance` (variant="classroom") | Same engine, classroom monitoring mode — shows all students with recognition boxes, manual override buttons |
| `voice` | `VoiceAttendance` | Fixed 10-word phrase; enroll up to 3 samples/student (IndexedDB + backend `/voice-samples`); live mic recording (60s max) or file upload; FFT-based 24-bin feature vector; cosine similarity with margin threshold |
| `reports` | `Reports` | Filters (course, date range, status), summary cards, audit log table, CSV export |
| `profile` | `Profile` | Name, avatar upload, role display |
| `settings` | `Settings` | System name, late threshold, notifications toggle, face-recognition toggle — persisted to DB via `saveSettingsPayload` |
| `student-portal` | `StudentPortal` | Student self-service with tabs: overview, calendar, leave/objections, exams, tickets, profile (avatar + face references), voice sample, help |
| `exams` | `Exams` | Teacher/admin exam builder, scheduling, results and analysis |
| `staff` | `Staff` | Teachers and faculty managers (levels, reset password, activate/deactivate) |
| `face-events` | `FaceEvents` | Review face-recognition events and outcomes |
| `platform` | `Platform` | System-operator panel: faculties, faculty admins, platform admins, audit (route `#/platform`) |

---

## 5. Face Recognition Pipeline (`FaceAttendance`)

1. **Model Load** (`useEffect []`): dynamic `import("@vladmandic/face-api")`, load 3 models from `/models/` (tinyFaceDetector, faceLandmark68TinyNet, faceRecognitionNet) → `modelStatus="ready"`.
2. **Descriptor Build** (`useEffect [modelStatus, students]`): each student can have up to **5 reference photos** (`student.faceImages`). The server returns stored 128-d descriptors when available (`biometric_references.features`); only legacy references without a descriptor are processed in the browser and cached. All usable descriptors are grouped per student for centroid matching.
3. **Live Scan** (`useEffect [cameraState, modelStatus]` @ `FACE_SCAN_INTERVAL_MS=70` (face with blink liveness) / `CLASSROOM_SCAN_INTERVAL_MS=120` (classroom camera: no blink, one valid frame per face, multiple faces)):
   - `detectAllFaces(video).withFaceLandmarks().withFaceDescriptors()`
   - Centroid-based matching against per-student reference descriptors; a match must satisfy the distance and margin thresholds.
   - **Liveness** (non-classroom): shared state machine in `src/face/liveness.js` — `createLivenessState()` → `updateLiveness(state, averageEyeRatio(landmarks))` → calibrating(8 samples) → ready → closing/closed → opening → `verified`. Hints are surfaced via `livenessPhaseLabel()` into `recognitionMessage`. Lost-face cleanup uses `tickLivenessLost(state, keepVerified)`.
   - Previous status (`غایب`/`غیبت موجه`/…) does **not** block registration: after liveness verification, 2 consecutive frames → `onMarkAttendance(studentId, "حاضر", {method:"face"})`.
   - Streak counter: 2 consecutive frames → auto-mark present.
4. **UI Overlay**: `faceBoxes` state → absolutely positioned boxes with labels (recognized/review/unknown) + scan-line animation.

**Attendance defaults**: every session member starts as **`غایب` (absent)** — `openSession` converts `ثبت‌نشده` rows locally and `seedSessionAbsents()` pushes `status:"absent", method:"system"` to `PUT /api/attendance` (chunked, 8 parallel, once per session via `absentsSeededRef`; also triggered on entering the `face`/`class-camera` page). Only face detection (after blink) or a manual button changes it.

**Profile photo**: the newest face-reference photo is the student's profile picture everywhere (Students table, Manual Attendance, Dashboard/Reports tables, classroom roster, face roster, student portal) via `StudentAvatar` in `shared.jsx`; older references remain available for matching.

**Key Tunables**:
- `scoreThreshold: 0.5` (live detection) and `0.45` (enrollment/legacy descriptors)
- match distance and margin come from settings (`faceDistance` default `0.46`, `faceMargin` default `0.035`), configurable on the Settings page
- scan intervals live in `src/face/liveness.js` (`FACE_SCAN_INTERVAL_MS=70`, `CLASSROOM_SCAN_INTERVAL_MS=120`)
- EAR thresholds live in `src/face/liveness.js` (`MIN/MAX_BASELINE`, `CLOSE_RATIO`, `REOPEN_RATIO`)

---

## 6. Voice Recognition Pipeline (`VoiceAttendance`)

1. **Feature Extraction** (`audioFeatures(blob)`):
   - Web Audio API `decodeAudioData` → mono Float32Array @ 16 kHz.
   - 512-sample Hann-windowed frames, 50% overlap.
   - Custom FFT → 24 log-energy bands (80 Hz – Nyquist).
   - Mean-center + L2-normalize → 24-dim unit vector.
2. **Enrollment**: up to 3 samples/student stored in IndexedDB (`audioStore.js`) **and** POSTed to `/api/students/:id/voice-samples` (features + version).
3. **Identification** (`identifyVoice(features, profiles)`):
   - Cosine similarity (dot product of normalized vectors).
   - Best score `≥ 0.88` AND margin to 2nd best `≥ 0.055` → accept.
4. **Live Recording**: `getUserMedia` + `ScriptProcessorNode` (4096 samples) → PCM chunks → WAV encode → `audioFeatures` → identify → mark attendance.
5. **File Upload**: same pipeline, supports MP3/WAV/M4A/WebM/OGG/FLAC (≤15 MB).

---

## 7. Persian Calendar (`Sessions.jsx`)

- Uses `Intl.DateTimeFormat("fa-IR-u-ca-persian")` for Jalali rendering.
- Month grid (42 cells), persian month start detection via heuristic offset.
- Sessions mapped by `course::date` key; attendance records augment unscheduled sessions.
- Schedule form: course picker, date (from calendar), time, grace/minutes, student roster checkboxes.

---

## 8. Styling System (`styles.css`)

- **CSS Custom Properties**: `--primary`, `--ink`, `--muted`, `--line`, `--surface`, `--bg` — swapped for dark mode via `:root[data-theme="dark"]`.
- **Typography**: `Vazirmatn` (falls back to Tahoma), 13 px base.
- **Layout**: Fixed 260 px RTL sidebar, `main-area` margin, responsive breakpoints (1250, 1000, 700, 600, 390 px).
- **Components**: `.content-card`, `.stat-card`, `.custom-table`, `.face-student`, `.camera-view`, `.voice-phrase`, `.calendar-grid`, `.student-portal-*`, `.login-screen`, `.modal-backdrop-custom`, `.attendance-success-toast`.
- **Dark Mode**: comprehensive overrides for all components.
- **Print Stylesheet**: hides UI chrome, shows only `.reports-page`.

---

## 9. API Contract (Frontend → Backend)

| Method | Endpoint | Payload | Response |
|--------|----------|---------|----------|
| POST | `/api/auth/login` | `{identifier, password, facultyId?}` | `{token, user}` or `{mfaRequired:true, challenge}` |
| POST | `/api/auth/mfa/verify` | `{challenge, code}` | `{token, user}` |
| GET | `/api/auth/mfa` · POST `/api/auth/mfa/setup` · `/enable` · `/disable` · `/recovery-codes` | MFA self-service (admins) | Status / QR / enabled state |
| POST | `/api/auth/logout-all` | — | 204 (bumps `token_version`) |
| GET | `/api/bootstrap` | — | `{students[], courses[], sessions[], attendance[], settings, faceImages[], voiceSamples[], …}` |
| POST | `/api/students` | `{studentNumber, fullName, major, term, phone, status}` | `{id, studentNumber, fullName, ...}` |
| PATCH | `/api/students/:id` | Partial student | Updated student |
| POST | `/api/students/:id/photos` | `FormData(photo)` | `{id, studentId, objectKey, mimeType, createdAt}` |
| POST | `/api/courses` | `{code, title, teacherName, room, weekday, startTime, endTime, studentIds[]}` | `{id, code, title}` |
| PATCH | `/api/courses/:id` | Partial course | Updated course |
| DELETE | `/api/courses/:id` | — | 204 |
| POST | `/api/sessions` | `{courseId, date, teacherName, startTime, endTime, graceMinutes, openBeforeMinutes, closeAfterMinutes, studentIds[]}` | `{id, status}` |
| PATCH | `/api/sessions/:id` | `{status}` | `{id, status}` |
| POST | `/api/sessions/:id/finalize` | — | `{id, status:"finalized", absent:number}` |
| PUT | `/api/attendance` | `{sessionId, studentId, status, method, reason?}` | Attendance record |
| PUT | `/api/settings` | `{systemName, lateAfterMinutes, notificationsEnabled, faceRecognitionEnabled}` | Settings |
| POST | `/api/students/:id/voice-samples` | `{features:number[24], featureVersion}` | Voice sample record |
| GET/POST | `/api/exams` · PATCH `/api/exams/:id` | Exam definition / schedule | Exam record |
| POST | `/api/exams/:id/start` · PATCH `/api/exams/attempts/:id/answers` · POST `/api/exams/attempts/:id/submit` | Attempt flow | Attempt / result |
| GET/POST | `/api/platform/faculties` · POST `/api/platform/faculties/:id/enter` | Platform admin (separate token) | Faculty list / impersonation token |
| GET | `/api/platform/audit` · `/api/platform/admins` | Platform admin | Audit feed / admin list |

---

## 10. Key Files Quick Reference

| File | Lines | Purpose |
|------|-------|---------|
| `src/App.jsx` | ~5090 | Root: auth/MFA/session, global state, hash routing, platform panel, mutations |
| `src/components/pages.jsx` | ~8260 | All faculty page components (dashboard, students, courses, attendance, face, reports, settings, …) |
| `src/components/phase2.jsx` | ~950 | Leave/objections, notifications, live sessions, registration, tickets |
| `src/components/Platform.jsx` | ~2655 | System-operator panel |
| `src/components/Exams.jsx` · `StudentExams.jsx` | ~1440 · ~870 | Exam authoring/scheduling and student exam sheet |
| `src/components/Staff.jsx` | ~530 | Teachers + faculty manager access levels |
| `src/components/Sessions.jsx` | ~140 | Persian calendar + session scheduling |
| `src/components/shared.jsx` | ~420 | UI primitives |
| `src/api/client.js` | ~690 | Fetch wrapper + domain helpers + MFA/platform endpoints |
| `src/api/adapter.js` | ~220 | Bootstrap → frontend shape mapper |
| `src/face/liveness.js` | ~224 | EAR liveness + scan interval constants |
| `src/voice/VoiceAttendance.jsx` | ~343 | Voice enroll/recognize UI |
| `src/voice/audioStore.js` | ~82 | IndexedDB audio cache |
| `src/help/HelpChat.jsx` | ~216 | Help assistant chat UI |
| `src/help/helpAssistant.js` | ~640 | Offline knowledge base + keyword matching engine |
| `src/styles.css` | ~2116 | Complete design system |
| `public/models/*` | 6 files | face-api model weights |

---

## 11. Known Issues / TODOs (for next agent)

1. **Face model load** can still feel slow on low-end machines; the worker pipeline helps, but a visible progress indicator would improve UX.
2. **Voice FFT** uses a custom implementation; consider `meyda` or `web-audio-beat-detection` for robustness.
3. **Face references:** the backend now supports up to 5 references and stores descriptors, but old references still need the browser fallback path; keep testing legacy data.
4. **Session timezone**: `session_date` returned as `YYYY-MM-DD` string (fixed in adapter), but `startTime`/`endTime` are strings — ensure consistent parsing.
5. **Offline sync:** `POST /api/migrations/browser-snapshot` exists; verify its behavior against the current bootstrap shape whenever the adapter changes.
6. **Accessibility**: add ARIA live regions for toast/recognition messages; ensure keyboard navigation in custom dropdowns.
7. **Bundle size**: the face stack is large — keep heavy face modules lazily imported and avoid pulling them into non-face pages.
8. **Platform E2E:** three pre-existing assertions fail (`operator` create student, `manager` add teachers/delete); they must be investigated rather than hidden.
9. **Browser Back:** returning to `#/login` or `#/` now signs out by design; if a future flow needs to preserve the session on Back, change it deliberately in `leaveSession`.

---

## 12. Running the Frontend

```bash
cd smart-attendance-frontend
npm install
npm run dev          # http://localhost:5173 (proxies /api & /uploads to :8080)
npm run build        # production bundle in dist/
```

**Demo Accounts** (seeded by backend):
- `admin@hozorban.local` / `Admin@123456`
- `teacher@hozorban.local` / `Teacher@123456`
- `student@hozorban.local` / `Student@123456`

---

*Reviewed against source on 2026-11-30. All paths relative to `smart-attendance-frontend/`.*