// Liest die Supabase-Schlüssel – egal ob altes (anon/service_role) oder neues Schlüsselformat.
function fromJson(name: string): string | undefined {
  const raw = Deno.env.get(name)
  if (!raw) return undefined
  try {
    const v = JSON.parse(raw)
    if (typeof v === 'string') return v
    return v.default ?? Object.values(v)[0]
  } catch {
    return raw
  }
}

export const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
export const anonKey = () => Deno.env.get('SUPABASE_ANON_KEY') || fromJson('SUPABASE_PUBLISHABLE_KEYS')!
export const serviceKey = () => Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || fromJson('SUPABASE_SECRET_KEYS')!
