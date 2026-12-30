import { useState } from 'react'
import ToolLayout from '../components/ToolLayout'
import CopyButton from '../components/CopyButton'
import { convertBase, type Base } from '../lib/logic/base'

const BASES: { key: Base; label: string; prefix: string }[] = [
  { key: 'dec', label: 'Decimal', prefix: '' },
  { key: 'hex', label: 'Hexadecimal', prefix: '0x' },
  { key: 'bin', label: 'Binary', prefix: '0b' },
  { key: 'oct', label: 'Octal', prefix: '0o' },
]

export default function BaseConverter() {
  const [values, setValues] = useState<Record<Base, string>>({ dec: '', hex: '', bin: '', oct: '' })
  const [error, setError] = useState('')

  const handleChange = (key: Base, raw: string) => {
    setError('')
    const val = raw.trim()
    if (!val) {
      setValues({ dec: '', hex: '', bin: '', oct: '' })
      return
    }
    try { setValues(convertBase(val, key)) } catch {
      setError(`Invalid ${BASES.find(b => b.key === key)!.label} value`)
      setValues(prev => ({ ...prev, [key]: raw }))
    }
  }

  return (
    <ToolLayout title="Number Base Converter" description="Convert numbers between decimal, hexadecimal, binary, and octal.">
      <div className="flex flex-col gap-6 flex-1">
        {error && (
          <div className="border border-red-200 rounded-xl p-3 bg-red-50 text-red-400 text-sm">✗ {error}</div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {BASES.map(({ key, label, prefix }) => (
            <div key={key} className="tool-panel flex flex-col gap-2">
              <div className="flex justify-between items-center">
                <label className="label mb-0">{label}</label>
                {values[key] && <CopyButton text={values[key]} />}
              </div>
              <div className="flex items-center gap-2">
                {prefix && <span className="text-xs font-mono text-slate-400 bg-slate-100 px-2 py-1.5 rounded-lg border border-slate-200">{prefix}</span>}
                <input
                  value={values[key]}
                  onChange={e => handleChange(key, e.target.value)}
                  placeholder={key === 'dec' ? '255' : key === 'hex' ? 'FF' : key === 'bin' ? '11111111' : '377'}
                  className="tool-input flex-1 font-mono"
                  spellCheck={false}
                />
              </div>
            </div>
          ))}
        </div>

        {values.dec && !error && (
          <div className="tool-panel">
            <div className="text-xs text-slate-500 font-semibold uppercase tracking-wide mb-3">Representations</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {BASES.map(({ key, label, prefix }) => (
                <div key={key} className="bg-slate-50 rounded-lg p-3 text-center">
                  <div className="text-xs text-slate-500 mb-1">{label}</div>
                  <div className="font-mono font-bold text-slate-800 text-sm break-all">{prefix}{values[key]}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </ToolLayout>
  )
}
