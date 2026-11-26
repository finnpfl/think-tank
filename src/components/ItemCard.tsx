import type { Api, Collection, Item } from '../lib/types'
import { CATEGORY_EMOJI, KIND_LABEL } from '../lib/types'
import { useImageUrl } from './useImageUrl'

export function hostOf(url: string | null) {
  if (!url) return null
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return null }
}

export function relTime(iso: string) {
  const d = (Date.now() - new Date(iso).getTime()) / 1000
  if (d < 60) return 'gerade eben'
  if (d < 3600) return `vor ${Math.floor(d / 60)} Min.`
  if (d < 86400) return `vor ${Math.floor(d / 3600)} Std.`
  if (d < 86400 * 7) return `vor ${Math.floor(d / 86400)} T.`
  return new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: d > 86400 * 300 ? 'numeric' : undefined })
}

interface Props {
  api: Api
  item: Item
  collection?: Collection
  onOpen: () => void
}

export default function ItemCard({ api, item, collection, onOpen }: Props) {
  const img = useImageUrl(api, item.image_path ?? item.thumb_path)
  const busy = item.status === 'pending' || item.status === 'processing'
  const title = item.title ?? (busy ? (item.raw_text?.slice(0, 80) || hostOf(item.source_url) || 'Neuer Eintrag') : 'Ohne Titel')

  return (
    <article className={`card kind-${item.kind}`} onClick={onOpen} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
      {img && <div className="card-img"><img src={img} alt="" loading="lazy" /></div>}
      {!img && (item.image_path || item.thumb_path) && <div className="card-img placeholder" />}
      <div className="card-body">
        <div className="card-meta">
          <span className="chip small">{item.category ? `${CATEGORY_EMOJI[item.category] ?? ''} ${item.category}` : KIND_LABEL[item.kind]}</span>
          {item.favorite && <span title="Favorit">★</span>}
          <span className="muted">{relTime(item.created_at)}</span>
        </div>
        <h3>{title}</h3>
        {busy && <p className="processing"><span className="dot-pulse" /> KI bereitet auf …</p>}
        {item.status === 'error' && <p className="error small">⚠️ {item.error ?? 'Fehler bei der Aufbereitung'}</p>}
        {item.summary && <p className="card-summary">{item.summary}</p>}
        <div className="card-foot">
          {collection && <span className="muted">{collection.emoji} {collection.name}</span>}
          {item.place_name && <span className="muted">📍 {item.place_name}</span>}
          {!collection && item.source_url && <span className="muted">{item.site_name ?? hostOf(item.source_url)}</span>}
        </div>
      </div>
    </article>
  )
}
