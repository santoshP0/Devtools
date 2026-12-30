import { useState } from 'react'
import ToolLayout from '../components/ToolLayout'
import CopyButton from '../components/CopyButton'
import { jsonToXml, xmlToJson } from '../lib/logic/convert'
import { useNativeDrop } from '../hooks/useNativeDrop'
import { useToast } from '../components/Toast'
import { isJsonFile, isTextFile } from '../lib/fileValidation'

export default function JsonXml() {
  const [json, setJson] = useState('')
  const [xml, setXml] = useState('')
  const [error, setError] = useState('')
  const { show } = useToast()

  // Desktop: drop a file from Finder into this tool — .xml lands in XML box, else JSON.
  const loadFile = async (file: File) => {
    const isXml = /\.(xml|svg|rss|atom)$/i.test(file.name) || file.type.includes('xml')
    if (!isXml && !isJsonFile(file) && !isTextFile(file)) {
      show(`Cannot open ${file.name} — JSON ↔ XML only supports JSON and XML files.`)
      return
    }
    const text = await file.text()
    if (isXml) setXml(text); else setJson(text)
  }
  useNativeDrop(items => { if (items[0]) loadFile(items[0].file) })

  const toXml = () => {
    setError('')
    try {
      setXml(jsonToXml(JSON.parse(json)))
    } catch (e) {
      setError('JSON → XML: ' + (e as Error).message)
    }
  }

  const toJson = () => {
    setError('')
    try {
      setJson(JSON.stringify(xmlToJson(xml), null, 2))
    } catch (e) {
      setError('XML → JSON: ' + (e as Error).message)
    }
  }

  return (
    <ToolLayout title="JSON ↔ XML Converter" description="Convert between JSON and XML formats instantly.">
      <div className="flex flex-col gap-4 flex-1">
        {error && (
          <div className="border border-red-200 rounded-xl p-3 bg-red-50 text-red-400 text-sm">
            ✗ {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 flex-1">
          <div className="flex flex-col">
            <div className="flex justify-between items-center mb-1.5">
              <label className="label mb-0">JSON</label>
              <CopyButton text={json} />
            </div>
            <textarea
              value={json}
              onChange={e => setJson(e.target.value)}
              placeholder={'{\n  "name": "example",\n  "value": 42\n}'}
              className="tool-textarea flex-1"
              spellCheck={false}
            />
          </div>
          <div className="flex flex-col">
            <div className="flex justify-between items-center mb-1.5">
              <label className="label mb-0">XML</label>
              <CopyButton text={xml} />
            </div>
            <textarea
              value={xml}
              onChange={e => setXml(e.target.value)}
              placeholder={'<root>\n  <name>example</name>\n  <value>42</value>\n</root>'}
              className="tool-textarea flex-1"
              spellCheck={false}
            />
          </div>
        </div>

        <div className="flex gap-3 justify-center">
          <button onClick={toXml} className="btn-primary">JSON → XML</button>
          <button onClick={toJson} className="btn-primary">XML → JSON</button>
        </div>
      </div>
    </ToolLayout>
  )
}
