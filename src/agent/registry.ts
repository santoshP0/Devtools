import { invoke } from '@tauri-apps/api/core'
import type { Prop, Schema } from './schema'
import { DATA_FORMATS, convertData, type DataFormat } from '../lib/logic/convert'
import { jsonPath } from '../lib/logic/jsonPath'
import { jsonToTypescript } from '../lib/logic/jsonTypes'
import { formatSQL } from '../lib/logic/sql'
import { formatCSS, minifyCSS } from '../lib/logic/css'
import { parseCurl, toAxios, toFetch } from '../lib/logic/curl'
import { conversions } from '../lib/logic/textCase'
import { slugify } from '../lib/logic/slugify'
import { OPS } from '../lib/logic/lines'
import { textStats } from '../lib/logic/textStats'
import { escapeTransforms, type EscType } from '../lib/logic/escape'
import { formatToText, textToFormat, type Format } from '../lib/logic/textBinary'
import { convertBase, type Base } from '../lib/logic/base'
import { compareSemver, parseSemver, satisfiesSemver } from '../lib/logic/semver'
import { getNextRuns, parseCron } from '../lib/logic/cron'
import { isoInZone, parseInZone, relativeTime } from '../lib/logic/time'
import { HTTP_CODES } from '../lib/logic/httpCodes'
import { hexToRgb, hslToRgb, isValidHex, rgbToHex, rgbToHsl } from '../lib/logic/color'
import { contrast } from '../lib/logic/contrast'
import { generatePalette, type PaletteType } from '../lib/logic/palette'
import { ALGORITHMS, decodeJwt, signJwt, type AlgLabel } from '../lib/logic/jwt'
import { CHARS, makePassword } from '../lib/logic/password'
import { paragraph } from '../lib/logic/lorem'
import { FIELD_TYPES, generateField } from '../lib/logic/mockData'
import { base64ToBytes, svgToPng } from '../lib/svgToPng'

export interface Tool {
  name: string
  description: string
  inputSchema: Schema
  /** Creates a file. Everything else only reads. */
  writes?: boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  run: (a: any, jobId: string) => unknown
}

// ── Schema shorthand ────────────────────────────────────────────────────────
const str = (description: string, more: Partial<Prop> = {}): Prop => ({ type: 'string', description, ...more })
const pick = (values: readonly string[], description: string, def?: string): Prop => ({ type: 'string', enum: values, description, ...(def ? { default: def } : {}) })
const int = (description: string, minimum: number, maximum: number, def?: number): Prop => ({ type: 'integer', description, minimum, maximum, ...(def === undefined ? {} : { default: def }) })
const num = (description: string, minimum: number, maximum: number, def?: number): Prop => ({ ...int(description, minimum, maximum, def), type: 'number' })
const bool = (description: string, def: boolean): Prop => ({ type: 'boolean', description, default: def })
const list = (description: string, items: Prop): Prop => ({ type: 'array', description, items })

const tools: Tool[] = []
/** Arguments without a default are required, unless their name ends in `?`. */
function tool(name: string, description: string, props: Record<string, Prop>, run: Tool['run'], writes = false) {
  const properties = Object.fromEntries(Object.entries(props).map(([k, p]) => [k.replace('?', ''), p]))
  const required = Object.keys(props).filter(k => !k.endsWith('?') && props[k].default === undefined)
  tools.push({ name, description, inputSchema: { type: 'object', properties, required, additionalProperties: false }, run, writes })
}

// ── Files ───────────────────────────────────────────────────────────────────
const OUT = 'Name for the new file. It is saved in the output folder and never replaces an existing file.'
const PATH = 'Absolute path of a file on this computer.'
const baseName = (path: string) => path.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, '')
const withExt = (name: string | undefined, fallback: string, ext: string) => {
  const n = name ?? fallback
  return n.toLowerCase().endsWith(`.${ext}`) ? n : `${n}.${ext}`
}
const readBytes = async (path: string) => new Uint8Array(await invoke<ArrayBuffer>('read_file', { path }))
export const save = (name: string, b64: string) => invoke<string>('agent_save', { name, b64 })
export const textToBase64 = (s: string) => {
  let bin = ''
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b)
  return btoa(bin)
}

