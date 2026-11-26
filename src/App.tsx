import { useEffect, useState } from 'react'
import type { Api } from './lib/types'
import Login from './components/Login'
import Home from './components/Home'

export default function App({ api }: { api: Api }) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null)

  useEffect(() => {
    api.hasSession().then(setSignedIn)
    return api.onAuthChange(setSignedIn)
  }, [api])

  if (signedIn === null) return <div className="splash"><div className="spinner" /></div>
  if (!signedIn) return <Login api={api} />
  return <Home api={api} />
}
