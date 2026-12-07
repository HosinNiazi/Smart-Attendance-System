import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./shared.jsx";
import {
  getPwaInstallState,
  promptPwaInstall,
  subscribePwaInstall,
} from "../pwa/install.js";

function usePwaInstallState() {
  const [state, setState] = useState(getPwaInstallState);
  useEffect(() => subscribePwaInstall(setState), []);
  return state;
}

const EDGE_STEPS = [
  "روی آیکون نصب (Install) در نوار آدرس Edge کلیک کنید.",
  "یا منوی … را باز کنید و Apps ← Install this site as an app را بزنید.",
  "در پنجرهٔ بازشده، نام «حضوربان» را تأیید و Install را انتخاب کنید.",
];

const CHROME_STEPS = [
  "روی آیکون نصب در نوار آدرس Chrome کلیک کنید.",
  "یا منوی ⋮ را باز کنید و Save and share ← Install page as app را بزنید.",
  "در پنجرهٔ بازشده، Install را انتخاب کنید.",
];

function InstallDialog({ onClose }) {
  const installState = usePwaInstallState();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function install() {
    setBusy(true);
    setNotice("");
    const result = await promptPwaInstall();
    setBusy(false);
    if (result.outcome === "accepted") {
      setNotice("نصب آغاز شد. پس از پایان، حضوربان از منوی شروع ویندوز باز می‌شود.");
    } else if (result.outcome === "unavailable") {
      setNotice(
        "مرورگر پنجرهٔ نصب را ارائه نکرد. از راهنمای زیر یا آیکون نصب نوار آدرس استفاده کنید.",
      );
    } else {
      setNotice("نصب انجام نشد. هر زمان خواستید می‌توانید دوباره تلاش کنید.");
    }
  }

  return createPortal(
    <div
      className="modal-backdrop-custom"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        className="custom-modal pwa-install-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-install-title"
      >
        <div className="modal-head">
          <div>
            <div className="eyebrow">نسخهٔ دسکتاپ</div>
            <h3 id="pwa-install-title">نصب حضوربان روی ویندوز</h3>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="بستن"
            data-modal-close
            disabled={busy}
            onClick={onClose}
          >
            <Icon name="bi-x-lg" />
          </button>
        </div>
        <p className="page-note">
          پس از نصب، حضوربان در پنجرهٔ مستقل و منوی شروع ویندوز اجرا می‌شود.
          داده‌ها همچنان از همین سامانه خوانده می‌شوند و نیازی به نصب جداگانه
          نیست.
        </p>

        {notice && (
          <p className="login-success" role="status">
            {notice}
          </p>
        )}

        <div className="pwa-install-steps">
          <div className="pwa-install-step">
            <span className="pwa-install-browser">Microsoft Edge</span>
            <ol>
              {EDGE_STEPS.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
          <div className="pwa-install-step">
            <span className="pwa-install-browser">Google Chrome</span>
            <ol>
              {CHROME_STEPS.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        </div>

        <p className="pwa-install-callout">
          <Icon name="bi-info-circle" /> اگر آیکون نصب را نمی‌بینید، مطمئن شوید
          سایت با HTTPS باز شده و از Edge یا Chrome استفاده می‌کنید.
        </p>

        <div className="modal-actions">
          {installState.promptReady && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={install}
            >
              <Icon name="bi-download" />{" "}
              {busy ? "در حال باز کردن…" : "نصب برنامه"}
            </button>
          )}
          <button type="button" className="btn btn-light-outline" onClick={onClose}>
            بستن
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}

/**
 * Icon-only install affordance for the Windows desktop PWA. It only renders in
 * a Windows desktop browser; installed (standalone) sessions stay clean.
 */
export function PwaInstallButton({ className = "icon-button" }) {
  const state = usePwaInstallState();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (state.installed) setOpen(false);
  }, [state.installed]);

  if (!state.isWindowsDesktop || state.installed) return null;

  return (
    <>
      <button
        type="button"
        className={className}
        title="نصب برنامه روی ویندوز"
        aria-label="نصب برنامه روی ویندوز"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Icon name="bi-download" />
      </button>
      {open && <InstallDialog onClose={() => setOpen(false)} />}
    </>
  );
}
