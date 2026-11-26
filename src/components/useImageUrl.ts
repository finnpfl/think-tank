import { useEffect, useState } from 'react'
import type { Api } from '../lib/types'

export function useImageUrl(api: Api, path: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    setUrl(null)
    if (path) api.imageUrl(path).then((u) => alive && setUrl(u))
    return () => { alive = false }
  }, [api, path])
  return url
}
