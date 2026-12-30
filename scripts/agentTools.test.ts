// Every agent tool: arguments are checked, and the answer is right.
// Tools backed by Rust are tested up to the call they make.
import assert from 'node:assert/strict'

const sent: { cmd: string; args: any }[] = []
const replies: Record<string, (a: any) => unknown> = {
  json_process: a => a.req.input === '{' ? { ok: false, error: { message: 'EOF at line 1' } } : { ok: true, output: 'out', keys_count: 1, depth: 1 },
  regex_execute: a => ({ ok: true, total_matches: 1, matches: [{ text: 'a', line: 1, col: 1, captures: [], start: 0, end: 1 }], replaced: a.req.replace === null ? null : 'b' }),
  generate_patch: () => ({ patch: 'p', additions: 1, deletions: 2, unchanged: 0, time_us: 1 }),
  hash_file: () => ({ MD5: 'x' }),
  read_file: () => new Uint8Array([1, 2, 3]).buffer,
  agent_save: a => `/out/${a.name}`,
  agent_output_path: a => `/out/${a.name}`,
  agent_output_dir: () => '/out',
  image_convert: () => ({ data: 'AQID', width: 2, height: 1, size: 3 }),
  ffmpeg_compress: () => ({ ok: true, log: '', in_size: 10, out_size: 5, preview_b64: 'never sent on' }),
  dl_status: () => '2026.01.01',
  dl_probe: () => ({ title: 't' }),
  dl_download: () => '/out/v.mp4',
  dl_cancel: () => null,
  expand_url: () => ({ final_url: 'https://e.x' }),
}
;(globalThis as any).window = Object.assign(globalThis, {
  createImageBitmap: async () => ({ width: 2, height: 1 }),   // the browser's
  __TAURI_INTERNALS__: { invoke: async (cmd: string, args: any) => { sent.push({ cmd, args }); return replies[cmd](args) } },
})

const { runTool, toolList } = await import('../src/agent/run')
const run = (n: string, a: object = {}) => runTool(n, a)
const json = async (n: string, a: object = {}) => JSON.parse(await run(n, a))
const last = (cmd: string) => sent.filter(s => s.cmd === cmd).at(-1)!.args
const covered = new Set<string>()
const t = async (name: string, f: () => Promise<void>) => {
  covered.add(name)
  try { await f() } catch (e) { console.error(`FAILED ${name}`); throw e }
}