/** Runs ffmpeg through the app's own command and reports sizes. */
async function media(input: string, name: string, opts: object, strip = false) {
  const output = await invoke<string>('agent_output_path', { name })
  const r = await invoke<{ ok: boolean; log: string; in_size: number; out_size: number }>('ffmpeg_compress',
    { req: { input, output, strip_metadata: strip, ...opts } })
  if (!r.ok) throw new Error(`ffmpeg failed: ${r.log.trim().split('\n').slice(-3).join(' ')}`)
  return { path: output, bytes_before: r.in_size, bytes_after: r.out_size }
}

const hex6 = (c: string) => {
  const h = /^#?([0-9a-f]{3})$/i.test(c) ? c.replace('#', '').replace(/./g, '$&$&') : c.replace('#', '')
  if (!isValidHex(`#${h}`)) throw new Error(`"${c}" is not a hex colour like #0d9488`)
  return `#${h.toLowerCase()}`
}
const zone = (z: string) => {
  try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return z } catch { throw new Error(`"${z}" is not a time zone. Use a name like Asia/Kolkata`) }
}
const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

// ── Data and code ───────────────────────────────────────────────────────────
tool('convert_data', 'Convert between JSON, YAML, TOML, XML and CSV. CSV output needs an array of objects; TOML output needs an object.',
  { input: str('The text to convert.'), from: pick(DATA_FORMATS, 'Format of the input.'), to: pick(DATA_FORMATS, 'Format to produce.') },
  (a: { input: string; from: DataFormat; to: DataFormat }) => convertData(a.input, a.from, a.to))

tool('format_json', 'Format, minify or validate JSON. Errors give the line and column.',
  { input: str('JSON text.'), mode: pick(['format', 'minify', 'validate'], 'What to do.', 'format'), indent: int('Spaces per level.', 1, 8, 2) },
  async a => {
    const r = await invoke<{ ok: boolean; output: string; keys_count: number; depth: number; error?: { message: string } }>(
      'json_process', { req: { input: a.input, mode: a.mode, indent: a.indent, use_tabs: false } })
    if (!r.ok) throw new Error(`Invalid JSON: ${r.error?.message}`)
    return a.mode === 'validate' ? { valid: true, keys: r.keys_count, depth: r.depth } : r.output
  })

tool('query_json', 'Pick values out of JSON with a JSONPath. Supports $, .key, [n], [-1], [*] and ..key. Returns an array of matches.',
  { input: str('JSON text.'), path: str('For example $.users[*].email') },
  a => jsonPath(JSON.parse(a.input), a.path))

tool('json_to_typescript', 'Generate TypeScript interfaces from a JSON sample.',
  { input: str('JSON text.'), root_name: str('Name of the top interface.', { default: 'Root' }) },
  a => jsonToTypescript(a.input, a.root_name))

tool('format_sql', 'Format a SQL query with one clause per line and upper-case keywords.', { input: str('SQL text.') }, a => formatSQL(a.input))

tool('format_css', 'Format or minify CSS. Comments are removed.',
  { input: str('CSS text.'), mode: pick(['format', 'minify'], 'What to do.', 'format') },
  a => (a.mode === 'minify' ? minifyCSS : formatCSS)(a.input))

tool('curl_to_code', 'Turn a curl command into JavaScript using fetch or axios.',
  { curl: str('The curl command.'), target: pick(['fetch', 'axios'], 'Library to use.', 'fetch') },
  a => {
    const p = parseCurl(a.curl)
    if (!p?.url) throw new Error('No curl command with an http(s) URL found')
    return (a.target === 'axios' ? toAxios : toFetch)(p)
  })

