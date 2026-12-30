export const ACCENT_MAP: Record<string, string> = {
  à:'a',á:'a',â:'a',ã:'a',ä:'a',å:'a',æ:'ae',ç:'c',è:'e',é:'e',ê:'e',ë:'e',
  ì:'i',í:'i',î:'i',ï:'i',ð:'d',ñ:'n',ò:'o',ó:'o',ô:'o',õ:'o',ö:'o',ø:'o',
  ù:'u',ú:'u',û:'u',ü:'u',ý:'y',þ:'th',ÿ:'y',ß:'ss',
}

export function slugify(str: string, sep: string): string {
  return str
    .toLowerCase()
    .replace(/[àáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿß]/g, c => ACCENT_MAP[c] ?? c)
    .replace(/[^a-z0-9\s_-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, sep)
}
