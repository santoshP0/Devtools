import { useState, useCallback, useRef } from 'react'
import ToolLayout from '../components/ToolLayout'
import FileDropZone from '../components/FileDropZone'
import CopyButton from '../components/CopyButton'
import { useNativeDrop } from '../hooks/useNativeDrop'
import { useToast } from '../components/Toast'
import { isExifSupportedFile, isImageFile } from '../lib/fileValidation'
import { METERING_MODES, EXPOSURE_PROGRAMS, WHITE_BALANCE, FLASH_VALUES, parsePngMetadata, parseJpegStructure, parseExif } from '../lib/logic/exif'

interface ImageTag {
  value: any
  label: string
  group: string
  removable: boolean
}

/* ── Format helpers ── */
function fmtExposure(val: number): string {
  if (val >= 1) return `${val}s`
  return `1/${Math.round(1 / val)}s`
}
function fmtGPS(vals: number[], ref: string): string {
  if (!Array.isArray(vals) || vals.length < 3) return ''
  const deg = vals[0], min = vals[1], sec = vals[2]
  const decimal = deg + min / 60 + sec / 3600
  return `${decimal.toFixed(6)}° ${ref}`
}
function gpsToDecimal(vals: number[], ref: string): number {
  if (!Array.isArray(vals) || vals.length < 3) return 0
  const d = vals[0] + vals[1] / 60 + vals[2] / 3600
  return (ref === 'S' || ref === 'W') ? -d : d
}

const METADATA_SCHEMA: Record<string, { label: string; group: string; removable: boolean }> = {
  'FileName': { label: 'File Name', group: 'file', removable: false },
  'FileSize': { label: 'File Size', group: 'file', removable: false },
  'MimeType': { label: 'MIME Type', group: 'file', removable: false },
  'Width': { label: 'Image Width', group: 'structure', removable: false },
  'Height': { label: 'Image Height', group: 'structure', removable: false },
  'BitDepth': { label: 'Bit Depth', group: 'structure', removable: false },
  'ColorType': { label: 'Color Type', group: 'structure', removable: false },
  'ColorComponents': { label: 'Color Components', group: 'structure', removable: false },
  'Compression': { label: 'Compression', group: 'structure', removable: false },
  'Filter': { label: 'Filter', group: 'structure', removable: false },
  'Interlace': { label: 'Interlace', group: 'structure', removable: false },
  'PixelXDimension': { label: 'Pixel X Dimension', group: 'structure', removable: false },
  'PixelYDimension': { label: 'Pixel Y Dimension', group: 'structure', removable: false },
  'Orientation': { label: 'Orientation', group: 'structure', removable: true },
  'XResolution': { label: 'X Resolution', group: 'structure', removable: true },
  'YResolution': { label: 'Y Resolution', group: 'structure', removable: true },
  'ResolutionUnit': { label: 'Resolution Unit', group: 'structure', removable: true },
  'Make': { label: 'Camera Make', group: 'camera', removable: true },
  'Model': { label: 'Camera Model', group: 'camera', removable: true },
  'Software': { label: 'Software Used', group: 'camera', removable: true },
  'Artist': { label: 'Artist', group: 'camera', removable: true },
  'ExposureTime': { label: 'Exposure Time', group: 'exposure', removable: true },
  'FNumber': { label: 'F-Number (Aperture)', group: 'exposure', removable: true },
  'ISOSpeedRatings': { label: 'ISO Speed Rating', group: 'exposure', removable: true },
  'ShutterSpeedValue': { label: 'Shutter Speed', group: 'exposure', removable: true },
  'ApertureValue': { label: 'Aperture Value', group: 'exposure', removable: true },
  'ExposureBiasValue': { label: 'Exposure Bias', group: 'exposure', removable: true },
  'ExposureProgram': { label: 'Exposure Program', group: 'exposure', removable: true },
  'ExposureMode': { label: 'Exposure Mode', group: 'exposure', removable: true },
  'MeteringMode': { label: 'Metering Mode', group: 'exposure', removable: true },
  'Flash': { label: 'Flash Mode', group: 'exposure', removable: true },
  'WhiteBalance': { label: 'White Balance', group: 'exposure', removable: true },
  'FocalLength': { label: 'Focal Length', group: 'exposure', removable: true },
  'FocalLengthIn35mmFilm': { label: 'Focal Length (35mm Equiv)', group: 'exposure', removable: true },
  'DigitalZoomRatio': { label: 'Digital Zoom Ratio', group: 'exposure', removable: true },
  'DateTime': { label: 'Modify Date', group: 'date', removable: true },
  'DateTimeOriginal': { label: 'Creation Date', group: 'date', removable: true },
  'DateTimeDigitized': { label: 'Digitization Date', group: 'date', removable: true },
  'GPSLatitude': { label: 'Latitude', group: 'gps', removable: true },
  'GPSLatitudeRef': { label: 'Latitude Ref', group: 'gps', removable: true },
  'GPSLongitude': { label: 'Longitude', group: 'gps', removable: true },
  'GPSLongitudeRef': { label: 'Longitude Ref', group: 'gps', removable: true },
  'GPSAltitude': { label: 'Altitude', group: 'gps', removable: true },
  'GPSAltitudeRef': { label: 'Altitude Ref', group: 'gps', removable: true },
  'GPSDateStamp': { label: 'GPS Date Stamp', group: 'gps', removable: true },
  'GPSTimeStamp': { label: 'GPS Time Stamp', group: 'gps', removable: true },
  'GPSMapDatum': { label: 'GPS Map Datum', group: 'gps', removable: true },
}

