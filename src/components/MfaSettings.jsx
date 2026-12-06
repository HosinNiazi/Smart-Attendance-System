import React, { useEffect, useState } from "react";
import { Icon } from "./shared.jsx";

const RECOVERY_HINT =
  "این کدها فقط همین یک بار نمایش داده می‌شوند. هر کدام یک‌بار مصرف است؛ آن‌ها را در جای امن (مثلاً مدیر رمز) نگه دارید.";

function errorText(error, fallback) {
  return error?.message || fallback;
}

export default function MfaSettings({ endpoints }) {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [setup, setSetup] = useState(null);
  const [setupPassword, setSetupPassword] = useState("");
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState([]);
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenCode, setRegenCode] = useState("");
  const [disableOpen, setDisableOpen] = useState(false);
  const [disablePassword, setDisablePassword] = useState("");
  const [disableCode, setDisableCode] = useState("");

  async function refresh() {
    try {
      const result = await endpoints.status();
      setStatus(result);
      setError("");
    } catch (loadError) {
      setError(errorText(loadError, "وضعیت ورود دومرحله‌ای خوانده نشد."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
    // The endpoint adapter is stable for the lifetime of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function startSetup(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    setRecoveryCodes([]);
    if (!setupPassword) {
      setError("برای شروع فعال‌سازی، رمز عبور حساب را وارد کنید.");
      return;
    }
    setBusy("setup");
    try {
      const result = await endpoints.setup(setupPassword);
      setSetup(result);
      setCode("");
    } catch (setupError) {
      setError(errorText(setupError, "ساخت کلید ورود دومرحله‌ای انجام نشد."));
    } finally {
      setBusy("");
    }
  }

  async function confirmEnable(event) {
    event.preventDefault();
    setError("");
    if (!/^\d{6}$/.test(code.trim())) {
      setError("کد ۶ رقمی برنامهٔ احراز هویت را وارد کنید.");
      return;
    }
    setBusy("enable");
    try {
      const result = await endpoints.enable(setupPassword, code.trim());
      setRecoveryCodes(Array.isArray(result?.recoveryCodes) ? result.recoveryCodes : []);
      setSetup(null);
      setCode("");
      setSetupPassword("");
      setNotice("ورود دومرحله‌ای فعال شد. از این پس هنگام ورود کد تأیید خواسته می‌شود.");
      await refresh();
    } catch (enableError) {
      setError(errorText(enableError, "فعال‌سازی انجام نشد."));
    } finally {
      setBusy("");
    }
  }

  async function confirmRegenerate(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy("regen");
    try {
      const result = await endpoints.regenerate(regenCode.trim());
      setRecoveryCodes(Array.isArray(result?.recoveryCodes) ? result.recoveryCodes : []);
      setRegenCode("");
      setRegenOpen(false);
      setNotice("کدهای بازیابی جدید ساخته شدند و کدهای قبلی دیگر معتبر نیستند.");
      await refresh();
    } catch (regenError) {
      setError(errorText(regenError, "ساخت کدهای بازیابی انجام نشد."));
    } finally {
      setBusy("");
    }
  }

  async function confirmDisable(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy("disable");
    try {
      await endpoints.disable(disablePassword, disableCode.trim());
      setDisableOpen(false);
      setDisablePassword("");
      setDisableCode("");
      setRecoveryCodes([]);
      setSetup(null);
      setNotice("ورود دومرحله‌ای غیرفعال شد. از این پس فقط رمز عبور لازم است.");
      await refresh();
    } catch (disableError) {
      setError(errorText(disableError, "غیرفعال‌سازی انجام نشد."));
    } finally {
      setBusy("");
    }
  }

  async function copyCodes() {
    try {
      await navigator.clipboard.writeText(recoveryCodes.join("\n"));
      setNotice("کدهای بازیابی در کلیپ‌بورد کپی شدند.");
      setError("");
    } catch {
      setError("کپی خودکار ممکن نشد؛ کدها را دستی یادداشت کنید.");
    }
  }

  const enabled = status?.enabled === true;
  const enrolledDate = status?.enrolledAt
    ? new Date(status.enrolledAt).toLocaleDateString("fa-IR")
    : "";

  return (
    <div className="content-card data-card" style={{ marginTop: 16 }}>
      <div className="panel-title-inline" style={{ marginBottom: 12 }}>
        <div className="eyebrow">امنیت حساب</div>
        <h4>ورود دو مرحله‌ای (TOTP)</h4>
      </div>

      {loading ? (
        <p className="page-note">در حال بررسی وضعیت ورود دومرحله‌ای…</p>
      ) : (
        <>
          <p className="page-note">
            با فعال‌کردن این گزینه، پس از رمز عبور یک کد ۶ رقمی از برنامهٔ
            احراز هویت (مانند Google Authenticator یا Authy) هم لازم است. این
            محافظت برای حساب‌های مدیر پیشنهاد می‌شود.
          </p>

          {enabled && (
            <p className="page-note">
              <span className="status-badge success">فعال</span>{" "}
              {enrolledDate ? `از تاریخ ${enrolledDate}` : ""}{" "}
              {typeof status?.recoveryCodesRemaining === "number"
                ? `· ${status.recoveryCodesRemaining} کد بازیابی استفاده‌نشده`
                : ""}
            </p>
          )}

          {error && (
            <p className="login-error" role="alert">
              <Icon name="bi-exclamation-circle" /> <span>{error}</span>
            </p>
          )}
          {notice && (
            <p className="login-success" role="status">
              {notice}
            </p>
          )}

          {recoveryCodes.length > 0 && (
            <div
              style={{
                marginTop: 12,
                padding: 12,
                borderRadius: 12,
                background: "var(--surface-soft, rgba(37, 99, 235, 0.06))",
              }}
            >
              <strong style={{ display: "block", marginBottom: 6 }}>
                کدهای بازیابی
              </strong>
              <p className="page-note" style={{ marginBottom: 8 }}>
                {RECOVERY_HINT}
              </p>
              <pre
                dir="ltr"
                style={{
                  margin: 0,
                  whiteSpace: "pre-wrap",
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                  lineHeight: 1.7,
                }}
              >
                {recoveryCodes.join("\n")}
              </pre>
              <button
                type="button"
                className="btn btn-light-outline"
                style={{ marginTop: 8 }}
                onClick={copyCodes}
              >
                <Icon name="bi-clipboard" /> کپی کدها
              </button>
            </div>
          )}

          {!enabled && !setup && (
            <form style={{ marginTop: 8 }} onSubmit={startSetup}>
              {status?.setupPending && (
                <p className="page-note">
                  یک فعال‌سازی نیمه‌کاره وجود دارد؛ با شروع دوباره، کلید قبلی
                  باطل می‌شود.
                </p>
              )}
              <label className="form-label" htmlFor="mfa-setup-password">
                رمز عبور حساب
              </label>
              <input
                id="mfa-setup-password"
                className="form-control"
                type="password"
                value={setupPassword}
                onChange={(event) => setSetupPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
              <button
                type="submit"
                className="btn btn-primary"
                style={{ marginTop: 8 }}
                disabled={busy === "setup"}
              >
                <Icon name="bi-shield-lock" />{" "}
                {busy === "setup" ? "در حال ساخت…" : "شروع فعال‌سازی"}
              </button>
            </form>
          )}

          {setup && (
            <div style={{ marginTop: 12 }}>
              <p className="page-note">
                بارکد زیر را با برنامهٔ احراز هویت اسکن کنید. اگر اسکن ممکن
                نیست، کلید را دستی وارد کنید.
              </p>
              <div
                style={{
                  display: "flex",
                  gap: 16,
                  flexWrap: "wrap",
                  alignItems: "center",
                  marginBottom: 12,
                }}
              >
                {setup.qrDataUrl && (
                  <img
                    src={setup.qrDataUrl}
                    alt="بارکد ورود دومرحله‌ای"
                    width={200}
                    height={200}
                    style={{ borderRadius: 12, background: "#fff", padding: 8 }}
                  />
                )}
                <div style={{ minWidth: 220 }}>
                  <div className="form-label">کلید دستی</div>
                  <code
                    dir="ltr"
                    style={{
                      display: "block",
                      padding: "8px 10px",
                      borderRadius: 8,
                      background: "var(--surface-soft, rgba(37, 99, 235, 0.06))",
                      wordBreak: "break-all",
                    }}
                  >
                    {setup.secret}
                  </code>
                </div>
              </div>
              <form onSubmit={confirmEnable}>
                <label className="form-label" htmlFor="mfa-enable-password">
                  رمز عبور حساب
                </label>
                <input
                  id="mfa-enable-password"
                  className="form-control"
                  type="password"
                  value={setupPassword}
                  onChange={(event) => setSetupPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />
                <label
                  className="form-label mt-3"
                  htmlFor="mfa-enable-code"
                >
                  کد ۶ رقمی برنامه
                </label>
                <input
                  id="mfa-enable-code"
                  className="form-control"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  maxLength={6}
                  dir="ltr"
                  required
                />
                <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={busy === "enable"}
                  >
                    {busy === "enable" ? "در حال تأیید…" : "تأیید و فعال‌سازی"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-light-outline"
                    onClick={() => {
                      setSetup(null);
                      setCode("");
                      setSetupPassword("");
                      setError("");
                    }}
                  >
                    انصراف
                  </button>
                </div>
                <p className="page-note" style={{ marginTop: 8 }}>
                  اگر کد پذیرفته نشد، ساعت گوشی را با ساعت خودکار تنظیم کنید.
                </p>
              </form>
            </div>
          )}

          {enabled && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
              <button
                type="button"
                className="btn btn-light-outline"
                onClick={() => {
                  setRegenOpen((open) => !open);
                  setDisableOpen(false);
                  setError("");
                }}
              >
                <Icon name="bi-arrow-repeat" /> ساخت کدهای بازیابی جدید
              </button>
              <button
                type="button"
                className="btn btn-light-outline"
                onClick={() => {
                  setDisableOpen((open) => !open);
                  setRegenOpen(false);
                  setError("");
                }}
              >
                <Icon name="bi-shield-x" /> غیرفعال‌سازی
              </button>
            </div>
          )}

          {enabled && regenOpen && (
            <form onSubmit={confirmRegenerate} style={{ marginTop: 12 }}>
              <label className="form-label" htmlFor="mfa-regen-code">
                کد فعلی برنامهٔ احراز هویت
              </label>
              <input
                id="mfa-regen-code"
                className="form-control"
                value={regenCode}
                onChange={(event) => setRegenCode(event.target.value)}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                maxLength={6}
                dir="ltr"
                required
              />
              <button
                type="submit"
                className="btn btn-primary"
                style={{ marginTop: 8 }}
                disabled={busy === "regen"}
              >
                {busy === "regen" ? "در حال ساخت…" : "ساخت کدهای جدید"}
              </button>
            </form>
          )}

          {enabled && disableOpen && (
            <form onSubmit={confirmDisable} style={{ marginTop: 12 }}>
              <p className="page-note">
                برای غیرفعال‌سازی، رمز عبور و یک کد معتبر (کد برنامه یا کد
                بازیابی) را وارد کنید.
              </p>
              <label className="form-label" htmlFor="mfa-disable-password">
                رمز عبور
              </label>
              <input
                id="mfa-disable-password"
                className="form-control"
                type="password"
                value={disablePassword}
                onChange={(event) => setDisablePassword(event.target.value)}
                autoComplete="current-password"
                required
              />
              <label className="form-label mt-3" htmlFor="mfa-disable-code">
                کد تأیید
              </label>
              <input
                id="mfa-disable-code"
                className="form-control"
                value={disableCode}
                onChange={(event) => setDisableCode(event.target.value)}
                autoComplete="one-time-code"
                placeholder="123456 یا کد بازیابی"
                dir="ltr"
                required
              />
              <button
                type="submit"
                className="btn btn-danger"
                style={{ marginTop: 8 }}
                disabled={busy === "disable"}
              >
                {busy === "disable" ? "در حال غیرفعال‌سازی…" : "غیرفعال‌سازی ورود دومرحله‌ای"}
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
