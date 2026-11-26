// Liest aus einer Webseite das Wichtigste heraus: Titel, Beschreibung, Vorschaubild, Fließtext.

export interface PageInfo {
  finalUrl: string
  title?: string
  description?: string
  image?: string
  siteName?: string
  text: string
}

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'

export function isInstagram(url: string): boolean {
  try {
    const h = new URL(url).hostname
    return h === 'instagram.com' || h.endsWith('.instagram.com') || h === 'instagr.am'
  } catch {
    return false
  }
}

export function findUrl(text: string | null | undefined): string | null {
  if (!text) return null
  const m = text.match(/https?:\/\/[^\s<>"']+/i)
  return m ? m[0].replace(/[.,;:!?)\]]+$/, '') : null
}

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'",
  auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', hellip: '…', ndash: '–', mdash: '—',
}

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (all, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(n) ? String.fromCodePoint(n) : all
    }
    return ENTITIES[code] ?? all
  })
}

function metaContent(html: string, keys: string[]): string | undefined {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? []
  for (const key of keys) {
    for (const tag of tags) {
      const name = tag.match(/\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i)?.[1]
      if (name?.toLowerCase() !== key) continue
      const content = tag.match(/\bcontent\s*=\s*"([^"]*)"/i)?.[1] ?? tag.match(/\bcontent\s*=\s*'([^']*)'/i)?.[1]
      if (content?.trim()) return decodeEntities(content.trim())
    }
  }
  return undefined
}

export function htmlToText(html: string): string {
  let s = html
  s = s.replace(/<(script|style|noscript|svg|template|iframe|nav|footer|form)\b[\s\S]*?<\/\1>/gi, ' ')
  s = s.replace(/<!--[\s\S]*?-->/g, ' ')
  s = s.replace(/<\/(p|div|section|article|li|h[1-6]|br|tr)>/gi, '\n')
  s = s.replace(/<br\s*\/?>/gi, '\n')
  s = s.replace(/<[^>]+>/g, ' ')
  s = decodeEntities(s)
  s = s.replace(/[ \t\f\r]+/g, ' ').replace(/\n\s*/g, '\n').replace(/\n{2,}/g, '\n')
  return s.trim()
}

export function parseHtml(html: string, finalUrl: string): PageInfo {
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
  // Bevorzugt den Hauptinhalt (<article>/<main>), sonst den <body>.
  const main =
    html.match(/<article\b[\s\S]*<\/article>/i)?.[0] ??
    html.match(/<main\b[\s\S]*<\/main>/i)?.[0] ??
    html.match(/<body\b[\s\S]*<\/body>/i)?.[0] ??
    html
  let image = metaContent(html, ['og:image', 'og:image:url', 'twitter:image', 'twitter:image:src'])
  if (image) {
    try {
      image = new URL(image, finalUrl).toString()
    } catch {
      image = undefined
    }
  }
  return {
    finalUrl,
    title: metaContent(html, ['og:title', 'twitter:title']) ?? (titleTag ? decodeEntities(titleTag.trim()) : undefined),
    description: metaContent(html, ['og:description', 'twitter:description', 'description']),
    image,
    siteName: metaContent(html, ['og:site_name', 'application-name']) ?? safeHost(finalUrl),
    text: htmlToText(main).slice(0, 15000),
  }
}

function safeHost(url: string): string | undefined {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return undefined
  }
}

export async function fetchPage(url: string): Promise<PageInfo> {
  const res = await fetch(url, {
    headers: { 'user-agent': BROWSER_UA, accept: 'text/html,application/xhtml+xml', 'accept-language': 'de-DE,de;q=0.9,en;q=0.8' },
    redirect: 'follow',
    signal: AbortSignal.timeout(15000),
  })
  const type = res.headers.get('content-type') ?? ''
  if (!type.includes('html')) {
    return { finalUrl: res.url || url, text: '', siteName: safeHost(url), image: type.startsWith('image/') ? url : undefined }
  }
  const html = (await res.text()).slice(0, 2_000_000)
  return parseHtml(html, res.url || url)
}

export async function fetchImage(url: string, maxBytes = 5_000_000): Promise<{ bytes: Uint8Array; mime: string } | null> {
  try {
    const res = await fetch(url, { headers: { 'user-agent': BROWSER_UA }, signal: AbortSignal.timeout(15000) })
    if (!res.ok) return null
    const mime = (res.headers.get('content-type') ?? 'image/jpeg').split(';')[0].trim()
    if (!mime.startsWith('image/')) return null
    const buf = new Uint8Array(await res.arrayBuffer())
    if (buf.byteLength > maxBytes || buf.byteLength < 200) return null
    return { bytes: buf, mime }
  } catch {
    return null
  }
}
