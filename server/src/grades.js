// Pure grade & transcript math.
//
// Everything here is intentionally free of database and Express imports so the
// same rules are used by the API, the tests and (conceptually) the UI. Scores
// are on a 0..20 scale and every course carries credits, which makes the
// weighted GPA work for schools and universities alike.

export const GRADE_MIN = 0;
export const GRADE_MAX = 20;
export const DEFAULT_PASSING_SCORE = 10;

export function round2(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.round((number + Number.EPSILON) * 100) / 100;
}

export function clamp(value, min = 0, max = 1) {
  const number = Number(value);
  if (!Number.isFinite(number)) return min;
  return Math.min(max, Math.max(min, number));
}

function finite(value, fallback = null) {
  if (value === null || value === undefined || value === "") return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

/** Normalise a grade-item list coming from the DB or an API body. */
export function normalizeItems(items = []) {
  return items.map((item, index) => ({
    id: String(item.id ?? item.gradeItemId ?? index),
    title: String(item.title || "").trim(),
    kind: String(item.kind || "other"),
    weight: finite(item.weight, 0),
    maxScore: finite(item.maxScore ?? item.max_score, GRADE_MAX),
    position: finite(item.position, index),
  }));
}

/**
 * Components must have a positive weight and the weights must add up to 100.
 * Returns a structured result instead of throwing so the API can show a precise
 * message and the UI can highlight the offending row.
 */
export function validateWeights(items = []) {
  const normalized = normalizeItems(items);
  if (!normalized.length)
    return { ok: false, reason: "no-items", totalWeight: 0, message: "هیچ مؤلفهٔ نمره‌ای تعریف نشده است." };
  let total = 0;
  for (const item of normalized) {
    if (!(item.weight > 0))
      return {
        ok: false,
        reason: "non-positive-weight",
        totalWeight: total,
        itemId: item.id,
        message: `وزن «${item.title}» باید بزرگ‌تر از صفر باشد.`,
      };
    if (!(item.maxScore > 0))
      return {
        ok: false,
        reason: "invalid-max-score",
        totalWeight: total,
        itemId: item.id,
        message: `حداکثر نمرهٔ «${item.title}» معتبر نیست.`,
      };
    total += item.weight;
  }
  total = round2(total);
  if (Math.abs(total - 100) > 0.01)
    return {
      ok: false,
      reason: "weight-sum",
      totalWeight: total,
      message: `مجموع وزن‌ها باید ۱۰۰ باشد؛ مجموع فعلی ${total} است.`,
    };
  return { ok: true, totalWeight: total };
}

/**
 * Weighted score of one course on the 0..20 scale.
 *
 * `scores` maps grade-item id to the raw score. A component without a score is
 * "تعیین‌نشده" and makes the official average `null`; `partialAverage` still
 * gives the teacher a live preview based on the components filled so far.
 */
export function computeCourseAverage(items = [], scores = {}) {
  const normalized = normalizeItems(items);
  let weighted = 0;
  let presentWeight = 0;
  const missing = [];
  const breakdown = [];

  for (const item of normalized) {
    const raw = finite(scores[item.id], null);
    const normalisedScore =
      raw === null ? null : clamp(raw / item.maxScore, 0, 1) * GRADE_MAX;
    if (normalisedScore === null) {
      missing.push(item.id);
      breakdown.push({
        id: item.id,
        title: item.title,
        weight: item.weight,
        rawScore: null,
        score: null,
      });
      continue;
    }
    weighted += normalisedScore * (item.weight / 100);
    presentWeight += item.weight;
    breakdown.push({
      id: item.id,
      title: item.title,
      weight: item.weight,
      rawScore: raw,
      score: round2(normalisedScore),
    });
  }

  const totalWeight = round2(normalized.reduce((sum, item) => sum + item.weight, 0));
  const presentationComplete =
    normalized.length > 0 && missing.length === 0 && Math.abs(totalWeight - 100) <= 0.01;

  return {
    average: presentationComplete ? round2(weighted) : null,
    partialAverage: presentWeight > 0 ? round2((weighted / presentWeight) * 100) : null,
    completed: normalized.length - missing.length,
    total: normalized.length,
    missing,
    totalWeight,
    breakdown,
  };
}

/**
 * Credit-weighted GPA over any number of courses. Courses without a numeric
 * average (still "تعیین‌نشده") are ignored so an incomplete term cannot drag
 * the average down; callers can inspect `ignored` for transparency.
 */
export function computeGpa(entries = []) {
  let weighted = 0;
  let credits = 0;
  let passedCredits = 0;
  let gradedCourses = 0;
  const ignored = [];
  const courses = [];

  for (const entry of entries) {
    const average = finite(entry.average, null);
    const courseCredits = Math.max(0, finite(entry.credits, 0));
    const passing = finite(entry.passingScore, DEFAULT_PASSING_SCORE);
    if (average === null) {
      ignored.push(entry.courseId ?? entry.id ?? null);
      courses.push({
        ...entry,
        average: null,
        passed: null,
        gradePoint: null,
      });
      continue;
    }
    weighted += average * courseCredits;
    credits += courseCredits;
    gradedCourses += 1;
    const passed = average >= passing;
    if (passed) passedCredits += courseCredits;
    courses.push({
      ...entry,
      average: round2(average),
      passed,
      gradePoint: round2(average),
    });
  }

  return {
    gpa: credits > 0 ? round2(weighted / credits) : null,
    totalCredits: round2(credits),
    passedCredits: round2(passedCredits),
    gradedCourses,
    ignored,
    courses,
  };
}

export function mean(values = []) {
  const numbers = values.map(Number).filter(Number.isFinite);
  if (!numbers.length) return null;
  return round2(numbers.reduce((sum, value) => sum + value, 0) / numbers.length);
}

export function median(values = []) {
  const numbers = values.map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (!numbers.length) return null;
  const middle = Math.floor(numbers.length / 2);
  return round2(
    numbers.length % 2 ? numbers[middle] : (numbers[middle - 1] + numbers[middle]) / 2,
  );
}

export function stdDev(values = []) {
  const numbers = values.map(Number).filter(Number.isFinite);
  if (numbers.length < 2) return 0;
  const avg = numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
  const variance =
    numbers.reduce((sum, value) => sum + (value - avg) ** 2, 0) / (numbers.length - 1);
  return round2(Math.sqrt(variance));
}

/**
 * Least-squares slope of a series (one value per term). A positive slope means
 * the student is improving. Returns 0 for fewer than two points.
 */
export function trendSlope(values = []) {
  const numbers = values.map(Number).filter(Number.isFinite);
  const n = numbers.length;
  if (n < 2) return 0;
  const meanX = (n - 1) / 2;
  const meanY = numbers.reduce((sum, value) => sum + value, 0) / n;
  let numerator = 0;
  let denominator = 0;
  numbers.forEach((value, index) => {
    numerator += (index - meanX) * (value - meanY);
    denominator += (index - meanX) ** 2;
  });
  return denominator === 0 ? 0 : round2(numerator / denominator);
}

export function trendLabel(slope) {
  if (slope >= 0.5) return { key: "improving", label: "رو به بهبود" };
  if (slope <= -0.5) return { key: "declining", label: "نیازمند توجه" };
  return { key: "stable", label: "پایدار" };
}

/** Percentage of peers whose value is strictly below `value`. */
export function percentileRank(value, values = []) {
  const number = finite(value, null);
  const peers = values.map(Number).filter(Number.isFinite);
  if (number === null || !peers.length) return null;
  const below = peers.filter((peer) => peer < number).length;
  return round2((below / peers.length) * 100);
}

export function zScore(value, values = []) {
  const number = finite(value, null);
  const deviation = stdDev(values);
  const avg = mean(values);
  if (number === null || avg === null || !deviation) return null;
  return round2((number - avg) / deviation);
}

/** Pearson correlation, used to relate attendance to grade. */
export function pearson(pairs = []) {
  const clean = pairs
    .map(([x, y]) => [Number(x), Number(y)])
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  const n = clean.length;
  if (n < 3) return null;
  const meanX = clean.reduce((sum, [x]) => sum + x, 0) / n;
  const meanY = clean.reduce((sum, [, y]) => sum + y, 0) / n;
  let numerator = 0;
  let sumX = 0;
  let sumY = 0;
  clean.forEach(([x, y]) => {
    numerator += (x - meanX) * (y - meanY);
    sumX += (x - meanX) ** 2;
    sumY += (y - meanY) ** 2;
  });
  const denominator = Math.sqrt(sumX * sumY);
  return denominator === 0 ? null : round2(numerator / denominator);
}

export const RISK_LEVELS = [
  { key: "low", label: "کم", min: 0, max: 24.99, tone: "success" },
  { key: "medium", label: "متوسط", min: 25, max: 49.99, tone: "warning" },
  { key: "high", label: "زیاد", min: 50, max: 74.99, tone: "danger" },
  { key: "critical", label: "بحرانی", min: 75, max: 100, tone: "danger" },
];

export function riskLabel(score) {
  return (
    RISK_LEVELS.find((level) => score >= level.min && score <= level.max) ||
    RISK_LEVELS[RISK_LEVELS.length - 1]
  );
}

/**
 * Transparent academic-risk index (0..100). Every factor is clamped and the
 * weights are fixed so the result can always be explained to the student.
 */
export function riskIndex({
  gpa = null,
  attendancePercent = null,
  trend = 0,
  missingRatio = 0,
} = {}) {
  const gpaValue = finite(gpa, null);
  const academicRisk = gpaValue === null ? 0.5 : clamp((12 - gpaValue) / 12, 0, 1);
  const attendanceRisk =
    attendancePercent === null || attendancePercent === undefined
      ? 0.2
      : clamp((85 - Number(attendancePercent)) / 85, 0, 1);
  const trendRisk = clamp(-Number(trend || 0) / 2, 0, 1);
  const missingRisk = clamp(missingRatio, 0, 1);
  let score = round2(
    40 * academicRisk + 30 * attendanceRisk + 15 * trendRisk + 15 * missingRisk,
  );
  // A student below the passing average is a concern even when the other
  // factors look acceptable, so the index never reports "low" for a failing GPA.
  if (gpaValue !== null && gpaValue < 10) score = Math.max(score, 55);
  const level = riskLabel(score);
  const reasons = [];
  if (academicRisk >= 0.5)
    reasons.push(
      gpaValue === null ? "معدل هنوز کامل نشده است" : `معدل ${gpaValue} پایین‌تر از حد مطلوب است`,
    );
  if (attendanceRisk >= 0.5)
    reasons.push(`حضور ${round2(attendancePercent)}٪ پایین است`);
  if (trendRisk >= 0.5) reasons.push("روند معدل در ترم‌های اخیر نزولی است");
  if (missingRisk >= 0.25) reasons.push("برخی مؤلفه‌های نمره ثبت نشده‌اند");
  if (!reasons.length) reasons.push("همهٔ شاخص‌ها در محدودهٔ قابل قبول هستند");
  return {
    score,
    level: level.key,
    label: level.label,
    tone: level.tone,
    factors: {
      academic: round2(academicRisk),
      attendance: round2(attendanceRisk),
      trend: round2(trendRisk),
      missing: round2(missingRisk),
    },
    reasons,
  };
}

/** Rule-based, explainable recommendations. */
export function recommendations({
  gpa = null,
  attendancePercent = null,
  trend = 0,
  missingRatio = 0,
  weakestCourse = null,
  passingScore = DEFAULT_PASSING_SCORE,
} = {}) {
  const advice = [];
  if (gpa !== null && gpa < passingScore)
    advice.push({ tone: "danger", text: "معدل شما زیر حد قبولی است؛ برنامهٔ جبرانی و جلسه با استاد توصیه می‌شود." });
  else if (gpa !== null && gpa < passingScore + 2)
    advice.push({ tone: "warning", text: "معدل شما نزدیک حد قبولی است؛ تمرکز روی درس‌های ضعیف را افزایش دهید." });
  if (attendancePercent !== null && attendancePercent < 75)
    advice.push({ tone: "warning", text: "درصد حضور پایین است؛ رفع غیبت‌ها اولویت دارد." });
  if (trend <= -0.5)
    advice.push({ tone: "warning", text: "روند نمرات نزولی است؛ با استاد دربارهٔ نقاط ضعف صحبت کنید." });
  else if (trend >= 0.5)
    advice.push({ tone: "success", text: "روند نمرات صعودی است؛ همین روش را ادامه دهید." });
  if (missingRatio > 0)
    advice.push({ tone: "info", text: "هنوز همهٔ مؤلفه‌های نمره ثبت نشده‌اند؛ نمرهٔ نهایی پس از تکمیل مشخص می‌شود." });
  if (weakestCourse?.title && weakestCourse.average !== null)
    advice.push({
      tone: "info",
      text: `ضعیف‌ترین درس شما «${weakestCourse.title}» با نمرهٔ ${round2(weakestCourse.average)} است.`,
    });
  if (!advice.length)
    advice.push({ tone: "success", text: "وضعیت تحصیلی شما مناسب است؛ روند فعلی را حفظ کنید." });
  return advice;
}

export function histogram(values = [], bins = 10) {
  const numbers = values.map(Number).filter(Number.isFinite);
  const step = GRADE_MAX / bins;
  const buckets = Array.from({ length: bins }, (_, index) => ({
    from: round2(index * step),
    to: round2((index + 1) * step),
    count: 0,
  }));
  for (const value of numbers) {
    const index = Math.min(bins - 1, Math.max(0, Math.floor(value / step)));
    buckets[index].count += 1;
  }
  return buckets;
}

export function passRate(values = [], passingScore = DEFAULT_PASSING_SCORE) {
  const numbers = values.map(Number).filter(Number.isFinite);
  if (!numbers.length) return null;
  const passed = numbers.filter((value) => value >= passingScore).length;
  return round2((passed / numbers.length) * 100);
}

/** Difficulty (p) and discrimination (D) for one component. */
export function itemAnalysis(scores = [], maxScore = GRADE_MAX) {
  const numbers = scores.map(Number).filter(Number.isFinite).sort((a, b) => b - a);
  if (!numbers.length) return { difficulty: null, discrimination: null };
  const p = mean(numbers) / maxScore;
  const groupSize = Math.max(1, Math.round(numbers.length * 0.27));
  const high = numbers.slice(0, groupSize);
  const low = numbers.slice(-groupSize);
  const d = (mean(high) - mean(low)) / maxScore;
  return { difficulty: round2(p), discrimination: round2(d) };
}
