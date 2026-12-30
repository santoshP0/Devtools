import { useState } from 'react'
import ToolLayout from '../components/ToolLayout'
import CopyButton from '../components/CopyButton'
import { conversions } from '../lib/logic/textCase'

export default function TextCase() {
  const [input, setInput] = useState('')

  return (
    <ToolLayout title="Text Case Converter" description="Convert text between camelCase, snake_case, kebab-case, and more.">
      <div className="space-y-4">
        <div>
          <label className="label">Input Text</label>
          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="Type or paste text to convert…"
            className="tool-textarea h-28"
          />
        </div>

        {input && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {conversions.map(({ label, fn }) => {
              const result = fn(input)
              return (
                <div key={label} className="bg-white border border-slate-200 rounded-lg p-3">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-xs font-semibold text-slate-500">{label}</span>
                    <CopyButton text={result} />
                  </div>
                  <p className="text-sm font-mono text-slate-800 break-all">{result}</p>
                </div>
              )
            })}
          </div>
        )}

        {!input && (
          <div className="text-center py-10 text-slate-400 bg-white border border-slate-200 rounded-xl">
            Enter text above to see all case conversions
          </div>
        )}
      </div>
    </ToolLayout>
  )
}
