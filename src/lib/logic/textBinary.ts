export type Format = 'binary' | 'hex' | 'octal' | 'decimal' | 'utf8codes'

export function textToFormat(text: string, fmt: Format): string {
  const bytes = new TextEncoder().encode(text)
  switch (fmt) {
    case 'binary':
      return Array.from(bytes).map(b => b.toString(2).padStart(8, '0')).join(' ')
    case 'hex':
      return Array.from(bytes).map(b => b.toString(16).padStart(2, '0').toUpperCase()).join(' ')
    case 'octal':
      return Array.from(bytes).map(b => b.toString(8).padStart(3, '0')).join(' ')
    case 'decimal':
      return Array.from(bytes).join(' ')
    case 'utf8codes':
      return Array.from(text).map(c => c.codePointAt(0)).join(' ')
  }
}

export function formatToText(encoded: string, fmt: Format): string {
  const parts = encoded.trim().split(/\s+/).filter(Boolean)
  let bytes: number[]
  switch (fmt) {
    case 'binary':
      bytes = parts.map(p => parseInt(p, 2))
      break
    case 'hex':
      // also takes digits with no spaces: 48656c6c6f
      bytes = parts.flatMap(p => p.replace(/^0x/i, '').match(/..?/g) ?? ['']).map(p => parseInt(p, 16))
      break
    case 'octal':
      bytes = parts.map(p => parseInt(p, 8))
      break
    case 'decimal':
      bytes = parts.map(p => parseInt(p, 10))
      break
    case 'utf8codes':
      return parts.map(p => String.fromCodePoint(parseInt(p, 10))).join('')
  }
  if (bytes.some(b => !(b >= 0 && b <= 255))) throw new Error('Invalid input')
  return new TextDecoder().decode(new Uint8Array(bytes))
}
