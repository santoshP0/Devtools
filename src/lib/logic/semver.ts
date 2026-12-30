export function parseSemver(v: string) {
  const m = String(v).replace(/^[v^~]*/,'').match(/^(\d+)\.(\d+)\.(\d+)(?:-([^+]+))?(?:\+(.+))?$/)
  if (!m) return null
  return { major:+m[1], minor:+m[2], patch:+m[3], pre:m[4]||'', build:m[5]||'' }
}
export function compareSemver(a: string, b: string) {
  const av=parseSemver(a), bv=parseSemver(b)
  if (!av||!bv) return null
  if (av.major!==bv.major) return av.major>bv.major?1:-1
  if (av.minor!==bv.minor) return av.minor>bv.minor?1:-1
  if (av.patch!==bv.patch) return av.patch>bv.patch?1:-1
  if (!av.pre&&bv.pre) return 1; if (av.pre&&!bv.pre) return -1
  return Math.sign(av.pre.localeCompare(bv.pre, 'en', { numeric: true }))   // rc.10 is after rc.2
}
export function satisfiesSemver(version: string, range: string) {
  const v = parseSemver(version); if (!v) return false
  const r = range.trim()
  if (r === '*' || r === '') return true
  if (r.startsWith('^')) {
    const base = parseSemver(r.slice(1)); if (!base) return false
    if (base.major>0) return v.major===base.major && (compareSemver(version,r.slice(1))??-1)>=0
    if (base.minor>0) return v.major===0&&v.minor===base.minor&&(compareSemver(version,r.slice(1))??-1)>=0
    return v.major===0&&v.minor===0&&v.patch>=base.patch
  }
  if (r.startsWith('~')) {
    const base = parseSemver(r.slice(1)); if (!base) return false
    return v.major===base.major&&v.minor===base.minor&&v.patch>=base.patch
  }
  if (r.startsWith('>=')) { return (compareSemver(version,r.slice(2))??-1)>=0 }
  if (r.startsWith('>'))  { return (compareSemver(version,r.slice(1))??-1)>0 }
  if (r.startsWith('<=')) { return (compareSemver(version,r.slice(2))??1)<=0 }
  if (r.startsWith('<'))  { return (compareSemver(version,r.slice(1))??1)<0 }
  return compareSemver(version,r)===0
}
