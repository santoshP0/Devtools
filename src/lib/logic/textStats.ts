export function textStats(text: string) {
  const t = text.trim()
  const words = t ? t.split(/\s+/).length : 0
  return {
    words,
    chars: text.length,
    charsNoSpaces: text.replace(/\s/g, '').length,
    sentences: t ? (text.match(/[.!?]+/g) ?? []).length : 0,
    paragraphs: t ? t.split(/\n\s*\n/).filter(Boolean).length : 0,
    readingTime: Math.max(1, Math.ceil(words / 238)),
    lines: text === '' ? 0 : text.split('\n').length,
  }
}
