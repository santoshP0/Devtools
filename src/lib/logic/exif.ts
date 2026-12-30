/* ── EXIF Tag Definitions ── */
const EXIF_TAGS: Record<number, string> = {
  0x010F: 'Make', 0x0110: 'Model', 0x0112: 'Orientation',
  0x011A: 'XResolution', 0x011B: 'YResolution', 0x0128: 'ResolutionUnit',
  0x0131: 'Software', 0x0132: 'DateTime', 0x013B: 'Artist',
  0x8769: 'ExifIFD', 0x8825: 'GPSIFD',
  // ExifIFD tags
  0x829A: 'ExposureTime', 0x829D: 'FNumber', 0x8822: 'ExposureProgram',
  0x8827: 'ISOSpeedRatings', 0x9000: 'ExifVersion', 0x9003: 'DateTimeOriginal',
  0x9004: 'DateTimeDigitized', 0x9201: 'ShutterSpeedValue', 0x9202: 'ApertureValue',
  0x9203: 'BrightnessValue', 0x9204: 'ExposureBiasValue', 0x9205: 'MaxApertureValue',
  0x9207: 'MeteringMode', 0x9208: 'LightSource', 0x9209: 'Flash',
  0x920A: 'FocalLength', 0xA002: 'PixelXDimension', 0xA003: 'PixelYDimension',
  0xA005: 'InteroperabilityIFD', 0xA20E: 'FocalPlaneXResolution',
  0xA20F: 'FocalPlaneYResolution', 0xA210: 'FocalPlaneResolutionUnit',
  0xA217: 'SensingMethod', 0xA300: 'FileSource', 0xA301: 'SceneType',
  0xA401: 'CustomRendered', 0xA402: 'ExposureMode', 0xA403: 'WhiteBalance',
  0xA404: 'DigitalZoomRatio', 0xA405: 'FocalLengthIn35mmFilm', 0xA406: 'SceneCaptureType',
  0xA407: 'GainControl', 0xA408: 'Contrast', 0xA409: 'Saturation', 0xA40A: 'Sharpness',
  // GPS tags
  0x0000: 'GPSVersionID', 0x0001: 'GPSLatitudeRef', 0x0002: 'GPSLatitude',
  0x0003: 'GPSLongitudeRef', 0x0004: 'GPSLongitude', 0x0005: 'GPSAltitudeRef',
  0x0006: 'GPSAltitude', 0x0007: 'GPSTimeStamp', 0x0012: 'GPSMapDatum',
  0x001D: 'GPSDateStamp',
}

export const METERING_MODES: Record<number, string> = {
  0:'Unknown',1:'Average',2:'Center-weighted',3:'Spot',4:'Multi-spot',5:'Pattern',6:'Partial'
}
export const EXPOSURE_PROGRAMS: Record<number, string> = {
  0:'Undefined',1:'Manual',2:'Program',3:'Aperture priority',4:'Shutter priority',5:'Creative',6:'Action',7:'Portrait',8:'Landscape'
}
export const WHITE_BALANCE: Record<number, string> = { 0: 'Auto', 1: 'Manual' }
export const FLASH_VALUES: Record<number, string> = {
  0:'No flash',1:'Flash fired',5:'Flash fired, no strobe',7:'Flash fired, strobe',9:'Flash fired, compulsory',
  13:'Flash fired, compulsory, no strobe',15:'Flash fired, compulsory, strobe',
  16:'No flash, compulsory',24:'No flash, auto',25:'Flash fired, auto',
  29:'Flash fired, auto, no strobe',31:'Flash fired, auto, strobe',
  32:'No flash function',65:'Flash fired, red-eye',
}

/* ── Binary Parser Helpers ── */
function readUint16(view: DataView, offset: number, le: boolean) {
  return view.getUint16(offset, le)
}
function readUint32(view: DataView, offset: number, le: boolean) {
  return view.getUint32(offset, le)
}
function readRational(view: DataView, offset: number, le: boolean): number {
  const num = view.getUint32(offset, le)
  const den = view.getUint32(offset + 4, le)
  return den === 0 ? 0 : num / den
}
function readSignedRational(view: DataView, offset: number, le: boolean): number {
  const num = view.getInt32(offset, le)
  const den = view.getInt32(offset + 4, le)
  return den === 0 ? 0 : num / den
}
function readAscii(view: DataView, offset: number, length: number): string {
  let s = ''
  for (let i = 0; i < length - 1; i++) {
    const c = view.getUint8(offset + i)
    if (c === 0) break
    s += String.fromCharCode(c)
  }
  return s.trim()
}

