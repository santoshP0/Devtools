const encode = (data: Uint8Array | string) => {
  let bin = ''
  for (const b of typeof data === 'string' ? new TextEncoder().encode(data) : data) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const decode = (s: string) =>
  new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))

export const ALGORITHMS = [
  { label: 'HS256', hash: 'SHA-256' },
  { label: 'HS384', hash: 'SHA-384' },
  { label: 'HS512', hash: 'SHA-512' },
] as const
export type AlgLabel = typeof ALGORITHMS[number]['label']

export async function signJwt(header: string, payload: string, secret: string, alg: AlgLabel): Promise<string> {
  const body = `${encode(header)}.${encode(payload)}`
  const enc = new TextEncoder()
  const hash = ALGORITHMS.find(a => a.label === alg)!.hash
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash }, false, ['sign'])
  return `${body}.${encode(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body))))}`
}

export function decodeJwt(token: string): { header: Record<string, unknown>; payload: Record<string, unknown>; signature: string } {
  const parts = token.trim().split('.')
  if (parts.length !== 3) throw new Error('Not a valid JWT: expected 3 parts separated by dots.')
  try {
    return { header: JSON.parse(decode(parts[0])), payload: JSON.parse(decode(parts[1])), signature: parts[2] }
  } catch { throw new Error('Failed to decode JWT. Ensure it is a valid token.') }
}
