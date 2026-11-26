// Demo-Modus: läuft komplett im Browser, ohne Server und ohne KI.
// Dient zum Ausprobieren der Oberfläche. Die "KI" wird hier nur simuliert.
import type { Api, Collection, Item } from './types'
import { findUrl, isInstagram } from './image'

const KEY = 'think-tank-demo-v1'
const now = Date.now()
const ago = (h: number) => new Date(now - h * 3600_000).toISOString()

function base(p: Partial<Item>): Item {
  return {
    id: crypto.randomUUID(), kind: 'note', source_url: null, raw_text: null, image_path: null, thumb_path: null,
    site_name: null, status: 'done', error: null, title: null, summary: null, key_points: [], tags: [], category: null,
    extracted_text: null, collection_id: null, place_name: null, address: null, lat: null, lng: null,
    favorite: false, archived: false, created_at: ago(1), updated_at: ago(1), ...p,
  }
}

function seed(): { items: Item[]; collections: Collection[] } {
  const c = (name: string, emoji: string): Collection => ({ id: crypto.randomUUID(), name, emoji, description: null, created_at: ago(200) })
  const wien = c('Wien', '🇦🇹'), rezepte = c('Rezepte', '🍝'), studium = c('Studium GDM', '🎓'), ideen = c('Ideen', '💡')
  const items: Item[] = [
    base({
      kind: 'instagram', source_url: 'https://www.instagram.com/p/beispiel1/', site_name: 'Instagram', created_at: ago(2),
      title: 'Café Sperl – klassisches Wiener Kaffeehaus', category: 'Ort', collection_id: wien.id,
      summary: 'Ein Post über das Café Sperl, eines der ältesten Kaffeehäuser Wiens. Empfohlen werden Sperl-Torte und Melange, am besten vormittags unter der Woche.',
      key_points: ['Seit 1880 in Betrieb', 'Sperl-Torte probieren', 'Sonntags geschlossen im Sommer'],
      tags: ['kaffeehaus', 'wien', 'frühstück'], place_name: 'Café Sperl', address: 'Gumpendorfer Str. 11, 1060 Wien', lat: 48.2003, lng: 16.3602, favorite: true,
    }),
    base({
      kind: 'link', source_url: 'https://www.chefkoch.de/rezepte/1108101216891426/', site_name: 'Chefkoch', created_at: ago(20),
      title: 'Apfelkuchen mit Streuseln vom Blech', category: 'Rezept', collection_id: rezepte.id,
      summary: 'Schnelles Blechkuchen-Rezept mit Äpfeln und Butterstreuseln, sehr gut bewertet (4,7 Sterne).',
      key_points: ['Rührteig als Boden', '1,5 kg säuerliche Äpfel', 'Streusel aus Mehl, Zucker, Butter', '45 Min. bei 180 °C'],
      tags: ['backen', 'kuchen', 'äpfel'],
    }),
    base({
      kind: 'image', created_at: ago(30), title: 'Folie: Koordinatentransformation (Helmert)', category: 'Studium', collection_id: studium.id,
      summary: 'Screenshot einer Vorlesungsfolie zur 7-Parameter-Helmert-Transformation mit Formel und Parametern.',
      key_points: ['3 Translationen, 3 Rotationen, 1 Maßstab', 'Kleine Drehwinkel – linearisierte Form'],
      tags: ['geodäsie', 'transformation', 'gdi'], extracted_text: 'X\' = T + (1+m)·R·X',
    }),
    base({
      kind: 'note', raw_text: 'App-Idee: Think Tank, der Insta-Posts automatisch nach Orten sortiert und auf einer Karte zeigt.', created_at: ago(50),
      title: 'Idee: Orte aus Insta-Posts auf Karte', category: 'Idee', collection_id: ideen.id,
      summary: 'Eigene Notiz zu einer App-Idee: gespeicherte Beiträge automatisch nach Orten sortieren und auf einer Karte darstellen.',
      key_points: ['Automatische Ortserkennung', 'Kartenansicht'], tags: ['app', 'idee', 'karte'],
    }),
    base({
      kind: 'instagram', source_url: 'https://www.instagram.com/p/beispiel2/', site_name: 'Instagram', created_at: ago(70),
      title: 'Naschmarkt – Streetfood-Tipps', category: 'Ort', collection_id: wien.id,
      summary: 'Reel mit fünf Streetfood-Ständen am Naschmarkt, u. a. Falafel und frische Austern.',
      key_points: ['Samstags Flohmarkt', 'Neni am Naschmarkt'], tags: ['streetfood', 'wien', 'markt'],
      place_name: 'Naschmarkt', address: 'Naschmarkt, 1060 Wien', lat: 48.1985, lng: 16.3634,
    }),
  ]
  return { items, collections: [wien, rezepte, studium, ideen] }
}

