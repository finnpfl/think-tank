export const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type, x-capture-token',
  'access-control-allow-methods': 'POST, OPTIONS',
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } })

// Arbeit im Hintergrund weiterlaufen lassen, nachdem die Antwort schon raus ist.
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined
export function background(p: Promise<unknown>) {
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(p)
  else p.catch(console.error)
}
