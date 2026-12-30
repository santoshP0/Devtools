/** Subtitle cues, in seconds. Reads SRT and WebVTT, writes SRT. */
export interface Cue { start: number; end: number; text: string }

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?/
const RANGE = new RegExp(`^\\s*${TIME.source}\\s*-->\\s*${TIME.source}`)

const secs = (h?: string, m?: string, s?: string, ms?: string) =>
  Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s) + Number((ms ?? '0').padEnd(3, '0')) / 1000

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', nbsp: '\u00a0', quot: '"' }

// Formatting tags (<i>, <font>, VTT <c.x>/<v Name>, ASS {\an8}) are dropped: one
// style applies to the whole track.
const clean = (t: string) =>
  t.replace(/<\/?[a-zA-Z][^<>]*>/g, '')
    .replace(/<\d[\d:.]*>/g, '')
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/&(amp|lt|gt|nbsp|quot);/g, (_, e: string) => ENTITIES[e])
    .trim()

/** Malformed blocks are skipped rather than failing the whole file. */
export function parseSubtitles(raw: string): Cue[] {
  const lines = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')
  const cues: Cue[] = []
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(RANGE)
    if (!m) continue
    const start = secs(m[1], m[2], m[3], m[4]), end = secs(m[5], m[6], m[7], m[8])
    const body: string[] = []
    while (i + 1 < lines.length && lines[i + 1].trim() !== '') {
      if (RANGE.test(lines[i + 1])) {          // blank separator missing
        if (/^\d+$/.test(body[body.length - 1]?.trim() ?? '')) body.pop()
        break
      }
      body.push(lines[++i])
    }
    const text = clean(body.join('\n'))
    if (text && end > start) cues.push({ start, end, text })
  }
  return cues.sort((a, b) => a.start - b.start)
}

const stamp = (t: number) => {
  const ms = Math.max(0, Math.round(t * 1000))
  const p = (n: number, l = 2) => String(n).padStart(l, '0')
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`
}

// A blank line would end the cue early, so blank lines inside a cue are dropped.
export const toSrt = (cues: Cue[]) =>
  cues.map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text.replace(/\n\s*\n+/g, '\n')}\n`).join('\n')

/** Text on screen at `t`; overlapping cues stack. */
export const cueAt = (cues: Cue[], t: number) =>
  cues.filter(c => t >= c.start && t < c.end).map(c => c.text).join('\n')

/** Subtitle files are often not UTF-8; fall back to Windows-1252. */
export function decodeSubtitleBytes(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf)
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf)
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(buf)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf) }
  catch { return new TextDecoder('windows-1252').decode(buf) }
}
