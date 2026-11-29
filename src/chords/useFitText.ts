import { useLayoutEffect, useRef } from "react";

export function useFitText<T extends HTMLElement>(text: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    let disposed = false;
    const fit = () => {
      if (disposed) return;
      element.style.removeProperty("font-size");
      const available = element.getBoundingClientRect().width;
      const required = element.scrollWidth;
      if (available > 1 && required > available) {
        const size = parseFloat(getComputedStyle(element).fontSize);
        element.style.fontSize = `${size * (available - 1) / required}px`;
      }
    };
    fit();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    observer?.observe(element);
    void document.fonts?.ready.then(fit);
    return () => {
      disposed = true;
      observer?.disconnect();
    };
  }, [text]);
  return ref;
}
