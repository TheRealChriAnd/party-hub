import { useEffect, useRef, useState } from 'react';
import { CameraOff, X } from 'lucide-react';
import { useT } from '../core/i18n';
import { normalizeRoomCode } from '../core/ids';
import { STRINGS } from '../core/strings';

type Detect = (video: HTMLVideoElement) => Promise<string | null>;

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
interface BarcodeDetectorClass {
  new (options: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats?(): Promise<string[]>;
}

/** A room code from the TV's join link (`…?room=ABCD`) or a bare code. */
export function roomFromQr(text: string): string | null {
  let raw = text.trim();
  try {
    raw = new URL(raw).searchParams.get('room') ?? '';
  } catch {
    // Not a link: maybe just the code.
  }
  const code = normalizeRoomCode(raw);
  return /^[A-Za-z]{4}$/.test(raw.replace(/[\s-]/g, '')) ? code : null;
}

/** The built-in detector where there is one (Chrome on Android), otherwise jsQR, which is only downloaded when needed. */
async function makeDetector(): Promise<Detect> {
  const Native = (window as unknown as { BarcodeDetector?: BarcodeDetectorClass }).BarcodeDetector;
  try {
    if (Native && (!Native.getSupportedFormats || (await Native.getSupportedFormats()).includes('qr_code'))) {
      const detector = new Native({ formats: ['qr_code'] });
      return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
    }
  } catch {
    // Fall back to jsQR.
  }
  const { default: jsQR } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return async (video) => {
    if (!ctx || !video.videoWidth) return null;
    // A smaller frame is plenty for a QR code on a TV and much faster.
    const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' })?.data ?? null;
  };
}

/** Full-screen camera view that closes as soon as it sees a Party Hub join code. */
export function QrScanner({ onRoom, onClose }: { onRoom: (code: string) => void; onClose: () => void }) {
  const t = useT(STRINGS);
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<'denied' | 'unsupported' | null>(null);
  const found = useRef(onRoom);
  useEffect(() => {
    found.current = onRoom;
  });

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('unsupported');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      } catch {
        if (!stopped) setError('denied');
        return;
      }
      const v = video.current;
      if (stopped || !v) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      v.srcObject = stream;
      await v.play().catch(() => {});
      const detect = await makeDetector().catch(() => null);
      if (!detect) {
        if (!stopped) setError('unsupported');
        return;
      }
      const scan = async () => {
        if (stopped) return;
        const text = v.readyState >= 2 ? await detect(v).catch(() => null) : null;
        const code = text ? roomFromQr(text) : null;
        if (stopped) return;
        if (code) {
          navigator.vibrate?.(40);
          found.current(code);
          return;
        }
        timer = setTimeout(() => void scan(), 160);
      };
      void scan();
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label={t.scanQr} className="animate-enter fixed inset-0 z-50 bg-black">
      <video ref={video} muted playsInline className="absolute inset-0 size-full object-cover" />
      {!error && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="qr-frame relative aspect-square w-[min(72vw,20rem)] rounded-[2rem] shadow-[0_0_0_100vmax_rgb(0_0_0/0.55)]">
            <div className="qr-line absolute inset-x-6 h-0.5 rounded-full bg-accent shadow-[0_0_1rem_var(--color-accent)]" />
          </div>
        </div>
      )}
      <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-3 px-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <span className="text-lg font-semibold text-white drop-shadow">{t.scanQr}</span>
        <button onClick={onClose} aria-label="✕" className="grid size-11 place-items-center rounded-full bg-white/15 text-white backdrop-blur">
          <X className="size-6" />
        </button>
      </div>
      <div className="absolute inset-x-0 bottom-0 px-6 pb-[max(2rem,env(safe-area-inset-bottom))] text-center">
        {error ? (
          <div className="mx-auto flex max-w-sm flex-col items-center gap-3 rounded-2xl bg-zinc-900/90 p-5 text-white/80">
            <CameraOff className="size-8 text-bad" />
            {error === 'denied' ? t.scanDenied : t.scanUnsupported}
          </div>
        ) : (
          <span className="text-white/80 drop-shadow">{t.scanHint}</span>
        )}
      </div>
    </div>
  );
}
