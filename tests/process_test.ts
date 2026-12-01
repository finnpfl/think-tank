// Testet die Aufbereitung ohne echte Datenbank, ohne echtes Gemini und ohne Internet.
// Aufruf:  deno test --allow-env tests/
import { cleanCollectionName } from '../supabase/functions/_shared/gemini.ts'
import { isReliable, processItem } from '../supabase/functions/_shared/process.ts'

// deno-lint-ignore-file no-explicit-any
function check(ok: boolean, msg: string) {
  if (!ok) throw new Error(msg)
}

const ANSWER = {
  title: 'Café Sperl', summary: 'Kaffeehaus.', key_points: ['a'], tags: ['#Wien', 'kaffee'], category: 'Ort',
  collection: 'wien', collection_emoji: 'x', place: { name: 'Café Sperl', city: 'Wien', country: 'Österreich' },
}

const hit = (extra = {}) => new Response(JSON.stringify({
  results: [{ lat: 48.2, lon: 16.36, result_type: 'amenity', rank: { confidence: 1, match_type: 'full_match' }, ...extra }],
}))

async function run(gemini: Array<() => Response>, geo: () => Response = () => hit()) {
  Deno.env.set('GEMINI_API_KEY', 'test')
  Deno.env.set('GEOAPIFY_API_KEY', 'test')
  Deno.env.delete('GEMINI_MODEL')
  const searches: string[] = []
  const models: string[] = [], updates: any[] = [], uploads: string[] = [], inserts: any[] = []
  const realFetch = globalThis.fetch
  globalThis.fetch = ((input: any) => {
    const url = String(input)
    if (url.includes('generativelanguage')) {
      models.push(url.match(/models\/([^:]+)/)![1])
      return Promise.resolve().then(gemini[models.length - 1])
    }
    if (url.includes('api.geoapify.com')) {
      searches.push(new URL(url).searchParams.get('text')!)
      return Promise.resolve(geo())
    }
    if (/nominatim|photon/.test(url)) throw new Error('gesperrter Dienst angefragt')
    if (url.endsWith('.jpg')) return Promise.resolve(new Response(new Uint8Array(500), { headers: { 'content-type': 'image/jpeg' } }))
    return Promise.resolve(new Response(
      '<html><head><title>Sperl</title><meta property="og:image" content="https://example.com/a.jpg"></head><body><main>Kaffeehaus in Wien</main></body></html>',
      { headers: { 'content-type': 'text/html' } },
    ))
  }) as typeof fetch
  const from = (table: string) => {
    const b: any = {
      update: (v: any) => { updates.push(v); return b },
      insert: (v: any) => { inserts.push(v); return b },
      select: () => b, eq: () => b,
      then: (r: any) => r({ data: table === 'collections' ? [{ id: 'c1', name: 'Wien', emoji: 'x' }] : [], error: null }),
    }
    return b
  }
  const db: any = { from, storage: { from: () => ({ upload: (p: string) => { uploads.push(p); return Promise.resolve({ error: null }) } }) } }
  try {
    await processItem(db, { id: 'i1', user_id: 'u1', kind: 'link', source_url: 'https://example.com/sperl', raw_text: 'Test', image_path: null, thumb_path: null })
  } finally {
    globalThis.fetch = realFetch
  }
  return { final: updates.at(-1), models, uploads, inserts, searches }
}

const answer = (extra = {}) => () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ ...ANSWER, ...extra }) }] } }] }))
const ok = answer()
const timeout = (): Response => { throw new DOMException('Signal timed out.', 'TimeoutError') }

Deno.test('Eintrag wird komplett aufbereitet', async () => {
  const r = await run([ok])
  check(r.final.status === 'done', `Status: ${r.final.status} ${r.final.error}`)
  check(r.final.collection_id === 'c1' && r.inserts.length === 0, 'bestehende Sammlung nicht wiederverwendet')
  check(r.final.tags.join() === 'wien,kaffee', `Schlagworte: ${r.final.tags}`)
  check(r.final.lat === 48.2 && r.final.lng === 16.36, 'Ort fehlt')
  check(r.final.thumb_path === 'u1/thumbs/i1.jpg' && r.uploads.length === 1, 'Vorschaubild fehlt')
})

Deno.test('Antwortet das erste Modell nicht, übernimmt das Ersatzmodell', async () => {
  const r = await run([timeout, ok])
  check(r.final.status === 'done', `Status: ${r.final.status} ${r.final.error}`)
  check(r.models.join() === 'gemini-3.5-flash-lite,gemini-flash-latest', `Modelle: ${r.models}`)
})

Deno.test('Antwortet Gemini nie, steht eine verständliche Meldung im Eintrag', async () => {
  const r = await run([timeout, timeout, timeout])
  check(r.final.status === 'error', `Status: ${r.final.status}`)
  check(r.final.error.includes('nicht rechtzeitig'), r.final.error)
})

Deno.test('Lehnt Geoapify ab, wird der Eintrag ohne Ort fertig und es folgt keine zweite Anfrage', async () => {
  const r = await run([ok], () => new Response('', { status: 403 }))
  check(r.final.status === 'done' && r.final.lat === undefined, `Ort: ${r.final.lat}`)
  check(r.searches.length === 1, `Anfragen: ${r.searches.length}`)
})

Deno.test('Unsichere Treffer ergeben keinen Pin', async () => {
  const r = await run([ok], () => hit({ result_type: 'city', rank: { confidence: 1, match_type: 'match_by_city_or_disrict' } }))
  check(r.final.status === 'done' && r.final.lat === undefined, 'Pin trotz Stadttreffer')
  const base = { lat: 1, lon: 2, result_type: 'amenity' }
  check(isReliable({ ...base, rank: { confidence: 0.9, match_type: 'full_match' } }), 'guter Treffer verworfen')
  check(!isReliable({ ...base, rank: { confidence: 0.2, match_type: 'full_match' } }), 'unsicherer Treffer akzeptiert')
})

Deno.test('Sammlung mit Emoji im Namen erzeugt keine doppelte Sammlung', async () => {
  const r = await run([answer({ collection: '🇦🇹 Wien' })])
  check(r.final.collection_id === 'c1' && r.inserts.length === 0, 'doppelte Sammlung angelegt')
  const cases = { '🇦🇹 Wien': 'Wien', 'Rezepte 🍝': 'Rezepte', '👨‍👩‍👧 Familie': 'Familie', '❤️ Lieblinge': 'Lieblinge', '2027 Reisen': '2027 Reisen', 'Studium GDM': 'Studium GDM' }
  for (const [a, b] of Object.entries(cases)) check(cleanCollectionName(a) === b, `${a} -> ${cleanCollectionName(a)}`)
})

Deno.test('Steht alles im Adressfeld, wird trotzdem nach Name und Stadt gesucht', async () => {
  const r = await run([answer({ place: { name: 'Café Sperl', address: 'Gumpendorfer Straße / Lehargasse, Wien, Österreich', city: '', country: '' } })])
  check(r.searches[0] === 'Café Sperl, Wien, Österreich', `Suche: ${r.searches[0]}`)
  check(r.final.lat === 48.2, 'Ort fehlt')
})