await t('convert_data', async () => {
  const csv = 'name,note\nAnn,"a, ""b""\nnew line"\n'
  assert.deepEqual(await json('convert_data', { input: csv, from: 'csv', to: 'json' }), [{ name: 'Ann', note: 'a, "b"\nnew line' }])
  const rows = JSON.stringify([{ a: 1 }, { a: 2, b: 'x,y' }])
  assert.equal(await run('convert_data', { input: rows, from: 'json', to: 'csv' }), 'a,b\n1,\n2,"x,y"')
  const deep = { a: { b: { c: { d: [1, 2] } } }, list: [{ x: 1 }, { x: 2 }] }
  for (const f of ['yaml', 'toml', 'xml']) {
    const text = await run('convert_data', { input: JSON.stringify(deep), from: 'json', to: f })
    assert.deepEqual(await json('convert_data', { input: text, from: f, to: 'json' }), deep, f)
  }
  await assert.rejects(run('convert_data', { input: '<a><b></a>', from: 'xml', to: 'json' }))
})
await t('format_json', async () => {
  assert.equal(await run('format_json', { input: '{}' }), 'out')
  assert.deepEqual(last('json_process'), { req: { input: '{}', mode: 'format', indent: 2, use_tabs: false } })
  await assert.rejects(run('format_json', { input: '{' }), /Invalid JSON: EOF at line 1/)
})
await t('query_json', async () => {
  const input = '{"u":[{"n":1},{"n":2}],"a:b":3}'
  assert.deepEqual(await json('query_json', { input, path: '$.u[*].n' }), [1, 2])
  assert.deepEqual(await json('query_json', { input, path: '$..n' }), [1, 2])
  assert.deepEqual(await json('query_json', { input, path: 'u[1].n' }), [2])
  assert.deepEqual(await json('query_json', { input, path: '$["a:b"]' }), [3])
  await assert.rejects(run('query_json', { input, path: '$.u[?(@.n>1)]' }), /not supported/)
  await assert.rejects(run('query_json', { input, path: '$.u[0:1]' }), /not supported/)
})
await t('json_to_typescript', async () => {
  const ts = await run('json_to_typescript', { input: '{"users":[{"id":1},{"id":"x","tag":null}],"n":[1,"a"],"e":[]}' })
  assert.equal(ts, 'export interface Root {\n  users: User[];\n  n: (number | string)[];\n  e: unknown[];\n}\n\nexport interface User {\n  id: number | string;\n  tag?: null;\n}')
  assert.equal(await run('json_to_typescript', { input: '[1]', root_name: 'ids' }), 'export type Ids = number[];')
})
await t('format_sql', async () => {
  assert.equal(await run('format_sql', { input: "select a, 'x  from y' from t left join u on t.id=u.id where a=1 and b=2 -- note" }),
    "SELECT a, 'x  from y'\nFROM t\nLEFT JOIN u\n  ON t.id=u.id\nWHERE a=1\n  AND b=2 /* note */")
})
await t('format_css', async () => {
  const css = 'a :hover{color:red;background:url(data:image/png;base64,AA==)}@media print{b{c:d}}'
  const out = await run('format_css', { input: css })
  assert.ok(out.includes('url(data:image/png;base64,AA==);\n}'), out)
  assert.ok(out.endsWith('@media print {\n  b {\n    c:d;\n  }\n}'), out)
  assert.equal(await run('format_css', { input: 'a :hover { color: red; content: "x  ;  y" }', mode: 'minify' }), 'a :hover{color:red;content:"x  ;  y"}')
})
await t('curl_to_code', async () => {
  const curl = `curl "https://a.b/c" --header 'X-A: it"s' --data '{"n":1}'`
  const calls: any[] = []
  for (const target of ['fetch', 'axios']) {
    const code = await run('curl_to_code', { curl, target })
    const fake = (...a: any[]) => { calls.push(a); return { json: () => 0, data: 0 } }
    await new Function('fetch', 'axios', 'console', `return (async()=>{${code}})()`)(fake, fake, { log() {} })
  }
  assert.deepEqual(calls[0], ['https://a.b/c', { method: 'POST', headers: { 'X-A': 'it"s' }, body: '{"n":1}' }])
  assert.deepEqual(calls[1], [{ method: 'post', url: 'https://a.b/c', headers: { 'X-A': 'it"s' }, data: { n: 1 } }])
  assert.match(await run('curl_to_code', { curl: 'curl https://a.b' }), /fetch\("https:\/\/a\.b"\);/)
  await assert.rejects(run('curl_to_code', { curl: 'wget x' }))
})
await t('regex', async () => {
  assert.equal((await json('regex', { pattern: 'a', text: 'a' })).matches.length, 1)
  assert.equal((await json('regex', { pattern: 'a', text: 'a', replace: '' })).replaced, 'b')
})
await t('diff_text', async () => assert.deepEqual(await json('diff_text', { original: 'a', modified: 'b' }), { additions: 1, deletions: 2, patch: 'p' }))
await t('change_case', async () => {
  const want = { upper_case: 'HELLOWORLD FOO', lower_case: 'helloworld foo', title_case: 'Helloworld Foo', sentence_case: 'Helloworld foo', camel_case: 'helloWorldFoo', pascal_case: 'HelloWorldFoo', snake_case: 'hello_world_foo', kebab_case: 'hello-world-foo', constant_case: 'HELLO_WORLD_FOO', dot_case: 'hello.world.foo' }
  assert.deepEqual(toolList.find(x => x.name === 'change_case')!.inputSchema.properties.case.enum, Object.keys(want))
  for (const [c, out] of Object.entries(want)) assert.equal(await run('change_case', { text: 'helloWorld foo', case: c }), out, c)
})
await t('slugify', async () => assert.equal(await run('slugify', { text: ' Crème Brûlée! ' }), 'creme-brulee'))
await t('edit_lines', async () => assert.equal(await run('edit_lines', { text: 'b\r\na\n\nb', operations: ['remove-empty', 'dedupe', 'sort-az', 'number'] }), '1. a\n2. b'))
await t('count_text', async () => assert.equal((await json('count_text', { text: 'One two. Three.' })).words, 3))
await t('escape_text', async () => {
  for (const type of ['JSON', 'URL', 'RegEx', 'Unicode']) {
    const text = 'a"b\\ (c) é 😀'
    const enc = await run('escape_text', { text, type })
    assert.equal(await run('escape_text', { text: enc, type, direction: 'decode' }), text, type)
  }
  assert.equal(await run('escape_text', { text: '😀', type: 'Unicode' }), '\\ud83d\\ude00')
  assert.equal(await run('escape_text', { text: '<a>', type: 'HTML' }), '&lt;a&gt;')
})
await t('encode_text', async () => {
  for (const format of ['base64', 'hex', 'binary', 'octal', 'decimal', 'utf8codes']) {
    const enc = await run('encode_text', { text: 'héllo 😀', format })
    assert.equal(await run('encode_text', { text: enc, format, direction: 'decode' }), 'héllo 😀', format)
  }
  assert.equal(await run('encode_text', { text: '48656c6c6f', format: 'hex', direction: 'decode' }), 'Hello')
  await assert.rejects(run('encode_text', { text: 'zz', format: 'hex', direction: 'decode' }))
})
await t('convert_base', async () => {
  assert.equal((await json('convert_base', { value: '9007199254740993' })).hex, '20000000000001')
  assert.equal((await json('convert_base', { value: '0xFF', from: 'hex' })).dec, '255')
  for (const [value, from] of [['12', 'bin'], ['ff', 'dec'], ['-1', 'dec'], ['', 'dec'], ['1.5', 'dec']]) await assert.rejects(run('convert_base', { value, from }), `${value} ${from}`)
})
await t('check_semver', async () => {
  assert.equal((await json('check_semver', { version: '1.0.0-rc.10', other: '1.0.0-rc.2' })).comparison, 'newer')
  assert.equal((await json('check_semver', { version: '1.0.0+a', other: '1.0.0+b' })).comparison, 'equal')
  assert.equal((await json('check_semver', { version: '1.4.2', range: '>= 1.4.0' })).satisfies, true)
  assert.equal((await json('check_semver', { version: '2.0.0', range: '^1.2.0' })).satisfies, false)
  for (const range of ['^1.2', '>=1.0.0 <2.0.0', '1.x']) await assert.rejects(run('check_semver', { version: '1.0.0', range }), /not supported/, range)
})
await t('explain_cron', async () => {
  const { getNextRuns } = await import('../src/lib/logic/cron')
  const at = (e: string, n = 3) => getNextRuns(e, n, new Date(2026, 0, 1, 12, 0)).map(d => [d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].join(' '))
  assert.deepEqual(at('0 9 * * 1-5'), ['1 2 9 0', '1 5 9 0', '1 6 9 0'])
  assert.deepEqual(at('30 8 1 mar,jun *', 2), ['3 1 8 30', '6 1 8 30'])
  assert.deepEqual(at('0 0 13 * 5', 2), ['1 2 0 0', '1 9 0 0'], 'either day field may match')
  assert.deepEqual(at('*/20 12 * * *'), ['1 1 12 20', '1 1 12 40', '1 2 12 0'])
  assert.deepEqual(at('0 0 * * 7', 1), ['1 4 0 0'])
  assert.deepEqual(at('0 0 31 2 *'), [])
  assert.equal(getNextRuns('0 0 29 2 *', 1, new Date(2026, 0, 1))[0].getFullYear(), 2028)
  for (const bad of ['60 * * * *', '* * * *', '*/0 * * * *', '5-1 * * * *', 'a * * * *', '* * 0 * *']) await assert.rejects(run('explain_cron', { expression: bad }), bad)
  const r = await json('explain_cron', { expression: '0 9 * jan-mar 1-5' })
  assert.equal(r.next_runs.length, 5)
  assert.deepEqual(r.meaning.slice(3), ['Month: jan–mar', 'Day of week: Mon–Fri'])
})
await t('convert_timestamp', async () => {
  const a = { time_zone: 'Asia/Kolkata' }
  for (const value of ['1767225600', '1767225600000', '2026-01-01T05:30', '2026-01-01T00:00:00Z']) {
    const r = await json('convert_timestamp', { ...a, value })
    assert.equal(r.seconds, 1767225600, value)
    assert.equal(r.local, '2026-01-01T05:30:00+05:30')
  }
  await json('convert_timestamp')
  await assert.rejects(run('convert_timestamp', { value: 'soon' }))
  await assert.rejects(run('convert_timestamp', { value: '1', time_zone: 'Mars/Base' }), /not a time zone/)
})
await t('convert_timezone', async () => {
  const r = await json('convert_timezone', { time: '2026-07-01 09:00', from: 'America/New_York', to: ['UTC', 'Asia/Kolkata'] })
  assert.deepEqual(r, { 'America/New_York': '2026-07-01T09:00:00-04:00', UTC: '2026-07-01T13:00:00+00:00', 'Asia/Kolkata': '2026-07-01T18:30:00+05:30' })
  // one hour after New York put its clocks forward
  assert.equal((await json('convert_timezone', { time: '2026-03-08T03:30', from: 'America/New_York', to: ['UTC'] })).UTC, '2026-03-08T07:30:00+00:00')
})
await t('http_status', async () => { assert.equal((await json('http_status', { query: '404' }))[0].code, 404); await assert.rejects(run('http_status', { query: '999' })) })
await t('convert_color', async () => {
  for (const color of ['#f00', 'FF0000', 'rgb(255, 0, 0)', 'hsl(0 100% 50%)']) assert.deepEqual(await json('convert_color', { color }), { hex: '#ff0000', rgb: 'rgb(255, 0, 0)', hsl: 'hsl(0, 100%, 50%)' }, color)
  for (const color of ['red', 'rgb(300,0,0)', '#12']) await assert.rejects(run('convert_color', { color }), color)
})
await t('check_contrast', async () => assert.deepEqual(await json('check_contrast', { foreground: '#000', background: '#fff' }), { ratio: 21, aa_normal: true, aa_large: true, aaa_normal: true, aaa_large: true }))
await t('color_palette', async () => { for (const type of ['complementary', 'triadic', 'analogous', 'split', 'tetradic', 'tints', 'shades']) assert.ok((await json('color_palette', { color: '#0d9488', type })).length > 1, type) })
await t('create_jwt', async () => {
  // published example from jwt.io
  assert.equal(await run('create_jwt', { payload: '{"sub":"1234567890","name":"John Doe","iat":1516239022}', secret: 'your-256-bit-secret' }),
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c')
  await assert.rejects(run('create_jwt', { payload: '[]', secret: 'x' }))
})
await t('decode_jwt', async () => {
  const token = await run('create_jwt', { payload: '{"exp":1,"n":"é"}', secret: 's', algorithm: 'HS512' })
  const r = await json('decode_jwt', { token })
  assert.equal(r.payload.n, 'é'); assert.equal(r.expired, true); assert.equal(r.header.alg, 'HS512')
  await assert.rejects(run('decode_jwt', { token: 'a.b' }))
})
await t('hash_text', async () => assert.equal((await json('hash_text', { text: 'abc' }))['SHA-256'], 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'))
await t('hash_file', async () => { await run('hash_file', { path: '/a' }); assert.deepEqual(last('hash_file'), { path: '/a' }) })
await t('generate_uuid', async () => assert.equal(new Set(await json('generate_uuid', { count: 50 })).size, 50))
await t('generate_password', async () => {
  const [p] = await json('generate_password', { length: 128, symbols: false })
  assert.match(p, /^[A-Za-z0-9]{128}$/)
})
await t('lorem_ipsum', async () => assert.equal((await run('lorem_ipsum', { paragraphs: 2 })).split('\n\n').length, 2))
await t('mock_data', async () => {
  const fields = toolList.find(x => x.name === 'mock_data')!.inputSchema.properties.fields.items!.enum!
  const rows = await json('mock_data', { fields, rows: 3 })
  assert.equal(rows.length, 3)
  for (const f of fields) assert.notEqual(rows[0][f], '', f)
})
await t('create_barcode', async () => {
  const text: Record<string, string> = { ean13: '9780201379624', upca: '012345678905', rationalizedCodabar: 'A123456789B', interleaved2of5: '10012345123457' }
  for (const type of toolList.find(x => x.name === 'create_barcode')!.inputSchema.properties.type.enum!) {
    assert.equal((await json('create_barcode', { text: text[type] ?? 'ITEM123', type })).path, `/out/${type}.svg`)
    assert.match(Buffer.from(last('agent_save').b64, 'base64').toString(), /^<svg/)
  }
})
await t('image_info', async () => assert.equal((await json('image_info', { path: '/a.png' })).bytes, 3))
await t('convert_image', async () => {
  const r = await json('convert_image', { path: 'C:\\pics\\my.photo.tiff', format: 'jpeg', width: 100 })
  assert.equal(r.path, '/out/my.photo.jpg')
  assert.equal(last('image_convert').height, null)
})
await t('compress_image', async () => {
  assert.deepEqual(await json('compress_image', { path: '/p/a.png', file_name: 'small.jpg' }), { path: '/out/small.jpg', bytes_before: 10, bytes_after: 5 })
})
await t('compress_video', async () => { await run('compress_video', { path: '/p/a.mov', max_height: 720 }); assert.equal(last('ffmpeg_compress').req.height, 720) })
await t('video_to_gif', async () => { assert.equal((await json('video_to_gif', { path: '/p/a.mov' })).path, '/out/a.gif') })
await t('base64_to_file', async () => {
  await run('base64_to_file', { data: 'data:image/png;base64,AQID', file_name: 'x.png' })
  assert.deepEqual(last('agent_save'), { name: 'x.png', b64: 'AQID' })
  await assert.rejects(run('base64_to_file', { data: '***', file_name: 'x' }))
})
await t('video_info', async () => assert.equal((await json('video_info', { url: 'https://v' })).title, 't'))
await t('download_video', async () => {
  await run('download_video', { url: 'https://v', max_height: 720 })
  assert.deepEqual(last('dl_download').choice, { kind: 'best', height: 720 })
  replies.dl_status = () => null
  await assert.rejects(run('download_video', { url: 'https://v' }), /not set up/)
  replies.dl_status = () => 'x'
})
await t('expand_url', async () => { await run('expand_url', { url: 'https://s' }) })

await t('job_status', async () => {
  let finish!: (v: string) => void
  replies.dl_download = () => new Promise(r => { finish = r })
  const start = JSON.parse(await runTool('download_video', { url: 'https://v' }, 20))
  assert.equal(start.status, 'running')
  assert.equal(JSON.parse(await runTool('job_status', { job_id: start.job_id }, 20)).status, 'running')
  covered.add('cancel_download')
  await run('cancel_download', { job_id: start.job_id })
  assert.deepEqual(last('dl_cancel'), { id: last('dl_download').id })
  finish('/out/v.mp4')
  assert.deepEqual(await json('job_status', { job_id: start.job_id }), { path: '/out/v.mp4' })
  await assert.rejects(run('job_status', { job_id: start.job_id }), /No job/)
  await assert.rejects(run('cancel_download', { job_id: 'x' }))
})

// arguments
await assert.rejects(run('slugify'), /"text" is required/)
await assert.rejects(run('slugify', { text: 1 }), /must be a string/)
await assert.rejects(run('slugify', { text: 'a', sep: '-' }), /Unknown argument "sep"/)
await assert.rejects(run('slugify', { text: 'a', separator: '+' }), /must be one of/)
await assert.rejects(run('generate_uuid', { count: 1e9 }), /at most/)
await assert.rejects(run('generate_uuid', { count: 1.5 }), /integer/)
await assert.rejects(run('nope'), /no tool named/)
await assert.rejects(runTool('slugify', JSON.parse('{"text":"a","__proto__":1}')), /Unknown argument/)
// a long answer becomes a file
assert.equal((await json('change_case', { text: 'a'.repeat(100_001), case: 'upper_case' })).path, '/out/change_case.txt')

// needs a page to draw in, so it is not covered here
const uncovered = toolList.map(x => x.name).filter(n => !covered.has(n))
assert.deepEqual(uncovered, ['render_mermaid'])
if (process.env.DUMP) (await import('node:fs')).writeFileSync(process.env.DUMP, JSON.stringify(sent))
console.log(`${toolList.length} agent tools: all checks passed`)
