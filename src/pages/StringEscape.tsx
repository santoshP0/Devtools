import { useState, useEffect } from 'react'
import ToolLayout from '../components/ToolLayout'
import CopyBtn from '../components/CopyBtn'
import { escapeTransforms, type EscType } from '../lib/logic/escape'

function SegControl({ options, value, onChange }: { options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="option-row">
      {options.map(o => (
        <button key={o} className={`seg-btn ${value === o ? 'active' : ''}`} onClick={() => onChange(o)}>{o}</button>
      ))}
    </div>
  )
}

export default function StringEscapePage() {
  const [input, setInput] = useState('Hello "World"!\nTab:\there & <special> chars © 2024')
  const [mode, setMode] = useState('Encode')
  const [type, setType] = useState<EscType>('JSON')
  const [output, setOutput] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!input) { setOutput(''); setError(''); return }
    try {
      const fn = escapeTransforms[type][mode === 'Encode' ? 'encode' : 'decode']
      setOutput(fn(input)); setError('')
    } catch (e: unknown) { setError(e instanceof Error ? e.message : String(e)); setOutput('') }
  }, [input, mode, type])

  return (
    <ToolLayout title="String Escape" description="Escape and unescape JSON, HTML, RegEx, URL and SQL strings">
      <div className="one-col">
        <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center' }}>
          <SegControl options={['Encode','Decode']} value={mode} onChange={setMode} />
          <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
            {(Object.keys(escapeTransforms) as EscType[]).map(t => (
              <button key={t} className={`seg-btn ${type === t ? 'active' : ''}`} onClick={() => setType(t)}>{t}</button>
            ))}
          </div>
        </div>
        <div className="two-col">
          <div>
            <div className="section-label">Input</div>
            <textarea value={input} onChange={e => setInput(e.target.value)} style={{ minHeight:200, fontSize:13 }} spellCheck={false} />
          </div>
          <div>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
              <div className="section-label">Output</div>
              {output && <CopyBtn text={output} />}
            </div>
            {error ? <div className="error-msg">⚠ {error}</div> : <pre className="code-out" style={{ minHeight:200 }}>{output}</pre>}
          </div>
        </div>
      </div>
    </ToolLayout>
  )
}
