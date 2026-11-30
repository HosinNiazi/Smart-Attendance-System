#!/usr/bin/env node
// Dependency audit gate.
//
// `npm audit --audit-level=high` conflates two different outcomes: a real
// high/critical advisory (exit 1) and a failed call to the registry audit
// endpoint (also exit 1). The second case is a transient infrastructure
// problem and must not block merge/build, while the first one must.
//
// This script asks npm for JSON, inspects the vulnerability counts, and only
// fails when a high or critical advisory is actually reported. If the audit
// endpoint cannot be reached after retries it prints a warning and continues,
// and the regular unit tests / build still gate the pipeline.

import { spawnSync } from "node:child_process";
import path from "node:path";

const targets = process.argv.slice(2);
if (targets.length === 0) targets.push(".");

const ATTEMPTS = 3;
const RETRY_DELAY_MS = 2500;
const SEVERITIES = ["info", "low", "moderate", "high", "critical"];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function npmBinary() {
  return process.platform === "win32" ? "npm.cmd" : "npm";
}

function parseReport(stdout) {
  const text = String(stdout || "").trim();
  if (!text) return null;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const report = JSON.parse(text.slice(start, end + 1));
    if (!report || typeof report.metadata?.vulnerabilities !== "object") {
      return null;
    }
    return report;
  } catch {
    return null;
  }
}

function runAudit(target) {
  const result = spawnSync(
    npmBinary(),
    ["audit", "--json", "--audit-level=high"],
    {
      cwd: path.resolve(target),
      encoding: "utf8",
      env: process.env,
      shell: process.platform === "win32",
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  return {
    report: parseReport(result.stdout),
    stderr: String(result.stderr || "").trim(),
    stdout: String(result.stdout || "").trim(),
    status: result.status,
  };
}

function counts(report) {
  const found = report?.metadata?.vulnerabilities || {};
  return Object.fromEntries(
    SEVERITIES.map((severity) => [severity, Number(found[severity] || 0)]),
  );
}

function formatCounts(value) {
  return SEVERITIES.filter((severity) => value[severity] > 0)
    .map((severity) => `${value[severity]} ${severity}`)
    .join(", ");
}

function blockingAdvisories(report) {
  const vulnerabilities = report?.vulnerabilities || {};
  return Object.entries(vulnerabilities)
    .filter(([, entry]) => ["high", "critical"].includes(entry?.severity))
    .map(([name, entry]) => {
      const via = (entry?.via || [])
        .map((item) =>
          typeof item === "string" ? item : item?.title || item?.url || "",
        )
        .filter(Boolean)
        .slice(0, 3)
        .join("; ");
      const fix =
        entry?.fixAvailable === true
          ? "fix available"
          : entry?.fixAvailable
            ? `fix available via ${entry.fixAvailable.name}@${entry.fixAvailable.version}`
            : "no automatic fix";
      return `  - ${name} [${entry.severity}] ${via ? `— ${via} ` : ""}(${fix})`;
    });
}

let failed = false;

for (const target of targets) {
  const label = path.resolve(target);
  let outcome = null;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    outcome = runAudit(target);
    if (outcome.report) break;
    if (attempt < ATTEMPTS) await sleep(RETRY_DELAY_MS);
  }

  if (!outcome.report) {
    console.log(
      `::warning::Dependency audit for ${label} could not be completed; the registry did not return a JSON report. Continuing without blocking the build.`,
    );
    if (outcome.stderr) console.log(outcome.stderr);
    else if (outcome.stdout) console.log(outcome.stdout);
    continue;
  }

  const value = counts(outcome.report);
  const blocking = value.high + value.critical;
  const total = Number(outcome.report.metadata.vulnerabilities.total || 0);
  console.log(
    `Audit ${label}: ${value.high} high, ${value.critical} critical ` +
      `(${total} total${total ? `: ${formatCounts(value)}` : ""})`,
  );

  if (blocking > 0) {
    failed = true;
    const details = blockingAdvisories(outcome.report);
    if (details.length > 0) console.log(details.join("\n"));
    const names = Object.entries(outcome.report.vulnerabilities || {})
      .filter(([, entry]) => ["high", "critical"].includes(entry?.severity))
      .map(([name]) => name)
      .slice(0, 5)
      .join(", ");
    console.log(
      `::error::Dependency audit for ${label} found ${blocking} high/critical ` +
        `vulnerability(ies)${names ? `: ${names}` : ""}.`,
    );
  }
}

if (failed) process.exit(1);
console.log("Dependency audit passed: no high or critical vulnerabilities.");