const GROUP_INFOS = [
  { key: 'file', label: 'File Info', icon: '📝' },
  { key: 'structure', label: 'Image Structure', icon: '🖼️' },
  { key: 'camera', label: 'Camera & Software', icon: '📷' },
  { key: 'exposure', label: 'Exposure & Capture', icon: '⚡' },
  { key: 'date', label: 'Date & Time', icon: '🕐' },
  { key: 'gps', label: 'GPS Location', icon: '📍' },
  { key: 'other', label: 'Other Metadata', icon: '🏷️' },
]

function compileTags(rawTags: Record<string, any>, file: File): Record<string, ImageTag> {
  const result: Record<string, ImageTag> = {}
  result['FileName'] = { value: file.name, label: 'File Name', group: 'file', removable: false }
  result['FileSize'] = { value: file.size, label: 'File Size', group: 'file', removable: false }
  result['MimeType'] = { value: file.type || 'image/unknown', label: 'MIME Type', group: 'file', removable: false }

  for (const [key, rawValue] of Object.entries(rawTags)) {
    const schema = METADATA_SCHEMA[key]
    if (schema) {
      result[key] = {
        value: rawValue,
        label: schema.label,
        group: schema.group,
        removable: schema.removable
      }
    } else {
      result[key] = {
        value: rawValue,
        label: key,
        group: 'other',
        removable: true
      }
    }
  }
  return result
}

function formatValue(tag: string, raw: any): string {
  if (raw === undefined || raw === null || raw === '') return '—'
  if (tag === 'ExposureTime') return fmtExposure(raw as number)
  if (tag === 'FNumber') return `f/${(raw as number).toFixed(1)}`
  if (tag === 'FocalLength' || tag === 'FocalLengthIn35mmFilm') return `${Math.round(raw as number)}mm`
  if (tag === 'ExposureBiasValue') return `${(raw as number).toFixed(1)} EV`
  if (tag === 'DigitalZoomRatio') return `${(raw as number).toFixed(1)}×`
  if (tag === 'MeteringMode') return METERING_MODES[raw as number] ?? String(raw)
  if (tag === 'ExposureProgram') return EXPOSURE_PROGRAMS[raw as number] ?? String(raw)
  if (tag === 'WhiteBalance') return WHITE_BALANCE[raw as number] ?? String(raw)
  if (tag === 'Flash') return FLASH_VALUES[raw as number] ?? String(raw)
  if (tag === 'GPSLatitude') return fmtGPS(raw, '')
  if (tag === 'GPSLongitude') return fmtGPS(raw, '')
  if (tag === 'GPSAltitude') return `${(raw as number).toFixed(1)} m`
  if (Array.isArray(raw)) return raw.map(v => typeof v === 'number' ? v.toFixed(2) : String(v)).join(', ')
  if (typeof raw === 'number') return Number.isInteger(raw) ? String(raw) : raw.toFixed(3)
  return String(raw)
}

