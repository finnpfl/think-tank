// Kernstück: einen Eintrag mit KI aufbereiten.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { encodeBase64 } from 'jsr:@std/encoding@1/base64'
import { fetchImage, fetchPage, findUrl, isInstagram, type PageInfo } from './extract.ts'
import { analyze, cleanCollectionName, type Part } from './gemini.ts'

export interface ItemRow {
  id: string
  user_id: string
  kind: string
  source_url: string | null
  raw_text: string | null
  image_path: string | null
  thumb_path: string | null
}

export function config() {
  const apiKey = Deno.env.get('GEMINI_API_KEY')
  if (!apiKey) throw new Error('GEMINI_API_KEY fehlt (supabase secrets set GEMINI_API_KEY=...)')
  return { apiKey, model: Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash-lite' }
}

const extFor = (mime: string) => ({ 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic' })[mime] ?? 'jpg'

export async function processItem(db: SupabaseClient, item: ItemRow): Promise<void> {
  try {
    await db.from('items').update({ status: 'processing', error: null }).eq('id', item.id)
    const { apiKey, model } = config()

    const parts: Part[] = []
    const update: Record<string, unknown> = {}
    let url = item.source_url ?? findUrl(item.raw_text)

    // 1) Eigene Notiz / geteilter Text
    const ownText = item.raw_text?.trim()
    if (ownText && ownText !== url) parts.push({ text: `Eigene Notiz bzw. geteilter Text:\n${ownText.slice(0, 20000)}` })

    // 2) Webseite / Instagram-Post
    if (url) {
      update.source_url = url
      update.kind = isInstagram(url) ? 'instagram' : item.image_path ? 'image' : 'link'
      let page: PageInfo | null = null
      try {
        page = await fetchPage(url)
        // Instagram & Co. zeigen ohne Anmeldung oft nichts – ehrlich an die KI weitergeben.
        if (isInstagram(url) && !page.description && page.text.length < 200 && !item.image_path && !ownText) {
          parts.push({ text: 'Hinweis: Instagram hat ohne Anmeldung keinen Inhalt geliefert. Gib das in der Zusammenfassung an und empfiehl, zusätzlich einen Screenshot zu speichern.' })
        }
      } catch (e) {
        parts.push({ text: `Link: ${url}\n(Die Seite konnte nicht geladen werden: ${String(e).slice(0, 120)})` })
      }
      if (page) {
        update.site_name = page.siteName ?? null
        parts.push({
          text: [
            `Link: ${page.finalUrl}`,
            page.siteName && `Webseite: ${page.siteName}`,
            page.title && `Seitentitel: ${page.title}`,
            page.description && `Beschreibung / Bildunterschrift: ${page.description}`,
            page.text && `Seiteninhalt (Auszug):\n${page.text.slice(0, 12000)}`,
          ].filter(Boolean).join('\n'),
        })
        // Vorschaubild sichern (Instagram-Bildlinks laufen sonst ab)
        if (page.image && !item.thumb_path) {
          const img = await fetchImage(page.image)
          if (img) {
            const path = `${item.user_id}/thumbs/${item.id}.${extFor(img.mime)}`
            const up = await db.storage.from('uploads').upload(path, img.bytes, { contentType: img.mime, upsert: true })
            if (!up.error) update.thumb_path = path
            // Bei Instagram & Co. steckt viel Inhalt im Bild – der KI mitgeben.
            if (img.bytes.byteLength < 4_000_000 && (isInstagram(url) || page.text.length < 400)) {
              parts.push({ text: 'Vorschaubild des Beitrags:' })
              parts.push({ inline_data: { mime_type: img.mime, data: encodeBase64(img.bytes) } })
            }
          }
        }
      }
    }

    // 3) Screenshot / Bild
    if (item.image_path) {
      if (!url) update.kind = 'image'
      const { data, error } = await db.storage.from('uploads').download(item.image_path)
      if (error) throw new Error(`Bild nicht gefunden: ${error.message}`)
      const bytes = new Uint8Array(await data.arrayBuffer())
      parts.push({ text: 'Screenshot / Bild (lies den Text darin und beschreibe, worum es geht):' })
      parts.push({ inline_data: { mime_type: data.type || 'image/jpeg', data: encodeBase64(bytes) } })
    }

    if (parts.length === 0) throw new Error('Eintrag ist leer.')

    // 4) Bestehende Sammlungen mitgeben, damit die KI einsortieren kann
    const { data: cols } = await db.from('collections').select('id,name,emoji').eq('user_id', item.user_id)
    // Nur die Namen ohne Emoji, sonst übernimmt die KI das Emoji in den Namen.
    const colList = (cols ?? []).map((c) => cleanCollectionName(c.name) || c.name).join(', ')
    parts.push({ text: `Bestehende Sammlungen: ${colList || '(noch keine)'}` })

    const a = await analyze({ apiKey, model, parts })

    // 5) Sammlung finden oder anlegen
    const wanted = a.collection.toLowerCase()
    let collection = (cols ?? []).find((c) => c.name.toLowerCase() === wanted)
      ?? (cols ?? []).find((c) => cleanCollectionName(c.name).toLowerCase() === wanted)
    if (!collection) {
      const ins = await db
        .from('collections')
        .insert({ user_id: item.user_id, name: a.collection, emoji: a.collection_emoji })
        .select('id,name,emoji')
        .single()
      if (ins.data) collection = ins.data
      else {
        // Gleichzeitig angelegt? Dann nochmal suchen.
        const again = await db.from('collections').select('id,name,emoji').eq('user_id', item.user_id).ilike('name', a.collection).maybeSingle()
        collection = again.data ?? undefined
      }
    }

    // 6) Ort auf der Karte
    if (a.place) {
      update.place_name = a.place.name ?? null
      update.address = [a.place.address, a.place.city, a.place.country].filter(Boolean).join(', ') || null
      const { name, address, city, country } = a.place
      // Falls die KI alles ins Adressfeld schreibt: auch Name + letzte Adressteile (Stadt, Land) versuchen.
      const tail = (address ?? '').split(',').map((x) => x.trim()).filter(Boolean).slice(1).slice(-2)
      const geo = await geocode(city?.trim()
        ? [[name, city, country], [name, address, city, country], [address, city, country]]
        : [[name, ...tail], [name, address, country]])
      if (geo) Object.assign(update, geo)
    }

    await db.from('items').update({
      ...update,
      title: a.title,
      summary: a.summary,
      key_points: a.key_points,
      tags: a.tags,
      category: a.category,
      extracted_text: a.extracted_text ?? null,
      collection_id: collection?.id ?? null,
      status: 'done',
      error: null,
      processed_at: new Date().toISOString(),
    }).eq('id', item.id)
  } catch (e) {
    console.error('processItem', item.id, e)
    await db.from('items').update({ status: 'error', error: String((e as Error)?.message ?? e).slice(0, 500) }).eq('id', item.id)
  }
}

// Kostenlose Ortssuche mit OpenStreetMap-Daten: zuerst Nominatim, als Reserve Photon.
// Nominatim erlaubt höchstens eine Anfrage pro Sekunde, deshalb die Pause dazwischen.
async function geocode(variants: (string | undefined)[][]): Promise<{ lat: number; lng: number } | null> {
  // Nur Suchen mit mindestens zwei Angaben, sonst landet z. B. "Café Central" in der falschen Stadt.
  const queries = [...new Set(variants.map((v) => v.filter((x) => x?.trim())).filter((v) => v.length >= 2).map((v) => v.join(', ')))]
  for (const [i, q] of queries.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1100))
    const res = await searchPlace(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`)
    if (res === null) break // Dienst nicht erreichbar oder lehnt ab: nicht weiter anfragen
    const hit = (res as { lat: string; lon: string }[])[0]
    if (hit) return { lat: Number(hit.lat), lng: Number(hit.lon) }
  }
  if (queries[0]) {
    const res = await searchPlace(`https://photon.komoot.io/api/?limit=1&lang=de&q=${encodeURIComponent(queries[0])}`)
    const c = (res as { features?: { geometry: { coordinates: [number, number] } }[] } | null)?.features?.[0]?.geometry.coordinates
    if (c) return { lat: c[1], lng: c[0] }
  }
  return null
}

async function searchPlace(url: string): Promise<unknown | null> {
  const host = new URL(url).hostname
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': 'think-tank-personal-app/1.0', 'accept-language': 'de' },
      signal: AbortSignal.timeout(6000),
    })
    if (res.ok) return await res.json()
    await res.body?.cancel()
    console.warn(`Ortssuche ${host}: HTTP ${res.status}`)
  } catch (e) {
    console.warn(`Ortssuche ${host}: ${(e as Error)?.name}`)
  }
  return null
}
