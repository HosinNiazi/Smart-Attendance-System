// Server-side transcript PDF.
//
// The browser "print to PDF" path still exists, but an official, server-rendered
// PDF is what gets archived and emailed: it is byte-for-byte reproducible from
// the signed snapshot and carries the PKI key id, verification code and a QR
// pointing at the public verification page.
//
// pdfkit does not shape Arabic/Persian on its own, so the text is converted to
// Arabic presentation forms (contextual letter joining) and then reordered with
// the Unicode bidi algorithm before it is drawn. This is the same approach used
// by most JavaScript PDF generators that embed a Persian font.
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import bidiFactory from "bidi-js";
import reshaper from "arabic-persian-reshaper";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const { PersianShaper } = reshaper;
const bidi = bidiFactory();

const here = dirname(fileURLToPath(import.meta.url));
const FONT_REGULAR = resolve(here, "../assets/fonts/Vazirmatn-Regular.ttf");
const FONT_BOLD = resolve(here, "../assets/fonts/Vazirmatn-Bold.ttf");

const INK = "#1f2d54";
const MUTED = "#5b6577";
const LINE = "#c9d3e4";
const HEAD_BG = "#eef2fb";

const jalali = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  year: "numeric",
  month: "long",
  day: "numeric",
  timeZone: "Asia/Tehran",
});