tool('regex', 'Test a regular expression, or replace with it. Rust regex syntax: no look-around or back-references.',
  { pattern: str('The expression, without slashes.'), text: str('Text to search.'), flags: str('Any of i, m, s, g. Without g only the first match counts.', { default: 'g' }), 'replace?': str('Replacement text. $1 inserts a group.') },
  async a => {
    const r = await invoke<{ ok: boolean; error?: string; matches: { text: string; line: number; col: number; captures: (string | null)[] }[]; total_matches: number; replaced?: string }>(
      'regex_execute', { req: { pattern: a.pattern, flags: a.flags, text: a.text, replace: a.replace ?? null, max_matches: 500 } })
    if (!r.ok) throw new Error(r.error ?? 'Invalid pattern')
    return a.replace === undefined
      ? { total: r.total_matches, matches: r.matches.map(({ text, line, col, captures }) => ({ text, line, col, captures })) }
      : { total: r.total_matches, replaced: r.replaced }
  })

tool('diff_text', 'Compare two texts and return a unified diff with line counts.',
  { original: str('Text before.'), modified: str('Text after.') },
  async a => {
    const r = await invoke<{ patch: string; additions: number; deletions: number }>('generate_patch', { req: { original: a.original, modified: a.modified, name_a: 'original', name_b: 'modified' } })
    return { additions: r.additions, deletions: r.deletions, patch: r.patch }
  })

// ── Text ────────────────────────────────────────────────────────────────────
const caseId = (label: string) => label.replace(/[ .-]/g, '_').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase()
const CASES = Object.fromEntries(conversions.map(c => [caseId(c.label), c.fn]))
tool('change_case', 'Change the case of text, for example to snake_case or camelCase.',
  { text: str('Text to change.'), case: pick(Object.keys(CASES), 'Target case.') }, a => CASES[a.case](a.text))

tool('slugify', 'Make a URL slug from text.',
  { text: str('Text to turn into a slug.'), separator: pick(['-', '_'], 'Word separator.', '-') }, a => slugify(a.text, a.separator))

tool('edit_lines', 'Apply operations to lines of text, in the order given.',
  { text: str('Text with one item per line.'), operations: list('Operations to apply.', pick(OPS.map(o => o.id), 'Operation.')) },
  a => (a.operations as string[]).reduce((lines, id) => OPS.find(o => o.id === id)!.fn(lines), a.text.split(/\r?\n/) as string[]).join('\n'))

tool('count_text', 'Count words, characters, sentences, paragraphs and lines, with reading time in minutes.', { text: str('Text to count.') }, a => textStats(a.text))

const ESC = Object.keys(escapeTransforms)
tool('escape_text', 'Escape or unescape text for JSON, HTML, URL, RegEx, SQL or Unicode.',
  { text: str('Text to change.'), type: pick(ESC, 'Which rules to use.'), direction: pick(['encode', 'decode'], 'Escape or unescape.', 'encode') },
  a => escapeTransforms[a.type as EscType][a.direction as 'encode' | 'decode'](a.text))

tool('encode_text', 'Encode text as Base64, hex, binary, octal, decimal bytes or code points, or decode it back.',
  { text: str('Text or encoded text.'), format: pick(['base64', 'hex', 'binary', 'octal', 'decimal', 'utf8codes'], 'The encoding.'), direction: pick(['encode', 'decode'], 'Direction.', 'encode') },
  a => {
    if (a.format === 'base64') {
      return a.direction === 'encode' ? textToBase64(a.text)
        : new TextDecoder().decode(base64ToBytes(a.text.trim().replace(/-/g, '+').replace(/_/g, '/')))
    }
    return (a.direction === 'encode' ? textToFormat : formatToText)(a.text, a.format as Format)
  })

// ── Numbers, versions, time ─────────────────────────────────────────────────
tool('convert_base', 'Convert a whole number of any size between decimal, hex, binary and octal.',
  { value: str('The number as text.'), from: pick(['dec', 'hex', 'bin', 'oct'], 'Base of the value.', 'dec') }, a => convertBase(a.value, a.from as Base))

