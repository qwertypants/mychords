import { useEffect, useRef } from "react";
export function ConfirmDialog({
  title,
  children,
  onCancel,
  actions,
  busy = false,
}: {
  title: string;
  children: React.ReactNode;
  onCancel: () => void;
  actions: React.ReactNode;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const opener = useRef(
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null,
  );
  useEffect(() => {
    const el = ref.current,
      returnTo = opener.current;
    el?.showModal();
    if (!el?.querySelector("input, textarea, select")) cancelButton.current?.focus();
    return () => {
      el?.close();
      queueMicrotask(() => {
        if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
        else
          document
            .getElementById("main-content")
            ?.focus({ preventScroll: true });
      });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="confirm-dialog"
      aria-labelledby="confirm-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <p className="eyebrow">YOUR SONG NOTEBOOK</p>
      <h2 id="confirm-title">{title}</h2>
      <div className="confirm-copy">{children}</div>
      <div className="confirm-actions">
        {actions}
        <button ref={cancelButton} className="button secondary" onClick={onCancel} disabled={busy} autoFocus>
          Cancel
        </button>
      </div>
    </dialog>
  );
}
