import { useCallback, useState } from "react";

// Width of the element the returned ref is put on. A callback ref, so an
// element that remounts (after the error view, say) is measured again.
export function useWidth<T extends HTMLElement>() {
  const [width, setWidth] = useState(0);
  const ref = useCallback((el: T) => {
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries)
        setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [width, ref] as const;
}
