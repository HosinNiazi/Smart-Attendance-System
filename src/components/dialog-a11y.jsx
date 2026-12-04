import { useEffect } from "react";

// Accessible behaviour shared by every custom modal in the app.
//
// The app renders its dialogs as plain `.custom-modal` nodes instead of a
// single wrapper component, so we attach one document-level controller that:
//   - moves focus into a newly opened dialog,
//   - keeps Tab / Shift+Tab inside the top-most dialog,
//   - closes the dialog with Escape when it exposes a close control,
//   - restores focus to the element that opened the dialog.
//
// `role="alertdialog"` dialogs (the global confirm) manage their own Escape
// handling, so we only trap focus for them and leave dismissal to them.
const DIALOG_SELECTOR =
  '.custom-modal[role="dialog"],.custom-modal[role="alertdialog"]';

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "object",
  "embed",
  "[contenteditable='true']",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

const CLOSE_ARIA = /^(بستن|انصراف|لغو|بازگشت|close|dismiss)/i;
// Text buttons must match exactly: "بستن آزمون" is a destructive action, not a
// way to dismiss the dialog that contains it.
const CLOSE_TEXT = /^(بستن|انصراف|لغو|بازگشت|close|dismiss)$/i;

function isVisible(element) {
  if (!element || !element.isConnected) return false;
  const style = window.getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden") return false;
  return element.getClientRects().length > 0;
}

function getOpenDialogs() {
  return Array.from(document.querySelectorAll(DIALOG_SELECTOR)).filter(
    isVisible,
  );
}

function getFocusables(root) {
  return Array.from(root.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      element.getAttribute("aria-hidden") !== "true" && isVisible(element),
  );
}

function findCloseControl(dialog) {
  // The global confirm dialog closes itself on Escape.
  if (dialog.getAttribute("role") === "alertdialog") return null;

  const explicit = dialog.querySelector("[data-modal-close]");
  if (explicit) return explicit;

  const labelled = Array.from(
    dialog.querySelectorAll("button[aria-label],a[aria-label]"),
  ).find((element) =>
    CLOSE_ARIA.test(element.getAttribute("aria-label")?.trim() || ""),
  );
  if (labelled) return labelled;

  const ticketClose = dialog.querySelector(
    "button.ticket-modal-close,button.modal-close",
  );
  if (ticketClose) return ticketClose;

  return Array.from(dialog.querySelectorAll("button")).find((element) =>
    CLOSE_TEXT.test(element.textContent?.trim() || ""),
  );
}

function ensureAccessibleName(dialog) {
  if (
    dialog.getAttribute("aria-label") ||
    dialog.getAttribute("aria-labelledby")
  ) {
    return;
  }
  const heading = dialog.querySelector("h1,h2,h3,h4");
  if (!heading) return;
  if (!heading.id) {
    heading.id = `dialog-title-${++dialogTitleSeq}`;
  }
  dialog.setAttribute("aria-labelledby", heading.id);
}

function focusInto(dialog, preferred) {
  if (preferred && dialog.contains(preferred) && isVisible(preferred)) {
    preferred.focus({ preventScroll: true });
    return;
  }
  const autofocus = dialog.querySelector("[autofocus]");
  (autofocus || dialog).focus({ preventScroll: true });
}

let dialogTitleSeq = 0;

