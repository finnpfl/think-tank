import { useEffect, useState } from 'react'
import type { Api, Collection, Item } from '../lib/types'
import { CATEGORY_EMOJI, KIND_LABEL } from '../lib/types'
import { useImageUrl } from './useImageUrl'
import { hostOf } from './ItemCard'

interface Props {
  api: Api
  item: Item
  collections: Collection[]
  onClose: () => void
  onTag: (tag: string) => void
  toast: (msg: string) => void
}

export default function ItemDetail({ api, item, collections, onClose, onTag, toast }: Props) {
  const image = useImageUrl(api, item.image_path)
  const thumb = useImageUrl(api, item.image_path ? null : item.thumb_path)
  const [note, setNote] = useState(item.raw_text ?? '')
  const [showText, setShowText] = useState(false)
  const busy = item.status === 'pending' || item.status === 'processing'

  useEffect(() => setNote(item.raw_text ?? ''), [item.id, item.raw_text])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const run = (p: Promise<unknown>, ok?: string) => p.then(() => ok && toast(ok)).catch((e) => toast(`Fehler: ${e.message}`))

  async function remove() {
    if (!confirm('Diesen Eintrag wirklich löschen?')) return
    await run(api.deleteItem(item), 'Gelöscht')
    onClose()
  }

  const mapsUrl = item.lat != null && item.lng != null
    ? `https://maps.apple.com/?ll=${item.lat},${item.lng}&q=${encodeURIComponent(item.place_name ?? 'Ort')}`
    : item.address ? `https://maps.apple.com/?q=${encodeURIComponent(item.address)}` : null

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet detail" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-head">
          <span className="chip">{item.category ? `${CATEGORY_EMOJI[item.category] ?? ''} ${item.category}` : KIND_LABEL[item.kind]}</span>
          <div className="row gap">
            <button className="icon-btn" title="Favorit" onClick={() => run(api.updateItem(item.id, { favorite: !item.favorite }))}>{item.favorite ? '★' : '☆'}</button>
            <button className="icon-btn" onClick={onClose} aria-label="Schließen">✕</button>
          </div>
        </div>

        {(image || thumb) && (
          <a className="detail-img" href={image ?? thumb ?? undefined} target="_blank" rel="noreferrer">
            <img src={image ?? thumb!} alt="" />
          </a>
        )}

        <h2 className="detail-title">{item.title ?? (busy ? 'KI bereitet auf …' : 'Ohne Titel')}</h2>
        {item.source_url && (
          <a className="source-link" href={item.source_url} target="_blank" rel="noreferrer">
            ↗ {item.site_name ?? hostOf(item.source_url)} öffnen
          </a>
        )}

        {busy && <p className="processing"><span className="dot-pulse" /> Die KI liest gerade den Inhalt …</p>}
        {item.status === 'error' && <p className="error">⚠️ {item.error}</p>}

        {item.summary && <p className="detail-summary">{item.summary}</p>}
        {item.key_points.length > 0 && (
          <ul className="key-points">{item.key_points.map((k, i) => <li key={i}>{k}</li>)}</ul>
        )}

        {(item.place_name || item.address) && (
          <div className="place">
            <div>📍 <strong>{item.place_name}</strong>{item.address && <div className="muted">{item.address}</div>}</div>
            {mapsUrl && <a className="btn small" href={mapsUrl} target="_blank" rel="noreferrer">In Karten öffnen</a>}
          </div>
        )}
        {item.lat != null && (
          <p className="muted small">
            Ortssuche: Powered by <a href="https://www.geoapify.com/" target="_blank">Geoapify</a>
            {' · © '}<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>
          </p>
        )}

        {item.tags.length > 0 && (
          <div className="tags">{item.tags.map((t) => <button key={t} className="tag" onClick={() => { onTag(t); onClose() }}>#{t}</button>)}</div>
        )}

        <label className="field">
          <span>Sammlung</span>
          <select value={item.collection_id ?? ''} onChange={(e) => run(api.updateItem(item.id, { collection_id: e.target.value || null }), 'Verschoben')}>
            <option value="">– keine –</option>
            {collections.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
          </select>
        </label>

        <label className="field">
          <span>Meine Notiz</span>
          <textarea
            rows={3}
            value={note}
            placeholder="Eigene Gedanken dazu …"
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => note !== (item.raw_text ?? '') && run(api.updateItem(item.id, { raw_text: note || null }), 'Notiz gespeichert')}
          />
        </label>

        {item.extracted_text && (
          <div className="extracted">
            <button className="link-btn" onClick={() => setShowText((s) => !s)}>{showText ? '▾' : '▸'} Erkannter Text</button>
            {showText && <pre>{item.extracted_text}</pre>}
          </div>
        )}

        <div className="detail-actions">
          <button className="btn" disabled={busy} onClick={() => run(api.reprocess([item.id]), 'Wird neu aufbereitet …')}>✨ Neu aufbereiten</button>
          <button className="btn" onClick={() => run(api.updateItem(item.id, { archived: !item.archived }), item.archived ? 'Wiederhergestellt' : 'Archiviert')}>
            {item.archived ? '↩︎ Aus Archiv holen' : '🗄️ Archivieren'}
          </button>
          <button className="btn danger" onClick={remove}>🗑️ Löschen</button>
        </div>
        <p className="muted small center">Gespeichert am {new Date(item.created_at).toLocaleString('de-DE')}</p>
      </div>
    </div>
  )
}