tool('check_semver', 'Compare two semantic versions, or test a version against one range such as ^1.2.0, ~1.2.0 or >=1.2.0.',
  { version: str('Full version, such as 1.4.2'), 'other?': str('Version to compare with.'), 'range?': str('A single range. Compound ranges are not supported.') },
  a => {
    if (!parseSemver(a.version)) throw new Error(`"${a.version}" is not a full version like 1.4.2`)
    if (a.other === undefined && a.range === undefined) throw new Error('Give "other" or "range"')
    const out: Record<string, unknown> = {}
    if (a.other !== undefined) {
      const c = compareSemver(a.version, a.other)
      if (c === null) throw new Error(`"${a.other}" is not a full version like 1.4.2`)
      out.comparison = c > 0 ? 'newer' : c < 0 ? 'older' : 'equal'
    }
    if (a.range !== undefined) {
      const m = a.range.trim().match(/^(\^|~|>=|<=|>|<|=)?\s*(.+)$/)
      if (a.range.trim() !== '*' && !(m && parseSemver(m[2]) && !/\s/.test(m[2]))) throw new Error(`"${a.range}" is not supported. Use one range with a full version, like ^1.2.0`)
      out.satisfies = satisfiesSemver(a.version, a.range.trim() === '*' ? '*' : (m![1] === '=' ? '' : m![1] ?? '') + m![2])
    }
    return out
  })

tool('explain_cron', 'Explain a five-field cron expression and list its next run times.',
  { expression: str('For example 0 9 * * 1-5'), count: int('How many run times.', 1, 50, 5) },
  a => ({ meaning: parseCron(a.expression).split('\n'), time_zone: localZone(), next_runs: getNextRuns(a.expression, a.count).map(d => isoInZone(d, localZone())) }))

tool('convert_timestamp', 'Convert a Unix timestamp (seconds or milliseconds) or a date to every common form. With no value, uses the current time.',
  { 'value?': str('A timestamp or a date such as 2026-01-31T09:00. Dates without an offset use time_zone.'), 'time_zone?': str('Zone name. Defaults to this computer\'s zone.') },
  a => {
    const tz = zone(a.time_zone ?? localZone())
    const v = a.value?.trim()
    const d = !v ? new Date() : /^-?\d+(\.\d+)?$/.test(v) ? new Date(Math.abs(Number(v)) >= 1e11 ? Number(v) : Number(v) * 1000) : parseInZone(v, tz)
    if (isNaN(d.getTime())) throw new Error(`"${v}" is out of range`)
    const seconds = Math.floor(d.getTime() / 1000)
    return { seconds, milliseconds: d.getTime(), utc: d.toISOString(), local: isoInZone(d, tz), time_zone: tz, relative: relativeTime(seconds) }
  })

tool('convert_timezone', 'Show one moment in several time zones, with daylight saving applied.',
  { time: str('Date and time, such as 2026-01-31T09:00'), from: str('Zone the time is in, such as Asia/Kolkata.'), to: list('Zones to show it in.', str('Zone name.')) },
  a => {
    const d = parseInZone(a.time, zone(a.from))
    return Object.fromEntries([a.from, ...a.to].map((z: string) => [z, isoInZone(d, zone(z))]))
  })

tool('http_status', 'Look up HTTP status codes by number or by word.', { query: str('For example 409 or "timeout".') },
  a => {
    const q = a.query.trim().toLowerCase()
    const found = HTTP_CODES.filter(c => /^\d+$/.test(q) ? String(c.code).startsWith(q) : JSON.stringify(c).toLowerCase().includes(q))
    if (!found.length) throw new Error(`Nothing matches "${a.query}"`)
    return found
  })

