// Verkleinert Fotos/Screenshots vor dem Hochladen (spart Speicher und Datenvolumen).
export async function compressImage(file: File, maxSide = 2000, quality = 0.86): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const w = Math.round(bitmap.width * scale)
    const h = Math.round(bitmap.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, w, h)
    bitmap.close?.()
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', quality))
    return blob && blob.size < file.size ? blob : file
  } catch {
    return file
  }
}

export function findUrl(text: string): string | null {
  const m = text.match(/https?:\/\/[^\s<>"']+/i)
  return m ? m[0].replace(/[.,;:!?)\]]+$/, '') : null
}

export function isInstagram(url: string): boolean {
  try {
    const h = new URL(url).hostname
    return h === 'instagram.com' || h.endsWith('.instagram.com') || h === 'instagr.am'
  } catch {
    return false
  }
}
