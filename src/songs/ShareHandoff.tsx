import { ShareButton } from "./ShareButton";

export function ShareHandoff({ link }: { link: string }) {
  const standalone = window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && navigator.standalone === true);
  if (standalone) return null;
  return <details className="shared-help">
    <summary>Open in your installed MyChords app</summary>
    <p>Use your browser's open in app control when available. Otherwise, copy this link, open MyChords, and choose Open shared link. Browser and installed-app libraries may be separate.</p>
    <p>To install on iPhone or iPad, use Share and Add to Home Screen. In Safari on Mac, use File and Add to Dock.</p>
    <ShareButton label="Copy shared link" createLink={() => link} />
  </details>;
}