// ── Colour ──────────────────────────────────────────────────────────────────
tool('convert_color', 'Convert a colour between hex, RGB and HSL.', { color: str('#0d9488, rgb(13, 148, 136) or hsl(175, 84%, 32%)') },
  a => {
    const m = a.color.trim().match(/^(rgb|hsl)a?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%?[\s,]+([\d.]+)%?/i)
    const n = m ? [Number(m[2]), Number(m[3]), Number(m[4])] as const : null
    const isRgb = m?.[1].toLowerCase() === 'rgb'
    if (n && n.some((x, i) => x > (isRgb ? 255 : i ? 100 : 360))) throw new Error(`"${a.color}" is out of range`)
    const rgb = !n ? hexToRgb(hex6(a.color.trim())) : isRgb ? n.map(Math.round) as [number, number, number] : hslToRgb(...n)
    const [h, s, l] = rgbToHsl(...rgb)
    return { hex: rgbToHex(...rgb), rgb: `rgb(${rgb.join(', ')})`, hsl: `hsl(${h}, ${s}%, ${l}%)` }
  })

tool('check_contrast', 'WCAG contrast ratio of two colours, with the levels it passes.',
  { foreground: str('Hex colour of the text.'), background: str('Hex colour behind it.') },
  a => {
    const r = Number(contrast(hex6(a.foreground), hex6(a.background)))
    return { ratio: r, aa_normal: r >= 4.5, aa_large: r >= 3, aaa_normal: r >= 7, aaa_large: r >= 4.5 }
  })

tool('color_palette', 'Generate a palette from one colour.',
  { color: str('Base hex colour.'), type: pick(['complementary', 'triadic', 'analogous', 'split', 'tetradic', 'tints', 'shades'], 'Kind of palette.') },
  a => generatePalette(hex6(a.color), a.type as PaletteType))

// ── Security and generators ─────────────────────────────────────────────────
tool('decode_jwt', 'Read the header and payload of a JWT. The signature is not checked.', { token: str('The JWT.') },
  a => {
    const { header, payload } = decodeJwt(a.token)
    const exp = typeof payload.exp === 'number' ? payload.exp : null
    return { header, payload, ...(exp === null ? {} : { expires: new Date(exp * 1000).toISOString(), expired: exp * 1000 < Date.now() }), signature_verified: false }
  })

tool('create_jwt', 'Create a JWT signed with a shared secret (HMAC).',
  { payload: str('Payload as JSON text.'), secret: str('Signing secret.'), algorithm: pick(ALGORITHMS.map(x => x.label), 'Algorithm.', 'HS256') },
  a => {
    const p = JSON.parse(a.payload)
    if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('The payload must be a JSON object')
    if (!a.secret) throw new Error('The secret must not be empty')
    return signJwt(JSON.stringify({ alg: a.algorithm, typ: 'JWT' }), JSON.stringify(p), a.secret, a.algorithm as AlgLabel)
  })

tool('hash_text', 'Hash text with SHA-1, SHA-256, SHA-384 and SHA-512.', { text: str('Text to hash, as UTF-8.') },
  async a => {
    const bytes = new TextEncoder().encode(a.text)
    const all = await Promise.all(['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'].map(async n =>
      [n, [...new Uint8Array(await crypto.subtle.digest(n, bytes))].map(b => b.toString(16).padStart(2, '0')).join('')]))
    return Object.fromEntries(all)
  })

tool('hash_file', 'Hash a file of any size with MD5, SHA-1, SHA-256, SHA-384 and SHA-512.', { path: str(PATH) }, a => invoke('hash_file', { path: a.path }))

tool('generate_uuid', 'Generate random version 4 UUIDs.', { count: int('How many.', 1, 1000, 1) },
  a => Array.from({ length: a.count }, () => crypto.randomUUID()))

tool('generate_password', 'Generate random passwords.',
  { length: int('Characters in each.', 6, 128, 20), count: int('How many.', 1, 100, 1), upper: bool('Include A-Z.', true), numbers: bool('Include 0-9.', true), symbols: bool('Include symbols.', true) },
  a => {
    const pool = CHARS.lower + (a.upper ? CHARS.upper : '') + (a.numbers ? CHARS.numbers : '') + (a.symbols ? CHARS.symbols : '')
    return Array.from({ length: a.count }, () => makePassword(a.length, pool))
  })

