import { useState } from 'react'
import ToolLayout from '../components/ToolLayout'
import CopyButton from '../components/CopyButton'
import { textToFormat, formatToText, type Format } from '../lib/logic/textBinary'

const FORMATS: { id: Format; label: string; example: string }[] = [
  { id: 'binary', label: 'Binary', example: '01001000 01101001' },
  { id: 'hex', label: 'Hex', example: '48 69' },
  { id: 'octal', label: 'Octal', example: '110 151' },
  { id: 'decimal', label: 'Decimal (bytes)', example: '72 105' },
  { id: 'utf8codes', label: 'Unicode Code Points', example: '72 105' },
]

export default function TextBinaryHex() {
  const [text, setText] = useState('Hello')
  const [format, setFormat] = useState<Format>('binary')
  const [encoded, setEncoded] = useState('')
  const [decodeInput, setDecodeInput] = useState('')
  const [decoded, setDecoded] = useState('')
  const [decodeError, setDecodeError] = useState('')
  const [mode, setMode] = useState<'encode' | 'decode'>('encode')

  const encode = () => {
    const result = textToFormat(text, format)
    setEncoded(result)
  }

  const decode = () => {
    setDecodeError('')
    try {
      setDecoded(formatToText(decodeInput, format))
    } catch (e) {
      setDecodeError((e as Error).message)
      setDecoded('')
    }
  }

  const cardStyle: React.CSSProperties = {
    background: 'var(--surface)', border: '1px solid var(--border)',
    borderRadius: 'var(--radius)', padding: '16px 18px',
  }
  const taStyle: React.CSSProperties = {
    width: '100%', padding: 12, resize: 'none', minHeight: 100,
    background: 'var(--surface2)', border: '1px solid var(--border)',
    borderRadius: 8, color: 'var(--text)', fontFamily: 'var(--font-mono)',
    fontSize: 13, lineHeight: 1.6, outline: 'none', boxSizing: 'border-box',
  }

  return (
    <ToolLayout title="Text ↔ Binary / Hex" description="Encode text to binary, hexadecimal, octal or decimal byte values, and decode back.">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Mode toggle */}
        <div style={{ display: 'flex', gap: 4 }}>
          {(['encode', 'decode'] as const).map(m => (
            <button key={m} onClick={() => setMode(m)} className={mode === m ? 'btn-primary' : 'btn-secondary'} style={{ textTransform: 'capitalize' }}>
              {m === 'encode' ? 'Text → Encoding' : 'Encoding → Text'}
            </button>
          ))}
        </div>

        {/* Format selector */}
        <div style={cardStyle}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Format
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {FORMATS.map(f => (
              <button
                key={f.id}
                onClick={() => { setFormat(f.id); setEncoded(''); setDecoded(''); setDecodeError('') }}
                style={{
                  padding: '6px 14px', borderRadius: 20, fontSize: 13, fontWeight: 600, cursor: 'pointer',
                  background: format === f.id ? 'var(--accent)' : 'var(--surface2)',
                  color: format === f.id ? 'var(--bg)' : 'var(--text-dim)',
                  border: `1.5px solid ${format === f.id ? 'var(--accent)' : 'var(--border)'}`,
                  transition: 'all 0.15s', fontFamily: 'var(--font-sans)',
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
            Example: <code>"Hi" → {FORMATS.find(f => f.id === format)?.example}</code>
          </div>
        </div>

        {mode === 'encode' ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-dim)', marginBottom: 6 }}>Text Input</div>
              <textarea
                value={text}
                onChange={e => setText(e.target.value)}
                placeholder="Enter text to encode…"
                style={{ ...taStyle, minHeight: 140 }}
                spellCheck={false}
              />
              <button onClick={encode} className="btn-primary" style={{ marginTop: 8 }}>
                Encode →
              </button>
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-dim)' }}>{FORMATS.find(f => f.id === format)?.label}</span>
                {encoded && <CopyButton text={encoded} />}
              </div>
              <textarea value={encoded} readOnly style={{ ...taStyle, minHeight: 140, background: 'var(--surface)' }} spellCheck={false} />
              {encoded && (
                <div style={{ marginTop: 6, fontSize: 12, color: 'var(--text-muted)' }}>
                  {text.length} chars → {encoded.split(' ').length} {format === 'binary' ? 'bytes' : 'values'}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-dim)', marginBottom: 6 }}>
                {FORMATS.find(f => f.id === format)?.label} Input
              </div>
              <textarea
                value={decodeInput}
                onChange={e => setDecodeInput(e.target.value)}
                placeholder={`Paste ${format} values separated by spaces…`}
                style={{ ...taStyle, minHeight: 140 }}
                spellCheck={false}
              />
              <button onClick={decode} className="btn-primary" style={{ marginTop: 8 }}>
                Decode →
              </button>
              {decodeError && (
                <div style={{ marginTop: 8, fontSize: 13, color: 'oklch(0.80 0.16 25)' }}>✗ {decodeError}</div>
              )}
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-dim)' }}>Decoded Text</span>
                {decoded && <CopyButton text={decoded} />}
              </div>
              <textarea value={decoded} readOnly style={{ ...taStyle, minHeight: 140, background: 'var(--surface)' }} spellCheck={false} />
            </div>
          </div>
        )}

        {/* Quick encode all */}
        {mode === 'encode' && text && (
          <div style={cardStyle}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              All formats at once
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {FORMATS.map(f => {
                const val = textToFormat(text, f.id)
                return (
                  <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ width: 140, fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', flexShrink: 0 }}>{f.label}</span>
                    <code style={{ flex: 1, fontSize: 12, color: 'var(--text)', fontFamily: 'var(--font-mono)', wordBreak: 'break-all' }}>{val}</code>
                    <CopyButton text={val} style={{ flexShrink: 0 }} />
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </ToolLayout>
  )
}