/* ── Lossless Metadata Stripper functions ── */

function stripJpegMetadata(buffer: ArrayBuffer): Blob {
  const view = new DataView(buffer)
  if (view.getUint16(0) !== 0xFFD8) {
    return new Blob([buffer], { type: 'image/jpeg' })
  }
  
  const chunks: ArrayBuffer[] = []
  chunks.push(new Uint8Array([0xFF, 0xD8]).buffer)
  
  let offset = 2
  while (offset < view.byteLength - 2) {
    const marker = view.getUint16(offset)
    if (marker === 0xFFDA) { // Start of Scan
      chunks.push(buffer.slice(offset))
      break
    }
    if ((marker & 0xFF00) !== 0xFF00) break
    const segLen = view.getUint16(offset + 2)
    const isMetadata = marker === 0xFFE1 || marker === 0xFFE2 || marker === 0xFFED || marker === 0xFFFE
    if (!isMetadata) {
      chunks.push(buffer.slice(offset, offset + 2 + segLen))
    }
    offset += 2 + segLen
  }
  return new Blob(chunks, { type: 'image/jpeg' })
}

function stripPngMetadata(buffer: ArrayBuffer): Blob {
  const view = new DataView(buffer)
  if (view.getUint32(0) !== 0x89504E47 || view.getUint32(4) !== 0x0D0A1A0A) {
    return new Blob([buffer], { type: 'image/png' })
  }
  
  const chunks: ArrayBuffer[] = []
  chunks.push(buffer.slice(0, 8)) // Push PNG signature
  
  let offset = 8
  while (offset < buffer.byteLength - 8) {
    const length = view.getUint32(offset)
    const typeBytes = new Uint8Array(buffer, offset + 4, 4)
    const type = String.fromCharCode(...typeBytes)
    
    const metadataChunks = ['tEXt', 'zTXt', 'iTXt', 'iCCP', 'eXIf', 'tIME', 'gAMA', 'cHRM']
    const chunkTotalLength = 12 + length
    
    if (!metadataChunks.includes(type)) {
      chunks.push(buffer.slice(offset, offset + chunkTotalLength))
    }
    offset += chunkTotalLength
  }
  return new Blob(chunks, { type: 'image/png' })
}

function stripWebpMetadata(buffer: ArrayBuffer): Blob {
  const view = new DataView(buffer)
  if (view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57454250) {
    return new Blob([buffer], { type: 'image/webp' })
  }
  
  const outputChunks: ArrayBuffer[] = []
  let offset = 12
  
  while (offset < buffer.byteLength - 8) {
    const chunkIdBytes = new Uint8Array(buffer, offset, 4)
    const chunkId = String.fromCharCode(...chunkIdBytes)
    const chunkSize = view.getUint32(offset + 4, true)
    const chunkTotalLength = 8 + chunkSize + (chunkSize % 2)
    
    if (chunkId === 'EXIF' || chunkId === 'ICCP' || chunkId === 'XMP ') {
      // skip metadata chunks
    } else if (chunkId === 'VP8X') {
      const chunkData = new Uint8Array(buffer.slice(offset, offset + chunkTotalLength))
      chunkData[8] = chunkData[8] & ~0x2C
      outputChunks.push(chunkData.buffer)
    } else {
      outputChunks.push(buffer.slice(offset, offset + chunkTotalLength))
    }
    offset += chunkTotalLength
  }
  
  let totalPayloadSize = 4
  for (const chunk of outputChunks) {
    totalPayloadSize += chunk.byteLength
  }
  
  const headerBuffer = new ArrayBuffer(12)
  const headerView = new DataView(headerBuffer)
  headerView.setUint32(0, 0x52494646)
  headerView.setUint32(4, totalPayloadSize, true)
  headerView.setUint32(8, 0x57454250)
  
  return new Blob([headerBuffer, ...outputChunks], { type: 'image/webp' })
}