tool('lorem_ipsum', 'Generate placeholder paragraphs.', { paragraphs: int('How many.', 1, 100, 3) },
  a => Array.from({ length: a.paragraphs }, () => paragraph()).join('\n\n'))

tool('mock_data', 'Generate rows of fake data as JSON.',
  { fields: list('Columns to include.', pick(FIELD_TYPES, 'Kind of value.')), rows: int('How many rows.', 1, 10000, 10) },
  a => Array.from({ length: a.rows }, () => Object.fromEntries((a.fields as string[]).map(f => [f, generateField(f)]))))

const CODES = ['qrcode', 'pdf417', 'datamatrix', 'code128', 'code39', 'ean13', 'upca', 'rationalizedCodabar', 'interleaved2of5']
tool('create_barcode', 'Create a QR code or barcode and save it as an SVG file.',
  { text: str('What the code contains.'), type: pick(CODES, 'Kind of code.', 'qrcode'), 'file_name?': str(OUT) },
  async a => {
    const bwip = (await import('@bwip-js/browser')).default
    const flat = !['qrcode', 'pdf417', 'datamatrix'].includes(a.type)
    const svg = bwip.toSVG({ bcid: a.type, text: a.text, scale: 3, ...(flat ? { height: 15, includetext: true, textxalign: 'center' as const } : {}) })
    return { path: await save(withExt(a.file_name, a.type, 'svg'), textToBase64(svg)) }
  }, true)

// ── Diagrams and images ─────────────────────────────────────────────────────
tool('render_mermaid', 'Render a Mermaid diagram and save it as SVG or PNG. Syntax errors come back as a message, so this also checks a diagram.',
  { code: str('Mermaid source.'), format: pick(['svg', 'png'], 'File type.', 'svg'), theme: pick(['light', 'dark'], 'Colours.', 'light'), 'file_name?': str(OUT) },
  async a => {
    const { renderMermaid, sizedSvg, svgSize } = await import('../lib/mermaid')
    const dark = a.theme === 'dark'
    const svg = sizedSvg(await renderMermaid(a.code, dark))
    const { w, h } = svgSize(svg)
    const data = a.format === 'png' ? await svgToPng(svg, Math.round(w * 2), Math.round(h * 2), dark ? '#0f172a' : '#ffffff') : textToBase64(svg)
    return { path: await save(withExt(a.file_name, 'diagram', a.format), data), width: Math.round(w), height: Math.round(h) }
  }, true)

tool('image_info', 'Read the size and embedded metadata (camera, date, GPS position) of an image.', { path: str(PATH) },
  async a => {
    const { parseExif } = await import('../lib/logic/exif')
    const bytes = await readBytes(a.path)
    const size = await createImageBitmap(new Blob([bytes])).then(b => ({ width: b.width, height: b.height })).catch(() => ({}))
    return { bytes: bytes.length, ...size, metadata: parseExif(bytes.buffer) }
  })

tool('convert_image', 'Convert an image to PNG, JPEG or lossless WebP. Reads PNG, JPEG, WebP, GIF, BMP, TIFF, TGA, DDS and QOI.',
  { path: str(PATH), format: pick(['png', 'jpeg', 'webp'], 'Format to produce.'), quality: int('JPEG quality.', 1, 100, 90), 'width?': int('New width. Height follows if left out.', 1, 20000), 'height?': int('New height. Width follows if left out.', 1, 20000), 'file_name?': str(OUT) },
  async a => {
    const r = await invoke<{ data: string; width: number; height: number; size: number }>('image_convert',
      { bytes: await readBytes(a.path), format: a.format, quality: a.quality, width: a.width ?? null, height: a.height ?? null })
    return { path: await save(withExt(a.file_name, baseName(a.path), a.format === 'jpeg' ? 'jpg' : a.format), r.data), width: r.width, height: r.height, bytes: r.size }
  }, true)