function parseIFD(view: DataView, ifdOffset: number, le: boolean, baseOffset = 0): Record<string, any> {
  const result: Record<string, any> = {}
  try {
    const count = readUint16(view, ifdOffset, le)
    for (let i = 0; i < count; i++) {
      const entryOffset = ifdOffset + 2 + i * 12
      if (entryOffset + 12 > view.byteLength) break
      const tag = readUint16(view, entryOffset, le)
      const type = readUint16(view, entryOffset + 2, le)
      const numValues = readUint32(view, entryOffset + 4, le)
      const valueOffset = readUint32(view, entryOffset + 8, le)

      const tagName = EXIF_TAGS[tag]
      if (!tagName) continue

      const TYPE_SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8]
      const typeSize = TYPE_SIZES[type] || 1
      const totalSize = typeSize * numValues
      const dataOffset = totalSize > 4 ? (baseOffset + valueOffset) : entryOffset + 8

      if (dataOffset + totalSize > view.byteLength) continue

      let value: any
      try {
        if (type === 2) { // ASCII
          value = readAscii(view, dataOffset, numValues)
        } else if (type === 5) { // RATIONAL
          if (numValues === 1) value = readRational(view, dataOffset, le)
          else value = Array.from({ length: numValues }, (_, j) => readRational(view, dataOffset + j * 8, le))
        } else if (type === 10) { // SRATIONAL
          if (numValues === 1) value = readSignedRational(view, dataOffset, le)
          else value = Array.from({ length: numValues }, (_, j) => readSignedRational(view, dataOffset + j * 8, le))
        } else if (type === 3) { // SHORT
          if (numValues === 1) value = readUint16(view, dataOffset, le)
          else value = Array.from({ length: Math.min(numValues, 8) }, (_, j) => readUint16(view, dataOffset + j * 2, le))
        } else if (type === 4) { // LONG
          if (numValues === 1) value = readUint32(view, dataOffset, le)
          else value = Array.from({ length: Math.min(numValues, 8) }, (_, j) => readUint32(view, dataOffset + j * 4, le))
        } else if (type === 1 || type === 7) { // BYTE/UNDEFINED
          value = view.getUint8(dataOffset)
        }
        result[tagName] = value
      } catch { /* skip malformed entry */ }
    }
  } catch { /* skip malformed IFD */ }
  return result
}

function parseTiffExif(view: DataView, tiffStart: number): Record<string, any> {
  const byteOrder = view.getUint16(tiffStart)
  const le = byteOrder === 0x4949
  if (byteOrder !== 0x4949 && byteOrder !== 0x4D4D) return {}
  const ifd0Offset = readUint32(view, tiffStart + 4, le)
  const ifd0 = parseIFD(view, tiffStart + ifd0Offset, le, tiffStart)
  if (ifd0['ExifIFD']) {
    Object.assign(ifd0, parseIFD(view, tiffStart + ifd0['ExifIFD'], le, tiffStart))
    delete ifd0['ExifIFD']
  }
  if (ifd0['GPSIFD']) {
    Object.assign(ifd0, parseIFD(view, tiffStart + ifd0['GPSIFD'], le, tiffStart))
    delete ifd0['GPSIFD']
  }
  return ifd0
}

function parseJpegExif(view: DataView): Record<string, any> {
  if (view.getUint16(0) !== 0xFFD8) return {}
  let offset = 2
  while (offset < view.byteLength - 2) {
    const marker = view.getUint16(offset)
    if (marker === 0xFFE1) {
      const segLen = view.getUint16(offset + 2)
      if (view.getUint32(offset + 4) !== 0x45786966) { offset += 2 + segLen; continue }
      return parseTiffExif(view, offset + 10)
    }
    if (marker === 0xFFDA) break
    if ((marker & 0xFF00) !== 0xFF00) break
    offset += 2 + view.getUint16(offset + 2)
  }
  return {}
}

function parseWebPExif(view: DataView): Record<string, any> {
  if (view.byteLength < 12) return {}
  const riff = view.getUint32(0)
  const webp = view.getUint32(8)
  if (riff !== 0x52494646 || webp !== 0x57454250) return {}
  let offset = 12
  while (offset < view.byteLength - 8) {
    const chunkId = String.fromCharCode(view.getUint8(offset), view.getUint8(offset+1), view.getUint8(offset+2), view.getUint8(offset+3))
    const chunkSize = view.getUint32(offset + 4, true)
    if (chunkId === 'EXIF') {
      const exifStart = offset + 8
      const maybeExif = view.getUint32(exifStart)
      const tiffOffset = maybeExif === 0x45786966 ? exifStart + 6 : exifStart
      return parseTiffExif(view, tiffOffset)
    }
    offset += 8 + chunkSize + (chunkSize % 2)
  }
  return {}
}

