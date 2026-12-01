import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { Collection, Item } from '../lib/types'

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

interface Props {
  items: Item[]
  collections: Collection[]
  onOpen: (id: string) => void
}

export default function MapView({ items, collections, onOpen }: Props) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const places = items.filter((i) => i.lat != null && i.lng != null)

  useEffect(() => {
    if (!el.current || map.current) return
    map.current = L.map(el.current, { zoomControl: true }).setView([51.2, 10.4], 5)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> | Powered by <a href="https://www.geoapify.com/" target="_blank">Geoapify</a>',
    }).addTo(map.current)
    layer.current = L.layerGroup().addTo(map.current)
    return () => { map.current?.remove(); map.current = null }
  }, [])

  useEffect(() => {
    const m = map.current, lg = layer.current
    if (!m || !lg) return
    lg.clearLayers()
    const colById = new Map(collections.map((c) => [c.id, c]))
    for (const it of places) {
      const col = it.collection_id ? colById.get(it.collection_id) : undefined
      const icon = L.divIcon({ className: 'map-pin', html: `<span><i>${esc(col?.emoji ?? "📍")}</i></span>`, iconSize: [34, 34], iconAnchor: [17, 34] })
      const mk = L.marker([it.lat!, it.lng!], { icon }).addTo(lg)
      const div = document.createElement('div')
      div.className = 'map-popup'
      const strong = document.createElement('strong')
      strong.textContent = it.place_name ?? it.title ?? 'Ort'
      const p = document.createElement('div')
      p.textContent = it.title ?? ''
      const btn = document.createElement('button')
      btn.className = 'btn small'
      btn.textContent = 'Öffnen'
      btn.onclick = () => onOpen(it.id)
      div.append(strong, p, btn)
      mk.bindPopup(div)
    }
    if (places.length) m.fitBounds(L.latLngBounds(places.map((p) => [p.lat!, p.lng!] as [number, number])).pad(0.3), { maxZoom: 14 })
    setTimeout(() => m.invalidateSize(), 50)
  }, [places.map((p) => p.id + p.lat + p.lng).join(), collections, onOpen])

  return (
    <div className="map-wrap">
      <div ref={el} className="map" />
      {places.length === 0 && <div className="map-empty">Noch keine Orte. Sobald die KI in einem Eintrag einen Ort erkennt, erscheint er hier.</div>}
    </div>
  )
}