tool('compress_image', 'Make an image file smaller. Can also limit its width and remove metadata.',
  { path: str(PATH), format: pick(['jpg', 'webp', 'png', 'gif'], 'Format to produce.', 'jpg'), quality: int('Quality.', 40, 100, 80), 'max_width?': int('Shrink to this width if wider.', 1, 20000), strip_metadata: bool('Remove camera and location data.', true), 'file_name?': str(OUT) },
  a => media(a.path, withExt(a.file_name, baseName(a.path), a.format), { kind: 'image', format: a.format, quality: a.quality, width: a.max_width ?? null, gif_fps: null }, a.strip_metadata), true)

tool('base64_to_file', 'Decode Base64 or a data URI and save the bytes as a file.',
  { data: str('Base64 text or a data: URI.'), file_name: str(OUT) },
  async a => {
    const b64 = a.data.replace(/^data:[^,]*,/, '').replace(/\s/g, '')
    base64ToBytes(b64)   // throws on bad input before anything is written
    return { path: await save(a.file_name, b64) }
  }, true)

// ── Video and links ─────────────────────────────────────────────────────────
tool('compress_video', 'Make a video smaller or convert it to mp4 or webm.',
  { path: str(PATH), format: pick(['mp4', 'webm'], 'Container to produce.', 'mp4'), codec: pick(['libx264', 'libx265'], 'mp4 codec. libx265 is smaller and slower.', 'libx264'), crf: int('Lower is better quality and larger. 18 to 30 is usual.', 0, 51, 26), speed: pick(['fast', 'medium', 'slow'], 'Slower gives smaller files.', 'medium'), 'max_height?': int('Shrink to this height if taller.', 1, 20000), 'fps?': int('Frames per second.', 1, 240), audio: pick(['64k', '96k', '128k', 'none'], 'Audio bitrate.', '128k'), 'file_name?': str(OUT) },
  a => media(a.path, withExt(a.file_name, baseName(a.path), a.format), { kind: 'video', codec: a.codec, crf: a.crf, preset: a.speed, height: a.max_height ?? null, fps: a.fps ?? null, audio: a.audio }), true)

tool('video_to_gif', 'Turn part of a video into a looping GIF.',
  { path: str(PATH), start: num('Start in seconds.', 0, 1e6, 0), duration: num('Length in seconds.', 0.1, 60, 5), fps: int('Frames per second.', 5, 30, 12), width: int('Greatest width.', 16, 2000, 480), quality: int('Colour quality.', 40, 100, 80), 'file_name?': str(OUT) },
  a => media(a.path, withExt(a.file_name, baseName(a.path), 'gif'), { kind: 'video_gif', fps: a.fps, width: a.width, start: a.start, duration: a.duration, quality: a.quality }), true)

const needDownloader = async () => {
  if (!await invoke<string | null>('dl_status')) throw new Error('The video downloader is not set up. Ask the user to open Video Downloader in DevToolbox once and wait until it is ready.')
}
tool('video_info', 'Read the title, length and available qualities of an online video.', { url: str('Page link of one video.') },
  async a => { await needDownloader(); return invoke('dl_probe', { url: a.url }) })

tool('download_video', 'Download an online video, or only its sound, to the output folder. Only for content the user has the right to download.',
  { url: str('Page link of one video.'), type: pick(['video', 'mp3', 'm4a'], 'Video, or sound only.', 'video'), max_height: int('Greatest height, such as 1080. 0 means the best available.', 0, 10000, 0) },
  async (a, id) => {
    await needDownloader()
    const dest = await invoke<string>('agent_output_dir')
    return { path: await invoke('dl_download', { id, url: a.url, dest, choice: a.type === 'video' ? { kind: 'best', height: a.max_height } : { kind: a.type } }) }
  }, true)

tool('expand_url', 'Follow a short link and list every redirect without opening the page.', { url: str('http or https link.') }, a => invoke('expand_url', { url: a.url }))

export { tools }
