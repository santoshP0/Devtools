export type EscType = 'JSON' | 'HTML' | 'URL' | 'RegEx' | 'SQL' | 'Unicode'
export const escapeTransforms: Record<EscType, { encode: (s: string) => string; decode: (s: string) => string }> = {
  JSON: {
    encode: s => JSON.stringify(s).slice(1,-1),
    decode: s => { try { return JSON.parse('"' + s + '"') } catch { throw new Error('Invalid JSON string') } },
  },
  HTML: {
    encode: s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#x27;'),
    // DOMParser, not innerHTML: a parsed document never runs scripts or event handlers
    decode: s => new DOMParser().parseFromString(s, 'text/html').documentElement.textContent || '',
  },
  URL: {
    encode: s => encodeURIComponent(s),
    decode: s => { try { return decodeURIComponent(s) } catch { throw new Error('Invalid URL encoding') } },
  },
  RegEx: {
    encode: s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    decode: s => s.replace(/\\([.*+?^${}()|[\]\\])/g, '$1'),
  },
  SQL: {
    encode: s => s.replace(/'/g,"''").replace(/\\/g,'\\\\'),
    decode: s => s.replace(/''/g,"'").replace(/\\\\/g,'\\'),
  },
  Unicode: {
    encode: s => s.replace(/[^\x00-\x7f]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`),
    decode: s => s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCodePoint(parseInt(h,16))),
  },
}
