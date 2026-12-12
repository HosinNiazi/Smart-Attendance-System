import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'bootstrap/dist/css/bootstrap.rtl.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './styles.css';
import './styles-home.css';
import './styles-grades.css';
import App from './App.jsx';
import VerifyTranscript from './components/VerifyTranscript.jsx';
import { AppErrorBoundary } from './components/shared.jsx';
import { ConfirmProvider } from './components/confirm.jsx';
import { DialogA11y } from './components/dialog-a11y.jsx';

try {
  document.documentElement.dataset.theme =
    JSON.parse(localStorage.getItem('smart-attendance:theme')) === 'dark'
      ? 'dark'
      : 'light';
} catch {
  document.documentElement.dataset.theme = 'light';
}

const isPublicVerify =
  typeof window !== 'undefined' &&
  /^\/verify(\/|$)/i.test(window.location.pathname);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppErrorBoundary>
      {isPublicVerify ? (
        <VerifyTranscript />
      ) : (
        <ConfirmProvider>
          <App />
          <DialogA11y />
        </ConfirmProvider>
      )}
    </AppErrorBoundary>
  </StrictMode>,
);

// محو اسپلش بعد از اولین رسم اپ (حداقل ~۱.۱ ثانیه نمایش برای حس هاله)
function hideSplash() {
  const splash = document.getElementById('splash');
  if (!splash) return;
  splash.classList.add('splash-hide');
  window.setTimeout(() => splash.remove(), 650);
}
requestAnimationFrame(() => {
  window.setTimeout(hideSplash, 1100);
});

// PWA: فقط در بیلد تولیدی ثبت می‌شود تا کش سرویس‌ورکر با HMR تداخل نداشته باشد.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => {
        // اگر ثبت ناموفق باشد، سامانه به‌صورت معمولی کار می‌کند.
      });
  });
}