export interface Parsed { method: string; url: string; headers: Record<string,string>; body: string | null }

export function parseCurl(curl: string): Parsed | null {
  try {
    const s = curl.replace(/\\\n/g, ' ').replace(/\s+/g, ' ').trim()
    if (!s.toLowerCase().startsWith('curl')) return null
    const urlM = s.match(/['"]?(https?:\/\/[^\s'"]+)['"]?/)
    const url = urlM ? urlM[1] : ''
    const methodM = s.match(/-X\s+([A-Z]+)/i)
    const method = methodM ? methodM[1].toUpperCase() : (/\s(-d|--data(-raw|-binary|-urlencode)?)[\s=]/.test(s) ? 'POST' : 'GET')
    const headers: Record<string,string> = {}
    const hRe = /(?:-H|--header)\s+(['"])(.*?)\1/g; let hm
    while ((hm = hRe.exec(s)) !== null) {
      const [k,...rest] = hm[2].split(/:\s*/); if (k) headers[k.trim()] = rest.join(': ').trim()
    }
    const bodyM = s.match(/\s(?:-d|--data(?:-raw|-binary)?)[\s=]+(['"])(.+?)\1(?:\s|$)/)
    return { method, url, headers, body: bodyM ? bodyM[2] : null }
  } catch { return null }
}

// Built with JSON.stringify so quotes in a header or body can't break the code.
const headerLines = (p: Parsed) =>
  Object.keys(p.headers).length
    ? [`  headers: {\n${Object.entries(p.headers).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n  }`]
    : []
const isJson = (s: string) => { try { JSON.parse(s); return true } catch { return false } }

export function toFetch(p: Parsed): string {
  const opts = [
    ...(p.method !== 'GET' ? [`  method: ${JSON.stringify(p.method)}`] : []),
    ...headerLines(p),
    ...(p.body ? [`  body: ${isJson(p.body) ? `JSON.stringify(${p.body})` : JSON.stringify(p.body)}`] : []),
  ]
  const init = opts.length ? `, {\n${opts.join(',\n')}\n}` : ''
  return `const response = await fetch(${JSON.stringify(p.url)}${init});\nconst data = await response.json();\nconsole.log(data);`
}

export function toAxios(p: Parsed): string {
  const opts = [
    `  method: ${JSON.stringify(p.method.toLowerCase())}`,
    `  url: ${JSON.stringify(p.url)}`,
    ...headerLines(p),
    ...(p.body ? [`  data: ${isJson(p.body) ? p.body : JSON.stringify(p.body)}`] : []),
  ]
  return `const response = await axios({\n${opts.join(',\n')}\n});\nconsole.log(response.data);`
}
