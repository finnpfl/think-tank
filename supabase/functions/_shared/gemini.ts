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
    collection: { type: 'STRING', description: 'Name der Sammlung. Bevorzugt eine bestehende, sonst ein neuer kurzer Name (1–3 Wörter). Ohne Emoji.' },
    collection_emoji: { type: 'STRING', description: 'Ein passendes Emoji für die Sammlung.' },
    extracted_text: { type: 'STRING', description: 'Bei Bildern/Screenshots: der erkennbare Text (wörtlich, gekürzt auf das Wesentliche). Sonst leer.' },
    place: {
      type: 'OBJECT',
      nullable: true,
      description: 'Nur wenn es um einen konkreten, realen Ort geht (Restaurant, Café, Sehenswürdigkeit, Hotel, Laden). Sonst null.',
      properties: {
        name: { type: 'STRING', description: 'Name des Ortes, z. B. "Café Central".' },
        address: { type: 'STRING', description: 'Nur Straße und Hausnummer, ohne Stadt und Land. Leer, wenn unbekannt.' },
        city: { type: 'STRING', description: 'Nur die Stadt, z. B. "Wien". Leer, wenn unbekannt.' },
        country: { type: 'STRING', description: 'Nur das Land, z. B. "Österreich". Leer, wenn unbekannt.' },
      },
      required: ['name', 'address', 'city', 'country'],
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

// Versuche nacheinander: schnelles Modell, Ersatzmodell, noch einmal das schnelle.
// Zusammen höchstens ca. 100 Sekunden, damit die Server-Funktion nicht vorher beendet wird.
const FALLBACK_MODEL = 'gemini-flash-latest'
const TIMEOUTS_MS = [35_000, 35_000, 30_000]

export async function analyze(opts: {
  apiKey: string
  model: string
  parts: Part[]
}): Promise<Analysis> {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: 'user', parts: opts.parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: SCHEMA,
      // Zusammenfassen und Einsortieren braucht kein langes Nachdenken.
      thinkingConfig: { thinkingLevel: 'low' },
    },
  })

  let lastErr: GeminiError | undefined
  for (const [attempt, timeout] of TIMEOUTS_MS.entries()) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 1500))
    const model = attempt === 1 ? FALLBACK_MODEL : opts.model
    const started = Date.now()
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': opts.apiKey },
          body,
          signal: AbortSignal.timeout(timeout),
        },
      )
      if (res.ok) {
        const data = await res.json()
        const text: string | undefined = data?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p.text ?? '')
          .join('')
        if (!text) throw new GeminiError('Gemini hat keine Antwort geliefert (evtl. Inhalt blockiert).')
        console.log(`Gemini ${model}: ok nach ${Date.now() - started} ms`)
        return normalize(JSON.parse(text))
      }
      const errText = await res.text()
      if (res.status === 429) {
        lastErr = new GeminiError('Gemini-Kontingent gerade ausgeschöpft – bitte später „Neu aufbereiten“.', true)
      } else if (res.status === 404 || res.status >= 500) {
        lastErr = new GeminiError(`Gemini (${model}) gerade nicht verfügbar (${res.status}) – bitte später „Neu aufbereiten“.`, true)
      } else {
        throw new GeminiError(`Gemini-Fehler ${res.status}: ${errText.slice(0, 300)}`)
      }
    } catch (e) {
      if (e instanceof GeminiError) throw e
      const name = (e as Error)?.name
      lastErr = new GeminiError(
        name === 'TimeoutError' || name === 'AbortError'
          ? 'Gemini hat nicht rechtzeitig geantwortet – bitte später „Neu aufbereiten“.'
          : `Antwort von Gemini nicht nutzbar: ${String((e as Error)?.message ?? e).slice(0, 150)}`,
        true,
      )
    }
    console.warn(`Gemini ${model}: Versuch ${attempt + 1} fehlgeschlagen nach ${Date.now() - started} ms: ${lastErr.message}`)
  }
  throw lastErr!
}

// Entfernt Emojis und Flaggen am Anfang und Ende ("🇦🇹 Wien" wird zu "Wien").
export function cleanCollectionName(name: string): string {
  const deco = '[\\p{Extended_Pictographic}\\p{Regional_Indicator}\\p{Emoji_Modifier}\\u200d\\ufe0f\\u20e3\\s]+'
  return name.replace(new RegExp(`^${deco}|${deco}$`, 'gu'), '').replace(/\s+/g, ' ')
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
    collection: cleanCollectionName(clean(a.collection)).slice(0, 40) || category,
    collection_emoji: clean(a.collection_emoji).slice(0, 8) || '📁',
    extracted_text: clean(a.extracted_text) || undefined,
    place: a.place && (clean(a.place.name) || clean(a.place.address)) ? a.place : null,
  }
}
