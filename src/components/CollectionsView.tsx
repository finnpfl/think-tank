import { useState } from 'react'
import type { Api, Collection, Item } from '../lib/types'
import { useImageUrl } from './useImageUrl'

interface Props {
  api: Api
  collections: Collection[]
  items: Item[]
  onOpen: (id: string) => void
  toast: (m: string) => void
}

export default function CollectionsView({ api, collections, items, onOpen, toast }: Props) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState('📁')

  const counts = new Map<string, Item[]>()
  for (const it of items) if (it.collection_id) counts.set(it.collection_id, [...(counts.get(it.collection_id) ?? []), it])
  const sorted = [...collections].sort((a, b) => (counts.get(b.id)?.length ?? 0) - (counts.get(a.id)?.length ?? 0))

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    try {
      await api.createCollection(name.trim(), emoji.trim() || '📁')
      setName(''); setAdding(false); toast('Sammlung angelegt')
    } catch (err) { toast((err as Error).message) }
  }

  return (
    <div className="collections">
      {sorted.map((c) => <CollectionTile key={c.id} api={api} c={c} items={counts.get(c.id) ?? []} onOpen={() => onOpen(c.id)} />)}
      {adding ? (
        <form className="col-tile add-form" onSubmit={add}>
          <div className="row gap">
            <input className="emoji-input" value={emoji} onChange={(e) => setEmoji(e.target.value)} maxLength={4} aria-label="Emoji" />
            <input autoFocus placeholder="Name der Sammlung" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="row gap">
            <button className="btn primary small">Anlegen</button>
            <button type="button" className="btn small" onClick={() => setAdding(false)}>Abbrechen</button>
          </div>
        </form>
      ) : (
        <button className="col-tile add" onClick={() => setAdding(true)}>＋ Neue Sammlung</button>
      )}
    </div>
  )
}

function CollectionTile({ api, c, items, onOpen }: { api: Api; c: Collection; items: Item[]; onOpen: () => void }) {
  const cover = items.find((i) => i.image_path || i.thumb_path)
  const img = useImageUrl(api, cover?.image_path ?? cover?.thumb_path)
  return (
    <button className="col-tile" onClick={onOpen}>
      <div className="col-cover">{img ? <img src={img} alt="" /> : <span className="col-emoji">{c.emoji ?? '📁'}</span>}</div>
      <div className="col-info">
        <strong>{c.emoji} {c.name}</strong>
        <span className="muted">{items.length} {items.length === 1 ? 'Eintrag' : 'Einträge'}</span>
      </div>
    </button>
  )
}
