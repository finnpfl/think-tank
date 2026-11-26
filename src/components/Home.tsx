import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Api, Collection, Item } from '../lib/types'
import { CATEGORY_EMOJI } from '../lib/types'
import ItemCard from './ItemCard'
import ItemDetail from './ItemDetail'
import CaptureSheet from './CaptureSheet'
import CollectionsView from './CollectionsView'
import MapView from './MapView'

type View = 'all' | 'favorites' | 'collections' | 'map' | 'archive'

export default function Home({ api }: { api: Api }) {
  const [items, setItems] = useState<Item[]>([])
  const [collections, setCollections] = useState<Collection[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [view, setView] = useState<View>('all')
  const [collectionId, setCollectionId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [capture, setCapture] = useState<{ text: string; files: File[] } | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  const reload = useCallback(async () => {
    try {
      const d = await api.loadAll()
      setItems(d.items)
      setCollections(d.collections)
      setLoadError(null)
    } catch (e) {
      setLoadError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [api])

  useEffect(() => {
    reload()
    return api.subscribe(() => {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(reload, 250)
    })
  }, [api, reload])

  const toast = useCallback((m: string) => {
    setToastMsg(m)
    window.setTimeout(() => setToastMsg((cur) => (cur === m ? null : cur)), 2800)
  }, [])

  // Überall einfügen (⌘V) oder Dateien hineinziehen → Erfassen-Fenster
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement
      if (capture || t.closest('input, textarea, select, [contenteditable]')) return
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'))
      const text = e.clipboardData?.getData('text/plain') ?? ''
      if (files.length || text.trim()) { e.preventDefault(); setCapture({ text, files }) }
    }
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select')) return
      if (e.key === 'n' && !e.metaKey && !e.ctrlKey && !capture && !openId) { e.preventDefault(); setCapture({ text: '', files: [] }) }
      if (e.key === '/' && !capture) { e.preventDefault(); document.getElementById('search')?.focus() }
    }
    let depth = 0
    const onEnter = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { depth++; setDragging(true) } }
    const onLeave = () => { depth = Math.max(0, depth - 1); if (!depth) setDragging(false) }
    const onOver = (e: DragEvent) => e.preventDefault()
    const onDrop = (e: DragEvent) => {
      depth = 0; setDragging(false)
      if (capture) return
      e.preventDefault()
      const files = Array.from(e.dataTransfer?.files ?? []).filter((f) => f.type.startsWith('image/'))
      const text = e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain') || ''
      if (files.length || text) setCapture({ text, files })
    }
    window.addEventListener('paste', onPaste)
    window.addEventListener('keydown', onKey)
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [capture, openId])

  const colById = useMemo(() => new Map(collections.map((c) => [c.id, c])), [collections])
  const activeCollection = collectionId ? colById.get(collectionId) : undefined

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, '')
    return items.filter((i) => {
      if (view === 'archive' ? !i.archived : i.archived) return false
      if (view === 'favorites' && !i.favorite) return false
      if (collectionId && i.collection_id !== collectionId) return false
      if (category && i.category !== category) return false
      if (!q) return true
      const hay = [i.title, i.summary, i.raw_text, i.extracted_text, i.place_name, i.address, i.site_name, i.source_url, i.category,
        i.collection_id ? colById.get(i.collection_id)?.name : '', ...i.tags, ...i.key_points].join(' ').toLowerCase()
      return q.split(/\s+/).every((w) => hay.includes(w))
    })
  }, [items, view, collectionId, category, query, colById])

  const categories = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of items) if (!i.archived && i.category) m.set(i.category, (m.get(i.category) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [items])

  const openItem = openId ? items.find((i) => i.id === openId) : undefined
  const processingCount = items.filter((i) => i.status === 'pending' || i.status === 'processing').length

  function go(v: View) {
    setView(v)
    setCollectionId(null)
    setCategory(null)
    window.scrollTo({ top: 0 })
  }

  async function renameCollection(c: Collection) {
    const name = prompt('Neuer Name der Sammlung:', c.name)
    if (!name?.trim()) return
    const emoji = prompt('Emoji:', c.emoji ?? '📁') ?? c.emoji
    await api.updateCollection(c.id, { name: name.trim(), emoji }).then(() => toast('Umbenannt')).catch((e) => toast(e.message))
  }
  async function deleteCollection(c: Collection) {
    if (!confirm(`Sammlung „${c.name}“ löschen? Die Einträge bleiben erhalten.`)) return
    await api.deleteCollection(c.id).then(() => { setCollectionId(null); toast('Sammlung gelöscht') }).catch((e) => toast(e.message))
  }

  const showGrid = (view !== 'collections' || collectionId) && view !== 'map'
  const heading = activeCollection
    ? `${activeCollection.emoji ?? ''} ${activeCollection.name}`
    : { all: 'Alles', favorites: 'Favoriten', collections: 'Sammlungen', map: 'Karte', archive: 'Archiv' }[view]

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand"><img src="./icon.svg" alt="" /> Think Tank</div>
        <button className="btn primary wide" onClick={() => setCapture({ text: '', files: [] })}>＋ Hinzufügen</button>
        <nav>
          <NavBtn active={view === 'all' && !collectionId} onClick={() => go('all')}>🗂️ Alles</NavBtn>
          <NavBtn active={view === 'favorites'} onClick={() => go('favorites')}>★ Favoriten</NavBtn>
          <NavBtn active={view === 'map'} onClick={() => go('map')}>🗺️ Karte</NavBtn>
          <NavBtn active={view === 'collections' && !collectionId} onClick={() => go('collections')}>📚 Sammlungen</NavBtn>
          <NavBtn active={view === 'archive'} onClick={() => go('archive')}>🗄️ Archiv</NavBtn>
        </nav>
        <div className="side-section">Sammlungen</div>
        <nav className="side-collections">
          {collections.map((c) => (
            <NavBtn key={c.id} active={collectionId === c.id} onClick={() => { setView('collections'); setCollectionId(c.id); setCategory(null) }}>
              {c.emoji} {c.name} <span className="count">{items.filter((i) => i.collection_id === c.id && !i.archived).length}</span>
            </NavBtn>
          ))}
        </nav>
        <div className="side-foot">
          {api.demo ? <span className="chip small">Demo-Modus</span> : <button className="link-btn" onClick={() => api.signOut()}>Abmelden</button>}
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="topbar-row">
            {collectionId && <button className="icon-btn" onClick={() => setCollectionId(null)} aria-label="Zurück">‹</button>}
            <h1>{heading}</h1>
            {activeCollection && (
              <div className="row gap">
                <button className="icon-btn" title="Umbenennen" onClick={() => renameCollection(activeCollection)}>✎</button>
                <button className="icon-btn" title="Löschen" onClick={() => deleteCollection(activeCollection)}>🗑</button>
              </div>
            )}
            {processingCount > 0 && <span className="chip small processing-chip"><span className="dot-pulse" /> {processingCount} in Arbeit</span>}
          </div>
          {showGrid && (
            <input
              id="search"
              className="search"
              type="search"
              placeholder="Suchen – Text, #Schlagwort, Ort …"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          {showGrid && categories.length > 1 && (
            <div className="chips-row">
              <button className={`chip ${!category ? 'active' : ''}`} onClick={() => setCategory(null)}>Alle</button>
              {categories.map(([c, n]) => (
                <button key={c} className={`chip ${category === c ? 'active' : ''}`} onClick={() => setCategory(category === c ? null : c)}>
                  {CATEGORY_EMOJI[c] ?? ''} {c} <span className="count">{n}</span>
                </button>
              ))}
            </div>
          )}
        </header>

        {loadError && <p className="error banner">Laden fehlgeschlagen: {loadError} <button className="btn small" onClick={reload}>Erneut</button></p>}
        {loading && <div className="splash small"><div className="spinner" /></div>}

        {!loading && view === 'map' && <MapView items={items.filter((i) => !i.archived)} collections={collections} onOpen={setOpenId} />}
        {!loading && view === 'collections' && !collectionId && (
          <CollectionsView api={api} collections={collections} items={items.filter((i) => !i.archived)} onOpen={setCollectionId} toast={toast} />
        )}
        {!loading && showGrid && (
          filtered.length ? (
            <div className="grid">
              {filtered.map((i) => (
                <ItemCard key={i.id} api={api} item={i} collection={i.collection_id ? colById.get(i.collection_id) : undefined} onOpen={() => setOpenId(i.id)} />
              ))}
            </div>
          ) : (
            <Empty query={query} view={view} onAdd={() => setCapture({ text: '', files: [] })} />
          )
        )}
      </main>

      <nav className="tabbar">
        <TabBtn active={view === 'all' && !collectionId} onClick={() => go('all')} icon="🗂️" label="Alles" />
        <TabBtn active={view === 'collections'} onClick={() => go('collections')} icon="📚" label="Sammlungen" />
        <button className="tab-add" onClick={() => setCapture({ text: '', files: [] })} aria-label="Hinzufügen">＋</button>
        <TabBtn active={view === 'map'} onClick={() => go('map')} icon="🗺️" label="Karte" />
        <TabBtn active={view === 'favorites'} onClick={() => go('favorites')} icon="★" label="Favoriten" />
      </nav>

      {capture && (
        <CaptureSheet api={api} initialText={capture.text} initialFiles={capture.files} onClose={() => setCapture(null)} onSaved={toast} />
      )}
      {openItem && (
        <ItemDetail api={api} item={openItem} collections={collections} onClose={() => setOpenId(null)} toast={toast}
          onTag={(t) => { go('all'); setQuery('#' + t) }} />
      )}
      {dragging && !capture && <div className="drop-overlay">Loslassen zum Speichern</div>}
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </div>
  )
}

function NavBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button className={`nav-btn ${active ? 'active' : ''}`} onClick={onClick}>{children}</button>
}

function TabBtn({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: string; label: string }) {
  return (
    <button className={`tab ${active ? 'active' : ''}`} onClick={onClick}>
      <span className="tab-icon">{icon}</span>
      <span>{label}</span>
    </button>
  )
}

function Empty({ query, view, onAdd }: { query: string; view: View; onAdd: () => void }) {
  if (query) return <div className="empty"><p>Nichts gefunden für „{query}“.</p></div>
  if (view === 'favorites') return <div className="empty"><p>Noch keine Favoriten. Tippe in einem Eintrag auf ☆.</p></div>
  if (view === 'archive') return <div className="empty"><p>Das Archiv ist leer.</p></div>
  return (
    <div className="empty">
      <div className="empty-emoji">💭</div>
      <p>Dein Think Tank ist noch leer.</p>
      <p className="muted">Füge einen Link, Screenshot oder Gedanken hinzu – oder ziehe Dateien einfach hier hinein.</p>
      <button className="btn primary" onClick={onAdd}>＋ Ersten Eintrag hinzufügen</button>
    </div>
  )
}
