export type Base = 'dec' | 'hex' | 'bin' | 'oct'
const PREFIX: Record<Base, string> = { dec: '', hex: '0x', bin: '0b', oct: '0o' }

/** Whole numbers of any size. BigInt, because plain numbers lose digits past 2^53. */
export function convertBase(value: string, from: Base): Record<Base, string> {
  const digits = value.trim().replace(/^0[xXbBoO]/, '')
  if (!/^[0-9a-fA-F]+$/.test(digits)) throw new Error('Not a whole number in that base')
  let n: bigint
  try { n = BigInt(PREFIX[from] + digits) } catch { throw new Error('Not a whole number in that base') }
  return { dec: n.toString(), hex: n.toString(16).toUpperCase(), bin: n.toString(2), oct: n.toString(8) }
}
