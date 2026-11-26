import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Api, CaptureInput, Collection, Item } from './types'
import { compressImage, findUrl, isInstagram } from './image'

export function createSupabaseApi(url: string, anonKey: string): Api {
  const db: SupabaseClient = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'think-tank-auth' },
  })
  const urlCache = new Map<string, { url: string; until: number }>()

  async function userId(): Promise<string> {
    const { data } = await db.auth.getSession()
    const id = data.session?.user.id
    if (!id) throw new Error('Nicht angemeldet')
    return id
  }

  async function triggerProcessing(ids: string[]) {
    if (ids.length === 0) return
    const { error } = await db.functions.invoke('process-item', { body: { ids } })
    if (error) console.warn('process-item', error)
  }

  return {
    demo: false,

    async hasSession() {
      const { data } = await db.auth.getSession()
      return !!data.session
    },

    onAuthChange(cb) {
      const { data } = db.auth.onAuthStateChange((_e, session) => cb(!!session))
      return () => data.subscription.unsubscribe()
    },

    async signIn(email, password) {
      const { error } = await db.auth.signInWithPassword({ email, password })
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-Mail oder Passwort falsch.' : error.message)
    },

    async signOut() {
      await db.auth.signOut()
    },

    async loadAll() {
      const [items, cols] = await Promise.all([
        db.from('items').select('*').order('created_at', { ascending: false }).limit(5000),
        db.from('collections').select('*').order('name'),
      ])
      if (items.error) throw items.error
      if (cols.error) throw cols.error
      return { items: items.data as Item[], collections: cols.data as Collection[] }
    },

    subscribe(onChange) {
      const ch = db
        .channel('think-tank-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'collections' }, onChange)
        .subscribe()
      // Beim Zurückkehren in die App (iPhone) sicherheitshalber neu laden.
      const onVisible = () => document.visibilityState === 'visible' && onChange()
      document.addEventListener('visibilitychange', onVisible)
      return () => {
        document.removeEventListener('visibilitychange', onVisible)
        db.removeChannel(ch)
      }
    },

    async capture({ text, files }: CaptureInput) {
      const uid = await userId()
      const trimmed = text.trim()
      const url = findUrl(trimmed)
      const rawText = trimmed && trimmed !== url ? trimmed : null
      const rows: Partial<Item>[] = []

      if (files.length === 0) {
        if (!trimmed) return
        rows.push({ kind: url ? (isInstagram(url) ? 'instagram' : 'link') : 'note', source_url: url, raw_text: rawText })
      }
      for (const file of files) {
        const id = crypto.randomUUID()
        const blob = await compressImage(file)
        const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/gif' ? 'gif' : blob.type === 'image/webp' ? 'webp' : 'jpg'
        const path = `${uid}/images/${id}.${ext}`
        const up = await db.storage.from('uploads').upload(path, blob, { contentType: blob.type || 'image/jpeg' })
        if (up.error) throw new Error(`Upload fehlgeschlagen: ${up.error.message}`)
        rows.push({ id, kind: url && isInstagram(url) ? 'instagram' : 'image', source_url: url, raw_text: rawText, image_path: path })
      }

      const { data, error } = await db.from('items').insert(rows).select('id')
      if (error) throw error
      await triggerProcessing((data ?? []).map((r) => r.id))
    },

    async updateItem(id, patch) {
      const { error } = await db.from('items').update(patch).eq('id', id)
      if (error) throw error
    },

    async deleteItem(item) {
      const paths = [item.image_path, item.thumb_path].filter(Boolean) as string[]
      if (paths.length) await db.storage.from('uploads').remove(paths)
      const { error } = await db.from('items').delete().eq('id', item.id)
      if (error) throw error
    },

    async reprocess(ids) {
      await db.from('items').update({ status: 'pending', error: null }).in('id', ids)
      await triggerProcessing(ids)
    },

    async imageUrl(path) {
      const hit = urlCache.get(path)
      if (hit && hit.until > Date.now()) return hit.url
      const { data } = await db.storage.from('uploads').createSignedUrl(path, 60 * 60 * 6)
      if (!data?.signedUrl) return null
      urlCache.set(path, { url: data.signedUrl, until: Date.now() + 1000 * 60 * 60 * 5 })
      return data.signedUrl
    },

    async createCollection(name, emoji) {
      const { error } = await db.from('collections').insert({ name, emoji })
      if (error) throw new Error(error.code === '23505' ? 'Diese Sammlung gibt es schon.' : error.message)
    },

    async updateCollection(id, patch) {
      const { error } = await db.from('collections').update(patch).eq('id', id)
      if (error) throw error
    },

    async deleteCollection(id) {
      const { error } = await db.from('collections').delete().eq('id', id)
      if (error) throw error
    },
  }
}
