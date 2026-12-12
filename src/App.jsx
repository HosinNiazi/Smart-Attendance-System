import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Icon, Select } from "./components/shared.jsx";
import { resolveSessionWindow } from "./sessions/attendanceWindow.js";
import {
  exportAudioProfiles,
  restoreAudioProfiles,
} from "./voice/audioStore.js";
import {
  api,
  createCourse,
  createSession,
  createRegistration,
  fetchRegistrationCaptcha,
  fetchRegistrations,
  fetchFaculties,
  switchFaculty,
  fetchTeachers,
  lookupTeacher,
  createTeacher,
  addExistingTeacher,
  removeTeacherFromFaculty,
  setTeacherActive,
  resetTeacherPassword,
  fetchLoginHistory,
  logoutAllSessions,
  verifyMfaLogin,
  fetchAdminActivity,
  approveRegistration,
  rejectRegistration,
  fetchBootstrap,
  fetchMe,
  setApiUser,
  finalizeSession as finalizeSessionApi,
  getApiUser,
  getApiToken,
  changePassword,
  clearApiToken,
  requestPasswordReset,
  confirmPasswordReset,
  exitImpersonation,
  getImpersonation,
  clearImpersonation,
  migrateBrowserSnapshot,
  saveSettingsPayload,
  saveVoiceSample,
  signIn,
  updateStudent,
  createStudent,
  provisionStudentAccount,
  resetStudentPassword,
  provisionMissingStudentAccounts,
  updateCourse,
  uploadStudentPhoto,
  uploadMyPhoto,
  upsertAttendance,
  fetchFingerprintCredentials,
  fetchMyFingerprintCredentials,
  startFingerprintRegistration as startFingerprintRegistrationApi,
  finishFingerprintRegistration as finishFingerprintRegistrationApi,
  startFingerprintAuthentication as startFingerprintAuthenticationApi,
  finishFingerprintAuthentication as finishFingerprintAuthenticationApi,
  revokeFingerprintCredential as revokeFingerprintCredentialApi,
  startMyFingerprintRegistration as startMyFingerprintRegistrationApi,
  finishMyFingerprintRegistration as finishMyFingerprintRegistrationApi,
} from "./api/client.js";
import { buildFaceReference } from "./face/enroll.js";
import {
  createTicket as createTicketApi,
  fetchTickets as fetchTicketsApi,
  respondTicket as respondTicketApi,
  closeTicket as closeTicketApi,
  fetchLeaveRequests,
  createLeaveRequest,
  reviewLeaveRequest,
  fetchAttendanceObjections,
  createAttendanceObjection,
  reviewAttendanceObjection,
  fetchNotifications,
  fetchUnreadNotificationCount,
  markNotificationRead,
  markAllNotificationsRead,
  importStudents,
  importCourses,
  createGroupLeaveRequest,
  fetchAttendanceTrend,
  fetchCourseAnalytics,
  fetchLiveSessions,
  fetchLiveSession,
  startLiveSession,
  endLiveSession,
} from "./api/client.js";
import { adaptBootstrap, toEnStatus } from "./api/adapter.js";
import { HelpChat } from "./help/HelpChat.jsx";
import { Landing } from "./components/Landing.jsx";
import { PwaInstallButton } from "./components/PwaInstall.jsx";
import { useConfirm } from "./components/confirm.jsx";

// Heavy panel pages are split into their own chunks so the public landing and
// login screens do not download the whole dashboard up front. `lazyNamed`
// adapts the named exports used across the app to React.lazy's default shape.
const lazyNamed = (load, name) =>
  React.lazy(() => load().then((module) => ({ default: module[name] })));

const loadPages = () => import("./components/pages.jsx");

const AdminActivity = lazyNamed(loadPages, "AdminActivity");
const AttendanceObjections = lazyNamed(loadPages, "AttendanceObjections");
const Courses = lazyNamed(loadPages, "Courses");
const Dashboard = lazyNamed(loadPages, "Dashboard");
const FaceAttendance = lazyNamed(loadPages, "FaceAttendance");
const FingerprintAttendance = lazyNamed(loadPages, "FingerprintAttendance");
const LeaveRequests = lazyNamed(loadPages, "LeaveRequests");
const ManualAttendance = lazyNamed(loadPages, "ManualAttendance");
const Profile = lazyNamed(loadPages, "Profile");
const Registrations = lazyNamed(loadPages, "Registrations");
const Reports = lazyNamed(loadPages, "Reports");
const Sessions = lazyNamed(loadPages, "Sessions");
const Settings = lazyNamed(loadPages, "Settings");
const StudentPortal = lazyNamed(loadPages, "StudentPortal");
const Students = lazyNamed(loadPages, "Students");
const Support = lazyNamed(loadPages, "Support");
const Teachers = lazyNamed(loadPages, "Teachers");
const Tickets = lazyNamed(loadPages, "Tickets");

const loadPlatform = () => import("./components/Platform.jsx");
const PlatformArea = React.lazy(loadPlatform);
const ImpersonationBanner = lazyNamed(loadPlatform, "ImpersonationBanner");

const loadPhase2 = () => import("./components/phase2.jsx");
const LiveClass = lazyNamed(loadPhase2, "LiveClass");
const TrendAnalysis = lazyNamed(loadPhase2, "TrendAnalysis");

const Staff = lazyNamed(() => import("./components/Staff.jsx"), "Staff");
const loadGrades = () => import("./components/Grades.jsx");
const Gradebook = lazyNamed(loadGrades, "Gradebook");
const GradeApprovals = lazyNamed(loadGrades, "GradeApprovals");
const GradeAnalytics = lazyNamed(loadGrades, "GradeAnalytics");
const AcademicTerms = lazyNamed(loadGrades, "AcademicTerms");
const CumulativeTranscripts = lazyNamed(loadGrades, "CumulativeTranscripts");
const GradeObjections = lazyNamed(loadGrades, "GradeObjections");
const Exams = lazyNamed(() => import("./components/Exams.jsx"), "Exams");
const FaceEvents = lazyNamed(
  () => import("./components/FaceEvents.jsx"),
  "FaceEvents",
);
const VoiceAttendance = lazyNamed(
  () => import("./voice/VoiceAttendance.jsx"),
  "VoiceAttendance",
);

function PageLoading() {
  return (
    <div className="page-loading" role="status" aria-live="polite">
      <span className="page-loading-spinner" aria-hidden="true" />
      <span>در حال بارگذاری…</span>
    </div>
  );
}

const navGroups = [
  {
    title: "نمای کلی",
    items: [{ id: "dashboard", label: "داشبورد", icon: "bi-grid-1x2" }],
  },
  {
    title: "مدیریت آموزشی",
    items: [
      { id: "students", label: "دانشجویان", icon: "bi-people" },
      { id: "courses", label: "درس‌ها و کلاس‌ها", icon: "bi-journal-bookmark" },
      { id: "terms", label: "ترم‌های تحصیلی", icon: "bi-calendar-range" },
      { id: "sessions", label: "جلسات کلاس", icon: "bi-calendar3" },
      { id: "exams", label: "آزمون‌ها", icon: "bi-journal-check" },
    ],
  },
  {
    title: "حضور و غیاب",
    items: [
      { id: "manual", label: "ثبت دستی حضور", icon: "bi-clipboard-check" },
      { id: "voice", label: "تشخیص صدا", icon: "bi-mic" },
      { id: "face", label: "تشخیص چهره", icon: "bi-camera-video" },
      { id: "class-camera", label: "دوربین کلاس", icon: "bi-camera-reels" },
      { id: "face-events", label: "رویدادهای چهره", icon: "bi-journal-text" },
      { id: "fingerprint", label: "اثر انگشت", icon: "bi-fingerprint" },
      { id: "class-live", label: "کلاس زنده", icon: "bi-broadcast" },
      { id: "trends", label: "تحلیل روند", icon: "bi-graph-up-arrow" },
      { id: "reports", label: "گزارش‌ها", icon: "bi-bar-chart-line" },
    ],
  },
  {
    title: "ارزیابی تحصیلی",
    items: [
      { id: "gradebook", label: "ثبت نمرات", icon: "bi-clipboard-data" },
      { id: "grade-approvals", label: "تأیید نمرات", icon: "bi-patch-check" },
      { id: "grade-analytics", label: "تحلیل نمرات", icon: "bi-graph-up" },
      {
        id: "cumulative-transcripts",
        label: "کارنامهٔ تجمعی",
        icon: "bi-journal-text",
      },
    ],
  },
  {
    title: "درخواست‌ها",
    items: [
      { id: "leave-requests", label: "مرخصی و توجیه", icon: "bi-calendar2-check" },
      { id: "objections", label: "اعتراض‌های حضور", icon: "bi-shield-exclamation" },
      { id: "grade-objections", label: "اعتراض‌های نمره", icon: "bi-exclamation-diamond" },
    ],
  },
  {
    title: "سیستم",
    items: [
      { id: "profile", label: "پروفایل من", icon: "bi-person-circle" },
      { id: "registrations", label: "پذیرش درخواست‌ها", icon: "bi-person-check" },
      { id: "teachers", label: "اساتید", icon: "bi-person-workspace" },
      { id: "staff", label: "کارمندان و دسترسی‌ها", icon: "bi-shield-lock" },
      { id: "activity", label: "گزارش فعالیت مدیران", icon: "bi-journal-text" },
      { id: "support", label: "پشتیبانی", icon: "bi-headset" },
      { id: "tickets", label: "تیکت‌ها", icon: "bi-ticket" },
      { id: "settings", label: "تنظیمات", icon: "bi-gear" },
    ],
  },
];

const NAV_PAGE_LABELS = Object.fromEntries(
  navGroups.flatMap((group) =>
    group.items.map((item) => [item.id, item.label]),
  ),
);

const ROLE_PERMISSIONS = {
  admin: new Set(
    navGroups.flatMap((group) => group.items.map((item) => item.id)),
  ),
  teacher: new Set([
    "dashboard",
    "courses",
    "sessions",
    "exams",
    "manual",
    "voice",
    "face",
    "class-camera",
    "fingerprint",
    "class-live",
    "trends",
    "reports",
    "gradebook",
    "grade-analytics",
    "profile",
    "support",
  ]),
};

// Each navigation entry maps to the permission the server checks for its data.
// An admin's menu is built from `authUser.permissions`, so the UI can never offer
// a screen the API would refuse.
const PAGE_PERMISSIONS = {
  dashboard: "dashboard.view",
  students: "students.view",
  courses: "courses.view",
  sessions: "sessions.view",
  exams: "exams.view",
  manual: "attendance.manual.view",
  voice: "attendance.voice.view",
  face: "attendance.face.view",
  "class-camera": "attendance.face.view",
  "face-events": "attendance.face.view",
  fingerprint: "attendance.fingerprint.view",
  "class-live": "attendance.live.view",
  trends: "attendance.trends.view",
  reports: "reports.view",
  gradebook: "grades.manage",
  "grade-approvals": "grades.approve",
  "grade-analytics": "analytics.grades.view",
  "cumulative-transcripts": "grades.manage",
  terms: "courses.manage",
  "leave-requests": "leave.view",
  objections: "objections.view",
  "grade-objections": "objections.view",
  profile: "profile.view",
  registrations: "registrations.manage",
  teachers: "teachers.view",
  staff: "staff.manage",
  activity: "activity.view",
  support: "support.view",
  tickets: "tickets.view",
  settings: "settings.view",
};

