import { useState, useEffect } from 'react'
import ToolLayout from '../components/ToolLayout'
import CopyBtn from '../components/CopyBtn'
import { useNativeDrop } from '../hooks/useNativeDrop'
import { useToast } from '../components/Toast'
import { isSqlFile, isTextFile } from '../lib/fileValidation'
import { formatSQL } from '../lib/logic/sql'

export default function SqlFormatterPage() {
  const SAMPLE = `SELECT u.id, u.name, u.email, p.title, p.created_at FROM users u INNER JOIN posts p ON p.user_id = u.id WHERE u.active = 1 AND u.created_at > '2024-01-01' AND (p.status = 'published' OR p.status = 'featured') ORDER BY p.created_at DESC LIMIT 20 OFFSET 0`
  const [input, setInput] = useState(SAMPLE)
  const [output, setOutput] = useState('')
  const { show } = useToast()

  const loadFile = async (f: File) => {
    if (!isSqlFile(f) && !isTextFile(f)) {
      show(`Cannot open ${f.name} — SQL Formatter only supports SQL and text files.`)
      return
    }
    setInput(await f.text())
  }

  useNativeDrop(items => { if (items[0]) loadFile(items[0].file) })

  useEffect(() => {
    try { setOutput(formatSQL(input)) } catch { setOutput(input) }
  }, [input])

  return (
    <ToolLayout title="SQL Formatter" description="Beautify and indent SQL queries instantly">
      <div className="two-col">
        <div>
          <div className="section-label">SQL Input</div>
          <textarea value={input} onChange={e => setInput(e.target.value)} style={{ minHeight:300, fontSize:13 }} spellCheck={false} />
        </div>
        <div>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
            <div className="section-label">Formatted SQL</div>
            {output && <CopyBtn text={output} />}
          </div>
          <pre className="code-out" style={{ minHeight:300, color:'oklch(0.80 0.14 75)' }}>{output}</pre>
        </div>
      </div>
    </ToolLayout>
  )
}
