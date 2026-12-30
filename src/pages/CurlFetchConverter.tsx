import { useState, useMemo } from 'react'
import ToolLayout from '../components/ToolLayout'
import CopyBtn from '../components/CopyBtn'
import { parseCurl, toFetch, toAxios, type Parsed } from '../lib/logic/curl'

const SAMPLE = `curl -X POST "https://api.example.com/users" \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer mytoken123" \\\n  -d '{"name":"Alice","email":"alice@example.com"}'`

export default function CurlFetchConverterPage() {
  const [input, setInput] = useState(SAMPLE)
  const [target, setTarget] = useState<'fetch'|'axios'>('fetch')
  const parsed = useMemo(() => parseCurl(input), [input])
  const output = useMemo(() => {
    if (!parsed) return ''
    return target === 'fetch' ? toFetch(parsed) : toAxios(parsed)
  }, [parsed, target])

  return (
    <ToolLayout title="cURL ↔ Fetch/Axios" description="Convert cURL commands to fetch() or axios JavaScript code instantly">
      <div className="one-col">
        <div style={{ display:'flex', gap:8 }}>
          {(['fetch','axios'] as const).map(t => (
            <button key={t} className={`seg-btn ${target === t ? 'active' : ''}`} onClick={() => setTarget(t)}>{t}</button>
          ))}
        </div>
        <div className="two-col">
          <div>
            <div className="section-label">cURL Command</div>
            <textarea value={input} onChange={e => setInput(e.target.value)} style={{ minHeight:260, fontSize:13 }} spellCheck={false} />
            {!parsed && input.trim() && <div className="error-msg" style={{ marginTop:8 }}>⚠ Could not parse cURL command</div>}
          </div>
          <div>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
              <div className="section-label">{target === 'fetch' ? 'fetch()' : 'axios'} code</div>
              {output && <CopyBtn text={output} />}
            </div>
            <pre className="code-out" style={{ minHeight:260, color:'oklch(0.80 0.14 75)' }}>{output || <span style={{ color:'var(--text-muted)' }}>Paste a curl command ←</span>}</pre>
          </div>
        </div>
        {parsed && (
          <div style={{ background:'var(--bg)', border:'1px solid var(--border)', borderRadius:10, padding:'12px 16px' }}>
            <div className="section-label">Parsed</div>
            <div style={{ fontSize:12, fontFamily:'var(--font-mono)', lineHeight:1.9, display:'flex', gap:24, flexWrap:'wrap' }}>
              <span><span style={{ color:'var(--text-muted)' }}>method: </span><span style={{ color:'var(--accent)' }}>{parsed.method}</span></span>
              <span><span style={{ color:'var(--text-muted)' }}>headers: </span><span style={{ color:'var(--text-dim)' }}>{Object.keys(parsed.headers).length}</span></span>
              <span><span style={{ color:'var(--text-muted)' }}>body: </span><span style={{ color:'var(--text-dim)' }}>{parsed.body ? `${parsed.body.length} chars` : 'none'}</span></span>
            </div>
          </div>
        )}
      </div>
    </ToolLayout>
  )
}
