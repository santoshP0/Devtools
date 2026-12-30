const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

interface Field { unit: string; lo: number; hi: number; names?: string[] }
const FIELDS: Field[] = [
  { unit: 'minute', lo: 0, hi: 59 },
  { unit: 'hour', lo: 0, hi: 23 },
  { unit: 'day', lo: 1, hi: 31 },
  { unit: 'month', lo: 1, hi: 12, names: MONTHS },
  { unit: 'weekday', lo: 0, hi: 7, names: DAYS },   // 0 and 7 are both Sunday
]

function split(expr: string): string[] {
  const parts = expr.trim().split(/\s+/)
  if (parts.length !== 5) throw new Error('Cron must have 5 fields: min hour day month weekday')
  return parts
}

/** Every value a field allows: `*`, lists, ranges, steps and names. */
function values(spec: string, f: Field): Set<number> {
  const bad = () => new Error(`"${spec}" is not a valid ${f.unit}`)
  const num = (s: string) => {
    const named = f.names?.findIndex(n => n.toLowerCase() === s.toLowerCase()) ?? -1
    const n = named >= 0 ? named + (f.unit === 'month' ? 1 : 0) : /^\d+$/.test(s) ? Number(s) : NaN
    if (!(n >= f.lo && n <= f.hi)) throw bad()
    return n
  }
  const out = new Set<number>()
  for (const part of spec.split(',')) {
    const [range, stepText, extra] = part.split('/')
    const step = stepText === undefined ? 1 : Number(stepText)
    if (extra !== undefined || !Number.isInteger(step) || step < 1) throw bad()
    let a = f.lo, b = f.unit === 'weekday' ? 6 : f.hi
    if (range !== '*') {
      const ends = range.split('-')
      if (ends.length > 2) throw bad()
      a = num(ends[0])
      b = ends.length === 2 ? num(ends[1]) : stepText === undefined ? a : b
      if (b < a) throw bad()
    }
    for (let n = a; n <= b; n += step) out.add(f.unit === 'weekday' ? n % 7 : n)
  }
  return out
}

/** Plain-language reading, one line per field. Throws on an invalid expression. */
export function parseCron(expr: string) {
  const parts = split(expr)
  parts.forEach((p, i) => values(p, FIELDS[i]))
  const name = (f: Field, v: string) => f.names?.[Number(v) % (f.unit === 'weekday' ? 7 : 13) - (f.unit === 'month' ? 1 : 0)] ?? v
  const say = (v: string, f: Field) => {
    if (v === '*') return `every ${f.unit}`
    if (v.startsWith('*/')) return `every ${v.slice(2)} ${f.unit}s`
    return v.split(',').map(p => p.split('-').map(x => name(f, x)).join('–')).join(', ')
  }
  const labels = ['Minute', 'Hour', 'Day of month', 'Month', 'Day of week']
  return parts.map((p, i) => `${labels[i]}: ${say(p, FIELDS[i])}`).join('\n')
}

/** Upcoming run times in local time. Empty when the date never occurs (31 Feb). */
export function getNextRuns(expr: string, count = 8, from = new Date()): Date[] {
  const parts = split(expr)
  const [min, hour, dom, mon, dow] = parts.map((p, i) => values(p, FIELDS[i]))
  // Standard cron rule: when both day fields are restricted, either may match.
  const anyDom = parts[2].startsWith('*'), anyDow = parts[4].startsWith('*')
  const dayOk = (d: Date) => {
    const a = dom.has(d.getDate()), b = dow.has(d.getDay())
    return anyDom || anyDow ? a && b : a || b
  }
  const runs: Date[] = []
  const day = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  // 8 years always covers a 29 February
  for (let i = 0; i < 366 * 8 && runs.length < count; i++, day.setDate(day.getDate() + 1)) {
    if (!mon.has(day.getMonth() + 1) || !dayOk(day)) continue
    for (const h of [...hour].sort((a, b) => a - b)) {
      for (const m of [...min].sort((a, b) => a - b)) {
        const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m)
        if (t.getHours() !== h || t <= from) continue   // skipped by a clock change, or past
        runs.push(t)
        if (runs.length === count) return runs
      }
    }
  }
  return runs
}
