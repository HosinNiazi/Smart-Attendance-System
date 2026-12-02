import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Icon } from "./shared.jsx";

// A single, app-wide confirmation dialog. `useConfirm()` returns an async
// function so call sites read naturally:
//
//   const ok = await confirm({ title: "حذف دانشجو", message: "…", tone: "danger" });
//
// The old window.confirm() looked different on every platform, could not be
// styled and temporarily blurred the window (which matters for exam anti-cheat).
const ConfirmContext = createContext(async () => false);

export function useConfirm() {
  return useContext(ConfirmContext);
}

export function ConfirmProvider({ children }) {
  const [request, setRequest] = useState(null);
  const confirmRef = useRef(null);
  const previousFocusRef = useRef(null);

  const confirm = useCallback((options) => {
    const next =
      typeof options === "string" ? { message: options } : options || {};
    return new Promise((resolve) => {
      previousFocusRef.current =
        typeof document !== "undefined" ? document.activeElement : null;
      setRequest({ ...next, resolve });
    });
  }, []);

  const settle = useCallback((value) => {
    setRequest((current) => {
      if (!current) return null;
      current.resolve(value);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!request) return undefined;
    const focusTimer = window.setTimeout(
      () => confirmRef.current?.focus(),
      0,
    );
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        settle(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
      const previous = previousFocusRef.current;
      if (previous && typeof previous.focus === "function") {
        previous.focus();
      }
    };
  }, [request, settle]);

  const titleId = useId();

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request && (
        <div
          className="modal-backdrop-custom confirm-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) settle(false);
          }}
        >
          <section
            className="custom-modal confirm-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={request.message ? `${titleId}-message` : undefined}
            style={{ maxWidth: 440 }}
          >
            <div className="modal-head">
              <div>
                <div className="eyebrow">{request.eyebrow || "تأیید عملیات"}</div>
                <h3 id={titleId}>{request.title || "آیا مطمئن هستید؟"}</h3>
              </div>
              <span
                className={`confirm-modal-icon${
                  request.tone === "danger" ? " is-danger" : ""
                }`}
                aria-hidden="true"
              >
                <Icon name={request.icon || "bi-question-circle"} />
              </span>
            </div>
            {request.message && (
              <p id={`${titleId}-message`} className="confirm-modal-message">
                {request.message}
              </p>
            )}
            <div className="modal-actions">
              <button
                ref={confirmRef}
                type="button"
                className={`btn ${
                  request.tone === "danger" ? "btn-danger" : "btn-primary"
                }`}
                onClick={() => settle(true)}
              >
                {request.confirmLabel || "تأیید"}
              </button>
              <button
                type="button"
                className="btn btn-light"
                onClick={() => settle(false)}
              >
                {request.cancelLabel || "انصراف"}
              </button>
            </div>
          </section>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
