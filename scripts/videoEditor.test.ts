import assert from 'node:assert/strict'
import { parseSubtitles, toSrt, cueAt, decodeSubtitleBytes } from '../src/lib/subtitles'
import { canvasFor, reframe } from '../src/lib/reframe'

// SRT with BOM, CRLF, tags, a bad block and a missing blank separator
const srt = '\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Hello</i>\r\nworld\r\n\r\n2\r\nnot a time\r\nbad\r\n\r\n3\r\n00:00:03,000 --> 00:00:04,000\r\nA & B\r\n4\r\n00:00:05,000 --> 00:00:06,000\r\nlast'
const cues = parseSubtitles(srt)
assert.deepEqual(cues, [
  { start: 1, end: 2.5, text: 'Hello\nworld' },
  { start: 3, end: 4, text: 'A & B' },
  { start: 5, end: 6, text: 'last' },
])
assert.deepEqual(parseSubtitles(toSrt(cues)), cues)
assert.equal(toSrt([{ start: 3661.5, end: 3662, text: 'x' }]).split('\n')[1], '01:01:01,500 --> 01:01:02,000')

// WebVTT: short times, settings, entities, voice tags
assert.deepEqual(parseSubtitles('WEBVTT\n\nNOTE hi\n\nid\n00:01.5 --> 00:02.000 line:10%\n<v Bob>1 &lt; 2'), [{ start: 1.5, end: 2, text: '1 < 2' }])
assert.equal(parseSubtitles('1\n00:00:01,000 --> 00:00:02,000\n2 < 3 and 5 > 4')[0].text, '2 < 3 and 5 > 4')
assert.deepEqual(parseSubtitles(''), [])
assert.equal(cueAt(cues, 1), 'Hello\nworld')
assert.equal(cueAt(cues, 2.5), '')
assert.equal(decodeSubtitleBytes(new Uint8Array([0x63, 0x61, 0x66, 0xe9]).buffer), 'café')

// formats keep the short side and there is no drift going back and forth
assert.deepEqual(canvasFor(9, 16, { w: 1920, h: 1080 }), { w: 1080, h: 1920 })
assert.deepEqual(canvasFor(16, 9, { w: 1080, h: 1920 }), { w: 1920, h: 1080 })
assert.deepEqual(canvasFor(4, 5, { w: 1920, h: 1080 }), { w: 1080, h: 1350 })

const from = { w: 1920, h: 1080 }, to = { w: 1080, h: 1920 }
const [full, logo, wide, sub] = reframe([
  { kind: 'video', x: 0, y: 0, w: 1, h: 1 },
  { kind: 'image', x: 0.4, y: 0.4, w: 0.2, h: 0.2 },
  { kind: 'box', x: 0, y: 0.9, w: 0.9, h: 0.1 },
  { kind: 'subtitle', x: 0.05, y: 0.76, w: 0.9, h: 0.2, size: 54 },
], from, to)
assert.deepEqual(full, { kind: 'video', x: 0, y: 0, w: 1, h: 1 })
const px = (i: typeof logo, c: typeof to) => (i.w * c.w) / (i.h * c.h)
assert.ok(Math.abs(px(logo, to) - 16 / 9) < 1e-9, 'pixel proportions kept')
assert.ok(Math.abs(logo.x + logo.w / 2 - 0.5) < 1e-9 && Math.abs(logo.y + logo.h / 2 - 0.5) < 1e-9, 'centre kept')
assert.ok(wide.w <= 1 && wide.x >= 0 && wide.y + wide.h <= 1 + 1e-9, 'stays inside')
assert.deepEqual([sub.x, sub.w, sub.size], [0.05, 0.9, 54])
console.log('videoEditor: all checks passed')
