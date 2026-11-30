import { useEffect, useId, useRef, useState } from "react";
import { Check, Share2 } from "lucide-react";

export function ShareButton({ createLink, label = "Share" }: { createLink: () => string; label?: string }) {
  const tooltipId = useId();
  const [feedback, setFeedback] = useState<"idle" | "copied">("idle");
  const [error, setError] = useState("");
  const [fallback, setFallback] = useState("");
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  async function share() {
    setError(""); setFallback(""); setFeedback("idle");
    if (timer.current !== null) window.clearTimeout(timer.current);
    let link: string;
    try { link = createLink(); }
    catch (error) { setError(error instanceof Error ? error.message : "Could not create link."); return; }
    try { await navigator.clipboard.writeText(link); }
    catch {
      setError("Could not copy link. Select and copy it below."); setFallback(link); return;
    }
    setFeedback("copied");
    timer.current = window.setTimeout(() => setFeedback("idle"), 1500);
  }
  return <div className="share-control">
    <button className="icon-button share-button" onClick={() => void share()} aria-label={label} aria-describedby={feedback === "copied" ? tooltipId : undefined}>
      {feedback === "copied" ? <Check size={20} aria-hidden="true" /> : <Share2 size={20} aria-hidden="true" />}
      {feedback === "copied" && <span id={tooltipId} className="share-tooltip" role="tooltip">Copied</span>}
    </button>
    {error && <p className="share-status" role="status">{error}</p>}
    {fallback && <input className="shared-link-input" aria-label="Share link" readOnly value={fallback} onFocus={event => event.currentTarget.select()} />}
  </div>;
}
