import { useEffect, useRef, useState } from 'react'
import type { Api } from '../lib/types'

interface Props {
  api: Api
  initialText?: string
  initialFiles?: File[]
  onClose: () => void
  onSaved: (msg: string) => void
}

export default function CaptureSheet({ api, initialText = '', initialFiles = [], onClose, onSaved }: Props) {
  const [text, setText] = useState(initialText)
  const [files, setFiles] = useState<File[]>(initialFiles)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const previews = useObjectUrls(files)

  useEffect(() => {
    textRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function addFiles(list: FileList | File[] | null) {
    const imgs = Array.from(list ?? []).filter((f) => f.type.startsWith('image/'))
    if (imgs.length) setFiles((prev) => [...prev, ...imgs].slice(0, 10))
  }

  async function pasteFromClipboard() {
    setError(null)
    try {
      if (navigator.clipboard?.read) {
        const items = await navigator.clipboard.read()
        for (const it of items) {
          const imgType = it.types.find((t) => t.startsWith('image/'))
          if (imgType) {
            const blob = await it.getType(imgType)
            addFiles([new File([blob], `zwischenablage.${imgType.split('/')[1]}`, { type: imgType })])
          } else if (it.types.includes('text/plain')) {
            const t = await (await it.getType('text/plain')).text()
            setText((prev) => (prev ? prev + '\n' : '') + t)
          }
        }
      } else {
        const t = await navigator.clipboard.readText()
        setText((prev) => (prev ? prev + '\n' : '') + t)
      }
    } catch {
      setError('Zwischenablage nicht lesbar – einfach ins Textfeld einfügen (lange tippen > Einsetzen).')
    }
  }

  async function save() {
    if (!text.trim() && files.length === 0) return
    setBusy(true)
    setError(null)
    try {
      await api.capture({ text, files })
      onSaved(files.length > 1 ? `${files.length} Einträge gespeichert – KI bereitet auf …` : 'Gespeichert – KI bereitet auf …')
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet capture"
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); const t = e.dataTransfer.getData('text/plain'); if (t) setText((p) => (p ? p + '\n' : '') + t) }}
      >
        <div className="sheet-handle" />
        <div className="sheet-head">
          <h2>Neu im Think Tank</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Schließen">✕</button>
        </div>
        <textarea
          ref={textRef}
          className="capture-text"
          placeholder="Link, Gedanke oder Notiz … (Bilder kannst du hier auch einfügen)"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files) } }}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save() }}
          rows={5}
        />
        {files.length > 0 && (
          <div className="capture-previews">
            {previews.map((src, i) => (
              <div key={src} className="capture-thumb">
                <img src={src} alt="" />
                <button className="thumb-remove" onClick={() => setFiles((f) => f.filter((_, j) => j !== i))} aria-label="Entfernen">✕</button>
              </div>
            ))}
          </div>
        )}
        <div className="capture-actions">
          <button className="btn" onClick={() => fileInput.current?.click()}>🖼️ Bild/Screenshot</button>
          <button className="btn" onClick={pasteFromClipboard}>📋 Einfügen</button>
          <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn primary wide" onClick={save} disabled={busy || (!text.trim() && files.length === 0)}>
          {busy ? 'Speichere …' : 'Speichern'}
        </button>
        <p className="hint">Tipp: Bei Instagram-Posts zusätzlich einen Screenshot anhängen, dann versteht die KI den Inhalt am besten.</p>
      </div>
    </div>
  )
}

function useObjectUrls(files: File[]) {
  const [urls, setUrls] = useState<string[]>([])
  useEffect(() => {
    const u = files.map((f) => URL.createObjectURL(f))
    setUrls(u)
    return () => u.forEach((x) => URL.revokeObjectURL(x))
  }, [files])
  return urls
}
