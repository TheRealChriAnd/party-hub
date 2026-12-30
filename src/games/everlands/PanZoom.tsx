import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ZoomOut } from 'lucide-react';

const MAX_SCALE = 4;
const TAP_SLOP = 8;
/** Targets spread over more than this share of the board aren't worth zooming to. */
const FOCUS_SPREAD = 0.6;
const FOCUS_PAD = 28;

/**
 * Drag to pan, pinch / wheel to zoom. Swallows the click that ends a drag so it doesn't select anything.
 * Whenever `focusKey` changes it eases in on the children marked `data-target`; the whole board stays reachable.
 */
export function PanZoom({ children, className = '', focusKey = null }: { children: ReactNode; className?: string; focusKey?: string | null }) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ s: 1, x: 0, y: 0, ease: false });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);

  const clamp = useCallback((s: number, x: number, y: number, ease = false) => {
    const el = box.current;
    if (!el) return { s, x, y, ease };
    s = Math.min(MAX_SCALE, Math.max(1, s));
    const w = el.clientWidth;
    const h = el.clientHeight;
    return { s, x: Math.min(0, Math.max(w - w * s, x)), y: Math.min(0, Math.max(h - h * s, y)), ease };
  }, []);

  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    setView((v) => {
      const s = Math.min(MAX_SCALE, Math.max(1, v.s * factor));
      const k = s / v.s;
      return clamp(s, cx - (cx - v.x) * k, cy - (cy - v.y) * k);
    });
  }, [clamp]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const el = box.current;
      const content = inner.current;
      if (!el || !content) return;
      const targets = focusKey ? [...content.querySelectorAll('[data-target]')] : [];
      if (!targets.length) {
        setView((v) => (v.s === 1 && v.x === 0 && v.y === 0 ? v : { s: 1, x: 0, y: 0, ease: true }));
        return;
      }
      // Measure in untransformed board pixels.
      const r0 = el.getBoundingClientRect();
      const c0 = content.getBoundingClientRect();
      const k = c0.width / el.clientWidth || 1;
      let [x1, y1, x2, y2] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const t of targets) {
        const r = t.getBoundingClientRect();
        x1 = Math.min(x1, (r.left - c0.left) / k);
        y1 = Math.min(y1, (r.top - c0.top) / k);
        x2 = Math.max(x2, (r.right - c0.left) / k);
        y2 = Math.max(y2, (r.bottom - c0.top) / k);
      }
      const w = r0.width;
      const h = r0.height;
      const tw = x2 - x1 + FOCUS_PAD * 2;
      const th = y2 - y1 + FOCUS_PAD * 2;
      const s = tw * th > w * h * FOCUS_SPREAD ? 1 : Math.min(w / tw, h / th, 2.5);
      setView(clamp(s, w / 2 - ((x1 + x2) / 2) * s, h / 2 - ((y1 + y2) / 2) * s, true));
    });
    return () => cancelAnimationFrame(frame);
  }, [focusKey, clamp]);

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
      <div
        ref={inner}
        className="size-full origin-top-left"
        style={{
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`,
          transition: view.ease ? 'transform 500ms cubic-bezier(0.22, 1, 0.36, 1)' : undefined,
        }}
      >
        {children}
      </div>
      {view.s > 1.05 && (
        <button
          className="btn btn-secondary absolute right-2 top-2 size-9 rounded-full bg-black/50 backdrop-blur"
          onClick={() => setView({ s: 1, x: 0, y: 0, ease: true })}
          aria-label="Reset zoom"
        >
          <ZoomOut className="size-4" />
        </button>
      )}
    </div>
  );
}