function faDate(value) {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return jalali.format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function faNumber(value, digits = 2) {
  if (value === null || value === undefined) return "—";
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return number.toLocaleString("fa-IR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

/**
 * Shape and reorder a mixed-direction string so it can be drawn left-to-right
 * by pdfkit while still reading correctly from right to left.
 */
export function rtl(value) {
  const text = String(value ?? "");
  if (!text) return "";
  const shaped = PersianShaper.convertArabic(text);
  const embedding = bidi.getEmbeddingLevels(shaped, "rtl");
  const chars = [...shaped];
  for (const [start, end] of bidi.getReorderSegments(shaped, embedding)) {
    const slice = chars.slice(start, end + 1).reverse();
    for (let i = 0; i < slice.length; i += 1) chars[start + i] = slice[i];
  }
  const mirrored = bidi.getMirroredCharactersMap(shaped, embedding);
  for (const [index, replacement] of mirrored) chars[index] = replacement;
  return chars.join("");
}

function statusLabel(course) {
  if (course.average === null || course.average === undefined) return "نمره ثبت نشده";
  return course.passed ? "قبول" : "مردود";
}

function drawCell(doc, { text, x, y, width, height, align = "right", bold = false }) {
  doc
    .font(bold ? "Vazirmatn-Bold" : "Vazirmatn")
    .fontSize(8.5)
    .fillColor(INK)
    .text(rtl(text), x + 3, y + 5, {
      width: width - 6,
      height: height - 8,
      align,
    });
}

function drawRow(doc, columns, { y, height, fill }) {
  const totalWidth = columns.reduce((sum, column) => sum + column.width, 0);
  if (fill) {
    doc.rect(doc.page.margins.left, y, totalWidth, height).fill(fill);
  }
  let x = doc.page.margins.left;
  doc.lineWidth(0.5).strokeColor(LINE);
  for (const column of columns) {
    doc.rect(x, y, column.width, height).stroke();
    drawCell(doc, { ...column, x, y, height });
    x += column.width;
  }
}

/**
 * Render a transcript payload to a PDF buffer.
 *
 * @param {object} options
 * @param {object} options.payload     Signed transcript payload (immutable snapshot).
 * @param {string} options.verificationCode
 * @param {string|Date} options.issuedAt
 * @param {number} [options.version]
 * @param {string} [options.status]
 * @param {object} [options.pki]       { kid, algorithm, fingerprint }
 * @param {string} [options.organizationName]
 * @param {string} [options.verifyUrl] Public verification URL embedded in the QR.
 * @returns {Promise<Buffer>}
 */
export async function renderTranscriptPdf({
  payload,
  verificationCode,
  issuedAt,
  version,
  status = "active",
  pki = null,
  organizationName = "",
  verifyUrl = "",
}) {
  const student = payload?.student || {};
  const term = payload?.term || {};
  const courses = Array.isArray(payload?.courses) ? payload.courses : [];
  const organization = organizationName || payload?.organization?.name || "";

  const qrTarget =
    verifyUrl ||
    `https://hozorban.ir/verify/${encodeURIComponent(verificationCode || "")}`;
  let qrBuffer = null;
  try {
    qrBuffer = await QRCode.toBuffer(qrTarget, {
      type: "png",
      width: 320,
      margin: 0,
      errorCorrectionLevel: "M",
      color: { dark: "#1f2d54", light: "#ffffff" },
    });
  } catch {
    qrBuffer = null;
  }

  return new Promise((resolvePromise, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 40,
      lang: "fa-IR",
      info: {
        Title: `Transcript ${student.studentNumber || ""}`.trim(),
        Author: organization || "Hozorban",
        Subject: "Official transcript",
        Creator: "Hozorban",
      },
    });
    doc.registerFont("Vazirmatn", FONT_REGULAR);
    doc.registerFont("Vazirmatn-Bold", FONT_BOLD);

    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolvePromise(Buffer.concat(chunks)));
    doc.on("error", reject);

    const left = doc.page.margins.left;
    const right = doc.page.width - doc.page.margins.right;
    const contentWidth = right - left;

    /* --------------------------------- header -------------------------------- */
    doc
      .font("Vazirmatn-Bold")
      .fontSize(16)
      .fillColor(INK)
      .text(rtl(organization || "کارنامهٔ تحصیلی"), left, 42, {
        width: contentWidth,
        align: "center",
      });
    doc
      .font("Vazirmatn")
      .fontSize(10)
      .fillColor(MUTED)
      .text(rtl("کارنامهٔ رسمی تحصیلی"), left, 66, {
        width: contentWidth,
        align: "center",
      });

    const metaY = 88;
    doc.lineWidth(1).strokeColor(INK).moveTo(left, metaY).lineTo(right, metaY).stroke();

    const metaRow = (label, value, x, y) => {
      doc
        .font("Vazirmatn")
        .fontSize(8.5)
        .fillColor(MUTED)
        .text(rtl(label), x, y, { width: 70, align: "right" });
      doc
        .font("Vazirmatn-Bold")
        .fontSize(9)
        .fillColor(INK)
        .text(rtl(value || "—"), x + 74, y, { width: contentWidth / 2 - 84, align: "right" });
    };

    metaRow("شمارهٔ دانشجویی", student.studentNumber, left + contentWidth / 2, metaY + 10);
    metaRow("نام و نام خانوادگی", student.fullName, left, metaY + 10);
    metaRow("رشته", student.major, left + contentWidth / 2, metaY + 28);
    metaRow("ترم", term.title, left, metaY + 28);
    metaRow("تاریخ صدور", faDate(issuedAt), left + contentWidth / 2, metaY + 46);
    metaRow(
      "نسخهٔ کارنامه",
      `نسخه ${faNumber(version || 1, 0)}${status === "superseded" ? " (بایگانی‌شده)" : ""}`,
      left,
      metaY + 46,
    );

    /* --------------------------------- table --------------------------------- */
    const tableWidth = contentWidth;
    const columns = [
      { key: "title", label: "عنوان درس", width: tableWidth * 0.46, align: "right" },
      { key: "code", label: "کد درس", width: tableWidth * 0.14, align: "center" },
      { key: "credits", label: "واحد", width: tableWidth * 0.1, align: "center" },
      { key: "average", label: "نمره", width: tableWidth * 0.14, align: "center" },
      { key: "status", label: "وضعیت", width: tableWidth * 0.16, align: "center" },
    ];
    const rowHeight = 20;
    let y = metaY + 76;

    drawRow(
      doc,
      columns.map((column) => ({ ...column, text: column.label, bold: true })),
      { y, height: rowHeight, fill: HEAD_BG },
    );
    y += rowHeight;

    if (!courses.length) {
      doc
        .font("Vazirmatn")
        .fontSize(9)
        .fillColor(MUTED)
        .text(rtl("درسی برای این کارنامه ثبت نشده است."), left, y + 10, {
          width: contentWidth,
          align: "center",
        });
      y += rowHeight + 10;
    }

    for (const course of courses) {
      const row = columns.map((column) => {
        if (column.key === "credits") return { ...column, text: faNumber(course.credits, 2) };
        if (column.key === "average") return { ...column, text: faNumber(course.average, 2) };
        if (column.key === "status") return { ...column, text: statusLabel(course) };
        return { ...column, text: course[column.key] ?? "" };
      });
      drawRow(doc, row, { y, height: rowHeight });
      y += rowHeight;
      if (y > doc.page.height - 190) {
        doc.addPage();
        y = doc.page.margins.top;
        drawRow(
          doc,
          columns.map((column) => ({ ...column, text: column.label, bold: true })),
          { y, height: rowHeight, fill: HEAD_BG },
        );
        y += rowHeight;
      }
    }

    /* -------------------------------- summary -------------------------------- */
    y += 14;
    const summaryBoxes = [
      ["معدل ترم", faNumber(payload?.gpa, 2)],
      ["واحد گذرانده", faNumber(payload?.totalCredits, 2)],
      ["واحد قبولی", faNumber(payload?.passedCredits, 2)],
      [
        "تعداد درس",
        faNumber(courses.length, 0),
      ],
    ];
    const boxWidth = contentWidth / summaryBoxes.length;
    summaryBoxes.forEach(([label, value], index) => {
      const x = left + index * boxWidth;
      doc.rect(x, y, boxWidth, 40).fillAndStroke("#f7f9ff", LINE);
      doc
        .font("Vazirmatn")
        .fontSize(7.5)
        .fillColor(MUTED)
        .text(rtl(label), x + 2, y + 6, { width: boxWidth - 4, align: "center" });
      doc
        .font("Vazirmatn-Bold")
        .fontSize(12)
        .fillColor(INK)
        .text(value, x + 2, y + 19, { width: boxWidth - 4, align: "center" });
    });
    y += 56;

    /* ------------------------- signature / verification ---------------------- */
    const signatureTop = Math.max(y, doc.page.height - 190);
    doc.lineWidth(0.8).strokeColor(LINE);
    doc.moveTo(left, signatureTop).lineTo(right, signatureTop).stroke();

    const qrSize = 78;
    if (qrBuffer) {
      doc.image(qrBuffer, right - qrSize, signatureTop + 12, {
        width: qrSize,
        height: qrSize,
      });
    }

    const textWidth = contentWidth - qrSize - 18;
    let sy = signatureTop + 12;
    const line = (label, value) => {
      doc
        .font("Vazirmatn")
        .fontSize(8)
        .fillColor(MUTED)
        .text(rtl(label), left, sy, { width: textWidth, align: "right" });
      doc
        .font("Vazirmatn-Bold")
        .fontSize(8.5)
        .fillColor(INK)
        .text(String(value || "—"), left, sy + 10, {
          width: textWidth,
          align: "right",
          lineBreak: false,
        });
      sy += 25;
    };
    line("کد استعلام", verificationCode || "—");
    line("امضای دیجیتال", pki?.algorithm || "HMAC-SHA256");
    line("شناسهٔ کلید عمومی", pki?.kid || "—");
    line("اثر انگشت کلید (SHA-256)", pki?.fingerprint ? `${pki.fingerprint.slice(0, 32)}…` : "—");

    doc
      .font("Vazirmatn")
      .fontSize(7)
      .fillColor(MUTED)
      .text(
        rtl(
          "برای استعلام اصالت این کارنامه، کد استعلام را در صفحهٔ عمومی استعلام وارد کنید یا QR بالا را اسکن کنید.",
        ),
        left,
        signatureTop + 128,
        { width: contentWidth, align: "center" },
      );

    doc
      .font("Vazirmatn")
      .fontSize(6.5)
      .fillColor(MUTED)
      .text(
        rtl(
          `این سند به‌صورت خودکار از نسخهٔ امضاشدهٔ سامانهٔ ${organization || "حضوربان"} تولید شده است.`,
        ),
        left,
        doc.page.height - 48,
        { width: contentWidth, align: "center" },
      );

    doc.end();
  });
}
