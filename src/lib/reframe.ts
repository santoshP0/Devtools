/** Changing the canvas shape of a video project without distorting its layers. */
export interface Canvas { w: number; h: number }
export interface Boxed { x: number; y: number; w: number; h: number; kind: string; size?: number }

export const FORMATS: { label: string; hint: string; rw: number; rh: number }[] = [
  { label: '16:9', hint: 'YouTube, landscape', rw: 16, rh: 9 },
  { label: '9:16', hint: 'Shorts, Reels, TikTok', rw: 9, rh: 16 },
  { label: '1:1', hint: 'Square', rw: 1, rh: 1 },
  { label: '4:5', hint: 'Instagram portrait', rw: 4, rh: 5 },
  { label: '4:3', hint: 'Classic', rw: 4, rh: 3 },
]

const even = (n: number) => Math.max(16, Math.round(n / 2) * 2)
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** Canvas for a ratio, keeping the short side so resolution doesn't drift. */
export function canvasFor(rw: number, rh: number, cur: Canvas): Canvas {
  const short = Math.min(cur.w, cur.h)
  return rw >= rh ? { w: even(short * rw / rh), h: even(short) } : { w: even(short), h: even(short * rh / rw) }
}

const isFull = (i: Boxed) => i.x <= 0.001 && i.y <= 0.001 && i.w >= 0.999 && i.h >= 0.999

/**
 * Layers are stored as fractions of the canvas, so a new shape would stretch
 * them. Full-frame clips stay full frame (their fit mode handles the rest);
 * other layers keep their centre and pixel proportions; subtitles keep their
 * box and only rescale the text.
 */
export function reframe<T extends Boxed>(items: T[], from: Canvas, to: Canvas): T[] {
  const k = Math.min(to.w, to.h) / Math.min(from.w, from.h)
  return items.map(i => {
    const size = i.size === undefined ? {} : { size: Math.max(8, Math.round(i.size * k)) }
    if (i.kind === 'audio' || isFull(i) || i.kind === 'subtitle') return { ...i, ...size }
    let w = i.w * from.w * k / to.w, h = i.h * from.h * k / to.h
    const over = Math.max(1, w, h)
    w /= over; h /= over
    return {
      ...i, ...size, w, h,
      x: clamp(i.x + i.w / 2 - w / 2, 0, 1 - w),
      y: clamp(i.y + i.h / 2 - h / 2, 0, 1 - h),
    }
  })
}