export function parsePngMetadata(buffer: ArrayBuffer): Record<string, any> {
  const view = new DataView(buffer)
  const result: Record<string, any> = {}
  
  if (view.getUint32(0) !== 0x89504E47 || view.getUint32(4) !== 0x0D0A1A0A) {
    return result
  }
  
  // Parse IHDR
  const ihdrLen = view.getUint32(8)
  const ihdrType = view.getUint32(12)
  if (ihdrType === 0x49484452) { // 'IHDR'
    result['Width'] = view.getUint32(16)
    result['Height'] = view.getUint32(20)
    result['BitDepth'] = view.getUint8(24)
    
    const colorType = view.getUint8(25)
    const colorTypeNames: Record<number, string> = {
      0: 'Grayscale',
      2: 'RGB',
      3: 'Indexed Color',
      4: 'Grayscale with Alpha',
      6: 'RGB with Alpha'
    }
    result['ColorType'] = colorTypeNames[colorType] || `Unknown (${colorType})`
    result['Compression'] = view.getUint8(26) === 0 ? 'Deflate/Inflate' : 'Unknown'
    result['Filter'] = view.getUint8(27) === 0 ? 'Adaptive' : 'Unknown'
    result['Interlace'] = view.getUint8(28) === 0 ? 'Noninterlaced' : 'Adam7 Interlaced'
  }
  
  let offset = 8 + 12 + ihdrLen
  const textDecoder = new TextDecoder('utf-8')
  
  while (offset < buffer.byteLength - 8) {
    const length = view.getUint32(offset)
    const typeBytes = new Uint8Array(buffer, offset + 4, 4)
    const type = String.fromCharCode(...typeBytes)
    const chunkDataOffset = offset + 8
    
    if (type === 'tEXt') {
      const data = new Uint8Array(buffer, chunkDataOffset, length)
      const nulIdx = data.indexOf(0)
      if (nulIdx > 0) {
        const key = textDecoder.decode(data.subarray(0, nulIdx))
        const val = textDecoder.decode(data.subarray(nulIdx + 1))
        result[key] = val
      }
    } else if (type === 'iTXt') {
      const data = new Uint8Array(buffer, chunkDataOffset, length)
      const nulIdx = data.indexOf(0)
      if (nulIdx > 0) {
        const key = textDecoder.decode(data.subarray(0, nulIdx))
        const compFlag = data[nulIdx + 1]
        let langIdx = nulIdx + 3
        while (langIdx < length && data[langIdx] !== 0) langIdx++
        let transIdx = langIdx + 1
        while (transIdx < length && data[transIdx] !== 0) transIdx++
        
        const textData = data.subarray(transIdx + 1)
        if (compFlag === 0) {
          const val = textDecoder.decode(textData)
          result[key] = val
        }
      }
    } else if (type === 'eXIf') {
      try {
        const exifData = parseTiffExif(view, chunkDataOffset)
        Object.assign(result, exifData)
      } catch {}
    }
    
    offset += 12 + length
  }
  
  return result
}

export function parseJpegStructure(view: DataView): Record<string, any> {
  const result: Record<string, any> = {}
  if (view.getUint16(0) !== 0xFFD8) return result
  
  let offset = 2
  while (offset < view.byteLength - 4) {
    const marker = view.getUint16(offset)
    const length = view.getUint16(offset + 2)
    const isSOF = (marker >= 0xFFC0 && marker <= 0xFFC3) || (marker >= 0xFFC5 && marker <= 0xFFC7) || (marker >= 0xFFC9 && marker <= 0xFFCB) || (marker >= 0xFFCD && marker <= 0xFFCF)
    if (isSOF) {
      result['BitDepth'] = view.getUint8(offset + 4)
      result['Height'] = view.getUint16(offset + 5)
      result['Width'] = view.getUint16(offset + 7)
      
      const compNum = view.getUint8(offset + 9)
      const compNames: Record<number, string> = { 1: 'Grayscale', 3: 'YCbCr', 4: 'CMYK' }
      result['ColorComponents'] = compNames[compNum] || `Unknown (${compNum})`
      
      const typeNames: Record<number, string> = {
        0xFFC0: 'Baseline DCT',
        0xFFC1: 'Extended Sequential DCT',
        0xFFC2: 'Progressive DCT',
        0xFFC3: 'Lossless Sequential'
      }
      result['Compression'] = typeNames[marker] || 'JPEG Compression'
      break
    }
    offset += 2 + length
  }
  return result
}

export function parseExif(buffer: ArrayBuffer): Record<string, any> {
  const view = new DataView(buffer)
  let result = parseJpegExif(view)
  if (Object.keys(result).length > 0) return result
  result = parseWebPExif(view)
  if (Object.keys(result).length > 0) return result
  const bo = view.getUint16(0)
  if (bo === 0x4949 || bo === 0x4D4D) {
    result = parseTiffExif(view, 0)
    if (Object.keys(result).length > 0) return result
  }
  return {}
}
