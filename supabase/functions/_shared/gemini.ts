// Spricht mit Google Gemini und bekommt eine strukturierte Aufbereitung (JSON) zurück.

export const CATEGORIES = [
  'Rezept', 'Ort', 'Reise', 'Produkt', 'Artikel', 'Video', 'Idee', 'Studium', 'Arbeit',
  'Inspiration', 'Zitat', 'Event', 'Gesundheit', 'Finanzen', 'Tech', 'Sonstiges',
] as const

export interface Analysis {
  title: string
  summary: string
  key_points: string[]
  tags: string[]
  category: string
  collection: string
  collection_emoji: string
  extracted_text?: string
  place?: { name?: string; address?: string; city?: string; country?: string } | null
}

export type Part = { text: string } | { inline_data: { mime_type: string; data: string } }

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING', description: 'Kurzer, aussagekräftiger Titel auf Deutsch (max. 80 Zeichen).' },
    summary: { type: 'STRING', description: '2–4 Sätze auf Deutsch: Worum geht es und warum ist es interessant?' },
    key_points: { type: 'ARRAY', items: { type: 'STRING' }, description: '2–6 Kernpunkte auf Deutsch. Bei Rezepten: Zutaten/Schritte, bei Orten: was es dort gibt.' },
    tags: { type: 'ARRAY', items: { type: 'STRING' }, description: '3–6 Schlagworte, kleingeschrieben, Deutsch.' },
    category: { type: 'STRING', enum: [...CATEGORIES] },
    collection: { type: 'STRING', description: 'Name der Sammlung. Bevorzugt eine bestehende, sonst ein neuer kurzer Name (1–3 Wörter).' },
    collection_emoji: { type: 'STRING', description: 'Ein passendes Emoji für die Sammlung.' },
    extracted_text: { type: 'STRING', description: 'Bei Bildern/Screenshots: der erkennbare Text (wörtlich, gekürzt auf das Wesentliche). Sonst leer.' },
    place: {
      type: 'OBJECT',
      nullable: true,
      description: 'Nur wenn es um einen konkreten, realen Ort geht (Restaurant, Café, Sehenswürdigkeit, Hotel, Laden). Sonst null.',
      properties: {
        name: { type: 'STRING' },
        address: { type: 'STRING' },
        city: { type: 'STRING' },
        country: { type: 'STRING' },
      },
    },
  },
  required: ['title', 'summary', 'key_points', 'tags', 'category', 'collection', 'collection_emoji'],
  propertyOrdering: ['title', 'summary', 'key_points', 'tags', 'category', 'collection', 'collection_emoji', 'extracted_text', 'place'],
}

const SYSTEM = `Du bist ein persönlicher Think-Tank-Assistent. Der Nutzer speichert schnell Dinge, die ihn interessieren:
Instagram-Posts, Webseiten, Screenshots und eigene Notizen. Deine Aufgabe: den Inhalt verstehen und so aufbereiten,
dass der Nutzer ihn später schnell wiederfindet und sofort versteht, worum es ging.

Regeln:
- Antworte immer auf Deutsch, klar und knapp.
- Erfinde nichts. Wenn nur wenig Information vorhanden ist (z. B. nur ein Link), sag das ehrlich in der Zusammenfassung.
- Sortiere in eine Sammlung. Nutze eine der bestehenden Sammlungen, wenn sie passt. Lege nur dann eine neue an,
  wenn keine passt. Sammlungen sind breit genug für viele Einträge (z. B. "Rezepte", "Wien", "Reiseideen", "Studium GDM",
  "Fitness", "Geschenkideen"), aber nicht so allgemein wie "Sonstiges".
- Orte nur angeben, wenn ein konkreter realer Ort erkennbar ist.`

export class GeminiError extends Error {
  constructor(message: string, public retryable = false) {
    super(message)
  }
}

export async function analyze(opts: {
  apiKey: string
  model: string
  parts: Part[]
}): Promise<Analysis> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(opts.model)}:generateContent`
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: 'user', parts: opts.parts }],
    generationConfig: {
      temperature: 0.3,
      responseMimeType: 'application/json',
      responseSchema: SCHEMA,
    },
  }

  let lastErr: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': opts.apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60000),
    })
    if (res.ok) {
      const data = await res.json()
      const text: string | undefined = data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? '')
        .join('')
      if (!text) throw new GeminiError('Gemini hat keine Antwort geliefert (evtl. Inhalt blockiert).')
      return normalize(JSON.parse(text))
    }
    const errText = await res.text()
    if (res.status === 429 || res.status >= 500) {
      lastErr = new GeminiError(
        res.status === 429 ? 'Gemini-Kontingent gerade ausgeschöpft – bitte später „Neu aufbereiten“.' : `Gemini nicht erreichbar (${res.status}).`,
        true,
      )
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)))
      continue
    }
    throw new GeminiError(`Gemini-Fehler ${res.status}: ${errText.slice(0, 300)}`)
  }
  throw lastErr
}

function normalize(a: Partial<Analysis>): Analysis {
  const clean = (s: unknown) => (typeof s === 'string' ? s.trim() : '')
  const list = (v: unknown) => (Array.isArray(v) ? v.map(clean).filter(Boolean) : [])
  const category = (CATEGORIES as readonly string[]).includes(clean(a.category)) ? clean(a.category) : 'Sonstiges'
  return {
    title: clean(a.title).slice(0, 140) || 'Ohne Titel',
    summary: clean(a.summary),
    key_points: list(a.key_points).slice(0, 8),
    tags: [...new Set(list(a.tags).map((t) => t.toLowerCase().replace(/^#/, '')))].slice(0, 8),
    category,
    collection: clean(a.collection).slice(0, 40) || category,
    collection_emoji: clean(a.collection_emoji).slice(0, 8) || '📁',
    extracted_text: clean(a.extracted_text) || undefined,
    place: a.place && (clean(a.place.name) || clean(a.place.address)) ? a.place : null,
  }
}
