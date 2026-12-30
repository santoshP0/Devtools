import { useState, useEffect } from 'react'
import ToolLayout from '../components/ToolLayout'
import CopyBtn from '../components/CopyBtn'
import { useNativeDrop } from '../hooks/useNativeDrop'
import { useToast } from '../components/Toast'
import { isJsonFile, isTextFile } from '../lib/fileValidation'
import { jsonToTypescript } from '../lib/logic/jsonTypes'

export default function JsonTypeScriptPage() {
  const SAMPLE = '{"user":{"id":1,"name":"Alice","email":"alice@example.com","active":true,"tags":["admin","user"],"address":{"city":"NYC","zip":"10001"}}}'
  const [input, setInput] = useState(SAMPLE)
  const [output, setOutput] = useState('')
  const [error, setError] = useState('')
  const [rootName, setRootName] = useState('Root')
  const { show } = useToast()

  const loadFile = async (file: File) => {
    if (!isJsonFile(file) && !isTextFile(file)) {
      show(`Cannot open ${file.name} — JSON → TypeScript only supports JSON and text files.`)
      return
    }
    const text = await file.text()
    if (text) setInput(text)
  }

  useNativeDrop(items => { if (items[0]) loadFile(items[0].file) })

  useEffect(() => {
    if (!input.trim()) { setOutput(''); setError(''); return }
    try {
      setOutput(jsonToTypescript(input, rootName))
      setError('')
    } catch (e: unknown) { setError(e instanceof Error ? e.message : String(e)); setOutput('') }
  }, [input, rootName])

  return (
    <ToolLayout title="JSON → TypeScript" description="Generate TypeScript interfaces from any JSON object">
      <div className="one-col">
        <div style={{ display:'flex', gap:10, alignItems:'flex-end', flexWrap:'wrap' }}>
          <div style={{ flex:1, maxWidth:200 }}>
            <label>Root Interface Name</label>
            <input type="text" value={rootName} onChange={e => setRootName(e.target.value)} style={{ fontFamily:'var(--font-mono)' }} />
          </div>
        </div>
        <div className="two-col">
          <div>
            <div className="section-label">JSON Input</div>
            <textarea value={input} onChange={e => setInput(e.target.value)} style={{ minHeight:320, fontSize:13 }} spellCheck={false} />
          </div>
          <div>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
              <div className="section-label">TypeScript Interfaces</div>
              {output && <CopyBtn text={output} />}
            </div>
            {error ? <div className="error-msg">⚠ {error}</div> : (
              <pre className="code-out" style={{ minHeight:320, color:'oklch(0.75 0.14 220)' }}>{output}</pre>
            )}
          </div>
        </div>
      </div>
    </ToolLayout>
  )
}
