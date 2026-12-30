export function luminance(hex: string) {
  const r = parseInt(hex.slice(1,3),16)/255, g = parseInt(hex.slice(3,5),16)/255, b = parseInt(hex.slice(5,7),16)/255
  const f = (v: number) => v <= 0.03928 ? v/12.92 : ((v+0.055)/1.055)**2.4
  return 0.2126*f(r) + 0.7152*f(g) + 0.0722*f(b)
}
export function contrast(h1: string, h2: string) {
  try {
    const l1=luminance(h1), l2=luminance(h2)
    const [hi,lo]=l1>l2?[l1,l2]:[l2,l1]
    return ((hi+0.05)/(lo+0.05)).toFixed(2)
  } catch { return '0' }
}
