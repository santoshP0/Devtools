import yaml from 'js-yaml'
import { parse as parseToml, stringify as stringifyToml } from 'smol-toml'
import { XMLBuilder, XMLParser } from 'fast-xml-parser'

/** Split CSV into rows; quoted cells may contain commas, quotes and newlines. */
function parseRows(csv: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false, wasQuoted = false
  const endCell = () => { row.push(wasQuoted ? cell : cell.trim()); cell = ''; wasQuoted = false }
  const endRow = () => { endCell(); if (row.length > 1 || row[0] !== '') rows.push(row); row = [] }
  const s = csv.replace(/^\uFEFF/, '')
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (s[i + 1] === '"') { cell += '"'; i++ }
      else quoted = false
    } else if (ch === '"' && cell.trim() === '') { quoted = true; wasQuoted = true; cell = '' }
    else if (ch === ',') endCell()
    else if (ch === '\n') endRow()
    else if (ch !== '\r') { if (!wasQuoted || ch.trim()) cell += ch }
  }
  if (cell || row.length) endRow()
  return rows
}

export function csvToRows(csv: string): Record<string, string>[] {
  const [headers, ...rows] = parseRows(csv)
  if (!headers || !rows.length) throw new Error('Need at least a header row and one data row')
  return rows.map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])))
}
export const csvToJson = (csv: string) => JSON.stringify(csvToRows(csv), null, 2)

export function rowsToCsv(arr: unknown): string {
  if (!Array.isArray(arr) || arr.length === 0 || arr.some(r => typeof r !== 'object' || r === null || Array.isArray(r))) {
    throw new Error('JSON must be a non-empty array of objects')
  }
  // later rows may have keys the first one lacks
  const headers = [...new Set(arr.flatMap(r => Object.keys(r)))]
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [headers.map(cell).join(','), ...arr.map(r => headers.map(h => cell(r[h])).join(','))].join('\n')
}
export const jsonToCsv = (json: string) => rowsToCsv(JSON.parse(json))

export function jsonToXml(value: unknown): string {
  // Arrays can't be XML tag names, so they become <root><item>
  return new XMLBuilder({ format: true, indentBy: '  ', ignoreAttributes: false, attributeNamePrefix: '@_' })
    .build(Array.isArray(value) ? { root: { item: value } } : { root: value })
}

export function xmlToJson(xml: string): unknown {
  const result = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' }).parse(xml, true)
  const keys = Object.keys(result).filter(k => k !== '?xml')
  const inner: unknown = keys.length === 1 ? result[keys[0]] : result
  // { item: [...] } back to a plain array (round trip of JSON arrays)
  if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
    const k = Object.keys(inner)
    const only = (inner as Record<string, unknown>)[k[0]]
    if (k.length === 1 && Array.isArray(only)) return only
  }
  return inner
}

// TOML has no null, so empty values are left out
const dropNulls = (v: unknown): unknown =>
  Array.isArray(v) ? v.filter(x => x !== null).map(dropNulls)
    : v && typeof v === 'object' && !(v instanceof Date)
      ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, dropNulls(x)])) : v

export function jsonToToml(value: unknown): string {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('Top-level value must be an object/table')
  return stringifyToml(dropNulls(value) as Record<string, unknown>).trim()
}

export const DATA_FORMATS = ['json', 'yaml', 'toml', 'xml', 'csv'] as const
export type DataFormat = typeof DATA_FORMATS[number]

export function convertData(input: string, from: DataFormat, to: DataFormat): string {
  const value = from === 'json' ? JSON.parse(input)
    : from === 'yaml' ? yaml.load(input)
      : from === 'toml' ? parseToml(input)
        : from === 'xml' ? xmlToJson(input) : csvToRows(input)
  return to === 'json' ? JSON.stringify(value, null, 2)
    : to === 'yaml' ? yaml.dump(value, { indent: 2, lineWidth: -1 })
      : to === 'toml' ? jsonToToml(value)
        : to === 'xml' ? jsonToXml(value) : rowsToCsv(value)
}
