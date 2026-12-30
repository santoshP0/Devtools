/** Rasterize an SVG string to PNG, returned as bare base64 (no data: prefix). */
export function svgToPng(svg: string, w: number, h: number, background?: string): Promise<string> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = Math.max(2, w); c.height = Math.max(2, h)
      const ctx = c.getContext('2d')!
      if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, c.width, c.height) }
      ctx.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      res(c.toDataURL('image/png').split(',')[1])
    }
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Could not draw the SVG')) }
    img.src = url
  })
}

export const base64ToBytes = (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0))