export function DialogA11y() {
  useEffect(() => {
    let current = null;
    let previousFocus = null;
    let timer = 0;
    // React's `autoFocus` fires while the dialog is being committed, before the
    // MutationObserver sees it, so the focused element at that moment belongs to
    // the new dialog. Keep the last element focused outside dialogs (and, per
    // dialog, the last focused child) to know where focus should return to.
    let outsideFocus = null;
    const focusByDialog = new WeakMap();
    // Every open dialog with the element that opened it, so stacked dialogs
    // (for example the global confirm above a form) unwind in the right order.
    const stack = [];

    const rememberOutside = (element) => {
      if (!(element instanceof HTMLElement)) return;
      const dialog = element.closest(DIALOG_SELECTOR);
      if (dialog) {
        focusByDialog.set(dialog, element);
        return;
      }
      if (!getOpenDialogs().length) outsideFocus = element;
    };

    const onFocusIn = (event) => rememberOutside(event.target);

    // Some environments do not emit focusin for programmatic focus (background
    // tabs, automation). Remember the clicked control as well so returning focus
    // does not depend on that event.
    const onClick = (event) => {
      const element =
        event.target instanceof Element
          ? event.target.closest(
              "button,a[href],input,select,textarea,[role='button'],[tabindex]",
            )
          : null;
      rememberOutside(element);
    };

    const sync = () => {
      const dialogs = getOpenDialogs();
      const top = dialogs[dialogs.length - 1] || null;

      // Unwind dialogs that have been removed from the DOM.
      let restoreTarget = null;
      while (stack.length && !stack[stack.length - 1].dialog.isConnected) {
        const closed = stack.pop();
        const under = stack[stack.length - 1]?.dialog || null;
        const remembered = under ? focusByDialog.get(under) : null;
        restoreTarget = remembered || closed.opener || restoreTarget;
      }

      if (top && (!stack.length || stack[stack.length - 1].dialog !== top)) {
        const parent = stack[stack.length - 1]?.dialog || null;
        const opener = parent
          ? focusByDialog.get(parent) || document.activeElement
          : outsideFocus;
        stack.push({
          dialog: top,
          opener: opener instanceof HTMLElement ? opener : null,
        });
      }

      const nextTop = stack[stack.length - 1]?.dialog || null;

      if (nextTop) {
        if (nextTop !== current) {
          current = nextTop;
          if (!nextTop.hasAttribute("tabindex")) {
            nextTop.setAttribute("tabindex", "-1");
          }
          ensureAccessibleName(nextTop);
          const remembered =
            restoreTarget ||
            (previousFocus && nextTop.contains(previousFocus)
              ? previousFocus
              : null);
          previousFocus = remembered;
          if (timer) clearTimeout(timer);
          timer = window.setTimeout(() => {
            timer = 0;
            if (current !== nextTop || !nextTop.isConnected) return;
            if (nextTop.contains(document.activeElement)) return;
            focusInto(
              nextTop,
              remembered && nextTop.contains(remembered) ? remembered : null,
            );
          }, 0);
        }
        return;
      }

      // Every dialog closed: hand focus back to the original opener.
      current = null;
      if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
      const target =
        (restoreTarget && restoreTarget.isConnected ? restoreTarget : null) ||
        (previousFocus && previousFocus.isConnected ? previousFocus : null);
      if (target) target.focus({ preventScroll: true });
      previousFocus = null;
    };

    const onKeyDown = (event) => {
      const dialog = current || getOpenDialogs().pop() || null;
      if (!dialog) return;

      if (event.key === "Escape") {
        const control = findCloseControl(dialog);
        if (control) {
          event.preventDefault();
          event.stopPropagation();
          control.click();
          return;
        }
        // The global confirm owns its own Escape handling.
        if (dialog.getAttribute("role") === "alertdialog") return;
        // Dialogs without an explicit close button still dismiss when the
        // backdrop is clicked; reuse that behaviour so Escape works there too.
        const backdrop = dialog.closest(".modal-backdrop-custom");
        if (backdrop) {
          event.preventDefault();
          event.stopPropagation();
          backdrop.dispatchEvent(
            new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
          );
        }
        return;
      }

      if (event.key !== "Tab") return;

      const focusables = getFocusables(dialog);
      if (!focusables.length) {
        event.preventDefault();
        dialog.focus({ preventScroll: true });
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (!dialog.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus({ preventScroll: true });
        return;
      }

      if (event.shiftKey && (active === first || active === dialog)) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };

    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });

    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("click", onClick, true);
    sync();

    return () => {
      observer.disconnect();
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("click", onClick, true);
      if (timer) clearTimeout(timer);
    };
  }, []);

  return null;
}
