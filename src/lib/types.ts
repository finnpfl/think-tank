export type Kind = 'link' | 'instagram' | 'image' | 'note'
export type Status = 'pending' | 'processing' | 'done' | 'error'

export interface Item {
  id: string
  kind: Kind
  source_url: string | null
  raw_text: string | null
  image_path: string | null
  thumb_path: string | null
  site_name: string | null
  status: Status
  error: string | null
  title: string | null
  summary: string | null
  key_points: string[]
  tags: string[]
  category: string | null
  extracted_text: string | null
  collection_id: string | null
  place_name: string | null
  address: string | null
  lat: number | null
  lng: number | null
  favorite: boolean
  archived: boolean
  created_at: string
  updated_at: string
}

export interface Collection {
  id: string
  name: string
  emoji: string | null
  description: string | null
  created_at: string
}

export interface CaptureInput {
  text: string
  files: File[]
}

export interface Api {
  demo: boolean
  hasSession(): Promise<boolean>
  onAuthChange(cb: (signedIn: boolean) => void): () => void
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  loadAll(): Promise<{ items: Item[]; collections: Collection[] }>
  /** Meldet Änderungen (auch vom anderen Gerät). */
  subscribe(onChange: () => void): () => void
  capture(input: CaptureInput): Promise<void>
  updateItem(id: string, patch: Partial<Item>): Promise<void>
  deleteItem(item: Item): Promise<void>
  reprocess(ids: string[]): Promise<void>
  imageUrl(path: string): Promise<string | null>
  createCollection(name: string, emoji: string): Promise<void>
  updateCollection(id: string, patch: Partial<Collection>): Promise<void>
  deleteCollection(id: string): Promise<void>
}

export const CATEGORY_EMOJI: Record<string, string> = {
  Rezept: '🍝', Ort: '📍', Reise: '✈️', Produkt: '🛍️', Artikel: '📰', Video: '🎬', Idee: '💡',
  Studium: '🎓', Arbeit: '💼', Inspiration: '✨', Zitat: '💬', Event: '📅', Gesundheit: '🏃',
  Finanzen: '💶', Tech: '💻', Sonstiges: '📦',
}

export const KIND_LABEL: Record<Kind, string> = {
  link: 'Webseite', instagram: 'Instagram', image: 'Screenshot', note: 'Notiz',
}