export function createDemoApi(): Api {
  let state: { items: Item[]; collections: Collection[] }
  try {
    state = JSON.parse(localStorage.getItem(KEY) ?? '') as typeof state
    if (!state?.items) throw 0
  } catch {
    state = seed()
  }
  const listeners = new Set<() => void>()
  const blobs = new Map<string, string>()
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* voll */ }
    listeners.forEach((l) => l())
  }

  function fakeProcess(id: string) {
    const it = state.items.find((i) => i.id === id)
    if (!it) return
    it.status = 'processing'
    save()
    setTimeout(() => {
      const item = state.items.find((i) => i.id === id)
      if (!item) return
      const text = item.raw_text ?? ''
      let host = ''
      try { host = item.source_url ? new URL(item.source_url).hostname.replace(/^www\./, '') : '' } catch { /* */ }
      item.title = text ? text.split(/[.!?\n]/)[0].slice(0, 70) : item.image_path ? 'Screenshot' : `Link von ${host}`
      item.summary = '(Demo) Hier stünde die KI-Zusammenfassung. Im echten Betrieb liest Gemini den Inhalt und fasst ihn zusammen.'
      item.key_points = ['Kernpunkt 1 (Demo)', 'Kernpunkt 2 (Demo)']
      item.tags = ['demo']
      item.category = item.kind === 'image' ? 'Inspiration' : item.kind === 'note' ? 'Idee' : 'Artikel'
      item.site_name = host || null
      let col = state.collections.find((c) => c.name === 'Eingang')
      if (!col) {
        col = { id: crypto.randomUUID(), name: 'Eingang', emoji: '📥', description: null, created_at: new Date().toISOString() }
        state.collections.push(col)
      }
      item.collection_id = col.id
      item.status = 'done'
      save()
    }, 1800)
  }

  return {
    demo: true,
    async hasSession() { return true },
    onAuthChange() { return () => {} },
    async signIn() {},
    async signOut() {},
    async loadAll() {
      return { items: [...state.items].sort((a, b) => b.created_at.localeCompare(a.created_at)), collections: [...state.collections] }
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    async capture({ text, files }) {
      const t = text.trim()
      const url = findUrl(t)
      const raw = t && t !== url ? t : null
      const created: Item[] = []
      if (!files.length && t) created.push(base({ kind: url ? (isInstagram(url) ? 'instagram' : 'link') : 'note', source_url: url, raw_text: raw, status: 'pending', created_at: new Date().toISOString() }))
      for (const f of files) {
        const path = `demo/${crypto.randomUUID()}`
        blobs.set(path, URL.createObjectURL(f))
        created.push(base({ kind: 'image', image_path: path, source_url: url, raw_text: raw, status: 'pending', created_at: new Date().toISOString() }))
      }
      state.items.unshift(...created)
      save()
      created.forEach((i) => fakeProcess(i.id))
    },
    async updateItem(id, patch) {
      const it = state.items.find((i) => i.id === id)
      if (it) Object.assign(it, patch, { updated_at: new Date().toISOString() })
      save()
    },
    async deleteItem(item) { state.items = state.items.filter((i) => i.id !== item.id); save() },
    async reprocess(ids) { ids.forEach(fakeProcess) },
    async imageUrl(path) { return blobs.get(path) ?? null },
    async createCollection(name, emoji) {
      if (state.collections.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new Error('Diese Sammlung gibt es schon.')
      state.collections.push({ id: crypto.randomUUID(), name, emoji, description: null, created_at: new Date().toISOString() })
      save()
    },
    async updateCollection(id, patch) { const c = state.collections.find((x) => x.id === id); if (c) Object.assign(c, patch); save() },
    async deleteCollection(id) {
      state.collections = state.collections.filter((c) => c.id !== id)
      state.items.forEach((i) => { if (i.collection_id === id) i.collection_id = null })
      save()
    },
  }
}
