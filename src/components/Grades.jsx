import React, { useEffect, useMemo, useState } from "react";
import { Icon } from "./shared.jsx";
import {
  acknowledgeGradeChange,
  approveGradeSheet,
  clearGradeScore,
  confirmExamScores,
  correctGradeSheet,
  createAcademicTerm,
  createGradeObjection,
  downloadMyTranscriptPdf,
  downloadStudentTranscriptPdf,
  fetchAcademicTerms,
  fetchCumulativeTranscript,
  fetchGradeAnalytics,
  fetchGradeHistory,
  fetchGradeObjections,
  fetchGradeSheet,
  fetchGradeSheetByCourse,
  fetchGradeSheets,
  fetchMyGradeAnalysis,
  fetchMyGradeObjections,
  fetchMyTranscript,
  fetchMyTranscriptTerms,
  fetchTranscriptHistory,
  importExamScores,
  publishGradeSheet,
  reissueTranscript,
  rejectGradeSheet,
  requestGradeChange,
  reviewGradeObjection,
  saveGradeItems,
  saveGradeScores,
  submitGradeSheet,
  updateAcademicTerm,
  updateAcademicStatus,
} from "../api/client.js";

const API_BASE = import.meta.env.VITE_API_URL || "/api";

const STATUS_LABELS = {
  draft: "پیش‌نویس",
  submitted: "در انتظار تأیید",
  approved: "تأییدشده",
  rejected: "نیازمند اصلاح",
  published: "منتشرشده",
};

const STATUS_TONES = {
  draft: "muted",
  submitted: "warning",
  approved: "info",
  rejected: "danger",
  published: "success",
};

const KIND_LABELS = {
  midterm: "میان‌ترم",
  final: "پایان‌ترم",
  project: "پروژه",
  homework: "تمرین",
  quiz: "آزمون",
  lab: "آزمایشگاه",
  participation: "مشارکت",
  other: "سایر",
};

function faNum(value, digits = 2) {
  if (value === null || value === undefined || value === "") return "—";
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return number.toLocaleString("fa-IR", { maximumFractionDigits: digits });
}

function faDate(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleDateString("fa-IR");
  } catch {
    return "—";
  }
}

