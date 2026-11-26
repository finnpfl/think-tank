// Eingang für den iOS-/Mac-Kurzbefehl ("Teilen > Think Tank").
// Schutz über ein geheimes Token (Header "x-capture-token"), weil der Kurzbefehl nicht angemeldet ist.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { decodeBase64 } from 'jsr:@std/encoding@1/base64'
import { background, cors, json } from '../_shared/cors.ts'
import { serviceKey, SUPABASE_URL } from '../_shared/env.ts'
import { findUrl } from '../_shared/extract.ts'
import { processItem, type ItemRow } from '../_shared/process.ts'

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

const extFor = (mime: string) => ({ 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic' })[mime] ?? 'jpg'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST erwartet' }, 405)

  const expected = Deno.env.get('CAPTURE_TOKEN') ?? ''
  const given = req.headers.get('x-capture-token') ?? new URL(req.url).searchParams.get('token') ?? ''
  if (expected.length < 16 || !safeEqual(given, expected)) return json({ error: 'Falsches Token' }, 401)

  const db = createClient(SUPABASE_URL, serviceKey(), {
    auth: { persistSession: false },
  })

  // Wem gehört der Eintrag? Es gibt nur einen Nutzer.
  let userId = Deno.env.get('OWNER_USER_ID')
  if (!userId) {
    const { data } = await db.auth.admin.listUsers({ page: 1, perPage: 1 })
    userId = data?.users?.[0]?.id
  }
  if (!userId) return json({ error: 'Kein Nutzer angelegt' }, 500)

  // Eingabe lesen: JSON {text, url, image(base64), mime} oder Formular mit Datei(en) "file"
  let text = ''
  let url = ''
  const images: { bytes: Uint8Array; mime: string }[] = []
  const type = req.headers.get('content-type') ?? ''
  try {
    if (type.includes('multipart/form-data') || type.includes('application/x-www-form-urlencoded')) {
      const form = await req.formData()
      text = String(form.get('text') ?? '')
      url = String(form.get('url') ?? '')
      for (const file of form.getAll('file')) {
        if (typeof file !== 'string' && file.size > 0) {
          images.push({ bytes: new Uint8Array(await file.arrayBuffer()), mime: file.type || 'image/jpeg' })
        }
      }
    } else if (type.startsWith('image/')) {
      images.push({ bytes: new Uint8Array(await req.arrayBuffer()), mime: type.split(';')[0] })
    } else {
      const body = await req.json().catch(() => ({}))
      text = String(body.text ?? '')
      url = String(body.url ?? '')
      if (body.image) images.push({ bytes: decodeBase64(String(body.image).replace(/^data:[^,]+,/, '')), mime: body.mime || 'image/jpeg' })
    }
  } catch (e) {
    return json({ error: `Eingabe nicht lesbar: ${e}` }, 400)
  }

  text = text.trim()
  url = url.trim() || findUrl(text) || ''
  if (!text && !url && images.length === 0) return json({ error: 'Nichts zum Speichern' }, 400)
  if (images.some((i) => i.bytes.byteLength > 15_000_000)) return json({ error: 'Bild zu groß (max. 15 MB)' }, 413)

  const rawText = text && text !== url ? text : null
  const rows: ItemRow[] = []
  if (images.length === 0) {
    rows.push({ id: crypto.randomUUID(), user_id: userId, kind: url ? 'link' : 'note', source_url: url || null, raw_text: rawText, image_path: null, thumb_path: null })
  }
  for (const img of images.slice(0, 10)) {
    const id = crypto.randomUUID()
    const path = `${userId}/images/${id}.${extFor(img.mime)}`
    const up = await db.storage.from('uploads').upload(path, img.bytes, { contentType: img.mime })
    if (up.error) return json({ error: `Upload fehlgeschlagen: ${up.error.message}` }, 500)
    rows.push({ id, user_id: userId, kind: 'image', source_url: url || null, raw_text: rawText, image_path: path, thumb_path: null })
  }
  const { error } = await db.from('items').insert(rows.map(({ thumb_path: _t, ...r }) => r))
  if (error) return json({ error: error.message }, 500)

  background((async () => { for (const r of rows) await processItem(db, r) })())
  return json({ ok: true, count: rows.length, message: 'Im Think Tank gespeichert ✓' })
})
