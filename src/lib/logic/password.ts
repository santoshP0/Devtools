export const CHARS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  numbers: '0123456789',
  symbols: '!@#$%^&*()_+-=[]{}|;:,.<>?',
}

export function makePassword(length: number, pool: string): string {
  // Bytes past the last whole multiple of the pool are thrown away; keeping
  // them would make the first characters of the pool more likely.
  const limit = 256 - (256 % pool.length)
  let out = ''
  while (out.length < length) {
    for (const b of crypto.getRandomValues(new Uint8Array(length))) {
      if (b < limit && out.length < length) out += pool[b % pool.length]
    }
  }
  return out
}
