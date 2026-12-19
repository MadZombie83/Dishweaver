"use client";

import * as React from "react";

const DIALOGS = '[role="dialog"], [role="alertdialog"]';
const OPEN_DIALOGS = '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]';
const CLOSING_DIALOGS = '[role="dialog"][data-state="closed"], [role="alertdialog"][data-state="closed"]';
// Marks focus that this helper put back only to hold a place, so a dialog that
// is closing can still restore focus to the control that opened it.
const HOLD = "data-focus-hold";

function holdFocus(target: Element | null | undefined) {
  if (!(target instanceof HTMLElement)) return;
  target.focus();
  if (document.activeElement === target) target.setAttribute(HOLD, "");
}

/**
 * Keeps focus on the control that opened a dialog.
 *
 * Radix restores focus only to its own Trigger. These dialogs open from a state
 * change instead, so the focused control is recorded when the content mounts and
 * focused again when it closes. When that control is gone (one dialog replaced
 * another, or the user deleted the card behind it), focus falls back to
 * `returnFocusTo`, and then to the main landmark. It never goes to the page body.
 */
export function useReturnFocus(returnFocusTo?: HTMLElement | null) {
  const opener = React.useRef<HTMLElement | null>(null);
  const content = React.useRef<HTMLDivElement | null>(null);
  const onCloseAutoFocus = (event: Event) => {
    if (event.defaultPrevented) return;
    const active = document.activeElement;
    // A dialog that took real focus keeps it. A holding focus is replaced by
    // this restore, which is the more useful target.
    const holding = active instanceof HTMLElement && active.hasAttribute(HOLD);
    if (!holding && active instanceof HTMLElement && active.closest(DIALOGS)) return;
    const others = [...document.querySelectorAll(DIALOGS)].filter(dialog => dialog !== content.current);
    const openerDialog = opener.current?.closest(DIALOGS) ?? null;
    // Another dialog is open and does not hold the opener. Leave focus alone;
    // that dialog is opening or closing in this same update.
    if (others.length && !(openerDialog && others.includes(openerDialog))) return;
    // The opener's own dialog is closing too (Delete recipe closes both). Its
    // button will be removed, so do not focus it; use the fallback now.
    const openerUsable = Boolean(opener.current?.isConnected) && openerDialog?.getAttribute("data-state") !== "closed";
    const target = openerUsable
      ? opener.current
      : returnFocusTo?.isConnected
        ? returnFocusTo
        : document.getElementById("main");
    if (!target) return;
    event.preventDefault();
    target.focus();
  };
  return { opener, content, onCloseAutoFocus };
}

/**
 * Mounted only while a dialog is open. It records the control that had focus
 * before Radix moved focus in.
 */
export function ReturnFocus({ opener, content }: {
  opener: React.RefObject<HTMLElement | null>;
  content: React.RefObject<HTMLElement | null>;
}) {
  const [initial] = React.useState<HTMLElement | null>(() =>
    typeof document !== "undefined" && document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : null
  );
  opener.current = initial;
  // The dialog's own content is the place to hold focus when the control that
  // had it is gone.
  const takeFocus = () => {
    const dialogs = document.querySelectorAll(OPEN_DIALOGS);
    holdFocus(content.current ?? dialogs[dialogs.length - 1]);
  };
  const check = () => {
    const active = document.activeElement;
    // A control removed in this commit keeps focus until it is moved, so check
    // that it is still in the document, not only that it is not the body.
    const lost = !active || active === document.body || !active.isConnected;
    // A dialog that is closing in this same update keeps focus until Radix
    // moves it, and that move is deferred. Take it now, before the browser
    // paints, so focus is never outside a dialog on a painted frame.
    const leaving =
      active instanceof HTMLElement &&
      active.isConnected &&
      active.closest(DIALOGS)?.getAttribute("data-state") === "closed";
    if (lost || leaving) takeFocus();
  };
  React.useLayoutEffect(() => {
    check();
    // This child's layout effect runs before the content element's ref is
    // attached, so the first check can have nothing to focus. Run it again in a
    // microtask, still before the browser paints; under load the deferred
    // focus Radix uses left focus on the page body for about 300 ms.
    queueMicrotask(check);
  }, []);
  // A focused control that becomes disabled or is removed drops focus to the
  // page body (Chrome does this for a disabled button, which every saving state
  // uses). While a dialog is open, put focus back in the top dialog on the next
  // microtask, before the browser paints; a commit can land long after the
  // click under load, so this cannot be handled at the click alone.
  React.useEffect(() => {
    const onFocusOut = (event: FocusEvent) => {
      if (event.relatedTarget) return;
      queueMicrotask(() => {
        const active = document.activeElement;
        if (active && active !== document.body && active.isConnected) return;
        // A dialog that is closing runs its own restore next. Do not take focus
        // first; the restore replaces this holding focus.
        if (document.querySelector(CLOSING_DIALOGS)) return;
        const open = document.querySelectorAll(OPEN_DIALOGS);
        holdFocus(open[open.length - 1]);
      });
    };
    const clearHold = (event: FocusEvent) => {
      for (const node of document.querySelectorAll(`[${HOLD}]`)) {
        if (node !== event.target) node.removeAttribute(HOLD);
      }
    };
    document.addEventListener("focusout", onFocusOut, true);
    document.addEventListener("focusin", clearHold, true);
    return () => {
      document.removeEventListener("focusout", onFocusOut, true);
      document.removeEventListener("focusin", clearHold, true);
    };
  }, []);
  return null;
}
