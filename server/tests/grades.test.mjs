import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeCourseAverage,
  computeGpa,
  histogram,
  itemAnalysis,
  passRate,
  percentileRank,
  riskIndex,
  trendSlope,
  trendLabel,
  validateWeights,
  zScore,
} from "../src/grades.js";
import {
  canonicalize,
  makeVerificationCode,
  payloadFingerprint,
  signPayload,
  verifyPayload,
} from "../src/transcriptSignature.js";

const ITEMS = [
  { id: "mid", title: "میان‌ترم", weight: 30, maxScore: 20 },
  { id: "final", title: "پایان‌ترم", weight: 40, maxScore: 20 },
  { id: "project", title: "پروژه", weight: 20, maxScore: 20 },
  { id: "homework", title: "تمرین", weight: 10, maxScore: 20 },
];

describe("validateWeights", () => {
  it("accepts weights that add up to 100", () => {
    assert.equal(validateWeights(ITEMS).ok, true);
  });

  it("rejects a partial or over-full weight set with a helpful reason", () => {
    const result = validateWeights([
      { id: "a", title: "الف", weight: 60 },
      { id: "b", title: "ب", weight: 30 },
    ]);
    assert.equal(result.ok, false);
    assert.equal(result.reason, "weight-sum");
    assert.match(result.message, /۱۰۰/);
  });

  it("rejects a zero weight", () => {
    const result = validateWeights([
      { id: "a", title: "الف", weight: 0 },
      { id: "b", title: "ب", weight: 100 },
    ]);
    assert.equal(result.ok, false);
    assert.equal(result.reason, "non-positive-weight");
  });
});

describe("computeCourseAverage", () => {
  it("computes a weighted score out of 20", () => {
    // 20*0.3 + 10*0.4 + 15*0.2 + 18*0.1 = 6 + 4 + 3 + 1.8 = 14.8
    const result = computeCourseAverage(ITEMS, {
      mid: 20,
      final: 10,
      project: 15,
      homework: 18,
    });
    assert.equal(result.average, 14.8);
    assert.equal(result.completed, 4);
    assert.deepEqual(result.missing, []);
  });

  it("marks the course as تعیین‌نشده until every component is graded", () => {
    const result = computeCourseAverage(ITEMS, { mid: 20, final: 10 });
    assert.equal(result.average, null);
    assert.equal(result.completed, 2);
    assert.deepEqual(result.missing.sort(), ["homework", "project"]);
    assert.equal(result.partialAverage, 14.29);
  });

  it("normalises components whose maximum is not 20", () => {
    const result = computeCourseAverage(
      [
        { id: "a", title: "آزمون ۱۰ نمره‌ای", weight: 100, maxScore: 10 },
      ],
      { a: 5 },
    );
    assert.equal(result.average, 10);
  });
});

describe("computeGpa", () => {
  it("weights courses by credits and ignores ungraded courses", () => {
    const result = computeGpa([
      { courseId: "c1", title: "ریاضی", average: 18, credits: 4 },
      { courseId: "c2", title: "فیزیک", average: 12, credits: 2 },
      { courseId: "c3", title: "شیمی", average: null, credits: 3 },
    ]);
    // (18*4 + 12*2) / 6 = 16
    assert.equal(result.gpa, 16);
    assert.equal(result.totalCredits, 6);
    assert.equal(result.passedCredits, 6);
    assert.deepEqual(result.ignored, ["c3"]);
  });

  it("supports fractional credits", () => {
    const result = computeGpa([
      { courseId: "c1", average: 20, credits: 1.5 },
      { courseId: "c2", average: 10, credits: 0.5 },
    ]);
    // (20*1.5 + 10*0.5) / 2 = 17.5
    assert.equal(result.gpa, 17.5);
  });

  it("returns null when nothing is graded", () => {
    assert.equal(computeGpa([{ average: null, credits: 3 }]).gpa, null);
  });
});

describe("trends and statistics", () => {
  it("computes an improving trend slope", () => {
    const slope = trendSlope([12, 14, 16, 18]);
    assert.equal(slope, 2);
    assert.equal(trendLabel(slope).key, "improving");
  });

  it("computes a declining trend slope", () => {
    assert.equal(trendSlope([18, 16, 14, 12]), -2);
    assert.equal(trendLabel(-2).key, "declining");
  });

  it("returns a stable label for a flat series", () => {
    assert.equal(trendLabel(trendSlope([15, 15])).key, "stable");
  });

  it("computes percentile rank and z-score", () => {
    const peers = [10, 12, 14, 16, 18, 20];
    assert.equal(percentileRank(16, peers), 50);
    assert.ok(zScore(20, peers) > 1);
  });

  it("computes pass rate and a histogram that sums to the sample size", () => {
    assert.equal(passRate([8, 12, 15, 20], 10), 75);
    const buckets = histogram([0, 5, 10, 15, 20], 10);
    assert.equal(
      buckets.reduce((sum, bucket) => sum + bucket.count, 0),
      5,
    );
  });

  it("computes item difficulty and discrimination", () => {
    const analysis = itemAnalysis([20, 18, 16, 12, 8, 4], 20);
    assert.ok(analysis.difficulty > 0 && analysis.difficulty < 1);
    assert.ok(analysis.discrimination >= 0);
  });
});

describe("riskIndex", () => {
  it("flags a student with a low GPA, low attendance and a falling trend", () => {
    const risk = riskIndex({
      gpa: 8,
      attendancePercent: 55,
      trend: -1.5,
      missingRatio: 0.3,
    });
    assert.ok(risk.score >= 50);
    assert.ok(["high", "critical"].includes(risk.level));
    assert.ok(risk.reasons.length >= 2);
  });

  it("keeps a strong, attending student in the low band", () => {
    const risk = riskIndex({
      gpa: 19,
      attendancePercent: 98,
      trend: 1,
      missingRatio: 0,
    });
    assert.equal(risk.level, "low");
  });
});

describe("transcript signature", () => {
  const key = "test-signing-key-with-enough-entropy";
  const payload = {
    student: { name: "سارا", number: "401234" },
    term: "1404-1",
    courses: [{ title: "ریاضی", average: 18.5, credits: 4 }],
  };

  it("canonicalises objects regardless of key order", () => {
    assert.equal(
      canonicalize({ b: 2, a: 1 }),
      canonicalize({ a: 1, b: 2 }),
    );
  });

  it("verifies a matching signature", () => {
    const signature = signPayload(payload, key);
    assert.equal(verifyPayload(payload, signature, key), true);
  });

  it("rejects a tampered payload", () => {
    const signature = signPayload(payload, key);
    const tampered = { ...payload, term: "1404-2" };
    assert.equal(verifyPayload(tampered, signature, key), false);
  });

  it("produces a stable fingerprint and a readable verification code", () => {
    const signature = signPayload(payload, key);
    assert.equal(payloadFingerprint(payload), payloadFingerprint(payload));
    assert.match(makeVerificationCode(signature), /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
  });
});
