"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// A <details> dropdown that also closes on a click outside it, on Escape, after
// picking an item in it, and on navigation. Plain <details> only closes when its
// own summary is clicked again. onClose runs however it closes.
export function Menu({ children, className, onClose }: { children: ReactNode; className?: string; onClose?: () => void }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  const search = useSearchParams();

  useEffect(() => {
    function onDown(e: PointerEvent) {
      const d = ref.current;
      if (d?.open && !d.contains(e.target as Node)) d.open = false;
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && ref.current?.open) ref.current.open = false;
    }
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname, search]);

  return (
    <details
      ref={ref}
      className={className}
      onToggle={(e) => {
        if (!e.currentTarget.open) onClose?.();
      }}
      onClick={(e) => {
        const hit = (e.target as HTMLElement).closest("a, button");
        // Close after the click has done its work (a form submit or a link).
        if (hit && ref.current?.contains(hit)) setTimeout(() => ref.current && (ref.current.open = false), 0);
      }}
    >
      {children}
    </details>
  );
}
