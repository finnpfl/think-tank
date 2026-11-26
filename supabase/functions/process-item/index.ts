// Wird von der App aufgerufen: "Bereite diese Einträge mit KI auf".
// Läuft mit den Rechten des angemeldeten Nutzers (Row Level Security greift).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { background, cors, json } from '../_shared/cors.ts'
import { processItem, type ItemRow } from '../_shared/process.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST erwartet' }, 405)

  const auth = req.headers.get('authorization') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const db = createClient(Deno.env.get('SUPABASE_URL')!, anonKey, {
    global: { headers: { authorization: auth } },
    auth: { persistSession: false },
  })
  const { data: user, error: authErr } = await db.auth.getUser(auth.replace(/^Bearer\s+/i, ''))
  if (authErr || !user?.user) return json({ error: 'Nicht angemeldet' }, 401)

  const { ids } = (await req.json().catch(() => ({}))) as { ids?: string[] }
  if (!Array.isArray(ids) || ids.length === 0) return json({ error: 'ids fehlen' }, 400)

  const { data: items, error } = await db
    .from('items')
    .select('id,user_id,kind,source_url,raw_text,image_path,thumb_path')
    .in('id', ids.slice(0, 20))
  if (error) return json({ error: error.message }, 500)

  // Nacheinander, um das kostenlose Gemini-Kontingent zu schonen.
  background((async () => {
    for (const item of (items ?? []) as ItemRow[]) await processItem(db, item)
  })())
  return json({ ok: true, queued: items?.length ?? 0 }, 202)
})
