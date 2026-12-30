/** Swap every match for a placeholder so later edits can't touch it; `restore` puts them back. */
export function mask(text: string, re: RegExp, keep: (m: string) => string = m => m) {
  const kept: string[] = []
  const masked = text.replace(re, m => `\u0001${kept.push(keep(m)) - 1}\u0002`)
  return { masked, restore: (s: string) => s.replace(/\u0001(\d+)\u0002/g, (_, i) => kept[Number(i)]) }
}
