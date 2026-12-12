import React, { useEffect, useState } from "react";
import { Icon } from "./shared.jsx";

const API_BASE = import.meta.env.VITE_API_URL || "/api";

function faDate(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString("fa-IR", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return "—";
  }
}

function readCode() {
  if (typeof window === "undefined") return "";
  const match = window.location.pathname.match(/\/verify\/([^/?#]+)/i);
  if (match) return decodeURIComponent(match[1]);
  const params = new URLSearchParams(window.location.search);
  return params.get("code") || "";
}

/**
 * Public, unauthenticated transcript verification page. It reveals only what the
 * verification endpoint exposes: whether the document is genuine, the student's
 * name, the term, the issue date and the signature details. No grades are shown.
 */
export default function VerifyTranscript() {
  const [code, setCode] = useState(readCode);
  const [input, setInput] = useState(readCode);
  const [state, setState] = useState({ loading: true, data: null, error: "" });

  useEffect(() => {
    const initial = readCode();
    if (!initial) {
      setState({ loading: false, data: null, error: "" });
      return;
    }
    setCode(initial);
    check(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function check(value) {
    const normalized = String(value || "").trim().toUpperCase();
    if (!normalized) {
      setState({ loading: false, data: null, error: "کد استعلام را وارد کنید." });
      return;
    }
    setState({ loading: true, data: null, error: "" });
    try {
      const response = await fetch(
        `${API_BASE}/transcripts/verify/${encodeURIComponent(normalized)}`,
      );
      const payload = await response.json().catch(() => null);
      if (response.status === 404) {
        setState({
          loading: false,
          data: { valid: false, message: payload?.message || "کارنامه‌ای با این کد پیدا نشد." },
          error: "",
        });
        return;
      }
      if (!response.ok) throw new Error(payload?.message || "استعلام انجام نشد.");
      setState({ loading: false, data: payload, error: "" });
    } catch (error) {
      setState({
        loading: false,
        data: null,
        error: error.message || "ارتباط با سرور برقرار نشد.",
      });
    }
  }

  function submit(event) {
    event.preventDefault();
    const normalized = input.trim().toUpperCase();
    if (typeof window !== "undefined" && normalized) {
      window.history.replaceState(
        null,
        "",
        `/verify/${encodeURIComponent(normalized)}`,
      );
    }
    setCode(normalized);
    check(normalized);
  }

  const data = state.data;

  return (
    <main className="verify-page" dir="rtl">
      <div className="verify-card">
        <header className="verify-head">
          <span className="verify-logo">
            <Icon name="bi-patch-check-fill" />
          </span>
          <div>
            <h1>استعلام اصالت کارنامه</h1>
            <p>کد استعلام درج‌شده روی کارنامه را وارد کنید تا اصالت امضای دیجیتال بررسی شود.</p>
          </div>
        </header>

        <form className="verify-form" onSubmit={submit}>
          <input
            className="form-control"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="مثلاً AB12-CD34-EF56"
            aria-label="کد استعلام"
          />
          <button className="btn btn-primary" type="submit" disabled={state.loading}>
            <Icon name="bi-search" /> استعلام
          </button>
        </form>

        {state.loading && <p className="verify-loading">در حال بررسی امضای دیجیتال…</p>}

        {state.error && (
          <section className="verify-result verify-result-warning">
            <strong>استعلام انجام نشد</strong>
            <p>{state.error}</p>
          </section>
        )}

        {data && (
          <section
            className={`verify-result ${data.valid ? "verify-result-valid" : "verify-result-invalid"}`}
          >
            <div className="verify-verdict">
              <Icon name={data.valid ? "bi-shield-check" : "bi-shield-x"} />
              <div>
                <strong>{data.valid ? "کارنامه معتبر است" : "کارنامه معتبر نیست"}</strong>
                <p>{data.message}</p>
              </div>
            </div>

            <dl className="verify-details">
              {data.organization && (
                <>
                  <dt>دانشکده / مدرسه</dt>
                  <dd>{data.organization}</dd>
                </>
              )}
              {data.studentName && (
                <>
                  <dt>نام دانشجو</dt>
                  <dd>{data.studentName}</dd>
                </>
              )}
              {data.studentNumber && (
                <>
                  <dt>شمارهٔ دانشجویی</dt>
                  <dd>{data.studentNumber}</dd>
                </>
              )}
              {data.term && (
                <>
                  <dt>ترم</dt>
                  <dd>{data.term}</dd>
                </>
              )}
              <dt>تاریخ صدور</dt>
              <dd>{faDate(data.issuedAt)}</dd>
              <dt>نسخهٔ کارنامه</dt>
              <dd>{data.version || 1}</dd>
              <dt>روش امضا</dt>
              <dd>{data.signatureAlgorithm || "HMAC-SHA256"}</dd>
              {data.keyId && (
                <>
                  <dt>شناسهٔ کلید</dt>
                  <dd className="verify-mono">{data.keyId}</dd>
                </>
              )}
              {data.correctionReason && (
                <>
                  <dt>توضیح اصلاح</dt>
                  <dd>{data.correctionReason}</dd>
                </>
              )}
            </dl>

            {code && (
              <p className="verify-code">
                کد بررسی‌شده: <strong>{code}</strong>
              </p>
            )}
          </section>
        )}

        <footer className="verify-foot">
          <span>سامانهٔ هوشمند حضوربان</span>
          <a href="/">بازگشت به سامانه</a>
        </footer>
      </div>
    </main>
  );
}