function faDateTime(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString("fa-IR", {
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return "—";
  }
}

const HISTORY_ACTION_LABELS = {
  save: "ثبت / ویرایش",
  clear: "پاک‌کردن",
  import: "ورود از آزمون",
  attendance: "همگام‌سازی حضور",
  correction: "اصلاح رسمی",
};

const OBJECTION_STATUS_LABELS = {
  pending: "در انتظار بررسی",
  under_review: "در حال بررسی",
  accepted: "پذیرفته‌شده",
  rejected: "ردشده",
  withdrawn: "انصراف",
};

const OBJECTION_STATUS_TONES = {
  pending: "warning",
  under_review: "info",
  accepted: "success",
  rejected: "danger",
  withdrawn: "muted",
};

const ACADEMIC_STATUS_LABELS = {
  active: "در حال تحصیل",
  suspended: "معلق",
  withdrawn: "انصراف از تحصیل",
  graduated: "فارغ‌التحصیل",
};

const ACADEMIC_STANDING_LABELS = {
  good: "وضعیت مطلوب",
  normal: "وضعیت عادی",
  warning: "هشدار آموزشی",
  probation: "مشروطی",
  graduated: "فارغ‌التحصیل",
  unknown: "نامشخص",
};

function statusBadge(status) {
  return (
    <span className={`grade-status grade-status-${STATUS_TONES[status] || "muted"}`}>
      {STATUS_LABELS[status] || status}
    </span>
  );
}

function computeAverage(items, scoreMap) {
  let total = 0;
  let weight = 0;
  let missing = 0;
  for (const item of items) {
    const score = scoreMap[item.id];
    if (score === null || score === undefined || score === "") {
      missing += 1;
      continue;
    }
    total += (Number(score) / Number(item.maxScore)) * 20 * (Number(item.weight) / 100);
    weight += Number(item.weight);
  }
  return {
    average: missing === 0 && items.length && Math.abs(weight - 100) < 0.01 ? Math.round(total * 100) / 100 : null,
    partial: weight > 0 ? Math.round((total * 100) / weight * 100) / 100 : null,
    missing,
  };
}

/* ------------------------ Excel import / export --------------------------- */

async function exportGradebookExcel({ course, items, students, computed, draft }) {
  const XLSX = await import("xlsx-js-style");
  const header = ["شماره دانشجویی", "نام دانشجو", ...items.map((item) => item.title), "نهایی"];
  const rows = students.map((student) => {
    const result = computed[student.id] || {};
    return [
      student.studentNumber || "",
      student.fullName,
      ...items.map((item) => {
        const value = draft[`${student.id}:${item.id}`];
        return value === undefined || value === "" ? "" : Number(value);
      }),
      result.average === null || result.average === undefined ? "" : result.average,
    ];
  });
  const sheet = XLSX.utils.aoa_to_sheet([header, ...rows]);
  sheet["!cols"] = [
    { wch: 16 },
    { wch: 28 },
    ...items.map(() => ({ wch: 14 })),
    { wch: 10 },
  ];
  sheet["!views"] = [{ RTL: true }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "نمرات");
  const safe = String(course?.title || "grades").replace(/[\\/:*?"<>|]+/g, "-");
  XLSX.writeFile(workbook, `نمرات-${safe}.xlsx`);
}

async function parseGradebookFile(file, { students, items }) {
  const XLSX = await import("xlsx-js-style");
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const table = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  if (!table.length) throw new Error("فایل خالی است.");
  const header = (table[0] || []).map((cell) => String(cell).trim());
  const byNumber = new Map(
    students.filter((s) => s.studentNumber).map((s) => [String(s.studentNumber).trim(), s]),
  );
  const byName = new Map(students.map((s) => [String(s.fullName).trim(), s]));

  // Map header columns to components. Fall back to positional order (after the
  // two identity columns) when the header is not recognised.
  const colToItem = new Map();
  items.forEach((item, index) => {
    const found = header.findIndex((cell) => cell && cell === String(item.title).trim());
    colToItem.set(found >= 0 ? found : index + 2, item);
  });

  const scores = [];
  const unknown = [];
  for (let r = 1; r < table.length; r += 1) {
    const row = table[r] || [];
    const number = String(row[0] ?? "").trim();
    const name = String(row[1] ?? "").trim();
    const student = byNumber.get(number) || byName.get(name);
    if (!student) {
      if (number || name) unknown.push(number || name);
      continue;
    }
    for (const [col, item] of colToItem.entries()) {
      const raw = row[col];
      if (raw === "" || raw === null || raw === undefined) continue;
      const value = Number(String(raw).replace(/[٫,/]/g, "."));
      if (!Number.isFinite(value)) continue;
      scores.push({
        studentId: student.id,
        itemId: item.id,
        score: Math.min(Number(item.maxScore), Math.max(0, value)),
      });
    }
  }
  return { scores, unknown };
}

function BarChart({ buckets = [] }) {
  const max = Math.max(1, ...buckets.map((bucket) => bucket.count));
  return (
    <div className="grade-bars" aria-hidden="true">
      {buckets.map((bucket) => (
        <div className="grade-bar" key={`${bucket.from}`}>
          <span style={{ height: `${(bucket.count / max) * 100}%` }} title={`${bucket.count}`} />
          <small>{bucket.from}</small>
        </div>
      ))}
    </div>
  );
}

function RiskBadge({ risk }) {
  if (!risk) return null;
  return (
    <span className={`grade-risk grade-risk-${risk.level}`}>
      ریسک {risk.label} ({faNum(risk.score, 0)})
    </span>
  );
}

/* ------------------------------- term setup ------------------------------- */

export function AcademicTerms({ notify }) {
  const [terms, setTerms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    code: "",
    title: "",
    level: "faculty",
    isCurrent: false,
  });

  async function load() {
    setLoading(true);
    try {
      const data = await fetchAcademicTerms();
      setTerms(data.terms || []);
    } catch (error) {
      notify?.(error.message || "بارگذاری ترم‌ها انجام نشد.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(event) {
    event.preventDefault();
    try {
      await createAcademicTerm({
        code: form.code,
        title: form.title,
        level: form.level,
        isCurrent: form.isCurrent,
      });
      notify?.("ترم تحصیلی ثبت شد.");
      setForm({ code: "", title: "", level: form.level, isCurrent: false });
      await load();
    } catch (error) {
      notify?.(error.message || "ثبت ترم انجام نشد.");
    }
  }

  async function toggle(term, patch) {
    try {
      await updateAcademicTerm(term.id, patch);
      await load();
    } catch (error) {
      notify?.(error.message || "به‌روزرسانی ترم انجام نشد.");
    }
  }

  return (
    <div className="grades-page">
      <header className="grades-hero">
        <div>
          <span className="grades-eyebrow"><i /> تقویم آموزشی</span>
          <h1>ترم‌های تحصیلی</h1>
          <p>ترم‌ها را اینجا تعریف کنید؛ هنگام ساخت درس در بخش «درس‌ها و کلاس‌ها» ترم، واحد و حد قبولی آن را انتخاب می‌کنید.</p>
        </div>
        <span className="grades-hero-mark"><Icon name="bi-calendar-range" /></span>
      </header>

      <form className="content-card grade-term-form" onSubmit={submit}>
        <label className="form-label">
          کد ترم
          <input
            className="form-control"
            value={form.code}
            onChange={(event) => setForm({ ...form, code: event.target.value })}
            placeholder="مثال: 1404-1"
            required
          />
        </label>
        <label className="form-label">
          عنوان ترم
          <input
            className="form-control"
            value={form.title}
            onChange={(event) => setForm({ ...form, title: event.target.value })}
            placeholder="نیم‌سال اول ۱۴۰۴-۱۴۰۵"
            required
          />
        </label>
        <label className="form-label">
          سطح
          <select
            className="form-select"
            value={form.level}
            onChange={(event) => setForm({ ...form, level: event.target.value })}
          >
            <option value="faculty">دانشکده / دانشگاه</option>
            <option value="school">مدرسه</option>
          </select>
        </label>
        <label className="grade-check">
          <input
            type="checkbox"
            checked={form.isCurrent}
            onChange={(event) => setForm({ ...form, isCurrent: event.target.checked })}
          />
          ترم جاری
        </label>
        <button className="btn btn-primary" type="submit">
          <Icon name="bi-plus-lg" /> افزودن ترم
        </button>
      </form>

      <section className="content-card">
        <div className="grade-section-head">
          <h2>ترم‌های ثبت‌شده</h2>
          <small>{faNum(terms.length, 0)} ترم</small>
        </div>
        {loading ? (
          <p className="grade-empty">در حال بارگذاری…</p>
        ) : terms.length === 0 ? (
          <p className="grade-empty">هنوز ترمی ثبت نشده است.</p>
        ) : (
          <div className="grade-table-wrap">
            <table className="grade-table">
              <thead>
                <tr>
                  <th>کد</th>
                  <th>عنوان</th>
                  <th>سطح</th>
                  <th>وضعیت</th>
                  <th>اقدام</th>
                </tr>
              </thead>
              <tbody>
                {terms.map((term) => (
                  <tr key={term.id}>
                    <td>{term.code}</td>
                    <td>{term.title}</td>
                    <td>{term.level === "school" ? "مدرسه" : "دانشکده"}</td>
                    <td>
                      {term.isCurrent ? "جاری" : "—"}
                      {term.isClosed ? " / بسته" : ""}
                    </td>
                    <td className="grade-row-actions">
                      <button
                        type="button"
                        className="btn btn-light-outline btn-sm"
                        onClick={() => toggle(term, { isCurrent: !term.isCurrent })}
                      >
                        {term.isCurrent ? "لغو جاری" : "تعیین جاری"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-light-outline btn-sm"
                        onClick={() => toggle(term, { isClosed: !term.isClosed })}
                      >
                        {term.isClosed ? "بازکردن" : "بستن"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/* -------------------------------- gradebook ------------------------------- */

export function Gradebook({ courses = [], notify }) {
  const courseOptions = courses.filter((course) => course.databaseId);
  const [courseId, setCourseId] = useState(courseOptions[0]?.databaseId || "");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);
  const [itemEditor, setItemEditor] = useState(false);
  const [itemRows, setItemRows] = useState([]);
  const [importItem, setImportItem] = useState("");
  const [importExam, setImportExam] = useState("");
  const [history, setHistory] = useState([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [terms, setTerms] = useState([]);
  const [termFilter, setTermFilter] = useState("all");
  const [attendanceOpen, setAttendanceOpen] = useState(false);
  const [attendanceWeight, setAttendanceWeight] = useState(10);
  const [attendanceMax, setAttendanceMax] = useState(20);
  const [attendanceBusy, setAttendanceBusy] = useState(false);
  const [attendanceResult, setAttendanceResult] = useState(null);
  const [importBusy, setImportBusy] = useState(false);
  const fileInputRef = React.useRef(null);

  useEffect(() => {
    fetchAcademicTerms()
      .then((result) => setTerms(result.terms || []))
      .catch(() => {});
  }, []);

  const termTitleFor = (termId) =>
    terms.find((term) => term.id === termId)?.title || "بدون ترم";

  const filteredCourseOptions =
    termFilter === "all"
      ? courseOptions
      : termFilter === "none"
        ? courseOptions.filter((course) => !course.termId)
        : courseOptions.filter((course) => course.termId === termFilter);

  useEffect(() => {
    if (!courseId) return;
    if (!filteredCourseOptions.some((course) => course.databaseId === courseId)) {
      setCourseId(filteredCourseOptions[0]?.databaseId || "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termFilter]);

  // Group the course picker by term so a teacher with many classes can find the
  // right one quickly.
  const courseOptionGroups = useMemo(() => {
    const map = new Map();
    for (const course of filteredCourseOptions) {
      const key = course.termId || "none";
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(course);
    }
    const groups = [];
    for (const term of terms) {
      if (map.has(term.id))
        groups.push({ key: term.id, title: term.title, courses: map.get(term.id) });
    }
    for (const [key, list] of map.entries()) {
      if (key === "none" || !terms.some((term) => term.id === key))
        groups.push({ key, title: key === "none" ? "بدون ترم" : termTitleFor(key), courses: list });
    }
    return groups;
  }, [filteredCourseOptions, terms]);

  const items = data?.items || [];
  const students = data?.students || [];
  const sheet = data?.sheet;

  async function load(targetId = courseId) {
    if (!targetId) return;
    setLoading(true);
    setHistoryOpen(false);
    setHistory([]);
    try {
      const result = await fetchGradeSheetByCourse(targetId);
      setData(result);
      const next = {};
      for (const score of result.scores || []) {
        next[`${score.studentId}:${score.itemId}`] = String(score.score);
      }
      setDraft(next);
      setItemRows(result.items || []);
    } catch (error) {
      notify?.(error.message || "بارگذاری برگهٔ نمره انجام نشد.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (courseId) load(courseId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId]);

  const computed = useMemo(() => {
    const map = {};
    for (const student of students) {
      const scores = {};
      for (const item of items) {
        const value = draft[`${student.id}:${item.id}`];
        if (value !== undefined && value !== "") scores[item.id] = Number(value);
      }
      map[student.id] = computeAverage(items, scores);
    }
    return map;
  }, [students, items, draft]);

  const locked = sheet && !["draft", "rejected"].includes(sheet.status);

  async function persistScores() {
    if (!sheet) return;
    const attendanceItems = new Set(
      items.filter((item) => item.source === "attendance").map((item) => item.id),
    );
    const scores = [];
    for (const [key, value] of Object.entries(draft)) {
      if (value === "" || value === undefined) continue;
      const [studentId, itemId] = key.split(":");
      // Attendance-derived components are owned by the sync endpoint; saving
      // them here would silently reset their source to "manual".
      if (attendanceItems.has(itemId)) continue;
      scores.push({ studentId, itemId, score: Number(value) });
    }
    if (!scores.length) {
      notify?.("نمره‌ای برای ذخیره وجود ندارد.");
      return;
    }
    setSaving(true);
    try {
      await saveGradeScores(sheet.id, scores);
      notify?.("نمرات ذخیره شد.");
      await load();
    } catch (error) {
      notify?.(error.message || "ذخیرهٔ نمرات انجام نشد.");
    } finally {
      setSaving(false);
    }
  }

  async function submitSheet() {
    if (!sheet) return;
    if (!window.confirm("پس از ارسال، ویرایش نمره تا تأیید یا درخواست مدیر ممکن نیست. ادامه می‌دهید؟"))
      return;
    try {
      await submitGradeSheet(sheet.id);
      notify?.("برگه برای تأیید مدیر ارسال شد.");
      await load();
    } catch (error) {
      notify?.(error.message || "ارسال برگه انجام نشد.");
    }
  }

  async function clearScore(student, item) {
    if (!sheet) return;
    if (
      !window.confirm(
        `نمرهٔ «${student.fullName}» در مؤلفهٔ «${item.title}» پاک شود؟`,
      )
    )
      return;
    try {
      await clearGradeScore(sheet.id, student.id, item.id);
      notify?.("نمره پاک شد.");
      await load();
    } catch (error) {
      notify?.(error.message || "پاک‌کردن نمره انجام نشد.");
    }
  }

  async function toggleHistory() {
    if (!sheet) return;
    if (historyOpen) {
      setHistoryOpen(false);
      return;
    }
    try {
      const result = await fetchGradeHistory(sheet.id);
      setHistory(result.history || []);
      setHistoryOpen(true);
    } catch (error) {
      notify?.(error.message || "بارگذاری تاریخچهٔ نمره انجام نشد.");
    }
  }

  async function ackChange() {
    try {
      await acknowledgeGradeChange(sheet.id);
      notify?.("تغییر درخواستی مدیر تأیید شد؛ اکنون می‌توانید نمرات را اصلاح کنید.");
      await load();
    } catch (error) {
      notify?.(error.message || "تأیید درخواست انجام نشد.");
    }
  }

  async function persistItems() {
    if (!courseId) return;
    try {
      await saveGradeItems(
        courseId,
        itemRows.map((item, index) => ({
          ...(item.id ? { id: item.id } : {}),
          title: item.title,
          kind: item.kind,
          weight: Number(item.weight),
          maxScore: Number(item.maxScore),
          source: item.source || "manual",
          examId: item.examId || null,
          position: index + 1,
        })),
      );
      notify?.("مؤلفه‌های نمره ذخیره شد.");
      setItemEditor(false);
      await load();
    } catch (error) {
      notify?.(error.message || "ذخیرهٔ مؤلفه‌ها انجام نشد.");
    }
  }

  function addItem() {
    setItemRows((current) => [
      ...current,
      { title: "", kind: "other", weight: 10, maxScore: 20, source: "manual" },
    ]);
  }

  async function runImport() {
    if (!importExam || !importItem) {
      notify?.("آزمون و مؤلفهٔ مقصد را انتخاب کنید.");
      return;
    }
    try {
      const result = await importExamScores(sheet.id, importExam, importItem);
      notify?.(`${faNum(result.imported, 0)} نمرهٔ آزمون وارد شد؛ آن را بررسی و تأیید کنید.`);
      await load();
    } catch (error) {
      notify?.(error.message || "ورود نمرهٔ آزمون انجام نشد.");
    }
  }

  async function confirmExam() {
    if (!importItem) return;
    try {
      const result = await confirmExamScores(sheet.id, importItem);
      notify?.(`${faNum(result.confirmed, 0)} نمرهٔ آزمون تأیید شد.`);
      await load();
    } catch (error) {
      notify?.(error.message || "تأیید نمرات آزمون انجام نشد.");
    }
  }

  async function exportScores() {
    if (!data || !sheet) return;
    try {
      await exportGradebookExcel({
        course: data.course,
        items,
        students,
        computed,
        draft,
      });
      notify?.("فایل اکسل نمرات ساخته شد.");
    } catch (error) {
      notify?.(error.message || "ساخت فایل اکسل انجام نشد.");
    }
  }

  async function importFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !sheet) return;
    setImportBusy(true);
    try {
      const { scores, unknown } = await parseGradebookFile(file, { students, items });
      if (!scores.length)
        throw new Error("هیچ نمره‌ای برای وارد کردن پیدا نشد. قالب فایل خروجی را رعایت کنید.");
      await saveGradeScores(sheet.id, scores);
      notify?.(
        `${faNum(scores.length, 0)} نمره از فایل وارد شد.` +
          (unknown.length ? ` ${unknown.length.toLocaleString("fa-IR")} سطر ناشناس نادیده گرفته شد.` : ""),
      );
      await load();
    } catch (error) {
      notify?.(error.message || "ورود نمرات از فایل انجام نشد.");
    } finally {
      setImportBusy(false);
    }
  }

  async function syncAttendance() {
    if (!sheet) return;
    const weight = Number(attendanceWeight);
    if (!(weight > 0) || weight > 100) {
      notify?.("وزن مؤلفهٔ حضور باید بین ۰ و ۱۰۰ باشد.");
      return;
    }
    setAttendanceBusy(true);
    try {
      const result = await syncAttendanceComponent(sheet.id, {
        weight,
        maxScore: Number(attendanceMax) || 20,
      });
      setAttendanceResult(result);
      notify?.(
        `مؤلفهٔ حضور برای ${faNum(result.synced, 0)} دانشجو بر اساس ${faNum(result.sessions, 0)} جلسه محاسبه شد.`,
      );
      await load();
    } catch (error) {
      notify?.(error.message || "محاسبهٔ مؤلفهٔ حضور انجام نشد.");
    } finally {
      setAttendanceBusy(false);
    }
  }

  const hasAttendanceItem = items.some((item) => item.source === "attendance");

  const totalWeight = itemRows.reduce((sum, item) => sum + Number(item.weight || 0), 0);

  return (
    <div className="grades-page">
      <header className="grades-hero">
        <div>
          <span className="grades-eyebrow"><i /> ارزیابی تحصیلی</span>
          <h1>ثبت نمرات</h1>
          <p>مؤلفه‌های وزن‌دار را تعریف کنید، نمرهٔ همهٔ دانشجویان را ثبت و سپس برای تأیید مدیر ارسال کنید.</p>
        </div>
        <span className="grades-hero-mark"><Icon name="bi-clipboard-data" /></span>
      </header>

      <section className="content-card grade-toolbar">
        <label className="form-label">
          <Icon name="bi-funnel" /> فیلتر ترم
          <select
            className="form-select"
            value={termFilter}
            onChange={(event) => setTermFilter(event.target.value)}
          >
            <option value="all">همهٔ ترم‌ها</option>
            {terms.map((term) => (
              <option key={term.id} value={term.id}>
                {term.title}
                {term.isCurrent ? " (جاری)" : ""}
                {term.isClosed ? " (بسته)" : ""}
              </option>
            ))}
            <option value="none">بدون ترم</option>
          </select>
        </label>
        <label className="form-label">
          درس
          <select
            className="form-select"
            value={courseId}
            onChange={(event) => setCourseId(event.target.value)}
          >
            <option value="">انتخاب درس…</option>
            {courseOptionGroups.map((group) => (
              <optgroup key={group.key} label={group.title}>
                {group.courses.map((course) => (
                  <option key={course.databaseId} value={course.databaseId}>
                    {course.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {sheet && (
          <div className="grade-toolbar-meta">
            {statusBadge(sheet.status)}
            <small>نسخهٔ {faNum(sheet.version, 0)}</small>
            {sheet.publishedAt && <small>انتشار: {faDate(sheet.publishedAt)}</small>}
          </div>
        )}
        <div className="grade-toolbar-actions">
          <button className="btn btn-light-outline" type="button" onClick={() => setItemEditor((v) => !v)} disabled={!sheet || locked}>
            <Icon name="bi-sliders" /> مؤلفه‌ها
          </button>
          <button
            className={`btn ${attendanceOpen ? "btn-primary" : "btn-light-outline"}`}
            type="button"
            onClick={() => setAttendanceOpen((value) => !value)}
            disabled={!sheet || locked}
          >
            <Icon name="bi-calendar-check" /> مؤلفهٔ حضور
          </button>
          <button className="btn btn-light-outline" type="button" onClick={exportScores} disabled={!sheet || !students.length}>
            <Icon name="bi-file-earmark-excel" /> خروجی اکسل
          </button>
          <button
            className="btn btn-light-outline"
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={!sheet || locked || importBusy}
          >
            <Icon name="bi-upload" /> ورود از اکسل
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            hidden
            onChange={importFile}
          />
          <button className="btn btn-light-outline" type="button" onClick={() => load()} disabled={!sheet}>
            <Icon name="bi-arrow-clockwise" /> بازخوانی
          </button>
          <button
            className={`btn ${historyOpen ? "btn-primary" : "btn-light-outline"}`}
            type="button"
            onClick={toggleHistory}
            disabled={!sheet}
          >
            <Icon name="bi-clock-history" /> تاریخچه
          </button>
        </div>
      </section>

      {sheet?.changeRequest && (
        <section className="content-card grade-alert grade-alert-warning">
          <div>
            <strong>درخواست تغییر از سوی مدیر</strong>
            <p>{sheet.changeRequest}</p>
            <small>زمان: {faDate(sheet.changeRequestedAt)}</small>
          </div>
          {sheet.teacherChangeAckAt ? (
            <span className="grade-ack">این درخواست تأیید شده است.</span>
          ) : (
            <button className="btn btn-primary" type="button" onClick={ackChange}>
              <Icon name="bi-check2-circle" /> مطالعه کردم و تأیید می‌کنم
            </button>
          )}
        </section>
      )}

      {sheet?.rejectionReason && (
        <section className="content-card grade-alert grade-alert-danger">
          <strong>برگه رد شده است</strong>
          <p>{sheet.rejectionReason}</p>
        </section>
      )}

      {itemEditor && (
        <section className="content-card">
          <div className="grade-section-head">
            <h2>مؤلفه‌های نمره</h2>
            <small className={Math.abs(totalWeight - 100) > 0.01 ? "grade-weight-bad" : "grade-weight-ok"}>
              مجموع وزن: {faNum(totalWeight)}٪
            </small>
          </div>
          <div className="grade-table-wrap">
            <table className="grade-table">
              <thead>
                <tr>
                  <th>عنوان</th>
                  <th>نوع</th>
                  <th>وزن (٪)</th>
                  <th>حداکثر نمره</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {itemRows.map((item, index) => (
                  <tr key={item.id || `new-${index}`}>
                    <td>
                      <input
                        className="form-control"
                        value={item.title}
                        onChange={(event) => {
                          const next = [...itemRows];
                          next[index] = { ...next[index], title: event.target.value };
                          setItemRows(next);
                        }}
                      />
                    </td>
                    <td>
                      <select
                        className="form-select"
                        value={item.kind}
                        onChange={(event) => {
                          const next = [...itemRows];
                          next[index] = { ...next[index], kind: event.target.value };
                          setItemRows(next);
                        }}
                      >
                        {Object.entries(KIND_LABELS).map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        className="form-control"
                        value={item.weight}
                        onChange={(event) => {
                          const next = [...itemRows];
                          next[index] = { ...next[index], weight: event.target.value };
                          setItemRows(next);
                        }}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        className="form-control"
                        value={item.maxScore}
                        onChange={(event) => {
                          const next = [...itemRows];
                          next[index] = { ...next[index], maxScore: event.target.value };
                          setItemRows(next);
                        }}
                      />
                    </td>
                    <td>
                      <button
                        className="icon-button"
                        type="button"
                        aria-label="حذف مؤلفه"
                        onClick={() => setItemRows(itemRows.filter((_, i) => i !== index))}
                      >
                        <Icon name="bi-trash" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grade-toolbar-actions">
            <button className="btn btn-light-outline" type="button" onClick={addItem}>
              <Icon name="bi-plus-lg" /> افزودن مؤلفه
            </button>
            <button className="btn btn-primary" type="button" onClick={persistItems}>
              <Icon name="bi-save" /> ذخیرهٔ مؤلفه‌ها
            </button>
          </div>
        </section>
      )}

      {attendanceOpen && (
        <section className="content-card grade-attendance-panel">
          <div className="grade-section-head">
            <h2><Icon name="bi-calendar-check" /> مؤلفهٔ نمره بر اساس حضور</h2>
            {hasAttendanceItem && <small>این درس مؤلفهٔ حضور دارد؛ محاسبهٔ مجدد نمرات را به‌روز می‌کند.</small>}
          </div>
          <p className="grade-attendance-hint">
            درصد حضور از جلسات ثبت‌شدهٔ درس محاسبه می‌شود (حاضر، تأخیر و موجه کامل؛
            ترک کلاس نیمه؛ غایب صفر). سپس به‌صورت خودکار به نمره تبدیل و ثبت می‌گردد.
          </p>
          <div className="grade-attendance-controls">
            <label className="form-label">
              وزن مؤلفه (٪)
              <input
                type="number"
                min="0.5"
                max="100"
                step="0.5"
                className="form-control"
                value={attendanceWeight}
                onChange={(event) => setAttendanceWeight(event.target.value)}
              />
            </label>
            <label className="form-label">
              حداکثر نمره
              <input
                type="number"
                min="1"
                max="1000"
                step="0.5"
                className="form-control"
                value={attendanceMax}
                onChange={(event) => setAttendanceMax(event.target.value)}
              />
            </label>
            <button
              className="btn btn-primary"
              type="button"
              onClick={syncAttendance}
              disabled={attendanceBusy || !sheet}
            >
              <Icon name="bi-arrow-repeat" />
              {attendanceBusy ? "در حال محاسبه…" : hasAttendanceItem ? "به‌روزرسانی نمرات حضور" : "ساخت مؤلفهٔ حضور"}
            </button>
          </div>
          {attendanceResult && (
            <div className="grade-attendance-result">
              <small>
                {faNum(attendanceResult.sessions, 0)} جلسه • {faNum(attendanceResult.synced, 0)} دانشجو
              </small>
              <div className="grade-table-wrap">
                <table className="grade-table">
                  <thead>
                    <tr>
                      <th>دانشجو</th>
                      <th>درصد حضور</th>
                      <th>نمره</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attendanceResult.attendance.map((row) => (
                      <tr key={row.studentId}>
                        <td>{row.fullName}</td>
                        <td>{faNum(row.percent)}٪</td>
                        <td>{faNum(row.score)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {historyOpen && (
        <section className="content-card grade-history">
          <div className="grade-section-head">
            <h2>تاریخچهٔ تغییر نمره</h2>
            <small>{faNum(history.length, 0)} رویداد</small>
          </div>
          {history.length ? (
            <div className="grade-table-wrap">
              <table className="grade-table grade-history-table">
                <thead>
                  <tr>
                    <th>زمان</th>
                    <th>دانشجو</th>
                    <th>مؤلفه</th>
                    <th>نمرهٔ قبلی</th>
                    <th>نمرهٔ جدید</th>
                    <th>اقدام</th>
                    <th>کاربر</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((row) => (
                    <tr key={row.id}>
                      <td><small>{faDateTime(row.createdAt)}</small></td>
                      <td>{row.studentName || "—"}</td>
                      <td>{row.itemTitle || "—"}</td>
                      <td>{row.oldScore === null ? "—" : faNum(row.oldScore)}</td>
                      <td>{row.newScore === null ? "—" : faNum(row.newScore)}</td>
                      <td>
                        <span className={`grade-history-action grade-history-${row.action}`}>
                          {HISTORY_ACTION_LABELS[row.action] || row.action}
                        </span>
                      </td>
                      <td>{row.changedByName || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="grade-empty">هنوز تغییری در نمرات این درس ثبت نشده است.</p>
          )}
        </section>
      )}

      {loading ? (
        <p className="grade-empty">در حال بارگذاری برگه…</p>
      ) : !sheet ? (
        <p className="grade-empty">برای شروع یک درس انتخاب کنید.</p>
      ) : (
        <>
          {items.length > 0 && data?.exams?.length > 0 && !locked && (
            <section className="content-card grade-import">
              <strong><Icon name="bi-journal-check" /> ورود خودکار نمرهٔ آزمون</strong>
              <div className="grade-import-row">
                <select className="form-select" value={importExam} onChange={(e) => setImportExam(e.target.value)}>
                  <option value="">انتخاب آزمون…</option>
                  {data.exams.map((exam) => (
                    <option key={exam.id} value={exam.id}>{exam.title}</option>
                  ))}
                </select>
                <select className="form-select" value={importItem} onChange={(e) => setImportItem(e.target.value)}>
                  <option value="">مؤلفهٔ مقصد…</option>
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>{item.title}</option>
                  ))}
                </select>
                <button className="btn btn-light-outline" type="button" onClick={runImport}>
                  <Icon name="bi-download" /> وارد کردن
                </button>
                <button className="btn btn-light-outline" type="button" onClick={confirmExam} disabled={!importItem}>
                  <Icon name="bi-check2-all" /> تأیید نمرات آزمون
                </button>
              </div>
              <small>نمرهٔ آزمون به‌صورت رسمی نیست تا وقتی شما آن را تأیید کنید.</small>
            </section>
          )}

          <section className="content-card">
            <div className="grade-section-head">
              <h2>ماتریس نمرات</h2>
              <small>{faNum(students.length, 0)} دانشجو • {faNum(items.length, 0)} مؤلفه</small>
            </div>
            <div className="grade-table-wrap">
              <table className="grade-table grade-score-table">
                <thead>
                  <tr>
                    <th className="grade-sticky-col">دانشجو</th>
                    {items.map((item) => (
                      <th key={item.id}>
                        {item.title}
                        <small>{faNum(item.weight, 0)}٪</small>
                        {item.source === "attendance" && (
                          <small className="grade-item-source">حضور</small>
                        )}
                      </th>
                    ))}
                    <th>نهایی</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((student) => {
                    const result = computed[student.id] || {};
                    return (
                      <tr key={student.id}>
                        <td className="grade-sticky-col">
                          <strong>{student.fullName}</strong>
                          <small>{student.studentNumber}</small>
                        </td>
                        {items.map((item) => {
                          const key = `${student.id}:${item.id}`;
                          const score = data.scores.find(
                            (row) => row.studentId === student.id && row.itemId === item.id,
                          );
                          const unconfirmed = score && !score.confirmed;
                          return (
                            <td key={item.id} className={unconfirmed ? "grade-unconfirmed" : ""}>
                              <div className="grade-score-cell">
                                <input
                                  type="number"
                                  min="0"
                                  max={item.maxScore}
                                  step="0.25"
                                  className="form-control grade-score-input"
                                  value={draft[key] ?? ""}
                                  placeholder={
                                    item.source === "attendance" ? "از حضور" : "تعیین‌نشده"
                                  }
                                  disabled={locked || item.source === "attendance"}
                                  title={
                                    item.source === "attendance"
                                      ? "این نمره از سامانهٔ حضور محاسبه می‌شود."
                                      : undefined
                                  }
                                  onChange={(event) => {
                                    const value = event.target.value;
                                    const clamped =
                                      value === ""
                                        ? ""
                                        : String(Math.min(Number(item.maxScore), Math.max(0, Number(value))));
                                    setDraft((current) => ({ ...current, [key]: clamped }));
                                  }}
                                />
                                {score && !locked && item.source !== "attendance" && (
                                  <button
                                    className="grade-score-clear"
                                    type="button"
                                    title="پاک‌کردن نمره"
                                    aria-label={`پاک‌کردن نمرهٔ ${student.fullName} در ${item.title}`}
                                    onClick={() => clearScore(student, item)}
                                  >
                                    <Icon name="bi-x-lg" />
                                  </button>
                                )}
                              </div>
                            </td>
                          );
                        })}
                        <td>
                          <strong className={result.average === null ? "grade-pending" : ""}>
                            {result.average === null ? "تعیین‌نشده" : faNum(result.average)}
                          </strong>
                          {result.missing > 0 && <small>{faNum(result.missing, 0)} باقی‌مانده</small>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="grade-toolbar-actions grade-submit-row">
              <button className="btn btn-light-outline" type="button" onClick={persistScores} disabled={locked || saving}>
                <Icon name="bi-save" /> {saving ? "در حال ذخیره…" : "ذخیرهٔ نمرات"}
              </button>
              <button className="btn btn-primary" type="button" onClick={submitSheet} disabled={locked}>
                <Icon name="bi-send-check" /> ارسال برای تأیید مدیر
              </button>
              {locked && <small className="grade-lock-note">این برگه در وضعیت «{STATUS_LABELS[sheet.status]}» قفل است.</small>}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/* ------------------------------ approvals --------------------------------- */

export function GradeApprovals({ notify }) {
  const [sheets, setSheets] = useState([]);
  const [target, setTarget] = useState(null);
  const [data, setData] = useState(null);
  const [reason, setReason] = useState("");
  const [mode, setMode] = useState("");

  async function load() {
    try {
      const result = await fetchGradeSheets();
      setSheets(result.sheets || []);
    } catch (error) {
      notify?.(error.message || "بارگذاری برگه‌ها انجام نشد.");
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function open(sheet) {
    setTarget(sheet);
    setMode("");
    setReason("");
    try {
      const detail = await fetchGradeSheet(sheet.id);
      setData(detail);
    } catch (error) {
      notify?.(error.message || "بارگذاری جزئیات انجام نشد.");
    }
  }

  async function run(action, override) {
    const activeTarget = override || target;
    if (!activeTarget) return;
    try {
      if (action === "approve") await approveGradeSheet(activeTarget.id);
      else if (action === "reject") {
        if (reason.trim().length < 5) {
          notify?.("دلیل رد را بنویسید (حداقل ۵ نویسه).");
          return;
        }
        await rejectGradeSheet(activeTarget.id, reason.trim());
      } else if (action === "change") {
        if (reason.trim().length < 5) {
          notify?.("توضیح تغییر را بنویسید (حداقل ۵ نویسه).");
          return;
        }
        await requestGradeChange(activeTarget.id, reason.trim());
      } else if (action === "publish") {
        if (!window.confirm("انتشار کارنامه نهایی و تغییرناپذیر می‌شود. ادامه می‌دهید؟")) return;
        await publishGradeSheet(activeTarget.id);
      }
      notify?.("عملیات انجام شد.");
      setMode("");
      setReason("");
      setTarget(null);
      setData(null);
      await load();
    } catch (error) {
      notify?.(error.message || "عملیات انجام نشد.");
    }
  }

  const pending = sheets.filter((sheet) => sheet.status === "submitted");
  const approved = sheets.filter((sheet) => sheet.status === "approved");

  return (
    <div className="grades-page">
      <header className="grades-hero">
        <div>
          <span className="grades-eyebrow"><i /> نظارت آموزشی</span>
          <h1>تأیید نمرات</h1>
          <p>برگه‌های ارسال‌شده را بررسی کنید. برای تغییر نمره، توضیح الزامی است و استاد باید آن را تأیید کند.</p>
        </div>
        <span className="grades-hero-mark"><Icon name="bi-patch-check" /></span>
      </header>

      {!target ? (
        <>
          <section className="content-card">
            <div className="grade-section-head">
              <h2>در انتظار تأیید</h2>
              <small>{faNum(pending.length, 0)} برگه</small>
            </div>
            {pending.length === 0 ? (
              <p className="grade-empty">برگه‌ای در انتظار تأیید نیست.</p>
            ) : (
              <div className="grade-sheet-list">
                {pending.map((sheet) => (
                  <button key={sheet.id} type="button" className="grade-sheet-item" onClick={() => open(sheet)}>
                    <div>
                      <strong>{sheet.courseTitle}</strong>
                      <small>{sheet.teacherName} • {sheet.termTitle || "بدون ترم"}</small>
                    </div>
                    <span>{statusBadge(sheet.status)}</span>
                    <Icon name="bi-chevron-left" />
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="content-card">
            <div className="grade-section-head">
              <h2>آمادهٔ انتشار</h2>
              <small>{faNum(approved.length, 0)} برگه</small>
            </div>
            {approved.length === 0 ? (
              <p className="grade-empty">برگهٔ تأییدشده‌ای در انتظار انتشار نیست.</p>
            ) : (
              <div className="grade-sheet-list">
                {approved.map((sheet) => (
                  <div key={sheet.id} className="grade-sheet-item grade-sheet-static">
                    <div>
                      <strong>{sheet.courseTitle}</strong>
                      <small>{sheet.teacherName} • {sheet.termTitle || "بدون ترم"}</small>
                    </div>
                    <button className="btn btn-primary btn-sm" type="button" onClick={() => { setTarget(sheet); run("publish", sheet); }}>
                      <Icon name="bi-broadcast" /> انتشار
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          <section className="content-card grade-review-head">
            <div>
              <button className="btn btn-light-outline btn-sm" type="button" onClick={() => { setTarget(null); setData(null); }}>
                <Icon name="bi-arrow-right" /> بازگشت
              </button>
              <h2>{target.courseTitle}</h2>
              <small>{target.teacherName} • {target.termTitle || "بدون ترم"} • {statusBadge(target.status)}</small>
            </div>
            <div className="grade-toolbar-actions">
              {target.status === "submitted" && (
                <>
                  <button className="btn btn-primary" type="button" onClick={() => run("approve")}>
                    <Icon name="bi-check2-circle" /> تأیید
                  </button>
                  <button className="btn btn-light-outline" type="button" onClick={() => setMode("change")}>
                    <Icon name="bi-pencil-square" /> درخواست تغییر
                  </button>
                  <button className="btn btn-light-outline grade-danger" type="button" onClick={() => setMode("reject")}>
                    <Icon name="bi-x-circle" /> رد
                  </button>
                </>
              )}
              {target.status === "approved" && (
                <button className="btn btn-primary" type="button" onClick={() => run("publish")}>
                  <Icon name="bi-broadcast" /> انتشار نهایی
                </button>
              )}
            </div>
          </section>

          {(mode === "change" || mode === "reject") && (
            <section className="content-card">
              <label className="form-label">
                {mode === "change" ? "توضیح تغییر مورد نظر (استاد باید آن را تأیید کند)" : "دلیل رد برگه"}
                <textarea
                  className="form-control"
                  rows={3}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
              <div className="grade-toolbar-actions">
                <button className="btn btn-primary" type="button" onClick={() => run(mode)}>
                  ثبت
                </button>
                <button className="btn btn-light-outline" type="button" onClick={() => setMode("")}>
                  انصراف
                </button>
              </div>
            </section>
          )}

          {data && (
            <section className="content-card">
              <div className="grade-table-wrap">
                <table className="grade-table grade-score-table">
                  <thead>
                    <tr>
                      <th className="grade-sticky-col">دانشجو</th>
                      {data.items.map((item) => (
                        <th key={item.id}>{item.title}<small>{faNum(item.weight, 0)}٪</small></th>
                      ))}
                      <th>نهایی</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.students.map((student) => {
                      const result = data.computed.find((row) => row.studentId === student.id);
                      return (
                        <tr key={student.id}>
                          <td className="grade-sticky-col">
                            <strong>{student.fullName}</strong>
                            <small>{student.studentNumber}</small>
                          </td>
                          {data.items.map((item) => {
                            const score = data.scores.find(
                              (row) => row.studentId === student.id && row.itemId === item.id,
                            );
                            return <td key={item.id}>{score ? faNum(score.score) : "تعیین‌نشده"}</td>;
                          })}
                          <td><strong>{result?.average === null || result?.average === undefined ? "تعیین‌نشده" : faNum(result.average)}</strong></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

/* ------------------------------- analytics -------------------------------- */

export function GradeAnalytics({ notify }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [terms, setTerms] = useState([]);
  const [termId, setTermId] = useState("");

  async function load(selected = termId) {
    setLoading(true);
    try {
      const result = await fetchGradeAnalytics(selected ? { termId: selected } : {});
      setData(result);
    } catch (error) {
      notify?.(error.message || "بارگذاری تحلیل انجام نشد.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchAcademicTerms()
      .then((result) => setTerms(result.terms || []))
      .catch(() => {});
    load("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="grades-page">
      <header className="grades-hero">
        <div>
          <span className="grades-eyebrow"><i /> تحلیل وضعیت</span>
          <h1>تحلیل نمرات</h1>
          <p>میانگین، نرخ قبولی، توزیع نمرات، ریسک تحصیلی و کیفیت مؤلفه‌ها را یک‌جا ببینید.</p>
        </div>
        <span className="grades-hero-mark"><Icon name="bi-graph-up" /></span>
      </header>

      <section className="content-card grade-toolbar">
        <label className="form-label">
          ترم
          <select className="form-select" value={termId} onChange={(event) => { setTermId(event.target.value); load(event.target.value); }}>
            <option value="">همهٔ ترم‌ها</option>
            {terms.map((term) => (
              <option key={term.id} value={term.id}>{term.title}</option>
            ))}
          </select>
        </label>
        <button className="btn btn-light-outline" type="button" onClick={() => load()}>
          <Icon name="bi-arrow-clockwise" /> به‌روزرسانی
        </button>
      </section>

      {loading ? (
        <p className="grade-empty">در حال محاسبه…</p>
      ) : !data || data.kpis.publishedSheets === 0 ? (
        <p className="grade-empty">هنوز کارنامهٔ منتشرشده‌ای برای تحلیل وجود ندارد.</p>
      ) : (
        <>
          <div className="grade-kpis">
            <article><span>میانگین کل</span><strong>{faNum(data.kpis.overallAverage)}</strong></article>
            <article><span>نرخ قبولی</span><strong>{faNum(data.kpis.overallPassRate)}٪</strong></article>
            <article><span>دانشجویان</span><strong>{faNum(data.kpis.students, 0)}</strong></article>
            <article><span>برگهٔ منتشرشده</span><strong>{faNum(data.kpis.publishedSheets, 0)}</strong></article>
            <article><span>در انتظار تأیید</span><strong>{faNum(data.kpis.pendingSheets, 0)}</strong></article>
          </div>

          <section className="content-card">
            <div className="grade-section-head"><h2>وضعیت درس‌ها</h2></div>
            <div className="grade-table-wrap">
              <table className="grade-table">
                <thead>
                  <tr><th>درس</th><th>استاد</th><th>میانگین</th><th>میانه</th><th>نرخ قبولی</th><th>تعداد</th><th>توزیع</th></tr>
                </thead>
                <tbody>
                  {data.courses.map((course) => (
                    <tr key={course.sheetId}>
                      <td>{course.title}</td>
                      <td>{course.teacherName}</td>
                      <td>{faNum(course.average)}</td>
                      <td>{faNum(course.median)}</td>
                      <td>{faNum(course.passRate)}٪</td>
                      <td>{faNum(course.count, 0)}</td>
                      <td><BarChart buckets={course.histogram} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="content-card">
            <div className="grade-section-head">
              <h2>ریسک تحصیلی دانشجویان</h2>
              <small>کم {faNum(data.risks.low, 0)} • متوسط {faNum(data.risks.medium, 0)} • زیاد {faNum(data.risks.high, 0)} • بحرانی {faNum(data.risks.critical, 0)}</small>
            </div>
            <div className="grade-table-wrap">
              <table className="grade-table">
                <thead>
                  <tr><th>دانشجو</th><th>معدل</th><th>واحد گذرانده</th><th>صدک</th><th>ریسک</th><th>دلیل</th></tr>
                </thead>
                <tbody>
                  {[...data.students].sort((a, b) => b.risk.score - a.risk.score).map((student) => (
                    <tr key={student.studentId}>
                      <td><strong>{student.fullName}</strong><small>{student.studentNumber}</small></td>
                      <td>{faNum(student.gpa)}</td>
                      <td>{faNum(student.passedCredits)}</td>
                      <td>{faNum(student.percentile)}٪</td>
                      <td><RiskBadge risk={student.risk} /></td>
                      <td><small>{student.risk.reasons.join("، ")}</small></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="content-card">
            <div className="grade-section-head"><h2>تحلیل مؤلفه‌ها</h2></div>
            <div className="grade-table-wrap">
              <table className="grade-table">
                <thead>
                  <tr><th>درس</th><th>مؤلفه</th><th>میانگین</th><th>سختی</th><th>تمایز</th></tr>
                </thead>
                <tbody>
                  {data.itemStats.map((item, index) => (
                    <tr key={`${item.sheetId}-${index}`}>
                      <td>{item.courseTitle}</td>
                      <td>{item.itemTitle}</td>
                      <td>{faNum(item.average)}</td>
                      <td>{faNum(item.difficulty)}</td>
                      <td>{faNum(item.discrimination)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/* --------------------------- student transcript --------------------------- */

function TranscriptDocument({ data, photo, student }) {
  const payload = data.payload || {};
  const courses = data.courses || [];
  const s = payload.student || {};
  const orgName = payload.organization?.name || "دانشکده / مدرسه";
  const verifyUrl = `${API_BASE}/transcripts/qr/${encodeURIComponent(data.verificationCode)}`;
  return (
    <div className="transcript-print-root" dir="rtl">
      <header className="trp-header">
        <div className="trp-brand">
          <span className="trp-logo"><Icon name="bi-mortarboard-fill" /></span>
          <div>
            <strong>{orgName}</strong>
            <small>سامانهٔ هوشمند آموزشی حضوربان</small>
          </div>
        </div>
        <div className="trp-title">
          <span>کارنامهٔ تحصیلی</span>
          <h2>{payload.term?.title || "—"}</h2>
        </div>
        <div className="trp-code">
          <small>کد اعتبارسنجی</small>
          <strong>{data.verificationCode}</strong>
          <small>تاریخ صدور: {faDate(data.issuedAt)}</small>
          <span className="trp-version">
            نسخهٔ {faNum(data.version || 1, 0)}
            {data.status === "superseded" ? " (بایگانی‌شده)" : ""}
          </span>
        </div>
      </header>

      {data.correctionReason || data.reissueReason ? (
        <p className="trp-correction-note">
          <Icon name="bi-info-circle" />{" "}
          {data.correctionReason || data.reissueReason}
        </p>
      ) : null}

      <section className="trp-student">
        <div className="trp-photo">
          {photo ? <img src={photo} alt={s.fullName || student?.name || "دانشجو"} /> : <Icon name="bi-person-bounding-box" />}
        </div>
        <div className="trp-student-grid">
          <div><span>نام و نام خانوادگی</span><strong>{s.fullName || "—"}</strong></div>
          <div><span>شمارهٔ دانشجویی</span><strong>{s.studentNumber || "—"}</strong></div>
          <div><span>رشته / پایه</span><strong>{s.major || "—"}</strong></div>
          <div><span>ترم</span><strong>{payload.term?.title || "—"}</strong></div>
          <div><span>معدل ترم</span><strong>{faNum(payload.gpa)}</strong></div>
          <div><span>وضعیت تحصیل</span><strong>{ACADEMIC_STATUS_LABELS[payload.academicStatus] || "در حال تحصیل"}</strong></div>
          <div><span>واحد گذرانده</span><strong>{faNum(payload.passedCredits)} از {faNum(payload.totalCredits)}</strong></div>
        </div>
      </section>

      <table className="trp-table">
        <thead>
          <tr>
            <th>#</th>
            <th>نام درس</th>
            <th>واحد</th>
            <th>مؤلفه‌ها</th>
            <th>نمرهٔ نهایی</th>
            <th>وضعیت</th>
          </tr>
        </thead>
        <tbody>
          {courses.map((course, index) => (
            <tr key={course.courseId}>
              <td>{faNum(index + 1, 0)}</td>
              <td className="trp-course-name">{course.title}<small>{course.code}</small></td>
              <td>{faNum(course.credits, 1)}</td>
              <td className="trp-items">
                {course.items.map((item) => (
                  <span key={item.title}>{item.title}: <b>{item.score === null ? "تعیین‌نشده" : faNum(item.score)}</b></span>
                ))}
              </td>
              <td><strong>{faNum(course.average)}</strong></td>
              <td>{course.passed === null ? "—" : course.passed ? "قبول" : "مشروط"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="trp-summary">
        <div><span>معدل وزنی ترم</span><strong>{faNum(payload.gpa)}</strong></div>
        <div><span>مجموع واحد</span><strong>{faNum(payload.totalCredits)}</strong></div>
        <div><span>واحد قبولی</span><strong>{faNum(payload.passedCredits)}</strong></div>
        <div><span>تعداد درس</span><strong>{faNum(courses.length, 0)}</strong></div>
      </section>

      <footer className="trp-footer">
        <div className="trp-seal">
          <div className="trp-seal-ring">
            <span>مهر</span>
            <strong>{orgName}</strong>
            <small>{payload.term?.title}</small>
          </div>
        </div>
        <div className="trp-sign">
          <span>امضای الکترونیکی استاد</span>
          <strong>{courses[0]?.teacherName || "—"}</strong>
          <small>تاریخ: {faDate(data.issuedAt)}</small>
        </div>
        <div className="trp-sign">
          <span>امضای الکترونیکی مدیر</span>
          <strong>مدیر آموزش</strong>
          <small>تاریخ: {faDate(data.issuedAt)}</small>
        </div>
        <div className="trp-qr">
          <img src={verifyUrl} alt="QR اعتبارسنجی" />
          <small>اسکن برای استعلام</small>
        </div>
      </footer>
      <p className="trp-note">
        این کارنامه به‌صورت الکترونیکی امضا شده است. اصالت آن از طریق کد {data.verificationCode} قابل استعلام است.
        هرگونه تغییر در متن، امضا را باطل می‌کند.
        {data.pki?.algorithm ? ` امضای نامتقارن: ${data.pki.algorithm} · شناسهٔ کلید: ${data.pki.kid}` : ""}
      </p>
    </div>
  );
}

export function StudentTranscript({ notify, student, photo }) {
  const [terms, setTerms] = useState([]);
  const [termId, setTermId] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [objections, setObjections] = useState([]);
  const [objectionOpen, setObjectionOpen] = useState(false);
  const [objectionForm, setObjectionForm] = useState({
    courseId: "",
    itemId: "",
    requestedScore: "",
    reason: "",
  });
  const [objectionBusy, setObjectionBusy] = useState(false);
  const [objectionError, setObjectionError] = useState("");

  useEffect(() => {
    let active = true;
    fetchMyTranscriptTerms()
      .then((result) => {
        if (!active) return;
        const list = result.terms || [];
        setTerms(list);
        if (list[0]) setTermId(list[0].id);
      })
      .catch((err) => active && setError(err.message || "بارگذاری کارنامه انجام نشد."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!termId) return;
    let active = true;
    setLoading(true);
    setError("");
    fetchMyTranscript(termId)
      .then((result) => active && setData(result))
      .catch((err) => active && setError(err.message || "کارنامه‌ای برای این ترم منتشر نشده است."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [termId]);

  const loadObjections = () => {
    fetchMyGradeObjections()
      .then((result) => setObjections(result.objections || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadObjections();
  }, []);

  const termObjections = useMemo(
    () => objections.filter((item) => item.termId === termId),
    [objections, termId],
  );

  const selectedCourse = data?.courses?.find(
    (course) => course.sheetId === objectionForm.courseId,
  );

  function openObjection() {
    const firstCourse = data?.courses?.[0];
    setObjectionForm({
      courseId: firstCourse?.sheetId || "",
      itemId: firstCourse?.items?.[0]?.id || "",
      requestedScore: "",
      reason: "",
    });
    setObjectionError("");
    setObjectionOpen(true);
  }

  function changeObjectionCourse(sheetId) {
    const course = data?.courses?.find((row) => row.sheetId === sheetId);
    setObjectionForm((current) => ({
      ...current,
      courseId: sheetId,
      itemId: course?.items?.[0]?.id || "",
    }));
  }

  async function submitObjection(event) {
    event.preventDefault();
    if (!selectedCourse) return;
    const item = selectedCourse.items.find(
      (row) => row.id === objectionForm.itemId,
    );
    if (!item) {
      setObjectionError("یک مؤلفهٔ نمره را انتخاب کنید.");
      return;
    }
    if (!objectionForm.reason.trim()) {
      setObjectionError("دلیل اعتراض را بنویسید.");
      return;
    }
    const score = objectionForm.requestedScore === ""
      ? null
      : Number(objectionForm.requestedScore);
    if (score !== null && (score < 0 || score > Number(item.maxScore))) {
      setObjectionError("نمرهٔ درخواستی باید بین صفر و سقف مؤلفه باشد.");
      return;
    }
    setObjectionBusy(true);
    setObjectionError("");
    try {
      await createGradeObjection({
        sheetId: selectedCourse.sheetId,
        itemId: item.id,
        requestedScore: score,
        reason: objectionForm.reason.trim(),
      });
      setObjectionOpen(false);
      loadObjections();
      notify?.("اعتراض شما ثبت شد و در صف بررسی مدیر قرار گرفت.");
    } catch (err) {
      setObjectionError(err.message || "ثبت اعتراض انجام نشد.");
    } finally {
      setObjectionBusy(false);
    }
  }

  async function downloadPdf() {
    if (!termId) return;
    setPdfBusy(true);
    try {
      const term = terms.find((row) => row.id === termId);
      await downloadMyTranscriptPdf(
        termId,
        `transcript-${student?.id || termId}-${term?.code || termId}.pdf`,
      );
    } catch (err) {
      notify?.(err.message || "دریافت PDF انجام نشد.");
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <div className="transcript-tab">
      <div className="content-card grade-toolbar transcript-toolbar no-print">
        <label className="form-label">
          ترم
          <select className="form-select" value={termId} onChange={(event) => setTermId(event.target.value)}>
            {terms.length === 0 && <option value="">کارنامه‌ای موجود نیست</option>}
            {terms.map((term) => (
              <option key={term.id} value={term.id}>{term.title}</option>
            ))}
          </select>
        </label>
        <div className="grade-toolbar-actions">
          <button className="btn btn-primary" type="button" onClick={downloadPdf} disabled={!data || pdfBusy}>
            <Icon name="bi-file-earmark-pdf" /> {pdfBusy ? "در حال دریافت…" : "دانلود PDF رسمی"}
          </button>
          <button className="btn btn-light-outline" type="button" onClick={() => window.print()} disabled={!data}>
            <Icon name="bi-printer" /> چاپ
          </button>
          <button className="btn btn-light-outline" type="button" onClick={openObjection} disabled={!data || !data.courses?.length}>
            <Icon name="bi-exclamation-diamond" /> اعتراض به نمره
          </button>
        </div>
      </div>

      {objectionOpen && (
        <form className="content-card grade-panel no-print" onSubmit={submitObjection}>
          <div className="grade-section-head">
            <h2>ثبت اعتراض به نمره</h2>
            <small>پس از بررسی مدیر، در صورت پذیرش، نمره اصلاح و نسخهٔ جدید کارنامه صادر می‌شود.</small>
          </div>
          <div className="grade-objection-form">
            <label className="form-label">
              درس
              <select className="form-select" value={objectionForm.courseId} onChange={(event) => changeObjectionCourse(event.target.value)}>
                {(data?.courses || []).map((course) => (
                  <option key={course.sheetId} value={course.sheetId}>{course.title}</option>
                ))}
              </select>
            </label>
            <label className="form-label">
              مؤلفه
              <select
                className="form-select"
                value={objectionForm.itemId}
                onChange={(event) => setObjectionForm((current) => ({ ...current, itemId: event.target.value }))}
              >
                {(selectedCourse?.items || []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title} (نمرهٔ فعلی: {item.score === null ? "ثبت‌نشده" : faNum(item.score)} از {faNum(item.maxScore)})
                  </option>
                ))}
              </select>
            </label>
            <label className="form-label">
              نمرهٔ درخواستی
              <input
                className="form-control"
                type="number"
                min="0"
                max={selectedCourse?.items?.find((row) => row.id === objectionForm.itemId)?.maxScore || 20}
                step="0.25"
                value={objectionForm.requestedScore}
                onChange={(event) => setObjectionForm((current) => ({ ...current, requestedScore: event.target.value }))}
                placeholder="مثلاً 18.5"
              />
            </label>
            <label className="form-label grade-objection-reason">
              دلیل اعتراض
              <textarea
                className="form-control"
                rows={3}
                value={objectionForm.reason}
                onChange={(event) => setObjectionForm((current) => ({ ...current, reason: event.target.value }))}
                placeholder="دلیل اعتراض و مستندات خود را بنویسید (حداقل ۱۰ نویسه)."
              />
            </label>
          </div>
          {objectionError && <p className="grade-form-error">{objectionError}</p>}
          <div className="grade-toolbar-actions">
            <button className="btn btn-primary" type="submit" disabled={objectionBusy}>
              {objectionBusy ? "در حال ثبت…" : "ثبت اعتراض"}
            </button>
            <button className="btn btn-light-outline" type="button" onClick={() => setObjectionOpen(false)}>
              انصراف
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="grade-empty">در حال بارگذاری کارنامه…</p>
      ) : error ? (
        <section className="content-card grade-alert grade-alert-warning">
          <strong>کارنامه در دسترس نیست</strong>
          <p>{error}</p>
        </section>
      ) : data ? (
        <TranscriptDocument data={data} photo={photo} student={student} />
      ) : (
        <p className="grade-empty">پس از تأیید و انتشار نمرات، کارنامهٔ شما اینجا نمایش داده می‌شود.</p>
      )}

      {termObjections.length > 0 && (
        <section className="content-card grade-panel no-print">
          <div className="grade-section-head"><h2>اعتراض‌های ثبت‌شدهٔ این ترم</h2></div>
          <div className="grade-table-wrap">
            <table className="grade-table">
              <thead>
                <tr>
                  <th>درس</th>
                  <th>مؤلفه</th>
                  <th>نمرهٔ فعلی</th>
                  <th>نمرهٔ درخواستی</th>
                  <th>وضعیت</th>
                  <th>پاسخ</th>
                </tr>
              </thead>
              <tbody>
                {termObjections.map((item) => (
                  <tr key={item.id}>
                    <td>{item.courseTitle}</td>
                    <td>{item.itemTitle || "نمرهٔ نهایی"}</td>
                    <td>{faNum(item.currentScore)}</td>
                    <td>{faNum(item.requestedScore)}</td>
                    <td>
                      <span className={`grade-status grade-status-${OBJECTION_STATUS_TONES[item.status] || "muted"}`}>
                        {OBJECTION_STATUS_LABELS[item.status] || item.status}
                      </span>
                    </td>
                    <td>{item.response || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

/* -------------------------- student analysis ------------------------------ */

export function StudentGradeAnalysis({ notify }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchMyGradeAnalysis()
      .then((result) => active && setData(result))
      .catch((error) => notify?.(error.message || "بارگذاری تحلیل انجام نشد."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) return <p className="grade-empty">در حال تحلیل وضعیت…</p>;
  if (!data?.available)
    return (
      <section className="content-card grade-alert grade-alert-warning">
        <strong>تحلیلی در دسترس نیست</strong>
        <p>{data?.message || "پس از انتشار اولین کارنامه، تحلیل وضعیت شما نمایش داده می‌شود."}</p>
      </section>
    );

  return (
    <div className="grade-analysis">
      <section className="content-card grade-analysis-hero">
        <div>
          <span className="grades-eyebrow"><i /> تحلیل وضعیت</span>
          <h2>وضعیت تحصیلی {data.student.fullName}</h2>
          <p>این تحلیل بر پایهٔ معدل وزن‌دار، روند ترم‌ها و نمرات درس‌ها ساخته می‌شود و دلیل هر هشدار شفاف است.</p>
        </div>
        <RiskBadge risk={data.risk} />
      </section>

      <div className="grade-kpis">
        <article><span>معدل کل</span><strong>{faNum(data.cumulative.gpa)}</strong></article>
        <article><span>واحد گذرانده</span><strong>{faNum(data.cumulative.passedCredits)}</strong></article>
        <article><span>صدک کلاس</span><strong>{faNum(data.cumulative.percentile)}٪</strong></article>
        <article><span>روند</span><strong>{data.trend.label}</strong></article>
      </div>

      <section className="content-card">
        <div className="grade-section-head"><h2>دلیل شاخص ریسک</h2></div>
        <ul className="grade-reasons">
          {data.risk.reasons.map((reason) => <li key={reason}><Icon name="bi-info-circle" /> {reason}</li>)}
        </ul>
      </section>

      <section className="content-card">
        <div className="grade-section-head"><h2>توصیه‌های عملی</h2></div>
        <ul className="grade-advice">
          {data.recommendations.map((item) => (
            <li key={item.text} className={`grade-advice-${item.tone}`}>{item.text}</li>
          ))}
        </ul>
      </section>

      <section className="content-card">
        <div className="grade-section-head"><h2>معدل ترم‌ها</h2></div>
        <div className="grade-table-wrap">
          <table className="grade-table">
            <thead>
              <tr><th>ترم</th><th>معدل</th><th>واحد</th><th>قوی‌ترین درس</th><th>ضعیف‌ترین درس</th></tr>
            </thead>
            <tbody>
              {data.terms.map((term) => (
                <tr key={term.termId || term.termTitle}>
                  <td>{term.termTitle}</td>
                  <td><strong>{faNum(term.gpa)}</strong></td>
                  <td>{faNum(term.passedCredits)} / {faNum(term.totalCredits)}</td>
                  <td>{term.strongest ? `${term.strongest.title} (${faNum(term.strongest.average)})` : "—"}</td>
                  <td>{term.weakest ? `${term.weakest.title} (${faNum(term.weakest.average)})` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* ---------------------- cumulative transcript (admin) -------------------- */

export function CumulativeTranscripts({ students = [], notify }) {
  const [query, setQuery] = useState("");
  const [studentId, setStudentId] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [statusBusy, setStatusBusy] = useState(false);
  const [historyBusy, setHistoryBusy] = useState("");
  const [correction, setCorrection] = useState(null);
  const [correctionBusy, setCorrectionBusy] = useState(false);
  const [correctionError, setCorrectionError] = useState("");
  const [history, setHistory] = useState([]);

  const filtered = useMemo(() => {
    const needle = query.trim();
    if (!needle) return students.slice(0, 30);
    return students
      .filter(
        (student) =>
          student.name?.includes(needle) || String(student.id).includes(needle),
      )
      .slice(0, 30);
  }, [students, query]);

  async function load(target = studentId) {
    if (!target) {
      notify?.("یک دانشجو را انتخاب کنید.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      setData(await fetchCumulativeTranscript(target));
      fetchTranscriptHistory(target)
        .then((result) => setHistory(result.transcripts || []))
        .catch(() => setHistory([]));
    } catch (err) {
      setData(null);
      setError(err.message || "بارگذاری کارنامهٔ تجمعی انجام نشد.");
    } finally {
      setLoading(false);
    }
  }

  async function saveAcademicStatus(status) {
    if (!studentId || !data) return;
    setStatusBusy(true);
    try {
      await updateAcademicStatus(studentId, status);
      await load(studentId);
      notify?.("وضعیت تحصیل دانشجو به‌روزرسانی شد.");
    } catch (err) {
      notify?.(err.message || "به‌روزرسانی وضعیت تحصیل انجام نشد.");
    } finally {
      setStatusBusy(false);
    }
  }

  async function downloadTermPdf(term) {
    if (!studentId || !term.termId) {
      notify?.("برای این ترم کارنامهٔ رسمی موجود نیست.");
      return;
    }
    setHistoryBusy(`pdf:${term.termId}`);
    try {
      await downloadStudentTranscriptPdf(
        studentId,
        term.termId,
        `transcript-${data?.student?.studentNumber || studentId}-${term.termCode || term.termId}.pdf`,
      );
    } catch (err) {
      notify?.(err.message || "دریافت PDF انجام نشد.");
    } finally {
      setHistoryBusy("");
    }
  }

  async function reissue(term) {
    if (!term.termId) return;
    const reason =
      typeof window !== "undefined"
        ? window.prompt("دلیل صدور نسخهٔ جدید کارنامه را بنویسید:")
        : "";
    if (!reason || reason.trim().length < 5) return;
    setHistoryBusy(`reissue:${term.termId}`);
    try {
      await reissueTranscript(studentId, term.termId, reason.trim());
      await load(studentId);
      notify?.("نسخهٔ جدید کارنامه صادر شد.");
    } catch (err) {
      notify?.(err.message || "صدور نسخهٔ جدید انجام نشد.");
    } finally {
      setHistoryBusy("");
    }
  }

  async function openCorrection(term, course) {
    if (!course.sheetId) {
      notify?.("برگهٔ این درس پیدا نشد.");
      return;
    }
    setCorrectionError("");
    setCorrection({
      term,
      course,
      detail: null,
      studentId: "",
      itemId: "",
      score: "",
      reason: "",
    });
    try {
      const detail = await fetchGradeSheet(course.sheetId);
      setCorrection((current) =>
        current && current.course.sheetId === course.sheetId
          ? {
              ...current,
              detail,
              studentId: detail.students?.[0]?.id || "",
              itemId: detail.items?.[0]?.id || "",
            }
          : current,
      );
    } catch (err) {
      setCorrectionError(err.message || "بارگذاری برگهٔ نمره انجام نشد.");
    }
  }

  async function submitCorrection(event) {
    event.preventDefault();
    if (!correction?.detail) return;
    if (!correction.studentId || !correction.itemId) {
      setCorrectionError("دانشجو و مؤلفه را انتخاب کنید.");
      return;
    }
    if (!correction.reason.trim()) {
      setCorrectionError("دلیل اصلاح رسمی را بنویسید.");
      return;
    }
    setCorrectionBusy(true);
    setCorrectionError("");
    try {
      const payload = {
        reason: correction.reason.trim(),
        changes: [
          {
            studentId: correction.studentId,
            itemId: correction.itemId,
            score:
              correction.score === "" ? null : Number(correction.score),
          },
        ],
      };
      const result = await correctGradeSheet(correction.course.sheetId, payload);
      setCorrection(null);
      await load(studentId);
      notify?.(
        `اصلاح رسمی ثبت شد (نسخهٔ ${result.version}). ${result.reissuedTranscripts ? "کارنامهٔ جدید صادر شد." : ""}`,
      );
    } catch (err) {
      setCorrectionError(err.message || "اصلاح رسمی انجام نشد.");
    } finally {
      setCorrectionBusy(false);
    }
  }

  return (
    <div className="grades-page cumulative-transcript-page">
      <header className="grades-hero">
        <div>
          <span className="grades-eyebrow"><i /> بایگانی تحصیلی</span>
          <h1>کارنامهٔ تجمعی دانشجو</h1>
          <p>همهٔ ترم‌های منتشرشده در یک نما، همراه با معدل تجمعی و نسخهٔ قابل چاپ برای بایگانی.</p>
        </div>
        <span className="grades-hero-mark"><Icon name="bi-journal-text" /></span>
      </header>

      <section className="content-card grade-toolbar cumulative-toolbar no-print">
        <label className="form-label">
          جست‌وجوی دانشجو
          <input
            className="form-control"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="نام یا شمارهٔ دانشجویی"
          />
        </label>
        <label className="form-label">
          دانشجو
          <select
            className="form-select"
            value={studentId}
            onChange={(event) => {
              setStudentId(event.target.value);
              if (event.target.value) load(event.target.value);
            }}
          >
            <option value="">— انتخاب دانشجو —</option>
            {filtered.map((student) => (
              <option key={student.databaseId} value={student.databaseId}>
                {student.name} ({student.id})
              </option>
            ))}
          </select>
        </label>
        <div className="grade-toolbar-actions">
          <button className="btn btn-primary" type="button" onClick={() => load()} disabled={loading}>
            <Icon name="bi-arrow-clockwise" /> {loading ? "در حال بارگذاری…" : "نمایش کارنامه"}
          </button>
          <button
            className="btn btn-light-outline"
            type="button"
            onClick={() => window.print()}
            disabled={!data || !data.terms.length}
          >
            <Icon name="bi-printer" /> چاپ / PDF
          </button>
        </div>
      </section>

      {correction && (
        <form className="content-card grade-panel no-print" onSubmit={submitCorrection}>
          <div className="grade-section-head">
            <h2>اصلاح رسمی نمره — {correction.course.title}</h2>
            <button className="btn btn-light-outline btn-sm" type="button" onClick={() => setCorrection(null)}>
              بستن
            </button>
          </div>
          <p className="grade-attendance-hint">
            اصلاح رسمی نمرهٔ منتشرشده را در جای خود بازنویسی نمی‌کند؛ یک نسخهٔ جدید امضاشدهٔ برگه و کارنامه صادر می‌شود و نسخهٔ قبلی در بایگانی می‌ماند.
          </p>
          {!correction.detail ? (
            <p className="grade-empty">در حال بارگذاری برگهٔ نمره…</p>
          ) : (
            <>
              <div className="grade-objection-form">
                <label className="form-label">
                  دانشجو
                  <select
                    className="form-select"
                    value={correction.studentId}
                    onChange={(event) => setCorrection((current) => ({ ...current, studentId: event.target.value }))}
                  >
                    {(correction.detail.students || []).map((row) => (
                      <option key={row.id} value={row.id}>{row.fullName} ({row.studentNumber})</option>
                    ))}
                  </select>
                </label>
                <label className="form-label">
                  مؤلفه
                  <select
                    className="form-select"
                    value={correction.itemId}
                    onChange={(event) => setCorrection((current) => ({ ...current, itemId: event.target.value }))}
                  >
                    {(correction.detail.items || []).map((item) => (
                      <option key={item.id} value={item.id}>{item.title} (سقف {faNum(item.maxScore)})</option>
                    ))}
                  </select>
                </label>
                <label className="form-label">
                  نمرهٔ جدید
                  <input
                    className="form-control"
                    type="number"
                    min="0"
                    step="0.25"
                    value={correction.score}
                    onChange={(event) => setCorrection((current) => ({ ...current, score: event.target.value }))}
                    placeholder="خالی = پاک‌کردن نمره"
                  />
                </label>
                <label className="form-label grade-objection-reason">
                  دلیل اصلاح
                  <textarea
                    className="form-control"
                    rows={2}
                    value={correction.reason}
                    onChange={(event) => setCorrection((current) => ({ ...current, reason: event.target.value }))}
                    placeholder="مستند اصلاح رسمی (حداقل ۵ نویسه)."
                  />
                </label>
              </div>
              {correctionError && <p className="grade-form-error">{correctionError}</p>}
              <div className="grade-toolbar-actions">
                <button className="btn btn-primary" type="submit" disabled={correctionBusy}>
                  {correctionBusy ? "در حال ثبت…" : "ثبت اصلاح رسمی و صدور نسخهٔ جدید"}
                </button>
              </div>
            </>
          )}
        </form>
      )}

      {error && (
        <section className="content-card grade-alert grade-alert-warning no-print">
          <strong>کارنامه در دسترس نیست</strong>
          <p>{error}</p>
        </section>
      )}

      {!data ? (
        <p className="grade-empty no-print">برای مشاهده، یک دانشجو را انتخاب کنید.</p>
      ) : !data.terms.length ? (
        <section className="content-card grade-alert grade-alert-warning no-print">
          <strong>هنوز کارنامه‌ای منتشر نشده است</strong>
          <p>پس از تأیید و انتشار برگه‌های نمره، کارنامهٔ تجمعی این دانشجو ساخته می‌شود.</p>
        </section>
      ) : (
        <div className="cumulative-document">
          <header className="cumulative-head">
            <div>
              <h2>{data.organization.name}</h2>
              <p>کارنامهٔ تجمعی تحصیلی</p>
            </div>
            <div className="cumulative-meta">
              <span>تاریخ چاپ: {faDate(data.generatedAt)}</span>
              <span>تعداد ترم: {faNum(data.terms.length, 0)}</span>
            </div>
          </header>

          <section className="cumulative-student">
            <div><span>نام و نام خانوادگی</span><strong>{data.student.fullName}</strong></div>
            <div><span>شمارهٔ دانشجویی</span><strong>{data.student.studentNumber || "—"}</strong></div>
            <div><span>رشته / پایه</span><strong>{data.student.major || "—"}</strong></div>
            <div>
              <span>وضعیت تحصیل</span>
              <strong>{ACADEMIC_STATUS_LABELS[data.student.academicStatus] || "در حال تحصیل"}</strong>
              <small className="cumulative-standing">
                {ACADEMIC_STANDING_LABELS[data.student.academicStanding] || "نامشخص"}
              </small>
            </div>
            <div className="no-print cumulative-status-control">
              <span>تغییر وضعیت اعلامی</span>
              <select
                className="form-select form-select-sm"
                value={data.student.academicStatus}
                disabled={statusBusy}
                onChange={(event) => saveAcademicStatus(event.target.value)}
              >
                {Object.entries(ACADEMIC_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
          </section>

          {data.terms.map((term) => (
            <section className="cumulative-term" key={term.termId || term.termTitle}>
              <div className="cumulative-term-head">
                <h3>{term.termTitle}</h3>
                <small>
                  معدل ترم: <strong>{faNum(term.gpa)}</strong> · واحد: {faNum(term.passedCredits)} از{" "}
                  {faNum(term.totalCredits)}
                  {term.transcript ? (
                    <> · نسخهٔ کارنامه: <strong>{faNum(term.transcript.version, 0)}</strong> · کد: {term.transcript.verificationCode}</>
                  ) : (
                    <> · کارنامهٔ رسمی صادر نشده</>
                  )}
                </small>
                <div className="cumulative-term-actions no-print">
                  <button
                    className="btn btn-light-outline btn-sm"
                    type="button"
                    onClick={() => downloadTermPdf(term)}
                    disabled={!term.transcript || historyBusy === `pdf:${term.termId}`}
                  >
                    <Icon name="bi-file-earmark-pdf" /> PDF
                  </button>
                  <button
                    className="btn btn-light-outline btn-sm"
                    type="button"
                    onClick={() => reissue(term)}
                    disabled={!term.transcript || historyBusy === `reissue:${term.termId}`}
                  >
                    <Icon name="bi-arrow-repeat" /> نسخهٔ جدید
                  </button>
                </div>
              </div>
              <table className="grade-table cumulative-table">
                <thead>
                  <tr>
                    <th>کد</th>
                    <th>نام درس</th>
                    <th>واحد</th>
                    <th>استاد</th>
                    <th>نمره</th>
                    <th>وضعیت</th>
                    <th className="no-print">عملیات</th>
                  </tr>
                </thead>
                <tbody>
                  {term.courses.map((course) => (
                    <tr key={course.sheetId || course.courseId}>
                      <td>{course.code}</td>
                      <td>{course.title}</td>
                      <td>{faNum(course.credits, 1)}</td>
                      <td>{course.teacherName || "—"}</td>
                      <td><strong>{faNum(course.average)}</strong></td>
                      <td>
                        {course.passed === null
                          ? "—"
                          : course.passed
                            ? "قبول"
                            : "مشروط"}
                      </td>
                      <td className="no-print">
                        <button
                          className="btn btn-light-outline btn-sm"
                          type="button"
                          onClick={() => openCorrection(term, course)}
                        >
                          <Icon name="bi-pencil-square" /> اصلاح رسمی
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}

          <section className="cumulative-summary">
            <div><span>معدل تجمعی</span><strong>{faNum(data.cumulative.gpa)}</strong></div>
            <div><span>مجموع واحد</span><strong>{faNum(data.cumulative.totalCredits)}</strong></div>
            <div><span>واحد قبولی</span><strong>{faNum(data.cumulative.passedCredits)}</strong></div>
            <div><span>درس‌های نمره‌دار</span><strong>{faNum(data.cumulative.gradedCourses, 0)}</strong></div>
          </section>

          <footer className="cumulative-footer">
            <span>مهر و امضای مدیر آموزش</span>
            <span>{data.organization.name}</span>
          </footer>
        </div>
      )}
    </div>
  );
}

/* ----------------------- grade objections (admin) ------------------------- */

export function GradeObjections({ notify }) {
  const [statusFilter, setStatusFilter] = useState("pending");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reviewing, setReviewing] = useState(null);
  const [form, setForm] = useState({ decision: "accept", response: "" });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  const load = async (status = statusFilter) => {
    setLoading(true);
    setError("");
    try {
      const result = await fetchGradeObjections(status === "all" ? undefined : status);
      setRows(result.objections || []);
    } catch (err) {
      setError(err.message || "بارگذاری اعتراض‌ها انجام نشد.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(statusFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  function startReview(row) {
    setReviewing(row);
    setForm({ decision: "accept", response: "" });
    setFormError("");
  }

  async function submitReview(event) {
    event.preventDefault();
    if (!reviewing) return;
    if (
      form.decision === "accept" &&
      (!reviewing.itemId || reviewing.requestedScore === null)
    ) {
      setFormError(
        "برای پذیرش، اعتراض باید مؤلفه و نمرهٔ درخواستی داشته باشد. در غیر این صورت آن را رد کنید.",
      );
      return;
    }
    setBusy(true);
    setFormError("");
    try {
      const result = await reviewGradeObjection(reviewing.id, {
        decision: form.decision,
        response: form.response.trim() || undefined,
      });
      setReviewing(null);
      await load(statusFilter);
      notify?.(
        form.decision === "accept"
          ? `اعتراض پذیرفته شد. نسخهٔ ${result.correction?.version || ""} برگه ثبت شد${result.reissuedTranscripts ? " و کارنامهٔ جدید صادر شد." : "."}`
          : "وضعیت اعتراض به‌روزرسانی شد.",
      );
    } catch (err) {
      setFormError(err.message || "بررسی اعتراض انجام نشد.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grades-page">
      <header className="grades-hero">
        <div>
          <span className="grades-eyebrow"><i /> رسیدگی آموزشی</span>
          <h1>اعتراض‌های نمره</h1>
          <p>درخواست‌های دانشجویان دربارهٔ نمرهٔ مؤلفه‌ها. پذیرش اعتراض، اصلاح رسمی و نسخهٔ جدید کارنامه را به‌صورت خودکار ثبت می‌کند.</p>
        </div>
        <span className="grades-hero-mark"><Icon name="bi-exclamation-diamond" /></span>
      </header>

      <section className="content-card grade-toolbar no-print">
        <label className="form-label">
          وضعیت
          <select
            className="form-select"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="pending">در انتظار بررسی</option>
            <option value="under_review">در حال بررسی</option>
            <option value="accepted">پذیرفته‌شده</option>
            <option value="rejected">ردشده</option>
            <option value="all">همه</option>
          </select>
        </label>
        <div className="grade-toolbar-actions">
          <button className="btn btn-light-outline" type="button" onClick={() => load(statusFilter)} disabled={loading}>
            <Icon name="bi-arrow-clockwise" /> بازخوانی
          </button>
        </div>
      </section>

      {error && (
        <section className="content-card grade-alert grade-alert-warning">
          <strong>خطا</strong>
          <p>{error}</p>
        </section>
      )}

      {loading ? (
        <p className="grade-empty">در حال بارگذاری اعتراض‌ها…</p>
      ) : rows.length === 0 ? (
        <p className="grade-empty">اعتراضی با این وضعیت ثبت نشده است.</p>
      ) : (
        <section className="content-card grade-panel">
          <div className="grade-table-wrap">
            <table className="grade-table">
              <thead>
                <tr>
                  <th>دانشجو</th>
                  <th>درس</th>
                  <th>مؤلفه</th>
                  <th>نمرهٔ فعلی</th>
                  <th>نمرهٔ درخواستی</th>
                  <th>دلیل</th>
                  <th>وضعیت</th>
                  <th>تاریخ</th>
                  <th>عملیات</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.studentName}</strong>
                      <small className="grade-objection-sub">{row.studentNumber}</small>
                    </td>
                    <td>{row.courseTitle}</td>
                    <td>{row.itemTitle || "نمرهٔ نهایی"}</td>
                    <td>{faNum(row.currentScore)}</td>
                    <td>{faNum(row.requestedScore)}</td>
                    <td className="grade-objection-reason-cell">{row.reason}</td>
                    <td>
                      <span className={`grade-status grade-status-${OBJECTION_STATUS_TONES[row.status] || "muted"}`}>
                        {OBJECTION_STATUS_LABELS[row.status] || row.status}
                      </span>
                    </td>
                    <td>{faDate(row.createdAt)}</td>
                    <td>
                      {["pending", "under_review"].includes(row.status) ? (
                        <button className="btn btn-sm btn-primary" type="button" onClick={() => startReview(row)}>
                          بررسی
                        </button>
                      ) : (
                        <span className="grade-objection-sub">{row.response || "—"}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {reviewing && (
        <form className="content-card grade-panel no-print" onSubmit={submitReview}>
          <div className="grade-section-head">
            <h2>بررسی اعتراض {reviewing.studentName}</h2>
            <button className="btn btn-light-outline btn-sm" type="button" onClick={() => setReviewing(null)}>
              بستن
            </button>
          </div>
          <p className="grade-attendance-hint">{reviewing.reason}</p>
          <div className="grade-objection-form">
            <label className="form-label">
              تصمیم
              <select
                className="form-select"
                value={form.decision}
                onChange={(event) => setForm((current) => ({ ...current, decision: event.target.value }))}
              >
                <option value="accept">پذیرش و اصلاح رسمی نمره</option>
                <option value="reject">رد اعتراض</option>
                <option value="under_review">در حال بررسی</option>
              </select>
            </label>
            <label className="form-label">
              نمرهٔ درخواستی دانشجو
              <input className="form-control" value={faNum(reviewing.requestedScore)} readOnly />
            </label>
            <label className="form-label grade-objection-reason">
              پاسخ به دانشجو
              <textarea
                className="form-control"
                rows={2}
                value={form.response}
                onChange={(event) => setForm((current) => ({ ...current, response: event.target.value }))}
                placeholder="پاسخ یا توضیح برای دانشجو (اختیاری)."
              />
            </label>
          </div>
          {formError && <p className="grade-form-error">{formError}</p>}
          <div className="grade-toolbar-actions">
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? "در حال ثبت…" : "ثبت تصمیم"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