function adminPagesFromPermissions(permissions, { impersonated = false } = {}) {
  // Platform impersonation has no staff permission list and is allowed to see the
  // whole faculty. A regular admin without a list is treated as unhydrated and
  // only gets the safe baseline until `/api/me` fills it in.
  if (!Array.isArray(permissions)) {
    return impersonated
      ? ROLE_PERMISSIONS.admin
      : new Set(["dashboard", "profile"]);
  }
  const granted = new Set(permissions);
  return new Set(
    Object.entries(PAGE_PERMISSIONS)
      .filter(([, permission]) => granted.has(permission))
      .map(([page]) => page),
  );
}
const faDate = new Intl.DateTimeFormat("fa-IR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const PRESENT_STATUS = "\u062d\u0627\u0636\u0631";
const ABSENT_STATUS = "\u063a\u0627\u06cc\u0628";
const ACCESS_ROLE_LABELS = {
  admin: "مدیر دانشکده",
  manager: "مدیر آموزش",
  operator: "کارمند آموزش",
  viewer: "کارمند آموزش (فقط مشاهده)",
  teacher: "استاد",
  student: "دانشجو",
};
// One source of truth for the displayed version (package.json via Vite).
const APP_VERSION =
  typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "1.0.0";
const APP_VERSION_FA = APP_VERSION.replace(
  /\d/g,
  (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)],
);
function FacultySelect({ id, value, onChange, options = [], disabled = false }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const selected = options.find((option) => option.id === value) || null;

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const moveSelection = (direction) => {
    if (!options.length) return;
    const current = options.findIndex((option) => option.id === value);
    const next = (current + direction + options.length) % options.length;
    onChange(options[next].id);
  };

  const placeholder = disabled ? "در حال دریافت دانشکده‌ها…" : "انتخاب دانشکده";

  return (
    <div
      className={`input-icon-wrap login-role-field faculty-select-field${open ? " is-open" : ""}`}
      ref={rootRef}
    >
      <Icon name="bi-building" />
      <button
        ref={buttonRef}
        id={id}
        type="button"
        className="form-select login-role-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-options`}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) setOpen(true);
            moveSelection(event.key === "ArrowDown" ? 1 : -1);
          }
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setOpen((current) => !current);
          }
        }}
      >
        <span className={selected ? "" : "faculty-placeholder"}>
          {selected?.name || placeholder}
        </span>
      </button>
      {open && !disabled && (
        <div
          className="login-role-menu"
          id={`${id}-options`}
          role="listbox"
          aria-labelledby={id}
        >
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              role="option"
              aria-selected={value === option.id}
              className={`login-role-option${value === option.id ? " is-selected" : ""}`}
              onClick={() => {
                onChange(option.id);
                setOpen(false);
                buttonRef.current?.focus();
              }}
            >
              <span className="login-role-option-icon">
                <Icon name="bi-mortarboard" />
              </span>
              <span>{option.name}</span>
              {value === option.id && <Icon name="bi-check2" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  minLength,
  required = false,
  placeholder,
  disabled = false,
  icon,
  dir,
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="input-icon-wrap password-field">
      {icon ? <Icon name={icon} /> : null}
      <input
        id={id}
        className="form-control"
        type={visible ? "text" : "password"}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        minLength={minLength}
        required={required}
        placeholder={placeholder}
        disabled={disabled}
        dir={dir}
      />
      <button
        type="button"
        className="password-toggle"
        aria-label={visible ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
        title={visible ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
        onClick={() => setVisible((current) => !current)}
      >
        <Icon name={visible ? "bi-eye-slash" : "bi-eye"} />
      </button>
    </div>
  );
}

// Non-dismissible dialog shown when an admin-created teacher signs in with the
// temporary password. The teacher must set a new password before using the panel.
function ForcedPasswordChange({ user, currentPassword = "", onDone, onLogout }) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [oldPassword, setOldPassword] = useState(currentPassword);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const needsCurrentPassword = !currentPassword;

  async function submit(event) {
    event.preventDefault();
    if (newPassword.length < 8) {
      setError("رمز عبور جدید باید حداقل ۸ کاراکتر باشد.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("تکرار رمز عبور با رمز جدید یکسان نیست.");
      return;
    }
    if (needsCurrentPassword && !oldPassword) {
      setError("رمز عبور فعلی (موقت) را وارد کنید.");
      return;
    }
    setError("");
    setPending(true);
    try {
      const result = await changePassword(oldPassword, newPassword);
      onDone(result);
    } catch (apiError) {
      setError(apiError.message || "تغییر رمز عبور انجام نشد.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="modal-backdrop-custom forced-password-backdrop" role="presentation">
      <section
        className="custom-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="forced-password-title"
        style={{ maxWidth: 460 }}
      >
        <div className="modal-head">
          <div>
            <div className="eyebrow">ورود اولیه</div>
            <h3 id="forced-password-title">تعیین رمز عبور جدید</h3>
          </div>
          <span className="forced-password-lock" aria-hidden="true">
            <Icon name="bi-shield-lock" />
          </span>
        </div>
        <p className="page-note">
          شما با رمز موقت وارد شده‌اید. برای ادامه، یک رمز عبور شخصی تعیین کنید.
          این مرحله اجباری است و تا تکمیل آن دسترسی به پنل امکان‌پذیر نیست.
        </p>
        <form onSubmit={submit} style={{ marginTop: 12 }}>
          {needsCurrentPassword && (
            <>
              <label className="form-label" htmlFor="forced-old-password">
                رمز عبور فعلی (موقت)
              </label>
              <PasswordInput
                id="forced-old-password"
                dir="ltr"
                autoComplete="current-password"
                value={oldPassword}
                disabled={pending}
                onChange={(event) => setOldPassword(event.target.value)}
              />
            </>
          )}
          <label className="form-label" htmlFor="forced-new-password">
            رمز عبور جدید
          </label>
          <PasswordInput
            id="forced-new-password"
            dir="ltr"
            autoComplete="new-password"
            value={newPassword}
            disabled={pending}
            onChange={(event) => setNewPassword(event.target.value)}
            placeholder="حداقل ۸ کاراکتر"
          />
          <label className="form-label" htmlFor="forced-confirm-password">
            تکرار رمز عبور جدید
          </label>
          <PasswordInput
            id="forced-confirm-password"
            dir="ltr"
            autoComplete="new-password"
            value={confirmPassword}
            disabled={pending}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions" style={{ marginTop: 14 }}>
            <button className="btn btn-primary" type="submit" disabled={pending}>
              {pending ? "در حال ذخیره…" : "ذخیرهٔ رمز و ورود"}
            </button>
            <button
              className="btn btn-light"
              type="button"
              disabled={pending}
              onClick={onLogout}
            >
              خروج
            </button>
          </div>
        </form>
        {user?.email && (
          <p className="page-note" style={{ marginTop: 12 }}>
            حساب:{" "}
            <strong dir="ltr">{user.email}</strong>
          </p>
        )}
      </section>
    </div>
  );
}

function readStoredValue(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function writeStoredValue(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn(`Could not persist ${key}`, error);
    return false;
  }
}

function readSessionProfile() {
  try {
    const value = sessionStorage.getItem("smart-attendance:profile");
    const parsed = value ? JSON.parse(value) : null;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

// Display name and avatar chosen on the profile page are a per-account, per-device
// preference (the API has no generic display-name endpoint), so they live in
// localStorage keyed by user id and survive reloads on this device.
const PROFILE_VIEW_KEY = "smart-attendance:profile-view";

function readStoredProfileView(userId) {
  if (!userId) return {};
  const all = readStoredValue(PROFILE_VIEW_KEY, null);
  const entry = all && typeof all === "object" ? all[userId] : null;
  return entry && typeof entry === "object" ? entry : {};
}

function writeStoredProfileView(userId, value) {
  if (!userId) return false;
  const all = readStoredValue(PROFILE_VIEW_KEY, null);
  const next = all && typeof all === "object" ? { ...all } : {};
  next[userId] = value;
  return writeStoredValue(PROFILE_VIEW_KEY, next);
}

function normalizeStudentLogin(value) {
  return String(value || "")
    .trim()
    .toLocaleLowerCase("fa-IR")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
}

function getLocalDate() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}

const PLATFORM_PAGES = new Set(["overview", "faculties", "admins", "audit"]);

// The app uses hash routing so a static host needs no rewrite rules:
//   #/            landing
//   #/login       faculty/student sign-in
//   #/app/<page>  faculty panel section
//   #/portal      student portal
//   #/platform/<page>  system admin panel
function parseRoute(hash = typeof window === "undefined" ? "" : window.location.hash) {
  const raw = String(hash || "")
    .replace(/^#\/?/, "")
    .replace(/\/+$/, "");
  const [head, ...rest] = raw.split("/").filter(Boolean);
  if (!head || head === "home") return { area: "home" };
  if (head === "login") return { area: "login" };
  if (head === "app") return { area: "app", page: rest[0] || "dashboard" };
  if (head === "portal") return { area: "portal" };
  if (head === "platform") return { area: "platform", page: rest[0] || "overview" };
  return { area: "unknown", raw: head };
}

function routeHash(area, page) {
  switch (area) {
    case "login":
      return "#/login";
    case "app":
      return `#/app/${page || "dashboard"}`;
    case "portal":
      return "#/portal";
    case "platform":
      return page && page !== "overview"
        ? `#/platform/${page}`
        : "#/platform";
    default:
      return "#/";
  }
}

export default function App() {
  const confirm = useConfirm();
  const [route, setRoute] = useState(() => parseRoute());
  // A stored API token is restored once on startup; the splash below keeps the
  // login screen from flashing while the session is checked.
  const [authChecking, setAuthChecking] = useState(
    () => Boolean(getApiToken()) && !getImpersonation(),
  );
  const [login, setLogin] = useState(() => !getImpersonation());

  const showHome = route.area === "home";
  const platformMode = route.area === "platform";
  // The current panel section lives in the URL; `active` mirrors it once the
  // user is signed in. While logged out it stays on the safe dashboard default
  // so deep links cannot trigger page data fetching.
  const active =
    !login && route.area === "app" ? route.page || "dashboard" : "dashboard";

  const navigate = useCallback((area, page, { replace = false } = {}) => {
    const hash = routeHash(area, page);
    const current =
      typeof window === "undefined" ? "" : window.location.hash;
    if (replace) {
      if (current !== hash) window.history.replaceState(null, "", hash);
    } else if (current !== hash) {
      window.location.hash = hash;
    }
    setRoute(parseRoute(hash));
  }, []);

  // Shared local sign-out. Browser Back can land on the login screen while a
  // session is still in memory; in that case the session must be closed
  // cleanly instead of being redirected back into the panel.
  const leaveSession = useCallback(() => {
    clearApiToken();
    clearCachedAppData();
    setAuthUser(null);
    setLogin(true);
    setLoginPassword("");
    setLoginError("");
    setMfaChallenge(null);
    setMfaCode("");
    setMfaError("");
    setForcedPasswordChange(null);
  }, []);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [theme, setTheme] = useState(() => {
    const stored = readStoredValue("smart-attendance:theme", "light");
    return stored === "dark" ? "dark" : "light";
  });
  const [rtl, setRtl] = useState(true);
  const [students, setStudents] = useState(() => {
    const saved = readStoredValue("smart-attendance:students", null);
    return Array.isArray(saved)
      ? saved.filter(
          (student) =>
            student && student.id != null && typeof student.name === "string",
        )
      : [];
  });
  const [courses, setCourses] = useState(() => {
    const saved = readStoredValue("smart-attendance:courses", null);
    if (!Array.isArray(saved)) return [];
    return saved
      .filter(
        (course) =>
          course &&
          typeof course.id === "string" &&
          typeof course.title === "string",
      )
      .map((course) => {
        const studentIds = Array.isArray(course.studentIds)
          ? course.studentIds
          : [];
        return { ...course, studentIds, count: studentIds.length };
      });
  });
  const [registrations, setRegistrations] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [teachersLoading, setTeachersLoading] = useState(false);
  const [attendance, setAttendance] = useState(() => {
    const saved = readStoredValue("smart-attendance:attendance", null);
    return Array.isArray(saved)
      ? saved.filter(
          (record) =>
            record &&
            record.id != null &&
            typeof record.name === "string" &&
            typeof record.course === "string",
        )
      : [];
  });
  const attendanceRef = useRef(attendance);
  const absentsSeededRef = useRef(new Set());
  const [query, setQuery] = useState("");
  const [courseFilter, setCourseFilter] = useState("همه درس‌ها");
  const [toast, setToast] = useState("");
  const [storageWarning, setStorageWarning] = useState("");
  const [modal, setModal] = useState(false);
  const [credentials, setCredentials] = useState(null);
  const [studentForm, setStudentForm] = useState({
    id: "",
    name: "",
    major: "مهندسی کامپیوتر",
    term: "۳",
    phone: "",
    email: "",
  });
  const [sessionCourse, setSessionCourse] = useState("");
  const [sessionDate, setSessionDate] = useState(getLocalDate);
  const [sessionHistory, setSessionHistory] = useState(() => {
    const saved = readStoredValue("smart-attendance:sessions", {});
    return saved && typeof saved === "object" && !Array.isArray(saved)
      ? saved
      : {};
  });
  const sessionId = `${sessionCourse}::${sessionDate}`;
  const [sessionClock, setSessionClock] = useState(() => Date.now());
  const [sessionCreating, setSessionCreating] = useState(false);
  const selectedCourse = useMemo(
    () => courses.find((course) => course.title === sessionCourse) || null,
    [courses, sessionCourse],
  );
  const selectedSession = sessionHistory[sessionId] || null;
  const sessionWindowInfo = useMemo(
    () =>
      resolveSessionWindow({
        session: selectedSession,
        course: selectedCourse,
        date: sessionDate,
        now: new Date(sessionClock),
      }),
    [selectedSession, selectedCourse, sessionDate, sessionClock],
  );

  // Attendance cameras can run for a whole lesson; keep the open/ended state
  // fresh without re-rendering the scan loop on every frame.
  useEffect(() => {
    const timer = window.setInterval(
      () => setSessionClock(Date.now()),
      15_000,
    );
    return () => window.clearInterval(timer);
  }, []);

  // The three automatic-attendance pages only ever register today's session.
  useEffect(() => {
    if (!["face", "voice", "class-camera"].includes(active)) return;
    const today = getLocalDate();
    if (sessionDate !== today) setSessionDate(today);
  }, [active, sessionDate]);

  const [cameraState, setCameraState] = useState("idle");
  // Incremented after every successful camera start so the <video> element
  // rebinds even when the device id and state string stay the same.
  const [cameraRevision, setCameraRevision] = useState(0);
  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState(() =>
    readStoredValue("smart-attendance:camera-device", ""),
  );
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [fingerprintCredentials, setFingerprintCredentials] = useState([]);
  const [fingerprintBusy, setFingerprintBusy] = useState(false);
  const [settings, setSettings] = useState({
    name: "سامانه حضوربان",
    lateAfter: "10",
    notifications: true,
    faceRecognition: true,
    faceDistance: 0.46,
    faceMargin: 0.035,
    faceMinFrames: 3,
    faceLiveness: true,
  });
  const [impersonation, setImpersonationState] = useState(() => getImpersonation());
  const [impersonationRemaining, setImpersonationRemaining] = useState(0);
  const [impersonationExiting, setImpersonationExiting] = useState(false);
  const [loginRole, setLoginRole] = useState(() => {
    const savedProfile = readSessionProfile();
    const savedRole = savedProfile.accessRole || savedProfile.role;
    return ACCESS_ROLE_LABELS[savedRole] ? savedRole : "admin";
  });
  const [profilePhoto, setProfilePhoto] = useState(
    () => readSessionProfile().photo || "",
  );
  const [loginName, setLoginName] = useState(
    () => readSessionProfile().email || "",
  );
  const [studentNumber, setStudentNumber] = useState(
    () => readSessionProfile().studentId || "",
  );
  const [voiceProfiles, setVoiceProfiles] = useState([]);
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginPending, setLoginPending] = useState(false);
  const [logoutAllPending, setLogoutAllPending] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaError, setMfaError] = useState("");
  const [mfaPending, setMfaPending] = useState(false);
  const [forcedPasswordChange, setForcedPasswordChange] = useState(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotIdentifier, setForgotIdentifier] = useState("");
  const [forgotPending, setForgotPending] = useState(false);
  const [forgotMessage, setForgotMessage] = useState("");
  const [resetToken, setResetToken] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get("resetToken") || "";
    } catch {
      return "";
    }
  });
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [resetConfirmPassword, setResetConfirmPassword] = useState("");
  const [resetPending, setResetPending] = useState(false);
  const [resetError, setResetError] = useState("");
  const [resetNotice, setResetNotice] = useState("");
  const [faculties, setFaculties] = useState([]);
  const [authUser, setAuthUser] = useState(() => getApiUser());
  const [facultyId, setFacultyId] = useState(
    () => localStorage.getItem("smart-attendance:faculty-id") || "",
  );
  const [facultySwitcherOpen, setFacultySwitcherOpen] = useState(false);
  const [facultySwitchPending, setFacultySwitchPending] = useState(false);
  const facultySwitcherRef = useRef(null);
  const [regModal, setRegModal] = useState(false);
  const [regForm, setRegForm] = useState({
    fullName: "",
    username: "",
    password: "",
    facultyId: "",
    nationalId: "",
    major: "",
    term: "",
    phone: "",
  });
  const [regPending, setRegPending] = useState(false);
  const [regError, setRegError] = useState("");
  const [regNotice, setRegNotice] = useState("");
  const [regCaptcha, setRegCaptcha] = useState(null);
  const [regCaptchaAnswer, setRegCaptchaAnswer] = useState("");
  const [regCaptchaLoading, setRegCaptchaLoading] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [loginHistory, setLoginHistory] = useState([]);
  const [historyError, setHistoryError] = useState("");
  const [activity, setActivity] = useState([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState("");
  const [activityEntityType, setActivityEntityType] = useState("");
  const [activityNonce, setActivityNonce] = useState(0);
  const [tickets, setTickets] = useState([]);
  const [leaveRequests, setLeaveRequests] = useState([]);
  const [objections, setObjections] = useState([]);
  const [leaveLoading, setLeaveLoading] = useState(false);
  const [objectionsLoading, setObjectionsLoading] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [navQuery, setNavQuery] = useState("");
  const [collapsedNavGroups, setCollapsedNavGroups] = useState(
    () => new Set(),
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dir = rtl ? "rtl" : "ltr";
    if (!writeStoredValue("smart-attendance:theme", theme))
      setStorageWarning(
        "فضای ذخیره‌سازی مرورگر کافی نیست؛ از اطلاعات پشتیبان بگیرید.",
      );
  }, [theme, rtl]);
  // Hash routing: browser back/forward and direct links are the source of
  // truth, so the state is re-read on every `hashchange` event.
  useEffect(() => {
    const syncRouteFromHash = () => setRoute(parseRoute());
    syncRouteFromHash();
    window.addEventListener("hashchange", syncRouteFromHash);
    return () => window.removeEventListener("hashchange", syncRouteFromHash);
  }, []);

  // Keep the address bar honest: unknown routes and panel links while signed
  // out are corrected. Reaching the login/landing URL while signed in is how
  // the browser Back button leaves the panel, so it closes the session there
  // instead of pushing the user back into the panel.
  useEffect(() => {
    if (authChecking) return;
    if (route.area === "unknown") {
      navigate(login ? "login" : "home", undefined, { replace: true });
      return;
    }
    if (route.area === "app" && login) {
      navigate("login", undefined, { replace: true });
      return;
    }
    if (route.area === "login" && !login) {
      // Reaching the login URL while signed in means the user pressed Back out
      // of the panel. End the session instead of bouncing them back inside.
      if (impersonation) handleExitImpersonation();
      else leaveSession();
      return;
    }
    if (route.area === "home" && !login) {
      if (impersonation) {
        handleExitImpersonation();
        return;
      }
      leaveSession();
      navigate("login", undefined, { replace: true });
      return;
    }
    if (!login && loginRole === "student" && route.area !== "portal" && route.area !== "platform") {
      navigate("portal", undefined, { replace: true });
      return;
    }
    if (!login && loginRole !== "student" && route.area === "portal") {
      navigate("app", active, { replace: true });
      return;
    }
    if (route.area === "platform" && !PLATFORM_PAGES.has(route.page)) {
      navigate("platform", "overview", { replace: true });
    }
    // handleExitImpersonation is a stable action from this render; including
    // its changing identity would only re-run the guarded checks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, login, loginRole, authChecking, active, navigate, impersonation, leaveSession]);

  // Each section gets its own tab title so several open tabs stay readable.
  useEffect(() => {
    if (route.area === "app") {
      const label = NAV_PAGE_LABELS[route.page];
      document.title = label
        ? `${label} | حضوربان`
        : "حضوربان | سامانه هوشمند حضور و غیاب";
    } else if (route.area === "platform") {
      document.title = "پنل سامانه | حضوربان";
    } else if (route.area === "login") {
      document.title = "ورود به پنل | حضوربان";
    }
  }, [route.area, route.page]);

  useEffect(() => {
    if (route.area !== "app") return;
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [route.area, route.page]);

  // A stored API token survives a reload; verify it once with /me and rebuild
  // the session instead of forcing the user through the login screen again.
  useEffect(() => {
    if (!authChecking) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const result = await fetchMe();
        if (cancelled) return;
        if (!result?.user) {
          clearApiToken();
          return;
        }
        setApiUser(result.user);
        await finishLogin({ user: result.user }, result.user.email, {
          announce: false,
        });
      } catch {
        if (!cancelled) clearApiToken();
      } finally {
        if (!cancelled) setAuthChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(
    () => () => streamRef.current?.getTracks().forEach((track) => track.stop()),
    [],
  );
  useEffect(() => {
    if (!writeStoredValue("smart-attendance:students", students))
      setStorageWarning(
        "ذخیرهٔ فهرست دانشجویان انجام نشد؛ فضای مرورگر پر یا مسدود است.",
      );
  }, [students]);
  useEffect(() => {
    if (!writeStoredValue("smart-attendance:courses", courses))
      setStorageWarning(
        "ذخیرهٔ درس‌ها و کلاس‌ها انجام نشد؛ فضای ذخیره‌سازی مرورگر را بررسی کنید.",
      );
  }, [courses]);
  useEffect(() => {
    attendanceRef.current = attendance;
    if (!writeStoredValue("smart-attendance:attendance", attendance))
      setStorageWarning(
        "ذخیرهٔ رکوردهای حضور انجام نشد؛ برای جلوگیری از دست‌رفتن اطلاعات، پشتیبان بگیرید.",
      );
  }, [attendance]);
  useEffect(() => {
    if (!writeStoredValue("smart-attendance:sessions", sessionHistory))
      setStorageWarning(
        "ذخیرهٔ جلسه‌ها انجام نشد؛ فضای ذخیره‌سازی مرورگر را بررسی کنید.",
      );
  }, [sessionHistory]);
  useEffect(() => {
    const saved = readStoredValue("smart-attendance:settings", null);
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
      setSettings((current) => ({
        ...current,
        ...saved,
        lateAfter: String(saved.lateAfter ?? current.lateAfter),
      }));
    }
  }, []);

  useEffect(() => {
    if (active !== "activity") return;
    let cancelled = false;
    setActivityLoading(true);
    setActivityError("");
    fetchAdminActivity(activityEntityType)
      .then((result) => {
        if (cancelled) return;
        setActivity(Array.isArray(result?.activity) ? result.activity : []);
      })
      .catch((error) => {
        if (cancelled) return;
        setActivityError(error.message || "دریافت گزارش فعالیت انجام نشد.");
        setActivity([]);
      })
      .finally(() => {
        if (!cancelled) setActivityLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active, activityEntityType, activityNonce]);
  useEffect(() => {
    if (active !== "profile") return;
    let cancelled = false;
    setHistoryError("");
    fetchLoginHistory()
      .then((result) => {
        if (cancelled) return;
        setLoginHistory(Array.isArray(result?.history) ? result.history : []);
      })
      .catch((error) => {
        if (cancelled) return;
        setHistoryError(error.message || "دریافت تاریخچهٔ ورود انجام نشد.");
        setLoginHistory([]);
      });
    return () => {
      cancelled = true;
    };
  }, [active]);
  useEffect(() => {
    let cancelled = false;
    fetchFaculties()
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data?.faculties) ? data.faculties : [];
        setFaculties(list);
        setFacultyId((current) => {
          if (current && list.some((faculty) => faculty.id === current)) {
            return current;
          }
          const savedUser = getApiUser();
          const preferred =
            list.find((faculty) => faculty.id === savedUser?.faculty?.id) ||
            list.find((faculty) => faculty.code === "SHAMSIPOUR") ||
            list[0];
          return preferred?.id || "";
        });
      })
      .catch((error) => console.warn("fetchFaculties failed", error));
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (facultyId) localStorage.setItem("smart-attendance:faculty-id", facultyId);
  }, [facultyId]);
  useEffect(() => {
    if (!facultySwitcherOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!facultySwitcherRef.current?.contains(event.target)) {
        setFacultySwitcherOpen(false);
      }
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setFacultySwitcherOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [facultySwitcherOpen]);
  useEffect(() => {
    if (login) return undefined;
    refreshNotifications();
    const timer = setInterval(() => refreshNotifications(), 30000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [login]);
  useEffect(() => {
    if (login || loginRole !== "admin" || !adminHas("teachers.view")) return;
    refreshTeachers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [login, loginRole]);
  // Sessions created before the permission layer (or by an endpoint that returned
  // a reduced user) have no `permissions`. Reload them from the server so the menu
  // matches the role instead of failing open.
  useEffect(() => {
    if (login) return;
    if (authUser?.role !== "admin" || authUser?.impersonated) return;
    if (Array.isArray(authUser.permissions)) return;
    let cancelled = false;
    fetchMe()
      .then(({ user }) => {
        if (cancelled || !user) return;
        setAuthUser(user);
        setApiUser(user);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [login, authUser]);
  const filteredStudents = useMemo(
    () =>
      students.filter(
        (s) =>
          s.status !== "غیرفعال" &&
          `${s.name} ${s.id} ${s.major}`
            .toLowerCase()
            .includes(query.toLowerCase()),
      ),
    [students, query],
  );
  const filteredAttendance = useMemo(
    () =>
      attendance.filter(
        (a) =>
          (courseFilter === "همه درس‌ها" || a.course === courseFilter) &&
          `${a.name} ${a.id} ${a.course}`
            .toLowerCase()
            .includes(query.toLowerCase()),
      ),
    [attendance, courseFilter, query],
  );
  const pageName =
    navGroups.flatMap((g) => g.items).find((i) => i.id === active)?.label ||
    "داشبورد";
  const studentAccount =
    loginRole === "student"
      ? students.find((student) => {
          const account = normalizeStudentLogin(studentNumber || loginName);
          return (
            account &&
            (account === normalizeStudentLogin(student.id) ||
              account === normalizeStudentLogin(student.name) ||
              (student.databaseId &&
                account === normalizeStudentLogin(student.databaseId)))
          );
        }) || null
      : null;
  const studentRecords = studentAccount
    ? attendance.filter(
        (record) => String(record.id) === String(studentAccount.id),
      )
    : [];
  const studentSessions = studentAccount
    ? Object.values(sessionHistory).filter((session) =>
        (session.studentIds || []).includes(studentAccount.id),
      )
    : [];
  const allowedPages =
    loginRole === "admin"
      ? adminPagesFromPermissions(authUser?.permissions, {
          impersonated: Boolean(authUser?.impersonated),
        })
      : ROLE_PERMISSIONS[loginRole] || ROLE_PERMISSIONS.teacher;
  const visibleNavGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => allowedPages.has(item.id)),
    }))
    .filter((group) => group.items.length > 0);
  const normalizedNavQuery = navQuery.trim().toLowerCase();
  const filteredNavGroups = visibleNavGroups
    .map((group) => ({
      ...group,
      items: normalizedNavQuery
        ? group.items.filter((item) =>
            item.label.toLowerCase().includes(normalizedNavQuery),
          )
        : group.items,
    }))
    .filter((group) => group.items.length > 0);
  const toggleNavGroup = (title) => {
    setCollapsedNavGroups((current) => {
      const next = new Set(current);
      if (next.has(title)) next.delete(title);
      else next.add(title);
      return next;
    });
  };
  const allowedPagesKey = [...allowedPages].sort().join(",");
  // A role change (or a stale deep link) may leave the current page outside the
  // allowed set; fall back to the first permitted screen instead of a blank page.
  useEffect(() => {
    if (login || route.area !== "app") return;
    if (allowedPages.has(active)) return;
    const fallback =
      [...navGroups.flatMap((group) => group.items)]
        .map((item) => item.id)
        .find((id) => allowedPages.has(id)) || "dashboard";
    navigate("app", fallback, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedPagesKey, active, login, route.area, navigate]);
  const currentFaculty =
    authUser?.faculty ||
    faculties.find((faculty) => faculty.id === facultyId) ||
    null;
  // Only teachers may belong to several faculties; admins/students have exactly one.
  const switchableFaculties =
    loginRole === "teacher" && Array.isArray(authUser?.faculties)
      ? authUser.faculties
      : [];
  const canSwitchFaculty = switchableFaculties.length > 1;

  function notify(message) {
    setToast(message);
  }

  // Faculty staff only receive the modules their role grants. Reading permissions
  // from storage keeps this correct during the login transition, when the state
  // still belongs to the previous session. Teachers/students are unaffected.
  function adminHas(permission) {
    const user = getApiUser();
    if (user?.impersonated) return true;
    if (user?.role && user.role !== "admin") return true;
    if (!Array.isArray(user?.permissions)) return false;
    return user.permissions.includes(permission);
  }

  function applyServerData(adapted) {
    setStudents(adapted.students);
    setCourses(adapted.courses);
    setAttendance(adapted.attendance);
    setSessionHistory(adapted.sessionHistory);
    if (adapted.settings) setSettings(adapted.settings);
    setVoiceProfiles(adapted.voiceProfiles || []);
  }

  async function loadFromServer({ silent = false } = {}) {
    setStudentsLoading(true);
    try {
      const data = await fetchBootstrap();
      const adapted = adaptBootstrap(data);
      applyServerData(adapted);
      if (loginRole === "admin" && adminHas("registrations.manage")) {
        try {
          const regs = await fetchRegistrations();
          setRegistrations(Array.isArray(regs) ? regs : []);
        } catch (error) {
          console.warn("fetchRegistrations failed", error);
        }
      }
      if (!silent) {
        notify(
          `اطلاعات از دیتابیس بارگذاری شد؛ ${adapted.students.length} دانشجو، ${adapted.courses.length} درس و ${adapted.attendance.length} رکورد حضور.`,
        );
      }
      return adapted;
    } finally {
      setStudentsLoading(false);
    }
  }

  async function refreshTickets() {
    setTicketsLoading(true);
    try {
      const data = await fetchTicketsApi();
      setTickets(Array.isArray(data) ? data : []);
    } catch (error) {
      notify(error.message || "دریافت درخواست‌ها انجام نشد.");
    } finally {
      setTicketsLoading(false);
    }
  }

  async function refreshTeachers() {
    setTeachersLoading(true);
    try {
      const data = await fetchTeachers();
      setTeachers(Array.isArray(data) ? data : []);
    } catch (error) {
      notify(error.message || "دریافت اساتید انجام نشد.");
    } finally {
      setTeachersLoading(false);
    }
  }

  async function refreshLeaveRequests() {
    setLeaveLoading(true);
    try {
      const data = await fetchLeaveRequests();
      setLeaveRequests(Array.isArray(data) ? data : []);
    } catch (error) {
      notify(error.message || "دریافت درخواست‌های مرخصی انجام نشد.");
    } finally {
      setLeaveLoading(false);
    }
  }

  async function reviewLeave(id, payload) {
    const updated = await reviewLeaveRequest(id, payload);
    await refreshLeaveRequests();
    await loadFromServer({ silent: true });
    notify(
      payload.status === "approved"
        ? "درخواست مرخصی تایید شد."
        : "درخواست مرخصی رد شد.",
    );
    return updated;
  }

  async function submitLeaveRequest(payload, proofFile) {
    const created = await createLeaveRequest(payload, proofFile);
    await refreshLeaveRequests();
    await refreshNotifications();
    return created;
  }

  async function refreshObjections() {
    setObjectionsLoading(true);
    try {
      const data = await fetchAttendanceObjections();
      setObjections(Array.isArray(data) ? data : []);
    } catch (error) {
      notify(error.message || "دریافت اعتراض‌ها انجام نشد.");
    } finally {
      setObjectionsLoading(false);
    }
  }

  async function reviewObjection(id, payload) {
    const updated = await reviewAttendanceObjection(id, payload);
    await refreshObjections();
    await loadFromServer({ silent: true });
    notify(
      payload.status === "approved"
        ? "اعتراض تایید و وضعیت حضور اصلاح شد."
        : "اعتراض رد شد.",
    );
    return updated;
  }

  async function submitObjection(payload) {
    const created = await createAttendanceObjection(payload);
    await refreshObjections();
    await refreshNotifications();
    return created;
  }

  async function refreshNotifications() {
    try {
      const [list, unread] = await Promise.all([
        fetchNotifications(),
        fetchUnreadNotificationCount(),
      ]);
      setNotifications(Array.isArray(list) ? list : []);
      setUnreadCount(Number(unread?.count) || 0);
    } catch (error) {
      console.warn("fetchNotifications failed", error);
    }
  }

  async function readNotification(id) {
    setNotifications((current) =>
      current.map((item) =>
        item.id === id ? { ...item, isRead: true } : item,
      ),
    );
    try {
      await markNotificationRead(id);
      setUnreadCount((current) => Math.max(0, current - 1));
    } catch (error) {
      await refreshNotifications();
    }
  }

  async function readAllNotifications() {
    setNotifications((current) =>
      current.map((item) => ({ ...item, isRead: true })),
    );
    setUnreadCount(0);
    try {
      await markAllNotificationsRead();
    } catch (error) {
      await refreshNotifications();
    }
  }

  async function importStudentsHandler(rows) {
    const result = await importStudents(rows);
    await loadFromServer({ silent: true });
    notify(
      `${result.created.toLocaleString("fa-IR")} دانشجو ایمپورت شد${
        result.errors?.length
          ? ` و ${result.errors.length.toLocaleString("fa-IR")} سطر خطا داشت`
          : ""
      }.`,
    );
    return result;
  }

  async function importCoursesHandler(rows) {
    const result = await importCourses(rows);
    await loadFromServer({ silent: true });
    notify(
      `${result.created.toLocaleString("fa-IR")} درس ایمپورت شد${
        result.errors?.length
          ? ` و ${result.errors.length.toLocaleString("fa-IR")} سطر خطا داشت`
          : ""
      }.`,
    );
    return result;
  }

  async function createGroupLeave(payload) {
    const result = await createGroupLeaveRequest(payload);
    await refreshLeaveRequests();
    if (result.affectedRecords) await loadFromServer({ silent: true });
    await refreshNotifications();
    notify(
      `${result.created.toLocaleString("fa-IR")} درخواست گروهی ثبت شد${
        result.affectedRecords
          ? ` و ${result.affectedRecords.toLocaleString("fa-IR")} رکورد به «موجه» تغییر یافت`
          : ""
      }.`,
    );
    return result;
  }

  async function markLiveAttendance(sessionId, studentId, status) {
    await upsertAttendance({
      sessionId,
      studentId,
      status,
      method: "manual",
      reason: "ثبت از پنل زندهٔ کلاس",
    });
    return true;
  }

  async function createTicket(payload) {
    const created = await createTicketApi(payload);
    await refreshTickets();
    notify("درخواست پشتیبانی شما ثبت شد؛ مدیر سامانه به‌زودی پاسخ می‌دهد.");
    return created;
  }

  async function respondTicket(id, payload) {
    const updated = await respondTicketApi(id, payload);
    await refreshTickets();
    notify("پاسخ به درخواست شما ثبت شد.");
    return updated;
  }

  async function closeTicket(id) {
    const updated = await closeTicketApi(id);
    await refreshTickets();
    notify("این درخواست بسته شد.");
    return updated;
  }

  function studentDatabaseId(frontendId) {
    return students.find((item) => String(item.id) === String(frontendId))
      ?.databaseId;
  }

  function persistAttendance({
    frontendStudentId,
    status,
    method,
    sessionKey = sessionId,
    reason = "",
    verification = null,
    snapshot = null,
  }) {
    const session = sessionHistory[sessionKey];
    const dbSessionId = session?.databaseId;
    const dbStudentId = studentDatabaseId(frontendStudentId);
    if (!dbSessionId || !dbStudentId) {
      notify("برای ثبت در دیتابیس ابتدا جلسه را از تقویم ایجاد کنید.");
      return Promise.resolve({ ok: false, reason: "no_session" });
    }
    const isFaceMethod = method === "face" || method === "class_camera";
    return upsertAttendance({
      sessionId: dbSessionId,
      studentId: dbStudentId,
      status: toEnStatus(status),
      method,
      reason,
      ...(verification ? { faceVerification: verification } : {}),
      ...(snapshot ? { snapshot } : {}),
    })
      .then(() => {
        // For face recognition, sync without full reload to avoid blocking the scan loop
        if (method === "face") {
          const updated = attendanceRef.current.map((record) =>
            record.sessionId === sessionKey &&
            String(record.id ?? record.studentId) === String(frontendStudentId)
              ? { ...record, status, method }
              : record,
          );
          attendanceRef.current = updated;
          setAttendance(updated);
        }
        return { ok: true };
      })
      .catch((error) => {
        // Snapshot marks are reported by the face screen after it awaits the
        // server decision, so avoid a duplicate toast here.
        if (!snapshot) {
          notify(error.message || "ذخیرهٔ حضور در دیتابیس انجام نشد.");
        }
        // Any biometric mark the server rejected (a forged/replayed claim, a
        // snapshot that did not match, or a teacher-confirmed pick that turned
        // out wrong) must not stay "حاضر" locally — revert to the status before
        // the mark. Manual marks keep the previous behaviour.
        if (isFaceMethod) {
          const record = attendanceRef.current.find(
            (item) =>
              item.sessionId === sessionKey &&
              String(item.id ?? item.studentId) === String(frontendStudentId),
          );
          if (record) {
            const previous =
              record.history?.[record.history.length - 1]?.from || "غایب";
            const reverted = attendanceRef.current.map((item) =>
              item === record
                ? {
                    ...item,
                    status: previous === "ثبت‌نشده" ? "غایب" : previous,
                    method: item.method,
                  }
                : item,
            );
            attendanceRef.current = reverted;
            setAttendance(reverted);
          }
        }
        return {
          ok: false,
          reason: error.reason || "server",
          message: error.message,
        };
      });
  }

  async function refreshBootstrapSilently() {
    try {
      await loadFromServer({ silent: true });
    } catch (error) {
      console.warn("Bootstrap refresh failed", error);
    }
  }

  useEffect(() => {
    if (!courses.length) return;
    if (!courses.some((course) => course.title === sessionCourse)) {
      setSessionCourse(courses[0].title);
    }
  }, [courses, sessionCourse]);

  async function migrateLocalData() {
    try {
      const result = await migrateBrowserSnapshot();
      notify(
        `${result.students.toLocaleString("fa-IR")} دانشجو، ${result.courses.toLocaleString("fa-IR")} کلاس، ${result.sessions.toLocaleString("fa-IR")} جلسه و ${result.attendance.toLocaleString("fa-IR")} رکورد حضور منتقل شد.`,
      );
    } catch (error) {
      notify(error.message || "انتقال داده به سرور انجام نشد.");
    }
  }
  function commitAttendance(update) {
    const next = update(attendanceRef.current);
    if (!writeStoredValue("smart-attendance:attendance", next)) {
      setStorageWarning(
        "ذخیرهٔ حضور در مرورگر انجام نشد؛ فضای ذخیره‌سازی را بررسی کنید و پیش از بستن صفحه پشتیبان بگیرید.",
      );
      return false;
    }
    attendanceRef.current = next;
    setAttendance(next);
    return true;
  }
  async function saveSettings() {
    const name = settings.name.trim();
    const lateAfterNumber = Number(settings.lateAfter);
    if (!name) {
      notify(
        "\u0646\u0627\u0645 \u0633\u0627\u0645\u0627\u0646\u0647 \u0631\u0627 \u0648\u0627\u0631\u062f \u06a9\u0646\u06cc\u062f.",
      );
      return;
    }
    if (
      !Number.isFinite(lateAfterNumber) ||
      lateAfterNumber < 0 ||
      lateAfterNumber > 120
    ) {
      notify(
        "\u062d\u062f \u0645\u062c\u0627\u0632 \u062a\u0623\u062e\u06cc\u0631 \u0628\u0627\u06cc\u062f \u0639\u062f\u062f\u06cc \u0628\u06cc\u0646 \u0635\u0641\u0631 \u062a\u0627 \u06f1\u06f2\u06f0 \u0628\u0627\u0634\u062f.",
      );
      return;
    }
    const normalized = {
      ...settings,
      name,
      lateAfter: String(Math.round(lateAfterNumber)),
    };
    const faceDistance = Number(normalized.faceDistance);
    const faceMargin = Number(normalized.faceMargin);
    const faceMinFrames = Number(normalized.faceMinFrames);
    if (!Number.isFinite(faceDistance) || faceDistance < 0.3 || faceDistance > 0.7) {
      notify("آستانهٔ فاصلهٔ چهره باید عددی بین ۰٫۳ تا ۰٫۷ باشد.");
      return;
    }
    if (!Number.isFinite(faceMargin) || faceMargin < 0 || faceMargin > 0.2) {
      notify("حاشیهٔ اطمینان چهره باید عددی بین ۰ تا ۰٫۲ باشد.");
      return;
    }
    if (
      !Number.isInteger(faceMinFrames) ||
      faceMinFrames < 1 ||
      faceMinFrames > 10
    ) {
      notify("حداقل تعداد فریم باید عددی صحیح بین ۱ تا ۱۰ باشد.");
      return;
    }
    const normalizedFace = {
      ...normalized,
      faceDistance,
      faceMargin,
      faceMinFrames,
    };
    try {
      await saveSettingsPayload({
        systemName: normalized.name,
        lateAfterMinutes: Math.round(lateAfterNumber),
        notificationsEnabled: normalized.notifications !== false,
        faceRecognitionEnabled: normalized.faceRecognition !== false,
        faceMatchDistance: faceDistance,
        faceMatchMargin: faceMargin,
        faceMinFrames,
        faceLivenessRequired: normalized.faceLiveness !== false,
      });
      writeStoredValue("smart-attendance:settings", normalizedFace);
      setSettings(normalizedFace);
      notify("تنظیمات در دیتابیس ذخیره شد.");
    } catch (error) {
      notify(error.message || "ذخیرهٔ تنظیمات انجام نشد.");
    }
  }
  async function exportBackup(options = {}) {
    try {
      const { includeVoiceProfiles = true, includeImages = true } = options;
      
      let voiceProfiles = [];
      let voiceDataUnavailable = false;
      if (includeVoiceProfiles) {
        try {
          voiceProfiles = await exportAudioProfiles();
        } catch {
          voiceDataUnavailable = true;
        }
      }
      const studentsForBackup = includeImages
        ? students
        : students.map((student) => {
            const { faceImage, ...rest } = student;
            return rest;
          });
      const backup = {
        product: "hozorban",
        schemaVersion: 1,
        createdAt: new Date().toISOString(),
        data: {
          students: studentsForBackup,
          courses,
          attendance,
          sessionHistory,
          settings,
          theme,
          voiceProfiles: includeVoiceProfiles ? voiceProfiles : [],
        },
      };
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(backup)], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `hozorban-backup-${getLocalDate()}.json`;
      link.click();
      URL.revokeObjectURL(url);
      notify(
        includeVoiceProfiles && voiceDataUnavailable
          ? "پشتیبان ساخته شد، اما ذخیره‌ساز صوت در دسترس نبود و نمونه‌های صوتی داخل فایل نیستند."
          : "نسخهٔ پشتیبان اطلاعات آماده شد.",
      );
    } catch {
      notify("ساخت نسخهٔ پشتیبان انجام نشد؛ فضای مرورگر را بررسی کنید.");
    }
  }
  async function restoreBackup(file) {
    if (!file) return;
    if (file.size > 30 * 1024 * 1024)
      return notify("حجم فایل پشتیبان بیش از ۳۰ مگابایت است.");
    try {
      const backup = JSON.parse(await file.text());
      const data = backup?.data;
      if (
        backup?.product !== "hozorban" ||
        backup?.schemaVersion !== 1 ||
        !data ||
        !Array.isArray(data.students) ||
        !Array.isArray(data.attendance) ||
        !data.sessionHistory ||
        typeof data.sessionHistory !== "object" ||
        Array.isArray(data.sessionHistory)
      )
        throw new Error("ساختار فایل پشتیبان معتبر نیست.");
      if (
        !data.students.every(
          (student) =>
            student && student.id != null && typeof student.name === "string",
        )
      )
        throw new Error("اطلاعات دانشجویان در فایل معتبر نیست.");
      if (
        !data.attendance.every(
          (record) =>
            record &&
            record.id != null &&
            typeof record.name === "string" &&
            typeof record.course === "string",
        )
      )
        throw new Error("رکوردهای حضور در فایل معتبر نیستند.");
      if (
        data.courses != null &&
        (!Array.isArray(data.courses) ||
          !data.courses.every(
            (course) =>
              course &&
              typeof course.id === "string" &&
              typeof course.title === "string",
          ))
      )
        throw new Error("اطلاعات درس‌ها و کلاس‌ها در فایل معتبر نیست.");
      if (
        !(await confirm({
          title: "بازیابی پشتیبان",
          message: "اطلاعات فعلی با اطلاعات داخل فایل پشتیبان جایگزین شود؟",
          confirmLabel: "جایگزین کن",
          tone: "danger",
          icon: "bi-arrow-counterclockwise",
        }))
      )
        return;
      if (Array.isArray(data.voiceProfiles))
        await restoreAudioProfiles(data.voiceProfiles);
      setStudents(data.students);
      const restoredCourses = Array.isArray(data.courses) ? data.courses : [];
      setCourses(
        restoredCourses.map((course) => {
          const studentIds = Array.isArray(course.studentIds)
            ? course.studentIds.filter((id) =>
                data.students.some(
                  (student) => String(student.id) === String(id),
                ),
              )
            : [];
          return { ...course, studentIds, count: studentIds.length };
        }),
      );
      setAttendance(data.attendance);
      setSessionHistory(data.sessionHistory);
      if (data.settings && typeof data.settings === "object")
        setSettings((current) => ({ ...current, ...data.settings }));
      if (data.theme === "dark" || data.theme === "light") setTheme(data.theme);
      setStorageWarning("");
      notify(
        "بازیابی انجام شد. برای بارگذاری نمونه‌های صوتی بازیابی‌شده، صفحه را تازه‌سازی کنید.",
      );
    } catch (error) {
      notify(error?.message || "فایل انتخاب‌شده قابل بازیابی نیست.");
    }
  }
  async function saveMyPhoto(file) {
    // Descriptor is computed once here and stored on the server with the photo;
    // the photo is rejected before upload when no usable single face is found.
    const reference = await buildFaceReference(file);
    const result = await uploadMyPhoto(file, reference);
    await loadFromServer({ silent: true });
    if (result?.url) setProfilePhoto(result.url);
    return result;
  }
  function saveProfile(nextProfile) {
    const name = nextProfile.name.trim();
    if (!name) {
      notify("نام نمایشی را وارد کنید.");
      return;
    }
    const photo = nextProfile.photo || "";
    const userId = authUser?.id || readSessionProfile().userId || "";
    const value = { name, photo, role: loginRole };
    try {
      sessionStorage.setItem("smart-attendance:profile", JSON.stringify(value));
      const persisted = writeStoredProfileView(userId, { name, photo });
      setLoginName(name);
      setProfilePhoto(photo);
      notify(
        persisted
          ? "پروفایل روی این دستگاه برای حساب شما ذخیره شد."
          : "پروفایل در این نشست ذخیره شد؛ ذخیره‌سازی دائمی مرورگر در دسترس نبود.",
      );
    } catch (error) {
      console.warn("Could not save session profile", error);
      notify("ذخیره پروفایل انجام نشد؛ تصویر کوچک‌تری انتخاب کنید.");
    }
  }
  async function submitMfaLogin(event) {
    event.preventDefault();
    if (!mfaChallenge) return;
    setMfaError("");
    setMfaPending(true);
    try {
      const result = await verifyMfaLogin(mfaChallenge.challenge, mfaCode.trim());
      const identifier = mfaChallenge.identifier;
      setMfaChallenge(null);
      setMfaCode("");
      if (result.user?.mustChangePassword) {
        setAuthUser(result.user);
        setForcedPasswordChange({
          user: result.user,
          currentPassword: loginPassword,
        });
        return;
      }
      await finishLogin(result, identifier);
    } catch (error) {
      setMfaError(error.message || "کد تأیید نادرست یا منقضی شده است.");
    } finally {
      setMfaPending(false);
    }
  }

  async function handleLogoutAllSessions() {
    if (logoutAllPending) return;
    setLogoutAllPending(true);
    try {
      const result = await logoutAllSessions();
      notify(
        result?.message ||
          "نشست‌های دیگر بسته شدند. اگر دستگاه دیگری وارد شده بود، باید دوباره وارد شود.",
      );
    } catch (error) {
      notify(error.message || "بستن نشست‌های دیگر انجام نشد.");
    } finally {
      setLogoutAllPending(false);
    }
  }

  async function changeFaculty(nextFacultyId) {
    if (!nextFacultyId || nextFacultyId === authUser?.faculty?.id) {
      setFacultySwitcherOpen(false);
      return;
    }
    setFacultySwitchPending(true);
    try {
      const result = await switchFaculty(nextFacultyId);
      setAuthUser(result.user);
      setFacultyId(nextFacultyId);
      setFacultySwitcherOpen(false);
      await loadFromServer({ silent: true });
      refreshNotifications().catch(() => {});
      notify(
        `دانشکده به «${result.user.faculty?.name || "دانشکدهٔ جدید"}» تغییر کرد.`,
      );
    } catch (error) {
      notify(error.message || "تغییر دانشکده انجام نشد.");
    } finally {
      setFacultySwitchPending(false);
    }
  }
  function go(id) {
    if (!allowedPages.has(id)) {
      notify("دسترسی به این بخش برای نقش کاربری شما فعال نیست.");
      return;
    }
    navigate("app", id);
    setMobileMenu(false);
    setQuery("");
  }

  async function addStudent(e) {
    e.preventDefault();

    const studentNumberValue = studentForm.id.trim();
    const fullName = studentForm.name.trim();

    if (!studentNumberValue || !fullName) {
      return notify("شماره دانشجویی و نام را وارد کنید.");
    }

    if (students.some((s) => s.id === studentNumberValue)) {
      return notify("این شماره دانشجویی قبلاً ثبت شده است.");
    }

    try {
      const created = await createStudent({
        studentNumber: studentNumberValue,
        fullName,
        major: studentForm.major || "",
        term: studentForm.term || "",
        phone: studentForm.phone || "",
        email: studentForm.email.trim(),
        status: "active",
      });

      await loadFromServer({ silent: true });
      setStudentForm({
        id: "",
        name: "",
        major: "مهندسی کامپیوتر",
        term: "۳",
        phone: "",
        email: "",
      });

      setModal(false);
      setCredentials({
        title: "دانشجو ثبت شد و حساب کاربری ساخته شد",
        rows: [
          {
            fullName: created.fullName || fullName,
            username: created.account?.username || studentNumberValue,
            temporaryPassword: created.account?.temporaryPassword || "",
            emailSent: created.account?.emailSent === true,
            note: "نام کاربری همان شماره دانشجویی است.",
          },
        ],
      });
    } catch (error) {
      console.error("Add student error:", error);
      notify(error.message || "ثبت دانشجو با مشکل مواجه شد.");
    }
  }

  async function provisionOneStudentAccount(student) {
    if (!student?.databaseId) {
      return notify("شناسه دانشجو در دیتابیس پیدا نشد.");
    }
    try {
      const result = await provisionStudentAccount(student.databaseId);
      setCredentials({
        title: "حساب کاربری ساخته شد",
        rows: [
          {
            fullName: result.account.fullName,
            username: result.account.username,
            temporaryPassword: result.account.temporaryPassword || "",
            emailSent: result.account.emailSent === true,
            note: "نام کاربری همان شماره دانشجویی است.",
          },
        ],
      });
      await loadFromServer({ silent: true });
    } catch (error) {
      notify(error.message || "ساخت حساب کاربری انجام نشد.");
    }
  }

  async function provisionAllStudentAccounts() {
    try {
      const result = await provisionMissingStudentAccounts();
      if (!result?.created) {
        return notify("همهٔ دانشجویان این فهرست حساب کاربری دارند.");
      }
      setCredentials({
        title: `حساب کاربری برای ${result.created.toLocaleString("fa-IR")} دانشجو ساخته شد`,
        rows: result.accounts.map((account) => ({
          fullName: account.fullName,
          username: account.username,
          temporaryPassword: account.temporaryPassword || "",
          emailSent: account.emailSent === true,
        })),
      });
      await loadFromServer({ silent: true });
    } catch (error) {
      notify(error.message || "ساخت دسته‌ای حساب‌ها انجام نشد.");
    }
  }

  async function resetStudentLogin(student) {
    if (!student?.databaseId) {
      return notify("شناسه دانشجو در دیتابیس پیدا نشد.");
    }
    try {
      const result = await resetStudentPassword(student.databaseId);
      setCredentials({
        title: "رمز موقت جدید ساخته شد",
        rows: [
          {
            fullName: result.student.fullName,
            username: result.student.username,
            temporaryPassword: result.temporaryPassword || "",
            emailSent: result.emailSent === true,
            note: "رمز قبلی دیگر کار نمی‌کند و دانشجو باید در اولین ورود رمز را تغییر دهد.",
          },
        ],
      });
    } catch (error) {
      notify(error.message || "بازنشانی رمز انجام نشد.");
    }
  }

  async function addCourse(course) {
    const normalizedId = String(course.id || "")
      .trim()
      .toLocaleUpperCase("en-US");
    const normalizedTitle = String(course.title || "")
      .trim()
      .toLocaleLowerCase("fa-IR");
    const targetTermId = course.termId || null;
    // A course code/title only has to be unique inside its term, so the same
    // subject may be offered again in a later term.
    if (
      courses.some(
        (item) =>
          (item.termId || null) === targetTermId &&
          (item.id.toLocaleUpperCase("en-US") === normalizedId ||
            item.title.trim().toLocaleLowerCase("fa-IR") === normalizedTitle),
      )
    ) {
      notify("کد یا نام این درس در همین ترم قبلاً ثبت شده است.");
      return false;
    }
    const memberDatabaseIds = [
      ...new Set(
        (course.studentIds || [])
          .map((id) => studentDatabaseId(id))
          .filter(Boolean),
      ),
    ];
    if (!memberDatabaseIds.length) {
      notify("برای کلاس حداقل یک دانشجوی فعال انتخاب کنید.");
      return false;
    }
    try {
      await createCourse({
        code: normalizedId,
        title: String(course.title || "").trim(),
        teacherName: String(course.teacher || "").trim(),
        teacherId: course.teacherId || null,
        room: course.room || "",
        weekday: course.day || "",
        startTime: course.startTime || null,
        endTime: course.endTime || null,
        termId: course.termId || null,
        credits: Number(course.credits) || 3,
        passingScore:
          course.passingScore === "" || course.passingScore === undefined
            ? 10
            : Number(course.passingScore),
        studentIds: memberDatabaseIds,
      });
      await loadFromServer({ silent: true });
      notify("درس و کلاس در دیتابیس ثبت شد و در تقویم جلسه‌ها در دسترس است.");
      return true;
    } catch (error) {
      notify(error.message || "ثبت درس انجام نشد.");
      return false;
    }
  }
  function setAttendanceStatus(id, status, course, sessionId, reason = "") {
    const now = new Date();
    const targetSessionId = sessionId || course + "::" + getLocalDate();
    const session = sessionHistory[targetSessionId];
    const student = students.find((item) => String(item.id) === String(id));
    const note = String(reason || "").trim();
    const time =
      status === "غایب" || status === "غیبت موجه"
        ? "—"
        : new Intl.DateTimeFormat("fa-IR", {
            hour: "2-digit",
            minute: "2-digit",
          }).format(now);
    const committed = commitAttendance((previous) => {
      const index = previous.findIndex(
        (record) =>
          String(record.id ?? record.studentId) === String(id) &&
          record.course === course &&
          (sessionId ? record.sessionId === sessionId : !record.sessionId),
      );
      const existing = index >= 0 ? previous[index] : null;
      if (!existing && !student) return previous;
      const record = {
        ...(existing || {}),
        id: student?.id ?? existing?.id ?? id,
        name: student?.name || existing?.name || "",
        course,
        sessionId: targetSessionId,
        sessionDate:
          session?.date || targetSessionId.split("::").at(-1) || getLocalDate(),
        teacher:
          session?.teacher ||
          existing?.teacher ||
          courses.find((item) => item.title === course)?.teacher ||
          loginName,
        status,
        time,
        method: "manual",
        history: [
          ...(existing?.history || []),
          {
            from: existing?.status || "ثبت‌نشده",
            to: status,
            changedAt: now.toISOString(),
            changedBy: loginName,
            reason: note,
            method: "manual",
          },
        ],
        updatedAt: now.toISOString(),
      };
      return index >= 0
        ? previous.map((item, itemIndex) =>
            itemIndex === index ? record : item,
          )
        : [record, ...previous];
    });
    if (!committed) return;
    setSessionHistory((current) => ({
      ...current,
      [targetSessionId]: {
        ...current[targetSessionId],
        id: targetSessionId,
        course,
        date:
          current[targetSessionId]?.date ||
          targetSessionId.split("::").at(-1) ||
          getLocalDate(),
        audit: [
          ...(current[targetSessionId]?.audit || []),
          {
            studentId: id,
            status,
            changedAt: now.toISOString(),
            changedBy: loginName,
            reason: note,
            method: "manual",
          },
        ],
      },
    }));
    persistAttendance({
      frontendStudentId: id,
      status,
      method: "manual",
      sessionKey: targetSessionId,
      reason: note,
    });
  }
  async function refreshCameras({
    requestPermission = false,
    preferBuiltIn = false,
  } = {}) {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    if (requestPermission) {
      const permissionStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
      permissionStream.getTracks().forEach((track) => track.stop());
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    const list = devices.filter(
      (device) => device.kind === "videoinput" && device.deviceId,
    );
    setCameras(list);
    setSelectedCameraId((current) => {
      if (
        !preferBuiltIn &&
        current &&
        list.some((device) => device.deviceId === current)
      )
        return current;
      // First video input, in the order the browser exposes it. This is what
      // phones and laptops use as their default camera.
      return list[0]?.deviceId || "";
    });
    return list;
  }
  useEffect(() => {
    refreshCameras().catch(() => {});
    const handleDeviceChange = () => refreshCameras().catch(() => {});
    navigator.mediaDevices?.addEventListener?.(
      "devicechange",
      handleDeviceChange,
    );
    return () =>
      navigator.mediaDevices?.removeEventListener?.(
        "devicechange",
        handleDeviceChange,
      );
  }, []);
  async function startCamera(
    deviceId = selectedCameraId,
    forceFirstCamera = false,
  ) {
    if (typeof deviceId !== "string") deviceId = selectedCameraId;
    const friendlyCameraError = (error) => {
      const name = error?.name || "";
      if (
        name === "NotAllowedError" ||
        name === "PermissionDeniedError" ||
        name === "SecurityError"
      ) {
        return "مرورگر اجازهٔ دوربین را نمی‌دهد. کنار نوار آدرس روی قفل/تنظیمات سایت بزنید و Camera را روی Allow بگذارید؛ سپس در Windows Settings > Privacy & security > Camera، گزینه‌های Camera access و Let desktop apps access your camera را روشن کنید و صفحه را Refresh کنید.";
      }
      if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        return "وب‌کم پیدا نشد. مطمئن شوید دوربین داخلی لپ‌تاپ در Device Manager فعال است و کلید فیزیکی/کلید Fn دوربین خاموش نیست.";
      }
      if (name === "NotReadableError" || name === "TrackStartError") {
        return "وب‌کم در برنامهٔ دیگری در حال استفاده است. برنامه‌هایی مثل Camera، Zoom، Teams، OBS، DroidCam یا Camo را ببندید و دوباره امتحان کنید.";
      }
      if (
        name === "OverconstrainedError" ||
        name === "ConstraintNotSatisfiedError"
      ) {
        return "دوربین اول دستگاه شناسایی شد، اما مرورگر نتوانست آن را باز کند. صفحه را Refresh کنید و دوباره تلاش کنید.";
      }
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        return "دوربین فقط در آدرس امن کار می‌کند. پروژه را با npm run dev اجرا کنید و آدرس http://localhost:5173 را باز کنید؛ از IP شبکه یا فایل مستقیم App.jsx استفاده نکنید.";
      }
      return `خطای دوربین: ${error?.message || name || "نامشخص"}. مجوز مرورگر و تنظیمات دوربین ویندوز را بررسی کنید.`;
    };

    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraState("error");
      return notify(
        "دوربین در این آدرس قابل دسترسی نیست. ترمینال را در پوشهٔ پروژه باز کنید، npm run dev بزنید و آدرس localhost که Vite نمایش می‌دهد (معمولاً http://localhost:5173) را باز کنید.",
      );
    }

    setCameraState("connecting");
    try {
      if (forceFirstCamera) {
        // Face-recognition page: always prefer the device's main/built-in
        // camera (the laptop webcam) and bind it with as few opens as possible.
        // `facingMode: user` picks the selfie camera on phones; on laptops it
        // resolves to the built-in webcam on most drivers.
        const mainCameraPattern =
          /integrated|built.?in|internal|laptop|front|user.?facing|hd webcam/i;
        const openMain = (video) =>
          navigator.mediaDevices.getUserMedia({
            video: {
              ...video,
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });

        let stream = await openMain({ facingMode: { ideal: "user" } });
        let track = stream.getVideoTracks()[0];
        let activeId = track?.getSettings?.().deviceId || "";

        // Labels (and sometimes ids) only become readable after permission.
        let availableCameras = [];
        try {
          availableCameras = await refreshCameras();
        } catch {
          // enumeration failed; the stream we already have still works.
        }
        const mainCamera = availableCameras.find((camera) =>
          mainCameraPattern.test(camera.label || ""),
        );

        if (mainCamera?.deviceId && mainCamera.deviceId !== activeId) {
          // The browser opened an external/secondary camera first. Stop it and
          // switch to the built-in one explicitly.
          stream.getTracks().forEach((streamTrack) => streamTrack.stop());
          stream = await openMain({
            deviceId: { exact: mainCamera.deviceId },
          });
          track = stream.getVideoTracks()[0];
          activeId = track?.getSettings?.().deviceId || mainCamera.deviceId;
        }

        streamRef.current?.getTracks().forEach((streamTrack) =>
          streamTrack.stop(),
        );
        streamRef.current = stream;
        if (activeId) {
          setSelectedCameraId(activeId);
          writeStoredValue("smart-attendance:camera-device", activeId);
        }
        setCameraState("live");
        setCameraRevision((revision) => revision + 1);
        notify(
          `دوربین متصل شد: ${
            mainCamera?.label || track?.label || "دوربین اصلی"
          }`,
        );
        // Labels become available after the permission grant.
        refreshCameras().catch(() => {});
        return;
      }

      // Classroom mode keeps the camera picker: ask permission once so the
      // labels are readable, then open the chosen device explicitly.
      const permissionStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
      permissionStream.getTracks().forEach((track) => track.stop());

      const hadSavedChoice = Boolean(
        readStoredValue("smart-attendance:camera-device", ""),
      );
      const availableCameras = await refreshCameras({
        preferBuiltIn: !hadSavedChoice && !deviceId,
      });

      if (availableCameras.length === 0) {
        throw new DOMException(
          "هیچ دوربینی توسط مرورگر شناسایی نشد.",
          "NotFoundError",
        );
      }

      const chosenCamera =
        (hadSavedChoice &&
          availableCameras.find((camera) => camera.deviceId === deviceId)) ||
        availableCameras[0];
      setSelectedCameraId(chosenCamera.deviceId);
      writeStoredValue(
        "smart-attendance:camera-device",
        chosenCamera.deviceId,
      );

      streamRef.current?.getTracks().forEach((track) => track.stop());

      // قید exact مانع از انتخاب خودکار دوربین دیگری می‌شود.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: { exact: chosenCamera.deviceId },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      setCameraState("live");
      setCameraRevision((revision) => revision + 1);
      notify(`دوربین متصل شد: ${chosenCamera.label || "دوربین انتخاب‌شده"}`);
    } catch (error) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setCameraState("error");
      notify(friendlyCameraError(error));
    }
  }
  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraState("idle");
  }
  function selectCamera(deviceId) {
    setSelectedCameraId(deviceId);
    writeStoredValue("smart-attendance:camera-device", deviceId);
    if (cameraState === "live") startCamera(deviceId);
  }
  async function saveStudentPhoto(studentId, files) {
    const selectedFiles = Array.from(files || []).slice(0, 5);
    if (!selectedFiles.length) return;
    const dbId = studentDatabaseId(studentId);
    if (!dbId) return notify("شناسهٔ دیتابیسی دانشجو پیدا نشد.");
    let saved = 0;
    try {
      for (const file of selectedFiles) {
        if (!file.type.startsWith("image/")) {
          notify("فایل تصویری معتبری انتخاب نشد.");
          continue;
        }
        // Only usable, single-face photos are uploaded; the descriptor is
        // stored next to the photo so it never has to be recomputed.
        const reference = await buildFaceReference(file);
        await uploadStudentPhoto(dbId, file, reference, "append");
        saved += 1;
      }
      await loadFromServer({ silent: true });
      if (saved) {
        notify(
          saved > 1
            ? `${saved.toLocaleString("fa-IR")} عکس مرجع چهره ذخیره شد.`
            : "عکس پروفایل دانشجو ذخیره شد؛ همین عکس مرجع تشخیص چهره هم هست.",
        );
      }
    } catch (error) {
      if (saved) await refreshBootstrapSilently();
      notify(error.message || "ذخیره عکس انجام نشد. لطفاً تصاویر دیگری انتخاب کنید.");
    }
  }
  function markFaceAttendance(
    studentId,
    status,
    { silent = false, method = "manual", verification = null, snapshot = null } = {},
  ) {
    const student = students.find(
      (item) => String(item.id) === String(studentId),
    );
    if (!student) return { saved: false, reason: "unknown_student" };
    const session = sessionHistory[sessionId];
    if (
      session?.studentIds?.length &&
      !session.studentIds.some((id) => String(id) === String(studentId))
    ) {
      notify(`${student.name} در فهرست این جلسه نیست.`);
      return { saved: false, reason: "not_in_roster" };
    }

    const course = courses.find((item) => item.title === sessionCourse);
    const windowInfo = resolveSessionWindow({
      session,
      course,
      date: sessionDate,
      now: new Date(),
    });
    const isManual = !["face", "voice", "class_camera"].includes(method);

    // Without a real class_sessions row the record cannot be written to the
    // database; previously the UI marked it locally and only showed an error.
    if (!session?.databaseId) {
      return {
        saved: false,
        reason: "no_session",
        windowInfo,
        studentName: student.name,
      };
    }

    if (!isManual && !windowInfo.canRecord) {
      const reason =
        windowInfo.state === "not_started"
          ? "before_start"
          : windowInfo.state === "ended"
            ? "after_end"
            : windowInfo.state === "cancelled"
              ? "session_cancelled"
              : windowInfo.state === "finalized"
                ? "session_finalized"
                : "no_session";
      return { saved: false, reason, windowInfo, studentName: student.name };
    }

    const now = new Date();
    const start = windowInfo.start || now;
    const grace = Number(
      windowInfo.graceMinutes ?? session?.graceMinutes ?? settings.lateAfter ?? 10,
    );
    const finalStatus =
      status === PRESENT_STATUS &&
      now > new Date(start.getTime() + grace * 60_000)
        ? "تأخیر"
        : status;
    const time = new Intl.DateTimeFormat("fa-IR", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(now);
    const committed = commitAttendance((current) => {
      const index = current.findIndex(
        (item) =>
          item.sessionId === sessionId &&
          String(item.id ?? item.studentId) === String(studentId),
      );
      const previousRecord = index >= 0 ? current[index] : null;
      const history = [
        ...(previousRecord?.history || []),
        {
          from: previousRecord?.status || "ثبت‌نشده",
          to: finalStatus,
          changedAt: now.toISOString(),
          changedBy: loginName,
          reason: "ثبت خودکار حضور",
        },
      ];
      const record = {
        id: student.id,
        name: student.name,
        course: sessionCourse,
        sessionId,
        sessionDate,
        time,
        teacher:
          session?.teacher ||
          courses.find((item) => item.title === sessionCourse)?.teacher ||
          loginName,
        status: finalStatus,
        method,
        history,
      };
      return index >= 0
        ? current.map((item, itemIndex) =>
            itemIndex === index ? { ...item, ...record } : item,
          )
        : [record, ...current];
    });
    if (!committed) {
      notify(
        "ثبت حضور در ذخیره‌ساز مرورگر انجام نشد؛ فضای ذخیره‌سازی را بررسی کنید.",
      );
      return { saved: false, reason: "storage" };
    }
    setSessionHistory((current) => ({
      ...current,
      [sessionId]: {
        ...current[sessionId],
        id: sessionId,
        course: sessionCourse,
        date: sessionDate,
        teacher:
          current[sessionId]?.teacher ||
          courses.find((item) => item.title === sessionCourse)?.teacher ||
          loginName,
        studentIds: current[sessionId]?.studentIds?.length
          ? current[sessionId].studentIds
          : students
              .filter((item) => item.status !== "غیرفعال")
              .map((item) => item.id),
        updatedAt: new Date().toISOString(),
        started: true,
        audit: [
          ...(current[sessionId]?.audit || []),
          {
            studentId: student.id,
            status: finalStatus,
            changedAt: now.toISOString(),
            changedBy: loginName,
            reason:
              method === "voice"
                ? "ثبت با تشخیص صدا"
                : method === "fingerprint"
                  ? "ثبت با اثر انگشت"
                  : method === "face" || method === "class_camera"
                    ? "ثبت با تشخیص چهره"
                    : "ثبت خودکار حضور",
            method,
          },
        ],
      },
    }));
    // When a server-verified snapshot is attached, the success toast is shown by
    // the face screen only after the API confirms it (see FaceAttendance).
    if (!silent && !snapshot) notify(`${student.name}: ${finalStatus} ثبت شد.`);
    const persistence = persistAttendance({
      frontendStudentId: student.id,
      status: finalStatus,
      method,
      sessionKey: sessionId,
      verification,
      snapshot,
      reason:
        method === "voice"
          ? "ثبت با تشخیص صدا"
          : method === "fingerprint"
            ? "ثبت با اثر انگشت"
            : method === "face" || method === "class_camera"
              ? "ثبت با تشخیص چهره"
              : "ثبت دستی",
    });
    return {
      saved: true,
      status: finalStatus,
      studentName: student.name,
      time,
      persistence,
    };
  }

  async function createTodaySessionForCourse() {
    if (sessionCreating) return false;
    const course = courses.find((item) => item.title === sessionCourse);
    if (!course) {
      notify("درس انتخاب‌شده پیدا نشد.");
      return false;
    }
    if (!course.databaseId) {
      notify("این درس در دیتابیس ثبت نشده است.");
      return false;
    }
    const today = getLocalDate();
    if (sessionHistory[`${course.title}::${today}`]?.databaseId) {
      notify("جلسهٔ امروز این درس قبلاً ایجاد شده است.");
      return true;
    }
    const startTime = course.startTime || "";
    const endTime = course.endTime || "";
    if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
      notify("ساعت شروع و پایان این درس در تنظیمات درس کامل نیست.");
      return false;
    }
    const memberDatabaseIds = [
      ...new Set(
        (course.studentIds || [])
          .map((id) => studentDatabaseId(id))
          .filter(Boolean),
      ),
    ];
    if (!memberDatabaseIds.length) {
      notify("فهرست دانشجویان این درس خالی است؛ ابتدا دانشجو اضافه کنید.");
      return false;
    }
    const confirmed = await confirm({
      title: "ایجاد جلسهٔ امروز",
      message: `جلسهٔ امروز درس «${course.title}» از ساعت ${startTime} تا ${endTime} ایجاد شود؟`,
      confirmLabel: "ایجاد جلسه",
      icon: "bi-calendar-plus",
    });
    if (!confirmed) return false;
    setSessionCreating(true);
    try {
      await createSession({
        courseId: course.databaseId,
        date: today,
        teacherName: course.teacher || loginName || "استاد",
        startTime,
        endTime,
        graceMinutes: Number(settings.lateAfter ?? 10),
        openBeforeMinutes: 15,
        closeAfterMinutes: 30,
        studentIds: memberDatabaseIds,
      });
      await loadFromServer({ silent: true });
      notify(`جلسهٔ امروز «${course.title}» ایجاد شد و ثبت حضور فعال است.`);
      return true;
    } catch (error) {
      notify(error.message || "ایجاد جلسهٔ امروز انجام نشد.");
      return false;
    } finally {
      setSessionCreating(false);
    }
  }

  function studentsForActiveSession() {
    const course = courses.find((item) => item.title === sessionCourse);
    const sessionRoster = sessionHistory[sessionId]?.studentIds;
    const roster =
      Array.isArray(sessionRoster) && sessionRoster.length
        ? sessionRoster
        : course?.studentIds;
    return students.filter(
      (student) =>
        !Array.isArray(roster) ||
        roster.length === 0 ||
        roster.includes(student.id),
    );
  }
  async function checkFingerprintEnrollment(studentId) {
    const databaseId = studentDatabaseId(studentId) || String(studentId);
    const payload = await fetchFingerprintCredentials(databaseId);
    const credentials = payload?.credentials || [];
    const credential =
      credentials.find(
        (item) => String(item.studentId) === String(databaseId),
      ) || null;
    return { enrolled: Boolean(credential), credential };
  }
  async function startFingerprintRegistration(studentId) {
    const databaseId = studentDatabaseId(studentId);
    if (!databaseId) {
      throw new Error("شناسهٔ دیتابیس این دانشجو یافت نشد؛ صفحه را دوباره بارگذاری کنید.");
    }
    return startFingerprintRegistrationApi(String(databaseId));
  }
  async function finishFingerprintRegistration(studentId, response) {
    const databaseId = studentDatabaseId(studentId);
    if (!databaseId) {
      throw new Error("شناسهٔ دیتابیس این دانشجو یافت نشد؛ صفحه را دوباره بارگذاری کنید.");
    }
    const payload = await finishFingerprintRegistrationApi(
      String(databaseId),
      response,
    );
    await refreshFingerprintEnrollments();
    return payload;
  }
  async function startFingerprintAuthentication(sessionId) {
    const payload = await startFingerprintAuthenticationApi(sessionId);
    return payload;
  }
  async function finishFingerprintAuthentication(sessionId, response) {
    const payload = await finishFingerprintAuthenticationApi(sessionId, response);
    const databaseId = payload?.student?.id;
    const linkedStudent = databaseId
      ? students.find(
          (item) => String(item.databaseId) === String(databaseId),
        )
      : null;
    return { ...payload, frontendStudentId: linkedStudent?.id || null };
  }
  async function revokeFingerprintCredential(credentialId) {
    const payload = await revokeFingerprintCredentialApi(String(credentialId));
    await refreshFingerprintEnrollments();
    return payload;
  }
  async function checkMyFingerprint() {
    const payload = await fetchMyFingerprintCredentials();
    const credentials = payload?.credentials || [];
    const currentUserId = getApiUser()?.id || "";
    const credential =
      credentials.find(
        (item) => item.userId && String(item.userId) === String(currentUserId),
      ) || credentials[0] || null;
    return { enrolled: Boolean(credential), credential };
  }
  async function startMyFingerprintRegistration() {
    const payload = await startMyFingerprintRegistrationApi();
    return payload;
  }
  async function finishMyFingerprintRegistration(response) {
    const payload = await finishMyFingerprintRegistrationApi(response);
    await refreshFingerprintEnrollments();
    return payload;
  }
  async function refreshFingerprintEnrollments() {
    try {
      const payload = await fetchFingerprintCredentials();
      setFingerprintCredentials(payload?.credentials || []);
    } catch {
      /* خطا در لیست اثر انگشت نباید پنل را بکشد */
    }
  }
  function openSession(event) {
    if (!event?.id) return;
    setSessionCourse(event.course);
    setSessionDate(event.date);
    const now = new Date().toISOString();
    const session = {
      ...event,
      started: true,
      startedAt: event.startedAt || now,
      updatedAt: now,
      teacher:
        event.teacher ||
        courses.find((item) => item.title === event.course)?.teacher ||
        loginName,
    };
    setSessionHistory((current) => ({ ...current, [event.id]: session }));
    const roster = event.studentIds?.length
      ? event.studentIds
      : students
          .filter((student) => student.status !== "غیرفعال")
          .map((student) => student.id);
    const pendingIds = [];
    const committed = commitAttendance((current) => {
      const records = [...current];
      roster.forEach((studentId) => {
        const student = students.find((item) => item.id === studentId);
        if (!student) return;
        const index = records.findIndex(
          (record) =>
            record.sessionId === event.id && record.id === studentId,
        );
        const existing = index >= 0 ? records[index] : null;
        // فقط رکوردهای ثبت‌نشده یا هنوز همگام‌نشده به «غایب» تبدیل می‌شوند؛
        // حضور/تأخیر ثبت‌شده دست‌نخورده می‌ماند.
        const needsAbsent =
          !existing ||
          !existing.databaseId ||
          existing.status === "ثبت‌نشده";
        if (!needsAbsent) return;
        pendingIds.push(studentId);
        // پیش‌فرض همه «غایب» است؛ فقط تشخیص چهره یا ثبت دستی آن را تغییر می‌دهد.
        const record = {
          ...(existing || {}),
          id: student.id,
          name: student.name,
          course: event.course,
          sessionId: event.id,
          sessionDate: event.date,
          time: existing?.time || "—",
          status: ABSENT_STATUS,
          method: "system",
          teacher: session.teacher,
          history: [
            ...(existing?.history || []),
            {
              from: existing?.status || "—",
              to: ABSENT_STATUS,
              changedAt: now,
              changedBy: loginName,
              reason: "پیش‌فرض ابتدای جلسه",
              method: "system",
            },
          ],
        };
        if (index >= 0) records[index] = record;
        else records.unshift(record);
      });
      return records;
    });
    if (!committed) {
      notify(
        "فهرست حضور جلسه ذخیره نشد؛ فضای ذخیره‌سازی مرورگر را بررسی کنید.",
      );
      return;
    }
    if (session.databaseId && event.studentIds?.length) {
      absentsSeededRef.current.add(event.id);
      seedSessionAbsents(session.databaseId, pendingIds);
    }
    go("face");
  }

  /**
   * وضعیت پیش‌فرض «غایب» را برای اعضای جلسه در دیتابیس می‌نشاند تا بعد از هر
   * بارگذاری از سرور هم همین وضعیت پایدار بماند (رکورد فقط با تشخیص چهره یا
   * ثبت دستی تغییر می‌کند).
   */
  function seedSessionAbsents(dbSessionId, frontendIds) {
    const dbIds = [
      ...new Set(
        [...new Set(frontendIds)]
          .map((frontendId) => studentDatabaseId(frontendId))
          .filter(Boolean),
      ),
    ];
    if (!dbIds.length) return;
    // اجرای پلکانی (۸ درخواست هم‌زمان) تا سرور و شبکه تحت فشار قرار نگیرد.
    const CHUNK = 8;
    const run = async () => {
      for (let index = 0; index < dbIds.length; index += CHUNK) {
        await Promise.all(
          dbIds.slice(index, index + CHUNK).map((dbStudentId) =>
            upsertAttendance({
              sessionId: dbSessionId,
              studentId: dbStudentId,
              status: "absent",
              method: "system",
              reason: "پیش‌فرض ابتدای جلسه",
            }).catch((error) => {
              console.warn("Could not seed absent record", error);
              return null;
            }),
          ),
        );
      }
      await loadFromServer({ silent: true });
    };
    run().catch((error) => console.warn("Seed absent failed", error));
  }

  /** هر جلسه فقط یک‌بار وضعیت پیش‌فرض «غایب» را برای اعضایش در دیتابیس می‌نشاند. */
  function ensureSessionAbsents(sessionKey) {
    if (absentsSeededRef.current.has(sessionKey)) return;
    const session = sessionHistory[sessionKey];
    if (!session?.databaseId || !session.studentIds?.length) return;
    absentsSeededRef.current.add(sessionKey);
    const pending = session.studentIds.filter((frontendId) => {
      const record = attendanceRef.current.find(
        (item) =>
          item.sessionId === sessionKey &&
          String(item.id) === String(frontendId),
      );
      return !record || !record.databaseId || record.status === "ثبت‌نشده";
    });
    if (pending.length)
      seedSessionAbsents(session.databaseId, pending);
  }

  // با ورود به بخش تشخیص چهره/دوربین کلاس، همهٔ اعضا ابتدا غایب‌اند و فقط
  // تشخیص چهره (با پلک) یا ثبت دستی می‌تواند وضعیت را تغییر دهد.
  useEffect(() => {
    if (active === "face" || active === "class-camera")
      ensureSessionAbsents(sessionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, sessionId]);
  useEffect(() => {
    if (active !== "fingerprint") return undefined;
    let cancelled = false;
    refreshFingerprintEnrollments().catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  async function finalizeSession(id) {
    const session = sessionHistory[id];
    if (!session) return;
    const now = new Date().toISOString();
    const committed = commitAttendance((current) =>
      current.map((record) =>
        record.sessionId === id && record.status === "ثبت‌نشده"
          ? {
              ...record,
              status: "غایب",
              method: "system",
              history: [
                ...(record.history || []),
                {
                  from: "ثبت‌نشده",
                  to: "غایب",
                  changedAt: now,
                  changedBy: loginName,
                  reason: "پایان جلسه",
                  method: "system",
                },
              ],
            }
          : record,
      ),
    );
    if (!committed) {
      notify("پایان جلسه انجام نشد چون ذخیرهٔ حضور ممکن نبود.");
      return;
    }
    setSessionHistory((current) => ({
      ...current,
      [id]: {
        ...current[id],
        finalized: true,
        finalizedAt: now,
        updatedAt: now,
      },
    }));
    if (session.databaseId) {
      try {
        const result = await finalizeSessionApi(session.databaseId);
        await loadFromServer({ silent: true });
        notify(
          `جلسه پایان یافت؛ ${Number(result?.absent || 0).toLocaleString("fa-IR")} نفر غایب ثبت شد.`,
        );
        return;
      } catch (error) {
        notify(error.message || "پایان جلسه در دیتابیس ثبت نشد.");
        return;
      }
    }
    notify("جلسه پایان یافت و وضعیت‌های ثبت‌نشده غیبت خوردند.");
  }
  function exportCsv(records = attendance) {
    const rows = [
      [
        "شماره دانشجویی",
        "نام دانشجو",
        "درس",
        "تاریخ جلسه",
        "استاد",
        "ساعت",
        "وضعیت",
        "تاریخچه تغییر",
      ],
      ...records.map((record) => [
        record.id,
        record.name,
        record.course,
        record.sessionDate || sessionHistory[record.sessionId]?.date || "",
        record.teacher || sessionHistory[record.sessionId]?.teacher || "",
        record.time,
        record.status,
        (record.history || [])
          .map(
            (entry) =>
              `${entry.from} ← ${entry.to} (${entry.changedBy}${entry.reason ? `: ${entry.reason}` : ""})`,
          )
          .join(" | "),
      ]),
    ];
    const csv =
      "\ufeff" +
      rows
        .map((r) =>
          r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","),
        )
        .join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8;" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "attendance-report.csv";
    a.click();
    URL.revokeObjectURL(url);
    notify("فایل گزارش آماده شد.");
  }

  async function finishLogin(result, email, { announce = true } = {}) {
    let user = result.user;
    // A staff account always carries its permission list. If an endpoint ever
    // returns a reduced payload, reload the canonical session once instead of
    // granting the full admin menu by accident.
    if (
      user?.role === "admin" &&
      !user.impersonated &&
      !Array.isArray(user.permissions)
    ) {
      try {
        const me = await fetchMe();
        if (me?.user) {
          user = { ...user, ...me.user };
          setApiUser(user);
        }
      } catch {
        /* keep the login result; the API still enforces the real role */
      }
    }
    setAuthUser(user);
    try {
      await loadFromServer({ silent: true });
      if (announce)
        notify("اتصال به PostgreSQL برقرار شد و اطلاعات از دیتابیس بارگذاری شد.");
    } catch (apiError) {
      console.error("Bootstrap error:", apiError);
      if (announce)
        notify("ورود موفق بود، اما دریافت اطلاعات دیتابیس با مشکل مواجه شد.");
    }
    const signedInStudentId = user.studentId || "";
    const savedView = readStoredProfileView(user.id);
    const displayName = savedView.name || user.name;
    const displayPhoto =
      (user.role === "student" ? "" : savedView.photo) || user.avatarUrl || "";
    setLoginName(displayName);
    setLoginRole(user.role);
    setStudentNumber(signedInStudentId);
    setProfilePhoto(displayPhoto);
    sessionStorage.setItem(
      "smart-attendance:profile",
      JSON.stringify({
        name: displayName,
        photo: displayPhoto,
        role: user.role,
        accessRole: user.staffRole || user.role,
        userId: user.id,
        email: String(email || "").toLowerCase(),
        studentId: signedInStudentId,
      }),
    );
    setLoginPassword("");
    setLogin(false);
    // Push (not replace) the panel URL: keeping the login entry in history is
    // what lets the browser Back button return to the login screen later.
    // Deep links (#/app/<page>) restored from a stored token are left alone.
    const currentArea = parseRoute().area;
    if (["login", "home", "unknown"].includes(currentArea)) {
      navigate(
        user.role === "student" ? "portal" : "app",
        user.role === "student" ? undefined : active,
      );
    }
    if (adminHas("tickets.view")) refreshTickets().catch(() => {});
    refreshNotifications().catch(() => {});
    if (adminHas("leave.view")) refreshLeaveRequests().catch(() => {});
    if (adminHas("objections.view")) refreshObjections().catch(() => {});
  }

  // Entering a faculty from the platform panel swaps the API token for a short
  // lived, faculty-scoped impersonation token. The platform session itself is
  // kept in its own storage key, so going back restores full platform access.
  async function handleEnterFaculty(result) {
    const nextImpersonation = result?.impersonation || null;
    setImpersonationState(nextImpersonation);
    setImpersonationRemaining(
      nextImpersonation?.expiresAt
        ? Math.max(
            0,
            Math.round(
              (new Date(nextImpersonation.expiresAt).getTime() - Date.now()) /
                1000,
            ),
          )
        : 60 * 60,
    );
    setAuthUser(result.user);
    setLoginName(result.user?.name || "کاربر دانشکده");
    setLoginRole("admin");
    setStudentNumber("");
    setProfilePhoto("");
    sessionStorage.setItem(
      "smart-attendance:profile",
      JSON.stringify({
        name: result.user?.name || "کاربر دانشکده",
        role: "admin",
        userId: result.user?.id,
        email: "",
        studentId: "",
      }),
    );
    setLogin(false);
    navigate("app", "dashboard");
    try {
      await loadFromServer({ silent: true });
    } catch (error) {
      console.warn("impersonation bootstrap failed", error);
      notify("ورود به دانشکده انجام شد، اما بارگذاری اطلاعات کامل نشد.");
    }
    refreshNotifications().catch(() => {});
  }

  async function submitForgotPassword(event) {
    event.preventDefault();
    const identifier = (forgotIdentifier || loginName).trim();
    setForgotMessage("");
    if (identifier.length < 3) {
      setForgotMessage("نام کاربری، شماره دانشجویی یا ایمیل را وارد کنید.");
      return;
    }
    setForgotPending(true);
    try {
      const result = await requestPasswordReset(
        identifier,
        facultyId || undefined,
      );
      setForgotMessage(
        result?.message ||
          "اگر حسابی با این مشخصات وجود داشته باشد، پیوند بازیابی به ایمیل ثبت‌شده ارسال می‌شود.",
      );
    } catch (error) {
      setForgotMessage(error.message || "ارسال درخواست بازیابی انجام نشد.");
    } finally {
      setForgotPending(false);
    }
  }

  async function submitResetPassword(event) {
    event.preventDefault();
    setResetError("");
    setResetNotice("");
    if (resetNewPassword.length < 8) {
      setResetError("رمز عبور جدید باید حداقل ۸ کاراکتر باشد.");
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setResetError("تکرار رمز عبور با رمز جدید یکسان نیست.");
      return;
    }
    setResetPending(true);
    try {
      const result = await confirmPasswordReset(resetToken, resetNewPassword);
      setResetNotice(
        result?.message ||
          "رمز عبور تغییر کرد. اکنون با رمز جدید وارد شوید.",
      );
      setResetToken("");
      setResetNewPassword("");
      setResetConfirmPassword("");
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete("resetToken");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      } catch {
        /* ignore history failures */
      }
    } catch (error) {
      setResetError(error.message || "تغییر رمز عبور انجام نشد.");
    } finally {
      setResetPending(false);
    }
  }

  async function loadRegistrationCaptcha() {
    setRegCaptchaLoading(true);
    try {
      const challenge = await fetchRegistrationCaptcha();
      setRegCaptcha(challenge);
      setRegCaptchaAnswer("");
    } catch (error) {
      setRegCaptcha(null);
      setRegError(
        error.message || "دریافت سؤال امنیتی انجام نشد؛ دوباره تلاش کنید.",
      );
    } finally {
      setRegCaptchaLoading(false);
    }
  }

  // Drop every locally cached copy of faculty data when a session ends. Without
  // this, a shared device could briefly show one user's students or settings to
  // the next person who signs in.
  function clearCachedAppData() {
    for (const key of [
      "smart-attendance:students",
      "smart-attendance:courses",
      "smart-attendance:attendance",
      "smart-attendance:sessions",
      "smart-attendance:settings",
    ]) {
      try {
        localStorage.removeItem(key);
      } catch {
        /* ignore storage failures */
      }
    }
    try {
      sessionStorage.removeItem("smart-attendance:profile");
    } catch {
      /* ignore storage failures */
    }
    setStudents([]);
    setCourses([]);
    setAttendance([]);
    setSessionHistory({});
    setSettings({
      name: "سامانه حضوربان",
      lateAfter: "10",
      notifications: true,
      faceRecognition: true,
      faceDistance: 0.46,
      faceMargin: 0.035,
      faceMinFrames: 3,
      faceLiveness: true,
    });
    setRegistrations([]);
    setTeachers([]);
    setTickets([]);
    setLeaveRequests([]);
    setNotifications([]);
    setUnreadCount(0);
  }

  async function handleExitImpersonation({ skipApi = false } = {}) {
    if (impersonationExiting) return;
    setImpersonationExiting(true);
    if (!skipApi) {
      try {
        await exitImpersonation();
      } catch (error) {
        // The session may already be expired or revoked; the local cleanup is
        // what matters, so the platform panel stays reachable.
        console.warn("exit impersonation failed", error);
      }
    }
    clearImpersonation();
    clearApiToken();
    clearCachedAppData();
    setImpersonationState(null);
    setAuthUser(null);
    setLogin(true);
    setLoginPassword("");
    navigate("platform", "overview");
    setImpersonationExiting(false);
  }

  // Countdown for the impersonation banner. When time runs out the local
  // session is dropped automatically; the server rejects the token anyway.
  useEffect(() => {
    if (!impersonation?.expiresAt) return undefined;
    const expiry = new Date(impersonation.expiresAt).getTime();
    const tick = () => {
      const remaining = Math.max(
        0,
        Math.round((expiry - Date.now()) / 1000),
      );
      setImpersonationRemaining(remaining);
      if (remaining <= 0) handleExitImpersonation({ skipApi: true });
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [impersonation]);

  // A teacher may reload the page while a temporary password is still pending.
  // Keep them on the login screen with the forced dialog instead of the panel.
  useEffect(() => {
    if (login) return;
    if (authUser?.mustChangePassword) {
      setForcedPasswordChange(
        (current) => current || { user: authUser, currentPassword: "" },
      );
      setLogin(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [login, authUser]);

  if (authChecking)
    return (
      <div className="app-boot" role="status" aria-live="polite">
        <span className="app-boot-mark">
          <Icon name="bi-shield-check" />
        </span>
        <span>
          <strong>حضوربان</strong>
          <small>در حال بازیابی نشست…</small>
        </span>
      </div>
    );

  if (platformMode)
    return (
      <Suspense fallback={<PageLoading />}>
        <PlatformArea
          theme={theme}
          page={route.page}
          onNavigate={(nextPage) => navigate("platform", nextPage)}
          onToggleTheme={() =>
            setTheme((current) => (current === "dark" ? "light" : "dark"))
          }
          onEnterFaculty={handleEnterFaculty}
          onExitToSite={() => {
            setLogin(true);
            navigate("login");
          }}
        />
      </Suspense>
    );

  if (login && showHome)
    return (
      <>
        <Landing
          theme={theme}
          rtl={rtl}
          onToggleTheme={() =>
            setTheme((current) => (current === "dark" ? "light" : "dark"))
          }
          onToggleRtl={() => setRtl((current) => !current)}
          onEnter={() => {
            navigate("login");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
        <button
          type="button"
          className={`help-fab${helpOpen ? " is-open" : ""}`}
          aria-label="راهنما و گزارش مشکل"
          title="راهنما و گزارش مشکل"
          onClick={() => setHelpOpen((current) => !current)}
        >
          <Icon name={helpOpen ? "bi-x-lg" : "bi-life-preserver"} />
          <span className="help-fab-label">راهنما / باگ</span>
        </button>
        <HelpChat open={helpOpen} onClose={() => setHelpOpen(false)} />
      </>
    );

  if (login)
    return (
      <div className="login-screen">
        {resetToken && (
          <div className="modal-backdrop-custom" role="presentation">
            <section
              className="custom-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="reset-password-title"
              style={{ maxWidth: 460 }}
            >
              <div className="modal-head">
                <div>
                  <div className="eyebrow">بازیابی رمز عبور</div>
                  <h3 id="reset-password-title">تعیین رمز جدید</h3>
                </div>
              </div>
              {resetNotice ? (
                <p className="login-success" role="status">
                  {resetNotice}
                </p>
              ) : (
                <form onSubmit={submitResetPassword}>
                  <label className="form-label" htmlFor="reset-new-password">
                    رمز عبور جدید
                  </label>
                  <PasswordInput
                    id="reset-new-password"
                    value={resetNewPassword}
                    autoComplete="new-password"
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    minLength={8}
                    required
                  />
                  <label
                    className="form-label mt-3"
                    htmlFor="reset-confirm-password"
                  >
                    تکرار رمز عبور جدید
                  </label>
                  <PasswordInput
                    id="reset-confirm-password"
                    value={resetConfirmPassword}
                    autoComplete="new-password"
                    onChange={(e) => setResetConfirmPassword(e.target.value)}
                    minLength={8}
                    required
                  />
                  {resetError && (
                    <div className="exam-form-error" role="alert">
                      <Icon name="bi-exclamation-triangle-fill" />
                      <span>{resetError}</span>
                    </div>
                  )}
                  <div className="modal-actions" style={{ marginTop: 12 }}>
                    <button
                      className="btn btn-primary"
                      type="submit"
                      disabled={resetPending}
                    >
                      {resetPending ? "در حال ذخیره…" : "تغییر رمز عبور"}
                    </button>
                  </div>
                </form>
              )}
              <button
                type="button"
                className="btn btn-light w-100"
                style={{ marginTop: 10 }}
                onClick={() => {
                  setResetToken("");
                  setResetError("");
                  setResetNotice("");
                  setResetNewPassword("");
                  setResetConfirmPassword("");
                  try {
                    const url = new URL(window.location.href);
                    url.searchParams.delete("resetToken");
                    window.history.replaceState(
                      {},
                      "",
                      url.pathname + url.search + url.hash,
                    );
                  } catch {
                    /* ignore history failures */
                  }
                }}
              >
                بازگشت به صفحهٔ ورود
              </button>
            </section>
          </div>
        )}
        {forgotOpen && (
          <div
            className="modal-backdrop-custom"
            role="presentation"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && !forgotPending)
                setForgotOpen(false);
            }}
          >
            <section
              className="custom-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="forgot-password-title"
              style={{ maxWidth: 460 }}
            >
              <div className="modal-head">
                <div>
                  <div className="eyebrow">بازیابی رمز عبور</div>
                  <h3 id="forgot-password-title">ارسال پیوند بازیابی</h3>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  disabled={forgotPending}
                  aria-label="بستن"
                  onClick={() => setForgotOpen(false)}
                >
                  <Icon name="bi-x-lg" />
                </button>
              </div>
              <form onSubmit={submitForgotPassword}>
                <label className="form-label" htmlFor="forgot-identifier">
                  ایمیل یا شماره دانشجویی
                  <input
                    id="forgot-identifier"
                    className="form-control"
                    type="text"
                    value={forgotIdentifier}
                    autoComplete="username"
                    onChange={(e) => {
                      setForgotIdentifier(e.target.value);
                      setForgotMessage("");
                    }}
                    placeholder={loginName || "ایمیل یا شماره دانشجویی"}
                    required
                  />
                </label>
                {forgotMessage && (
                  <p className="login-success" role="status">
                    {forgotMessage}
                  </p>
                )}
                <div className="modal-actions" style={{ marginTop: 12 }}>
                  <button
                    className="btn btn-primary"
                    type="submit"
                    disabled={forgotPending}
                  >
                    {forgotPending ? "در حال ارسال…" : "ارسال پیوند بازیابی"}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
        {forcedPasswordChange && (
          <ForcedPasswordChange
            user={forcedPasswordChange.user}
            currentPassword={forcedPasswordChange.currentPassword}
            onDone={async (result) => {
              setForcedPasswordChange(null);
              await finishLogin(
                result,
                result.user?.email || loginName.trim(),
              );
            }}
            onLogout={() => {
              leaveSession();
              navigate("login");
            }}
          />
        )}
        <PwaInstallButton className="icon-button login-theme-toggle login-install-toggle" />
        <button
          className="icon-button theme-toggle login-theme-toggle"
          type="button"
          aria-label={
            theme === "dark" ? "فعال‌کردن تم روشن" : "فعال‌کردن تم تیره"
          }
          title={theme === "dark" ? "تم روشن" : "تم تیره"}
          onClick={() =>
            setTheme((current) => (current === "dark" ? "light" : "dark"))
          }
        >
          <Icon name={theme === "dark" ? "bi-sun" : "bi-moon-stars"} />
        </button>
        <div className="login-art">
          <div className="login-brand">
            <span className="brand-mark">
              <Icon name="bi-fingerprint" />
            </span>
            <span>حضوربان</span>
          </div>
          <div className="login-hero">
            <div className="hero-orb orb-one" />
            <div className="hero-orb orb-two" />
            <div className="hero-card">
              <div className="hero-card-top">
                <span className="live-dot" /> گزارش امروز{" "}
                <span className="hero-date">۱۴۰۵/۰۷/۲۶</span>
              </div>
              <div className="hero-big-number">۹۲٪</div>
              <div className="hero-progress">
                <span />
              </div>
              <div className="hero-card-bottom">
                <span>
                  <i className="bi bi-people" /> ۲۸ دانشجو
                </span>
                <span>
                  <i className="bi bi-check-circle" /> ۲۶ حاضر
                </span>
              </div>
              <div className="floating-chip chip-a">
                <Icon name="bi-shield-check" /> حضور امن و دقیق
              </div>
              <div className="floating-chip chip-b">
                <Icon name="bi-camera" /> تشخیص چهره
              </div>
            </div>
          </div>
          <div className="login-art-bottom">
            <span>مدیریت هوشمند کلاس‌ها</span>
            <span>نسخه {APP_VERSION_FA}</span>
          </div>
        </div>
        <main className="login-form-wrap">
          <form
            className="login-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setLoginError("");
              if (!facultyId) {
                setLoginError("لطفاً دانشکده را انتخاب کنید.");
                return;
              }
              setLoginPending(true);
              try {
                const result = await signIn(
                  loginName.trim(),
                  loginPassword,
                  facultyId,
                );
                if (result.mfaRequired) {
                  // The password was correct; ask for the second factor before
                  // any session token is stored.
                  setMfaChallenge({
                    challenge: result.challenge,
                    identifier: loginName.trim(),
                    facultyId,
                  });
                  setMfaCode("");
                  setMfaError("");
                  return;
                }
                // Admin-created teachers sign in with a one-time password and
                // must choose a personal password before entering the panel.
                if (result.user?.mustChangePassword) {
                  setAuthUser(result.user);
                  setForcedPasswordChange({
                    user: result.user,
                    currentPassword: loginPassword,
                  });
                  return;
                }
                await finishLogin(result, loginName.trim());
              } catch (error) {
                setLoginError(error.message || "ورود به سامانه انجام نشد.");
              } finally {
                setLoginPending(false);
              }
              return;
            }}
          >
            <div className="mobile-login-brand">
              <span className="brand-mark">
                <Icon name="bi-fingerprint" />
              </span>{" "}
              حضوربان
            </div>
            <span className="eyebrow">خوش آمدید</span>
            <h1>ورود به سامانه</h1>
            <p className="login-subtitle">
              با حساب کاربری خود وارد شوید؛ نوع دسترسی و امکانات از حساب شما
              خوانده می‌شود.
            </p>
            <label className="form-label" htmlFor="faculty">
              نام دانشکده
            </label>
            <FacultySelect
              id="faculty"
              value={facultyId}
              onChange={setFacultyId}
              options={faculties}
              disabled={!faculties.length}
            />
            <label className="form-label" htmlFor="username">
              نام کاربری
            </label>
            <div className="input-icon-wrap">
              <Icon name="bi-person" />
              <input
                id="username"
                className="form-control"
                value={loginName}
                onChange={(e) => setLoginName(e.target.value)}
                type="text"
                autoComplete="username"
                inputMode="text"
                placeholder="شماره دانشجویی یا ایمیل"
                required
              />
            </div>
            <label className="form-label mt-3" htmlFor="password">
              رمز عبور
            </label>
            <PasswordInput
              id="password"
              icon="bi-lock"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="رمز عبور"
              required
            />
            {regNotice && (
              <p className="login-success" role="status">
                {regNotice}
              </p>
            )}
            {loginError && (
              <p className="login-error" role="alert">
                {loginError}
              </p>
            )}
            {import.meta.env.DEV && (
              <div className="login-hint">
                <Icon name="bi-info-circle" /> حساب‌های نمایشی: admin@hozorban.local /
                Admin@123456 &nbsp;·&nbsp; teacher@hozorban.local / Teacher@123456
                &nbsp;·&nbsp; student@hozorban.local / Student@123456
              </div>
            )}
            <button
              className="btn btn-primary w-100 login-submit"
              type="submit"
              disabled={loginPending}
            >
              ورود به سامانه <Icon name="bi-arrow-left-short" />
            </button>
            <button
              className="login-home-link"
              type="button"
              onClick={() => {
                setForgotIdentifier(loginName || "");
                setForgotMessage("");
                setForgotOpen(true);
              }}
            >
              رمز عبور را فراموش کرده‌ام
            </button>
            <button
              className="btn btn-light-outline w-100"
              type="button"
              onClick={() => {
                // Always require a fresh, explicit faculty choice for each
                // registration instead of reusing the last login faculty.
                setRegForm((current) => ({ ...current, facultyId: "" }));
                setRegError("");
                setRegNotice("");
                setRegModal(true);
                loadRegistrationCaptcha();
              }}
            >
              <Icon name="bi-person-plus" /> ثبت‌نام دانشجوی جدید
            </button>
            <button
              className="login-home-link"
              type="button"
              onClick={() => {
                navigate("platform", "overview");
              }}
            >
              <Icon name="bi-buildings" /> ورود مدیر سامانه
            </button>
            <button
              className="login-home-link"
              type="button"
              onClick={() => {
                navigate("home");
              }}
            >
              <Icon name="bi-arrow-right" /> بازگشت به صفحهٔ اصلی
            </button>
            <div className="login-footer">
              © ۱۴۰۵ حضوربان · سامانه مدیریت حضور و غیاب
            </div>
          </form>
        </main>
        {mfaChallenge && (
          <div
            className="modal-backdrop-custom"
            role="presentation"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && !mfaPending) {
                setMfaChallenge(null);
                setMfaCode("");
                setMfaError("");
              }
            }}
          >
            <section
              className="custom-modal"
              role="dialog"
              aria-modal="true"
              style={{ maxWidth: 440 }}
            >
              <div className="modal-head">
                <div>
                  <div className="eyebrow">تأیید دومرحله‌ای</div>
                  <h3>کد تأیید را وارد کنید</h3>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="بستن"
                  disabled={mfaPending}
                  onClick={() => {
                    setMfaChallenge(null);
                    setMfaCode("");
                    setMfaError("");
                  }}
                >
                  <Icon name="bi-x-lg" />
                </button>
              </div>
              <form onSubmit={submitMfaLogin}>
                <p className="page-note">
                  رمز عبور شما درست بود. برای تکمیل ورود، کد ۶ رقمی برنامهٔ
                  احراز هویت را وارد کنید. اگر به برنامه دسترسی ندارید، یکی از
                  کدهای بازیابی خود را وارد کنید.
                </p>
                <label className="form-label" htmlFor="login-mfa-code">
                  کد تأیید
                </label>
                <input
                  id="login-mfa-code"
                  className="form-control"
                  value={mfaCode}
                  onChange={(event) => setMfaCode(event.target.value)}
                  autoComplete="one-time-code"
                  placeholder="123456 یا کد بازیابی"
                  dir="ltr"
                  autoFocus
                  required
                />
                {mfaError && (
                  <p className="login-error" role="alert">
                    {mfaError}
                  </p>
                )}
                <div
                  style={{
                    display: "flex",
                    gap: 8,
                    justifyContent: "flex-end",
                    marginTop: 16,
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-light-outline"
                    disabled={mfaPending}
                    onClick={() => {
                      setMfaChallenge(null);
                      setMfaCode("");
                      setMfaError("");
                    }}
                  >
                    بازگشت
                  </button>
                  <button
                    className="btn btn-primary"
                    type="submit"
                    disabled={mfaPending}
                  >
                    {mfaPending ? "در حال تأیید…" : "تأیید و ورود"}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
        {regModal && (
          <div
            className="modal-backdrop-custom"
            role="presentation"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && !regPending)
                setRegModal(false);
            }}
          >
            <section
              className="custom-modal"
              role="dialog"
              aria-modal="true"
              style={{ maxWidth: 520 }}
            >
              <div className="modal-head">
                <div>
                  <div className="eyebrow">ثبت‌نام دانشجو</div>
                  <h3>فرم ثبت‌نام</h3>
                </div>
                <button
                  className="icon-button"
                  type="button"
                  disabled={regPending}
                  aria-label="بستن"
                  onClick={() => setRegModal(false)}
                >
                  <Icon name="bi-x-lg" />
                </button>
              </div>
              <label className="form-label" htmlFor="reg-faculty">
                نام دانشکده <span className="text-danger">*</span>
              </label>
              <FacultySelect
                id="reg-faculty"
                value={regForm.facultyId}
                onChange={(nextFacultyId) => {
                  setRegError("");
                  setRegForm((current) => ({
                    ...current,
                    facultyId: nextFacultyId,
                  }));
                }}
                options={faculties}
                disabled={regPending || !faculties.length}
              />
              <div className="course-form-grid">
                {[
                  { key: "fullName", label: "نام و نام خانوادگی", type: "text", required: true, minLength: 2 },
                  { key: "username", label: "نام کاربری (ایمیل)", type: "text", required: true, minLength: 3 },
                  { key: "password", label: "رمز عبور", type: "password", required: true, minLength: 8 },
                  { key: "nationalId", label: "کد ملی", type: "text", required: true, minLength: 6, maxLength: 20 },
                  { key: "major", label: "رشته", type: "text" },
                  { key: "term", label: "ترم", type: "text" },
                  { key: "phone", label: "تلفن", type: "text" },
                ].map(({ key, label, type, required, minLength, maxLength }) => (
                  <label className="form-label" key={key}>
                    {label} {required ? <span className="text-danger">*</span> : null}
                    <input
                      className="form-control"
                      type={type}
                      value={regForm[key]}
                      required={required}
                      minLength={minLength}
                      maxLength={maxLength}
                      autoComplete={key === "password" ? "new-password" : "off"}
                      disabled={regPending}
                      onChange={(e) => {
                        setRegError("");
                        setRegForm((c) => ({ ...c, [key]: e.target.value }));
                      }}
                    />
                  </label>
                ))}
              </div>
              <div className="form-label" style={{ marginTop: 12 }}>
                <span>
                  پاسخ سؤال امنیتی <span className="text-danger">*</span>
                </span>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    margin: "6px 0",
                  }}
                >
                  <strong
                    aria-live="polite"
                    style={{ minWidth: 90, fontSize: 18, letterSpacing: 1 }}
                  >
                    {regCaptchaLoading
                      ? "در حال دریافت…"
                      : regCaptcha?.question || "—"}
                  </strong>
                  <button
                    type="button"
                    className="btn btn-light"
                    disabled={regPending || regCaptchaLoading}
                    onClick={loadRegistrationCaptcha}
                  >
                    <Icon name="bi-arrow-clockwise" /> سؤال جدید
                  </button>
                </div>
                <input
                  id="reg-captcha"
                  className="form-control"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={regCaptchaAnswer}
                  disabled={regPending || !regCaptcha}
                  onChange={(e) => {
                    setRegError("");
                    setRegCaptchaAnswer(e.target.value);
                  }}
                  placeholder="پاسخ را به عدد وارد کنید"
                />
              </div>
              {regError ? (
                <div className="exam-form-error" role="alert">
                  <Icon name="bi-exclamation-triangle-fill" />
                  <span>{regError}</span>
                </div>
              ) : null}
              <div className="modal-actions" style={{ marginTop: 12 }}>
                <button
                  className="btn btn-primary"
                  disabled={regPending}
                  onClick={async () => {
                    setRegError("");
                    const selectedRegistrationFaculty = regForm.facultyId;
                    if (!selectedRegistrationFaculty) {
                      setRegError("لطفاً دانشکده را انتخاب کنید.");
                      return;
                    }
                    if (!regForm.fullName.trim() || regForm.fullName.trim().length < 2) {
                      setRegError("نام و نام خانوادگی را کامل وارد کنید.");
                      return;
                    }
                    if (!regForm.username.trim() || regForm.username.trim().length < 3) {
                      setRegError("نام کاربری را وارد کنید (حداقل ۳ نویسه).");
                      return;
                    }
                    if (!regForm.password || regForm.password.length < 8) {
                      setRegError("رمز عبور باید حداقل ۸ نویسه باشد.");
                      return;
                    }
                    if (!regForm.nationalId.trim()) {
                      setRegError("کد ملی را وارد کنید.");
                      return;
                    }
                    if (!regCaptcha?.token) {
                      setRegError(
                        "سؤال امنیتی بارگذاری نشده است؛ روی «سؤال جدید» بزنید.",
                      );
                      loadRegistrationCaptcha();
                      return;
                    }
                    if (!regCaptchaAnswer.trim()) {
                      setRegError("پاسخ سؤال امنیتی را وارد کنید.");
                      return;
                    }
                    setRegPending(true);
                    try {
                      await createRegistration({
                        ...regForm,
                        facultyId: selectedRegistrationFaculty,
                        captchaToken: regCaptcha.token,
                        captchaAnswer: regCaptchaAnswer.trim(),
                      });
                      notify("درخواست ثبت‌نام ارسال شد؛ پس از تأیید مدیر می‌توانید وارد شوید.");
                      setRegNotice(
                        "درخواست ثبت‌نام شما ثبت شد. پس از تأیید مدیر دانشکده می‌توانید با نام کاربری و رمز انتخابی وارد شوید.",
                      );
                      setRegModal(false);
                      setRegCaptcha(null);
                      setRegCaptchaAnswer("");
                      setRegForm({
                        fullName: "",
                        username: "",
                        password: "",
                        facultyId: "",
                        nationalId: "",
                        major: "",
                        term: "",
                        phone: "",
                      });
                    } catch (error) {
                      setRegError(error.message || "ارسال درخواست انجام نشد.");
                      // Every attempt gets a fresh challenge; a wrong answer or
                      // an expired token must not be reusable.
                      loadRegistrationCaptcha();
                    } finally {
                      setRegPending(false);
                    }
                  }}
                >
                  ارسال درخواست
                </button>
                <button
                  className="btn btn-light"
                  disabled={regPending}
                  onClick={() => setRegModal(false)}
                >
                  انصراف
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    );

  if (loginRole === "student") {
    return (
      <Suspense fallback={<PageLoading />}>
        <StudentPortal
          student={studentAccount}
        records={studentRecords}
        courses={courses}
        photo={profilePhoto}
        theme={theme}
        onUploadPhoto={saveMyPhoto}
        onCheckMyFingerprint={checkMyFingerprint}
        onStartMyFingerprintRegistration={startMyFingerprintRegistration}
        onFinishMyFingerprintRegistration={finishMyFingerprintRegistration}
        onToggleTheme={() =>
          setTheme((current) => (current === "dark" ? "light" : "dark"))
        }
        onLogout={() => {
          leaveSession();
          setLoginName("student@hozorban.local");
          navigate("login");
        }}
        tickets={tickets}
        onCreateTicket={createTicket}
        onRefreshTickets={refreshTickets}
        leaveRequests={leaveRequests}
        onCreateLeave={submitLeaveRequest}
        onRefreshLeaveRequests={refreshLeaveRequests}
        onCreateObjection={submitObjection}
        notifications={notifications}
        onMarkNotificationRead={readNotification}
        onMarkAllNotificationsRead={readAllNotifications}
        sessions={studentSessions}
        onLoadTrend={fetchAttendanceTrend}
      />
      </Suspense>
    );
  }

  return (
    <div className="app-shell">
      {mobileMenu && (
        <button
          className="mobile-overlay"
          aria-label="بستن منو"
          onClick={() => setMobileMenu(false)}
        />
      )}
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <span className="brand-mark">
            <Icon name="bi-fingerprint" />
          </span>
          <div>
            <strong>حضوربان</strong>
            <small>سامانه هوشمند آموزشی</small>
          </div>
          <button
            className="sidebar-close"
            aria-label="بستن منو"
            onClick={() => setMobileMenu(false)}
          >
            <Icon name="bi-x-lg" />
          </button>
        </div>
        <div className="workspace-wrap" ref={facultySwitcherRef}>
          <div className="workspace-switch">
            <span className="workspace-icon">
              <Icon name="bi-mortarboard-fill" />
            </span>
            <div>
              <strong>{currentFaculty?.name || "دانشکده"}</strong>
              <small>
                {loginRole === "admin" ? "پنل مدیریت آموزشی" : "پنل استاد"}
              </small>
            </div>
            {canSwitchFaculty ? (
              <button
                className="workspace-toggle"
                type="button"
                aria-haspopup="listbox"
                aria-expanded={facultySwitcherOpen}
                aria-label="تغییر دانشکده"
                disabled={facultySwitchPending}
                onClick={() => setFacultySwitcherOpen((value) => !value)}
              >
                <Icon name="bi-chevron-down" className="workspace-chevron" />
              </button>
            ) : null}
          </div>
          {canSwitchFaculty && facultySwitcherOpen && (
            <div
              className="workspace-menu"
              role="listbox"
              aria-label="دانشکده‌های من"
            >
              <div className="workspace-menu-title">دانشکده‌های شما</div>
              {switchableFaculties.map((faculty) => {
                const isCurrent = faculty.id === authUser?.faculty?.id;
                return (
                  <button
                    key={faculty.id}
                    className={`workspace-option${isCurrent ? " is-current" : ""}`}
                    type="button"
                    role="option"
                    aria-selected={isCurrent}
                    disabled={facultySwitchPending || isCurrent}
                    onClick={() => changeFaculty(faculty.id)}
                  >
                    <Icon
                      name={isCurrent ? "bi-check-circle-fill" : "bi-mortarboard"}
                    />
                    <span>{faculty.name}</span>
                    {isCurrent && <small>فعال</small>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <nav className="side-nav">
          <div className="side-nav-search">
            <Icon name="bi-search" />
            <input
              type="search"
              value={navQuery}
              onChange={(event) => setNavQuery(event.target.value)}
              placeholder="جست‌وجوی منو…"
              aria-label="جست‌وجوی منو"
            />
            {navQuery && (
              <button
                type="button"
                aria-label="پاک کردن جست‌وجو"
                onClick={() => setNavQuery("")}
              >
                <Icon name="bi-x-lg" />
              </button>
            )}
          </div>
          {filteredNavGroups.map((group) => {
            const collapsed =
              !normalizedNavQuery && collapsedNavGroups.has(group.title);
            return (
              <div className="nav-group" key={group.title}>
                <button
                  type="button"
                  className={`nav-group-title${collapsed ? " is-collapsed" : ""}`}
                  aria-expanded={!collapsed}
                  onClick={() => toggleNavGroup(group.title)}
                >
                  <span>{group.title}</span>
                  <Icon name="bi-chevron-down" />
                </button>
                {!collapsed &&
                  group.items.map((item) => (
                    <button
                      key={item.id}
                      className={`nav-link-custom ${active === item.id ? "active" : ""}`}
                      onClick={() => go(item.id)}
                    >
                      <Icon name={item.icon} />
                      <span>{item.label}</span>
                      {item.id === "face" && <span className="nav-new">AI</span>}
                    </button>
                  ))}
              </div>
            );
          })}
          {normalizedNavQuery && filteredNavGroups.length === 0 && (
            <p className="side-nav-empty">
              صفحه‌ای با این عنوان پیدا نشد.
            </p>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon">
              <Icon name="bi-headset" />
            </div>
            <strong>به راهنمایی نیاز دارید؟</strong>
            <p>دستیار هوشمند، پاسخ سؤال‌های شما را می‌دهد.</p>
            <button onClick={() => setHelpOpen(true)}>
              گفت‌وگو با دستیار <Icon name="bi-arrow-left" />
            </button>
          </div>
          <div className="sidebar-version">
            <span className="version-dot" /> نسخه {APP_VERSION_FA}
            <span>پایدار</span>
          </div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-right">
            <button
              className="mobile-menu-btn"
              aria-label="باز کردن منو"
              aria-expanded={mobileMenu}
              onClick={() => setMobileMenu(true)}
            >
              <Icon name="bi-list" />
            </button>
            <div className="breadcrumb-text">
              <span>سامانه</span>
              <Icon name="bi-chevron-left" />
              <strong>{pageName}</strong>
            </div>
          </div>
          <div className="topbar-left">
            <div className="top-date">
              <Icon name="bi-calendar3" /> {faDate.format(new Date())}
            </div>
            <div className="notification-wrap">
              <button
                className="icon-button notification-button"
                type="button"
                title="اعلان‌ها"
                aria-label={
                  unreadCount > 0
                    ? `اعلان‌ها، ${unreadCount} اعلان خوانده‌نشده`
                    : "اعلان‌ها"
                }
                aria-expanded={notificationsOpen}
                onClick={() => setNotificationsOpen((value) => !value)}
              >
                <Icon name="bi-bell" />
                {unreadCount > 0 && (
                  <span className="notification-count">
                    {unreadCount.toLocaleString("fa-IR")}
                  </span>
                )}
              </button>
              {notificationsOpen && (
                <div className="notification-panel">
                  <div className="notification-panel-head">
                    <strong>اعلان‌ها</strong>
                    <button
                      type="button"
                      onClick={readAllNotifications}
                      disabled={!unreadCount}
                    >
                      خواندن همه
                    </button>
                  </div>
                  <div className="notification-list">
                    {(() => {
                      const visibleNotifications = notifications.filter(
                        (item) => !item.isRead,
                      );
                      if (!visibleNotifications.length) {
                        return (
                          <div className="notification-empty">
                            <Icon name="bi-bell-slash" />
                            <span>اعلان جدیدی ندارید</span>
                          </div>
                        );
                      }
                      return visibleNotifications.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`notification-item ${item.isRead ? "" : "unread"}`}
                          onClick={() => {
                            readNotification(item.id);
                            if (item.link && item.link !== "portal") go(item.link);
                            setNotificationsOpen(false);
                          }}
                        >
                          <span className="notification-item-icon">
                            <Icon
                              name={
                                item.type === "leave"
                                  ? "bi-calendar2-check"
                                  : item.type === "objection"
                                    ? "bi-shield-exclamation"
                                    : "bi-bell"
                              }
                            />
                          </span>
                          <span className="notification-item-copy">
                            <strong>{item.title}</strong>
                            <p>{item.message}</p>
                            <small>
                              {new Date(item.createdAt).toLocaleString("fa-IR")}
                            </small>
                          </span>
                          </button>
                      ));
                    })()}
                  </div>
                </div>
              )}
            </div>
            <PwaInstallButton />
            <button
              className="icon-button theme-toggle"
              type="button"
              aria-label={
                theme === "dark" ? "فعال‌کردن تم روشن" : "فعال‌کردن تم تیره"
              }
              title={theme === "dark" ? "تم روشن" : "تم تیره"}
              onClick={() =>
                setTheme((current) => (current === "dark" ? "light" : "dark"))
              }
            >
              <Icon name={theme === "dark" ? "bi-sun" : "bi-moon-stars"} />
            </button>
            <div className="topbar-divider" />
            <button className="user-menu" onClick={() => go("profile")}>
              {profilePhoto ? (
                <img
                  className="avatar avatar-photo"
                  src={profilePhoto}
                  alt=""
                />
              ) : (
                <span className="avatar">
                  {loginName.trim().charAt(0) || "م"}
                </span>
              )}
              <span className="user-menu-copy">
                <strong>{loginName}</strong>
                <small>{authUser?.staffRoleLabel || ACCESS_ROLE_LABELS[loginRole]}</small>
              </span>
              <Icon name="bi-chevron-down" />
            </button>
          </div>
        </header>
        <div className="page-content">
          <Suspense fallback={<PageLoading />}>
          {impersonation && (
            <ImpersonationBanner
              impersonation={impersonation}
              remainingSeconds={impersonationRemaining}
              onExit={() => handleExitImpersonation()}
              exiting={impersonationExiting}
            />
          )}
          {storageWarning && (
            <div className="storage-warning" role="alert">
              <Icon name="bi-exclamation-triangle" />
              <span>{storageWarning}</span>
              <button
                type="button"
                aria-label="بستن پیام"
                onClick={() => setStorageWarning("")}
              >
                ×
              </button>
            </div>
          )}
          {active === "dashboard" && (
            <Dashboard
              students={students}
              courses={courses}
              attendance={attendance}
              onNavigate={go}
              onExport={exportCsv}
              accessRole={loginRole}
            />
          )}
          {active === "students" && (
            <Students
              students={filteredStudents}
              loading={studentsLoading && students.length === 0}
              query={query}
              setQuery={setQuery}
              onAdd={() => setModal(true)}
              onDelete={async (id) => {
                try {
                  const student = students.find((item) => item.id === id);

                  if (!student?.databaseId) {
                    return notify("شناسه دانشجو در دیتابیس پیدا نشد.");
                  }

                  await updateStudent(student.databaseId, { status: "inactive" });
                  await loadFromServer({ silent: true });
                  notify("دانشجو با موفقیت غیرفعال شد.");
                } catch (error) {
                  notify(error.message || "غیرفعال‌سازی دانشجو انجام نشد.");
                }
              }}
              onSavePhoto={saveStudentPhoto}
              onImportStudents={importStudentsHandler}
              onProvisionAccount={provisionOneStudentAccount}
              onProvisionMissing={provisionAllStudentAccounts}
              onResetPassword={resetStudentLogin}
            />
          )}
          {active === "courses" && (
            <Courses
              courses={courses}
              students={students}
              teachers={teachers}
              canAssignTeacher={loginRole === "admin"}
              defaultTeacher={loginName}
              notify={notify}
              onRefresh={() => loadFromServer({ silent: true })}
              onAddCourse={addCourse}
              onAssignTeacher={async (courseId, teacherId) => {
                try {
                  await updateCourse(courseId, { teacherId });
                  await loadFromServer({ silent: true });
                  notify(
                    teacherId
                      ? "استاد درس به‌روزرسانی شد و دسترسی درس تعیین گردید."
                      : "تخصیص استاد از این درس برداشته شد.",
                  );
                } catch (error) {
                  notify(error.message || "تغییر استاد درس انجام نشد.");
                }
              }}
              onNavigate={go}
              onImportCourses={importCoursesHandler}
              onUpdateCourseMeta={async (courseId, payload) => {
                try {
                  await updateCourse(courseId, payload);
                  await loadFromServer({ silent: true });
                  notify("ترم و مشخصات درس به‌روزرسانی شد.");
                } catch (error) {
                  notify(error.message || "به‌روزرسانی درس انجام نشد.");
                }
              }}
            />
          )}
          {active === "sessions" && (
            <Sessions
              courses={courses}
              students={students}
              attendance={attendance}
              sessions={sessionHistory}
              onSchedule={async (course, date, details) => {
                const courseObj = courses.find(
                  (item) => item.title === course,
                );
                if (!courseObj?.databaseId) {
                  notify("درس انتخاب‌شده در دیتابیس پیدا نشد.");
                  return;
                }
                const memberDatabaseIds = [
                  ...new Set(
                    (details.studentIds || [])
                      .map((id) => studentDatabaseId(id))
                      .filter(Boolean),
                  ),
                ];
                if (!memberDatabaseIds.length) {
                  notify("فهرست دانشجویان جلسه خالی است.");
                  return;
                }
                try {
                  await createSession({
                    courseId: courseObj.databaseId,
                    date,
                    teacherName: details.teacher || courseObj.teacher || loginName,
                    startTime: details.startTime,
                    endTime: details.endTime,
                    graceMinutes: Number(details.graceMinutes ?? 10),
                    openBeforeMinutes: Number(details.openBeforeMinutes ?? 15),
                    closeAfterMinutes: Number(details.closeAfterMinutes ?? 30),
                    studentIds: memberDatabaseIds,
                  });
                  await loadFromServer({ silent: true });
                  notify("جلسه در دیتابیس ایجاد شد و رکوردهای حضور آماده‌اند.");
                } catch (error) {
                  notify(error.message || "ایجاد جلسه انجام نشد.");
                }
              }}
              onOpenSession={openSession}
              onFinalizeSession={finalizeSession}
              onNavigate={go}
            />
          )}
          {active === "exams" && (
            <Exams
              courses={courses}
              accessRole={loginRole}
              notify={notify}
            />
          )}
          {active === "gradebook" && (
            <Gradebook courses={courses} notify={notify} />
          )}
          {active === "grade-approvals" && <GradeApprovals notify={notify} />}
          {active === "grade-analytics" && <GradeAnalytics notify={notify} />}
          {active === "cumulative-transcripts" && (
            <CumulativeTranscripts students={students} notify={notify} />
          )}
          {active === "terms" && <AcademicTerms notify={notify} />}
          {active === "manual" && (
            <ManualAttendance
              attendance={filteredAttendance}
              students={students}
              query={query}
              setQuery={setQuery}
              courses={courses}
              courseFilter={courseFilter}
              setCourseFilter={setCourseFilter}
              onStatus={setAttendanceStatus}
              onExport={exportCsv}
            />
          )}
          {(active === "face" || active === "class-camera") && (
            <FaceAttendance
              variant={active === "class-camera" ? "classroom" : "face"}
              courses={courses}
              students={students.filter((student) => {
                const course = courses.find(
                  (item) => item.title === sessionCourse,
                );
                const roster =
                  sessionHistory[sessionId]?.studentIds || course?.studentIds;
                return !Array.isArray(roster) || roster.includes(student.id);
              })}
              attendance={attendance}
              sessionCourse={sessionCourse}
              setSessionCourse={setSessionCourse}
              sessionDate={sessionDate}
              setSessionDate={setSessionDate}
              sessionId={sessionId}
              todaySession={selectedSession}
              sessionWindow={sessionWindowInfo}
              onCreateTodaySession={createTodaySessionForCourse}
              sessionCreating={sessionCreating}
              onSaveStudentPhoto={saveStudentPhoto}
              onMarkAttendance={markFaceAttendance}
              onRecognitionNotice={notify}
              cameraState={cameraState}
              cameraRevision={cameraRevision}
              cameras={cameras}
              selectedCameraId={selectedCameraId}
              onSelectCamera={selectCamera}
              videoRef={videoRef}
              streamRef={streamRef}
              settings={settings}
              startCamera={
                active === "class-camera"
                  ? startCamera
                  : () => startCamera("", true)
              }
              stopCamera={stopCamera}
            />
          )}
          {active === "fingerprint" && (
            <FingerprintAttendance
              courses={courses}
              students={studentsForActiveSession()}
              attendance={attendance}
              sessionCourse={sessionCourse}
              setSessionCourse={setSessionCourse}
              sessionDate={sessionDate}
              setSessionDate={setSessionDate}
              sessionId={sessionId}
              onMarkAttendance={markFaceAttendance}
              onRecognitionNotice={notify}
              fingerprintCredentials={fingerprintCredentials}
              checkFingerprintEnrollment={checkFingerprintEnrollment}
              startFingerprintRegistration={startFingerprintRegistration}
              finishFingerprintRegistration={finishFingerprintRegistration}
              startFingerprintAuthentication={startFingerprintAuthentication}
              finishFingerprintAuthentication={finishFingerprintAuthentication}
              revokeFingerprintCredential={revokeFingerprintCredential}
              onCheckMyFingerprint={checkMyFingerprint}
            />
          )}
          {active === "voice" && (
            <VoiceAttendance
              courses={courses}
              students={students.filter((student) => {
                const course = courses.find(
                  (item) => item.title === sessionCourse,
                );
                const roster =
                  sessionHistory[sessionId]?.studentIds || course?.studentIds;
                return !Array.isArray(roster) || roster.includes(student.id);
              })}
              attendance={attendance}
              sessionCourse={sessionCourse}
              setSessionCourse={setSessionCourse}
              sessionDate={sessionDate}
              setSessionDate={setSessionDate}
              sessionId={sessionId}
              todaySession={selectedSession}
              sessionWindow={sessionWindowInfo}
              onCreateTodaySession={createTodaySessionForCourse}
              sessionCreating={sessionCreating}
              onMarkAttendance={markFaceAttendance}
              onNotice={notify}
              voiceProfiles={voiceProfiles}
              onSaveVoiceSample={async (frontendStudentId, sample) => {
                const dbId = studentDatabaseId(frontendStudentId);
                if (!dbId) throw new Error("شناسهٔ دیتابیسی دانشجو پیدا نشد.");
                await saveVoiceSample(
                  dbId,
                  sample.features,
                  sample.featureVersion,
                );
                await loadFromServer({ silent: true });
              }}
            />
          )}
          {active === "reports" && (
            <Reports
              attendance={attendance}
              students={students}
              courses={courses}
              sessions={sessionHistory}
              onExport={exportCsv}
              onPrint={() => window.print()}
            />
          )}
          {active === "face-events" && <FaceEvents />}
          {active === "settings" && (
            <Settings
              settings={settings}
              setSettings={setSettings}
              onSave={saveSettings}
              onBackup={exportBackup}
              onRestore={restoreBackup}
              onNotify={notify}
            />
          )}
          {active === "profile" && (
            <Profile
              name={loginName}
              role={authUser?.staffRoleLabel || ACCESS_ROLE_LABELS[loginRole]}
              photo={profilePhoto}
              onSave={saveProfile}
              loginHistory={loginHistory}
              historyError={historyError}
              onLogoutAll={handleLogoutAllSessions}
              logoutAllPending={logoutAllPending}
            />
          )}
          {active === "registrations" && (
            <Registrations
              registrations={registrations}
              onApprove={async (id) => {
                try {
                  await approveRegistration(id);
                  await loadFromServer({ silent: true });
                  notify("درخواست تأیید شد.");
                } catch (error) {
                  notify(error.message || "تأیید انجام نشد.");
                  throw error;
                }
              }}
              onReject={async (id) => {
                try {
                  await rejectRegistration(id);
                  await loadFromServer({ silent: true });
                  notify("درخواست رد شد.");
                } catch (error) {
                  notify(error.message || "رد انجام نشد.");
                  throw error;
                }
              }}
              onRefresh={() => loadFromServer({ silent: true })}
            />
          )}
          {active === "teachers" && (
            <Teachers
              teachers={teachers}
              loading={teachersLoading}
              onRefresh={refreshTeachers}
              onLookup={lookupTeacher}
              onCreate={async (payload) => {
                const result = await createTeacher(payload);
                await refreshTeachers();
                notify("استاد جدید ایجاد شد؛ اطلاعات ورود را به او تحویل دهید.");
                return result;
              }}
              onAddExisting={async (email) => {
                await addExistingTeacher(email);
                await refreshTeachers();
                notify("استاد به دانشکدهٔ شما اضافه شد.");
              }}
              onRemove={async (id) => {
                try {
                  await removeTeacherFromFaculty(id);
                  await refreshTeachers();
                  notify("عضویت استاد از این دانشکده حذف شد.");
                } catch (error) {
                  notify(error.message || "حذف عضویت استاد انجام نشد.");
                }
              }}
              onToggleActive={async (id, isActive) => {
                try {
                  await setTeacherActive(id, isActive);
                  await refreshTeachers();
                  notify(
                    isActive
                      ? "حساب استاد فعال شد."
                      : "حساب استاد غیرفعال شد و ورود او مسدود است.",
                  );
                } catch (error) {
                  notify(error.message || "تغییر وضعیت استاد انجام نشد.");
                }
              }}
              onResetPassword={async (id) => {
                try {
                  const result = await resetTeacherPassword(id);
                  await refreshTeachers();
                  notify("رمز موقت جدید ارسال شد؛ اطلاعات را به استاد تحویل دهید.");
                  return result;
                } catch (error) {
                  notify(error.message || "بازنشانی رمز انجام نشد.");
                  return null;
                }
              }}
            />
          )}
          {active === "staff" && <Staff onNotify={notify} />}
          {active === "activity" && (
            <AdminActivity
              activity={activity}
              loading={activityLoading}
              error={activityError}
              entityType={activityEntityType}
              onEntityTypeChange={setActivityEntityType}
              onRefresh={() => setActivityNonce((current) => current + 1)}
            />
          )}
          {active === "tickets" && (
            <Tickets
              tickets={tickets}
              students={students}
              loading={ticketsLoading}
              onRespond={respondTicket}
              onClose={closeTicket}
              onRefresh={refreshTickets}
            />
          )}
          {active === "support" && (
            <Support
              role={loginRole}
              tickets={tickets}
              loading={ticketsLoading}
              onRefresh={refreshTickets}
              onOpenHelp={() => setHelpOpen(true)}
              onNavigate={go}
            />
          )}
          {active === "leave-requests" && (
            <LeaveRequests
              requests={leaveRequests}
              students={students}
              loading={leaveLoading}
              onReview={reviewLeave}
              onRefresh={refreshLeaveRequests}
              onCreateGroup={createGroupLeave}
            />
          )}
          {active === "objections" && (
            <AttendanceObjections
              objections={objections}
              loading={objectionsLoading}
              onReview={reviewObjection}
              onRefresh={refreshObjections}
            />
          )}
          {active === "grade-objections" && <GradeObjections notify={notify} />}
          {active === "class-live" && (
            <LiveClass
              onLoadSessions={fetchLiveSessions}
              onLoadSession={fetchLiveSession}
              onStartSession={startLiveSession}
              onEndSession={endLiveSession}
              onMarkStudent={markLiveAttendance}
            />
          )}
          {active === "trends" && (
            <TrendAnalysis
              courses={courses}
              onLoadTrend={fetchAttendanceTrend}
              onLoadCourses={fetchCourseAnalytics}
            />
          )}
          </Suspense>
        </div>
        <footer className="main-footer main-footer-enhanced">
          <div className="main-footer-info">
            <span className="main-footer-brand">
              <Icon name="bi-fingerprint" /> حضوربان
            </span>
            <span>© ۱۴۰۵ حضوربان. تمامی حقوق محفوظ است.</span>
          </div>
          <div className="main-footer-contact">
            <a href="mailto:mohammad.hosien.n1386@gmail.com">
              <Icon name="bi-envelope" /> mohammad.hosien.n1386@gmail.com
            </a>
            <a href="tel:09336988719" dir="ltr">
              <Icon name="bi-telephone" /> 09336988719
            </a>
            <span>
              <Icon name="bi-mortarboard" /> دانشجوی نرم‌افزار · دانشکده شهید شمسی‌پور تهران
            </span>
          </div>
          <button
            type="button"
            className="main-footer-help"
            onClick={() => setHelpOpen(true)}
          >
            <Icon name="bi-life-preserver" /> راهنما و گزارش مشکل
          </button>
        </footer>
      </main>
      {modal && (
        <div
          className="modal-backdrop-custom"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModal(false);
          }}
        >
          <form
            className="custom-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-student-title"
            onSubmit={addStudent}
          >
            <div className="modal-head">
              <div>
                <span className="eyebrow">مدیریت آموزشی</span>
                <h3 id="add-student-title">افزودن دانشجوی جدید</h3>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="بستن"
                onClick={() => setModal(false)}
              >
                <Icon name="bi-x-lg" />
              </button>
            </div>
            <div className="row g-3">
              <div className="col-12 col-md-6">
                <label className="form-label">نام و نام خانوادگی *</label>
                <input
                  className="form-control"
                  value={studentForm.name}
                  onChange={(e) =>
                    setStudentForm({ ...studentForm, name: e.target.value })
                  }
                  placeholder="مثلاً علی محمدی"
                  required
                />
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">شماره دانشجویی *</label>
                <input
                  className="form-control"
                  value={studentForm.id}
                  onChange={(e) =>
                    setStudentForm({ ...studentForm, id: e.target.value })
                  }
                  placeholder="مثلاً ۴۰۱۲۳۰۰۷"
                  required
                />
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">رشته تحصیلی</label>
                <Select
                  className="form-select"
                  value={studentForm.major}
                  onChange={(e) =>
                    setStudentForm({ ...studentForm, major: e.target.value })
                  }
                >
                  <option>مهندسی کامپیوتر</option>
                  <option>فناوری اطلاعات</option>
                  <option>علوم کامپیوتر</option>
                </Select>
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label">ترم</label>
                <Select
                  className="form-select"
                  value={studentForm.term}
                  onChange={(e) =>
                    setStudentForm({ ...studentForm, term: e.target.value })
                  }
                >
                  {["۱", "۲", "۳", "۴", "۵", "۶"].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </Select>
              </div>
              <div className="col-12">
                <label className="form-label">شماره تماس</label>
                <input
                  className="form-control"
                  value={studentForm.phone}
                  onChange={(e) =>
                    setStudentForm({ ...studentForm, phone: e.target.value })
                  }
                  placeholder="اختیاری"
                />
              </div>
              <div className="col-12">
                <label className="form-label">
                  ایمیل دانشجو <span className="form-hint-inline">(اختیاری)</span>
                </label>
                <input
                  className="form-control"
                  type="email"
                  value={studentForm.email}
                  onChange={(e) =>
                    setStudentForm({ ...studentForm, email: e.target.value })
                  }
                  placeholder="مثلاً ali@example.com — برای ورود هم قابل استفاده است"
                />
                <small className="form-hint-inline">
                  نام کاربری همان شماره دانشجویی است؛ رمز موقت پس از ثبت نمایش
                  داده می‌شود و دانشجو در اولین ورود آن را تغییر می‌دهد.
                </small>
              </div>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-light"
                onClick={() => setModal(false)}
              >
                انصراف
              </button>
              <button type="submit" className="btn btn-primary">
                <Icon name="bi-plus-lg" /> ثبت دانشجو
              </button>
            </div>
          </form>
        </div>
      )}
      {credentials && (
        <div
          className="modal-backdrop-custom"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setCredentials(null);
          }}
        >
          <section
            className="custom-modal credentials-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="credentials-title"
          >
            <div className="modal-head">
              <div>
                <span className="eyebrow">اعتبارنامهٔ ورود</span>
                <h3 id="credentials-title">{credentials.title}</h3>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="بستن"
                onClick={() => setCredentials(null)}
              >
                <Icon name="bi-x-lg" />
              </button>
            </div>
            <p className="credentials-warning">
              <Icon name="bi-shield-exclamation" />{" "}
              {credentials.rows.some((row) => row.temporaryPassword)
                ? "این رمزها فقط همین یک‌بار نمایش داده می‌شوند؛ در پایگاه داده تنها نسخهٔ هش‌شده ذخیره شده است. همین حالا کپی یا چاپ کنید."
                : "رمز موقت در پاسخ API نمایش داده نمی‌شود و فقط به ایمیل کاربر ارسال شده است."}
            </p>
            <div className="credentials-list">
              {credentials.rows.map((row, index) => (
                <div className="credentials-row" key={`${row.username}-${index}`}>
                  <div className="credentials-who">
                    <strong>{row.fullName}</strong>
                    <small>
                      {row.note || "دانشجو باید در اولین ورود رمز را تغییر دهد."}
                    </small>
                  </div>
                  <div className="credentials-values">
                    <span>
                      <span className="credentials-label">نام کاربری</span>
                      <code>{row.username}</code>
                    </span>
                    {row.temporaryPassword ? (
                      <span>
                        <span className="credentials-label">رمز موقت</span>
                        <code>{row.temporaryPassword}</code>
                      </span>
                    ) : (
                      <span>
                        <span className="credentials-label">رمز موقت</span>
                        <small>
                          {row.emailSent
                            ? "به ایمیل کاربر ارسال شد."
                            : "ارسال ایمیل انجام نشد؛ با مدیر سامانه تماس بگیرید."}
                        </small>
                      </span>
                    )}
                    {row.temporaryPassword && (
                      <button
                        type="button"
                        className="btn btn-light-outline"
                        onClick={() => {
                          const text = `نام کاربری: ${row.username}\nرمز موقت: ${row.temporaryPassword}`;
                          if (!navigator.clipboard?.writeText) {
                            return notify("کپی در این مرورگر پشتیبانی نمی‌شود.");
                          }
                          navigator.clipboard
                            .writeText(text)
                            .then(() => notify("در حافظه کپی شد."))
                            .catch(() => notify("کپی انجام نشد."));
                        }}
                      >
                        <Icon name="bi-clipboard" /> کپی
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setCredentials(null)}
              >
                متوجه شدم
              </button>
              <button
                type="button"
                className="btn btn-light"
                onClick={() => window.print()}
              >
                <Icon name="bi-printer" /> چاپ
              </button>
            </div>
          </section>
        </div>
      )}
      {toast && (
        <div className="toast-custom">
          <Icon name="bi-check-circle-fill" />
          {toast}
          <button onClick={() => setToast("")}>
            <Icon name="bi-x" />
          </button>
        </div>
      )}
      <button
        type="button"
        className={`help-fab${helpOpen ? " is-open" : ""}`}
        aria-label="راهنما و گزارش مشکل"
        title="راهنما و گزارش مشکل"
        onClick={() => setHelpOpen((current) => !current)}
      >
        <Icon name={helpOpen ? "bi-x-lg" : "bi-life-preserver"} />
        <span className="help-fab-label">راهنما / باگ</span>
      </button>
      <HelpChat open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
