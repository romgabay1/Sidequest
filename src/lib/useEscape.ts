import { useEffect, useRef } from "react";

/** Close a sheet or drawer with the Escape key. */
export function useEscape(onClose: () => void) {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && ref.current();
    addEventListener("keydown", h);
    return () => removeEventListener("keydown", h);
  }, []);
}