function stripExifViaCanvas(imgSrc: string, outputType: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('No canvas context'))
      ctx.drawImage(img, 0, 0)
      canvas.toBlob(blob => {
        if (blob) resolve(blob)
        else reject(new Error('Canvas toBlob failed'))
      }, outputType, 0.95)
    }
    img.onerror = () => reject(new Error('Image load failed'))
    img.src = imgSrc
  })
}

/* ── Component ── */
export default function ExifViewer() {
  const [tags, setTags] = useState<Record<string, ImageTag>>({})
  const [imgSrc, setImgSrc] = useState<string | null>(null)
  const [fileName, setFileName] = useState('')
  const [fileSize, setFileSize] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [imgNaturalW, setImgNaturalW] = useState(0)
  const [imgNaturalH, setImgNaturalH] = useState(0)
  const bufferRef = useRef<ArrayBuffer | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { show } = useToast()

  const loadFile = useCallback((file: File) => {
    if (!isExifSupportedFile(file) && !isImageFile(file)) {
      show(`Cannot open ${file.name} — EXIF Viewer only supports photos and image files.`)
      return
    }
    setFileName(file.name)
    setFileSize(file.size)
    const reader = new FileReader()
    reader.onload = e => {
      const buf = e.target?.result as ArrayBuffer
      bufferRef.current = buf
      
      const ext = file.name.split('.').pop()?.toLowerCase() || ''
      let rawTags: Record<string, any> = {}
      
      if (ext === 'png') {
        rawTags = parsePngMetadata(buf)
      } else {
        const parsedExif = parseExif(buf)
        Object.assign(rawTags, parsedExif)
        
        if (ext === 'jpg' || ext === 'jpeg') {
          const jpegStructure = parseJpegStructure(new DataView(buf))
          Object.assign(rawTags, jpegStructure)
        }
      }
      
      const compiled = compileTags(rawTags, file)
      setTags(compiled)
      
      const url = URL.createObjectURL(file)
      setImgSrc(prev => { if (prev) URL.revokeObjectURL(prev); return url })
    }
    reader.readAsArrayBuffer(file)
  }, [])

  // Desktop: Finder drag-drop (HTML onDrop is dead in the Tauri webview).
  useNativeDrop(items => { if (items[0]) loadFile(items[0].file) })

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setIsDragging(false)
    const f = e.dataTransfer.files[0]
    if (f && f.type.startsWith('image/')) loadFile(f)
  }, [loadFile])

  const hasFile = !!imgSrc
  const hasGPS = tags['GPSLatitude']?.value && tags['GPSLongitude']?.value
  const lat = hasGPS ? gpsToDecimal(tags['GPSLatitude'].value, tags['GPSLatitudeRef']?.value) : 0
  const lng = hasGPS ? gpsToDecimal(tags['GPSLongitude'].value, tags['GPSLongitudeRef']?.value) : 0

  const handleStripExif = async () => {
    if (!imgSrc || !bufferRef.current) return
    try {
      const ext = fileName.split('.').pop()?.toLowerCase() || 'png'
      let blob: Blob | null = null

      if (ext === 'jpg' || ext === 'jpeg') {
        blob = stripJpegMetadata(bufferRef.current)
      } else if (ext === 'png') {
        blob = stripPngMetadata(bufferRef.current)
      } else if (ext === 'webp') {
        blob = stripWebpMetadata(bufferRef.current)
      }

      if (!blob) {
        const mimeMap: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', bmp: 'image/bmp' }
        const outputMime = mimeMap[ext] || 'image/png'
        blob = await stripExifViaCanvas(imgSrc, outputMime)
      }

      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      const finalExt = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png'
      a.href = url; a.download = `${fileName.replace(/\.[^.]+$/, '')}_clean.${finalExt}`; a.click()
      URL.revokeObjectURL(url)
    } catch { /* silent */ }
  }

  const fmtSize = (b: number) => b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${(b / 1024).toFixed(0)} KB`

  const removableCount = Object.values(tags).filter(t => t.removable).length

  return (
    <ToolLayout title="EXIF Viewer" description="Extract and inspect image metadata — camera settings, GPS location, timestamps, and more. 100% offline.">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* ── Drop Zone ── */}
        {!hasFile && (
          <FileDropZone
            onFileSelect={loadFile}
            accept={['jpg', 'jpeg', 'png', 'webp', 'tiff', 'heic', 'bmp']}
            acceptMime="image/*"
            title="Open an Image to Inspect EXIF"
            subtitle="Drop photo here or browse · JPEG, PNG, WebP, TIFF & more"
          />
        )}

        {/* ── Results ── */}
        {hasFile && (
          <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr', gap: 16, alignItems: 'start' }}>

            {/* Left: thumbnail + file info */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {imgSrc && (
                <div style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid var(--border)' }}>
                  <img
                    src={imgSrc}
                    alt="Preview"
                    onLoad={e => { setImgNaturalW(e.currentTarget.naturalWidth); setImgNaturalH(e.currentTarget.naturalHeight) }}
                    style={{ width: '100%', display: 'block', objectFit: 'cover' }}
                  />
                </div>
              )}
              <div className="panel" style={{ padding: '10px 12px', fontSize: 11, fontFamily: 'var(--font-mono)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ color: 'var(--text-muted)', wordBreak: 'break-all' }}>{fileName}</div>
                <div style={{ color: 'var(--text-dim)' }}>{fmtSize(fileSize)}</div>
                {imgNaturalW > 0 && <div style={{ color: 'var(--text-dim)' }}>{imgNaturalW} × {imgNaturalH}px</div>}
              </div>
              {/* Actions */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => fileInputRef.current?.click()} style={{ justifyContent: 'center' }}>
                  Open Another
                </button>
                <CopyButton
                  text={() => {
                    const simplified: Record<string, any> = {}
                    for (const [key, tag] of Object.entries(tags)) {
                      simplified[key] = tag.value
                    }
                    return JSON.stringify(simplified, null, 2)
                  }}
                  label="Copy as JSON"
                  copiedLabel="Copied JSON!"
                  toastMessage="EXIF metadata copied as JSON"
                  variant="ghost"
                  style={{ justifyContent: 'center' }}
                />
                <button className="btn btn-ghost btn-sm" onClick={handleStripExif} style={{ justifyContent: 'center' }}>
                  Strip EXIF & Download
                </button>
              </div>
              <input
                ref={fileInputRef} type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={e => { const f = e.target.files?.[0]; if (f) loadFile(f); e.target.value = '' }}
              />
            </div>

            {/* Right: grouped tags */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

              {/* Stats Summary banner */}
              <div className="panel" style={{
                padding: '12px 16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'var(--accent-bg)',
                border: '1px solid var(--accent-dim)',
                borderRadius: 10,
                color: 'var(--accent)',
                fontSize: 13,
                fontFamily: 'var(--font-sans)',
                fontWeight: 500
              }}>
                <span>
                  {removableCount > 0
                    ? `${removableCount} removable metadata tags detected`
                    : 'No removable metadata tags detected (Image is clean)'}
                </span>
                <span style={{ fontSize: 11, fontFamily: 'var(--font-mono)', opacity: 0.8 }}>
                  {Object.keys(tags).length} total properties
                </span>
              </div>

              {/* GPS Map link */}
              {hasGPS && (
                <a
                  href={`https://www.google.com/maps?q=${lat},${lng}`}
                  target="_blank" rel="noopener noreferrer"
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '10px 16px', borderRadius: 10,
                    background: 'var(--accent-bg)', border: '1px solid var(--accent-dim)',
                    textDecoration: 'none', color: 'var(--accent)',
                    fontSize: 13, fontFamily: 'var(--font-sans)', fontWeight: 500,
                    transition: 'all 0.15s',
                  }}
                >
                  <span style={{ fontSize: 18 }}>📍</span>
                  <div>
                    <div style={{ fontWeight: 600 }}>View on Google Maps</div>
                    <div style={{ fontSize: 11, fontFamily: 'var(--font-mono)', opacity: 0.8, marginTop: 2 }}>
                      {lat.toFixed(5)}, {lng.toFixed(5)}
                    </div>
                  </div>
                  <span style={{ marginLeft: 'auto', fontSize: 16 }}>↗</span>
                </a>
              )}

              {/* Grouped metadata tables */}
              {GROUP_INFOS.map(group => {
                const rows = Object.entries(tags).filter(([_, t]) => t.group === group.key)
                if (rows.length === 0) return null
                return (
                  <div key={group.key} className="panel" style={{ padding: 0, overflow: 'hidden' }}>
                    <div style={{
                      padding: '8px 14px',
                      background: 'var(--bg2)', borderBottom: '1px solid var(--border)',
                      display: 'flex', alignItems: 'center', gap: 8,
                    }}>
                      <span style={{ fontSize: 15 }}>{group.icon}</span>
                      <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)', fontFamily: 'var(--font-sans)' }}>
                        {group.label}
                      </span>
                    </div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                      <tbody>
                        {rows.map(([key, tag], i) => (
                          <tr key={key} style={{ borderBottom: i < rows.length - 1 ? '1px solid var(--border)' : 'none' }}>
                            <td style={{
                              padding: '7px 14px', color: 'var(--text-muted)',
                              width: '38%', whiteSpace: 'nowrap',
                              borderRight: '1px solid var(--border)',
                              fontFamily: 'var(--font-sans)', fontSize: 11, fontWeight: 500,
                            }}>
                              {tag.label}
                              {tag.removable && (
                                <span style={{ marginLeft: 6, fontSize: 9, color: 'var(--accent)', background: 'var(--accent-bg)', padding: '1.5px 5px', borderRadius: 4, fontWeight: 600 }}>
                                  removable
                                </span>
                              )}
                            </td>
                            <td style={{ padding: '7px 14px', color: 'var(--text)', wordBreak: 'break-word' }}>
                              {formatValue(key, tag.value)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              })}

              {/* All raw tags (collapsed by default) */}
              <details style={{ marginTop: 8 }}>
                <summary style={{
                  cursor: 'pointer', fontSize: 11, fontWeight: 700,
                  textTransform: 'uppercase', letterSpacing: '0.1em',
                  color: 'var(--text-muted)', fontFamily: 'var(--font-sans)',
                  userSelect: 'none', padding: '4px 0',
                  listStyle: 'none', display: 'flex', alignItems: 'center', gap: 6,
                }}>
                  <span>▶</span> All Raw Properties ({Object.keys(tags).length})
                </summary>
                <pre style={{
                  marginTop: 8, background: 'var(--bg)',
                  border: '1px solid var(--border)', borderRadius: 8,
                  padding: '12px 14px', fontSize: 11,
                  color: 'var(--text-dim)', lineHeight: 1.7,
                  overflowX: 'auto', maxHeight: 300, overflowY: 'auto',
                }}>
                  {JSON.stringify(
                    Object.entries(tags).reduce((acc, [k, v]) => ({ ...acc, [v.label]: v.value }), {}),
                    null,
                    2
                  )}
                </pre>
              </details>
            </div>
          </div>
        )}
      </div>
    </ToolLayout>
  )
}
