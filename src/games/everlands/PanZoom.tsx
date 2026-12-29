import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ZoomOut } from 'lucide-react';

const MAX_SCALE = 4;
const TAP_SLOP = 8;

/** Drag to pan, pinch / wheel to zoom. Swallows the click that ends a drag so it doesn't select anything. */
export function PanZoom({ children, className = '' }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);

  const clamp = useCallback((s: number, x: number, y: number) => {
    const el = box.current;
    if (!el) return { s, x, y };
    s = Math.min(MAX_SCALE, Math.max(1, s));
    const w = el.clientWidth;
    const h = el.clientHeight;
    return { s, x: Math.min(0, Math.max(w - w * s, x)), y: Math.min(0, Math.max(h - h * s, y)) };
  }, []);

  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    setView((v) => {
      const s = Math.min(MAX_SCALE, Math.max(1, v.s * factor));
      const k = s / v.s;
      return clamp(s, cx - (cx - v.x) * k, cy - (cy - v.y) * k);
    });
  }, [clamp]);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  return (
    <div
      ref={box}
      className={`relative touch-none select-none overflow-hidden ${className}`}
      onPointerDown={(e) => {
        if (pointers.current.size === 0) moved.current = 0;
        pointers.current.set(e.pointerId, local(e));
      }}
      onPointerMove={(e) => {
        const prev = pointers.current.get(e.pointerId);
        if (!prev) return;
        const p = local(e);
        if (pointers.current.size === 1) {
          const dx = p.x - prev.x;
          const dy = p.y - prev.y;
          moved.current += Math.abs(dx) + Math.abs(dy);
          if (moved.current > TAP_SLOP) setView((v) => clamp(v.s, v.x + dx, v.y + dy));
        } else if (pointers.current.size === 2) {
          const [other] = [...pointers.current.entries()].filter(([id]) => id !== e.pointerId).map(([, q]) => q);
          const before = Math.hypot(prev.x - other.x, prev.y - other.y);
          const after = Math.hypot(p.x - other.x, p.y - other.y);
          moved.current += TAP_SLOP + 1;
          if (before > 0) zoomAt(after / before, (p.x + other.x) / 2, (p.y + other.y) / 2);
        }
        pointers.current.set(e.pointerId, p);
      }}
      onPointerUp={(e) => pointers.current.delete(e.pointerId)}
      onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
      onPointerLeave={(e) => pointers.current.delete(e.pointerId)}
      onClickCapture={(e) => {
        if (moved.current > TAP_SLOP) {
          e.stopPropagation();
          e.preventDefault();
        }
      }}
      onWheel={(e) => {
        const p = local(e);
        zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, p.x, p.y);
      }}
    >
      <div className="size-full origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}>
        {children}
      </div>
      {view.s > 1.05 && (
        <button
          className="btn btn-secondary absolute right-2 top-2 size-9 rounded-full bg-black/50 backdrop-blur"
          onClick={() => setView({ s: 1, x: 0, y: 0 })}
          aria-label="Reset zoom"
        >
          <ZoomOut className="size-4" />
        </button>
      )}
    </div>
  );
}
