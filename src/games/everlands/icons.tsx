import type { Card } from './rules';

export const RESOURCE_COLORS: Record<Card, string> = {
  timber: '#4f8a43',
  clay: '#c8693a',
  wool: '#a9cf6b',
  grain: '#e4b83f',
  ore: '#9aa1ad',
  fish: '#4aa8d8',
};

/** Small resource glyphs drawn in a 24×24 box. */
export function ResourceGlyph({ resource }: { resource: Card }) {
  switch (resource) {
    case 'timber':
      return (
        <g>
          <rect x="11" y="17" width="2" height="4" rx="0.5" fill="#6b4524" />
          <path d="M12 3 L17.5 11 H6.5 Z" fill="#3f7a3a" />
          <path d="M12 7 L19 17 H5 Z" fill="#4f8a43" />
          <path d="M12 7 L19 17 H12 Z" fill="#3f7a3a" />
        </g>
      );
    case 'clay':
      return (
        <g stroke="#7a3518" strokeWidth="0.8">
          <rect x="3.5" y="13" width="8" height="4.5" rx="0.6" fill="#c8693a" />
          <rect x="12.5" y="13" width="8" height="4.5" rx="0.6" fill="#b85a2d" />
          <rect x="8" y="7.5" width="8" height="4.5" rx="0.6" fill="#d77a48" />
        </g>
      );
    case 'wool':
      return (
        <g>
          <path d="M8 16.5 V20 M15 16.5 V20" stroke="#3a3a3a" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M6 13 a3 3 0 0 1 3-4.5 a3.2 3.2 0 0 1 5.5-0.5 a3 3 0 0 1 3.5 4 a2.8 2.8 0 0 1-2 4.5 H8.5 a2.8 2.8 0 0 1-2.5-3.5 Z" fill="#f4f1ea" />
          <ellipse cx="18.6" cy="11.4" rx="2" ry="2.4" fill="#3a3a3a" />
        </g>
      );
    case 'grain':
      return (
        <g>
          <path d="M12 21 V8" stroke="#b98a24" strokeWidth="1.2" strokeLinecap="round" />
          {[5, 8.5, 12].map((y) => (
            <g key={y}>
              <ellipse cx="9.8" cy={y + 1.5} rx="1.6" ry="2.6" transform={`rotate(-30 9.8 ${y + 1.5})`} fill="#e4b83f" />
              <ellipse cx="14.2" cy={y + 1.5} rx="1.6" ry="2.6" transform={`rotate(30 14.2 ${y + 1.5})`} fill="#e9c457" />
            </g>
          ))}
          <ellipse cx="12" cy="4.6" rx="1.4" ry="2.4" fill="#f0cf6a" />
        </g>
      );
    case 'ore':
      return (
        <g>
          <path d="M3.5 18 L7 9 L12.5 5.5 L18 8.5 L20.5 18 Z" fill="#7d8390" />
          <path d="M12.5 5.5 L18 8.5 L20.5 18 L13.5 18 Z" fill="#a3a9b5" />
          <path d="M7 9 L12.5 5.5 L11 11 Z" fill="#c2c7d0" />
        </g>
      );
    case 'fish':
      return (
        <g>
          <path d="M17 12 L22 7.5 L21 12 L22 16.5 Z" fill="#2f86b8" />
          <path d="M2.5 12 C5 6.5 13 5.5 17.5 12 C13 18.5 5 17.5 2.5 12 Z" fill="#4aa8d8" />
          <path d="M2.5 12 C5 17.5 13 18.5 17.5 12 Z" fill="#3793c4" />
          <path d="M9.5 8.2 C10.5 10 10.5 14 9.5 15.8" stroke="#2f86b8" strokeWidth="0.9" fill="none" />
          <circle cx="5.8" cy="10.9" r="1" fill="#0f2a3a" />
        </g>
      );
  }
}

export function ResourceIcon({ resource, className = 'size-6' }: { resource: Card; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <ResourceGlyph resource={resource} />
    </svg>
  );
}
