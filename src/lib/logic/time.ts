export function relativeTime(ts: number) {
  const diff = Math.floor(Date.now() / 1000) - ts
  const abs = Math.abs(diff)
  const tail = diff < 0 ? 'from now' : 'ago'
  if (abs < 60) return `${abs}s ${tail}`
  if (abs < 3600) return `${Math.floor(abs / 60)}m ${tail}`
  if (abs < 86400) return `${Math.floor(abs / 3600)}h ${tail}`
  return `${Math.floor(abs / 86400)}d ${tail}`
}

/** `UTC+05:30` for a zone at a moment. */
export function offsetLabel(tz: string, date: Date) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' })
    .formatToParts(date).find(p => p.type === 'timeZoneName')!.value
  return part === 'GMT' ? 'UTC+00:00' : part.replace('GMT', 'UTC')
}

const offsetMs = (tz: string, date: Date) => {
  const [, sign, h, m] = offsetLabel(tz, date).match(/([+-])(\d\d):(\d\d)/)!
  return (sign === '-' ? -1 : 1) * (Number(h) * 60 + Number(m)) * 60000
}

/** ISO text for a moment as seen in a zone: `2026-01-31T09:00:00+05:30`. */
export const isoInZone = (date: Date, tz: string) =>
  new Date(date.getTime() + offsetMs(tz, date)).toISOString().slice(0, 19) + offsetLabel(tz, date).slice(3)

/** Read a date. Text without its own offset is taken as wall-clock time in `tz`. */
export function parseInZone(text: string, tz: string): Date {
  const t = text.trim()
  const hasOffset = /(?:Z|[+-]\d\d:?\d\d)$/i.test(t) && /\d[T ]\d/.test(t)
  const asUtc = new Date(hasOffset ? t : /[T ]\d/.test(t) ? `${t.replace(' ', 'T')}Z` : `${t}T00:00:00Z`)
  if (isNaN(asUtc.getTime())) throw new Error(`"${text}" is not a date. Use a form like 2026-01-31T09:00`)
  if (hasOffset) return asUtc
  // second pass settles times near a clock change
  const guess = new Date(asUtc.getTime() - offsetMs(tz, asUtc))
  return new Date(asUtc.getTime() - offsetMs(tz, guess))
}
