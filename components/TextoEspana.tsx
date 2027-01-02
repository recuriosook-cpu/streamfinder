'use client'

import { useEffect, useState } from 'react'
import { useCountry } from '@/context/CountryContext'
import { useIdioma } from '@/components/useIdioma'
import { titulosDeEspana } from '@/lib/idioma'
import { DE_ESPANA } from '@/lib/tmdb-castellano'

/**
 * El título o la sinopsis de una ficha, en español de España para quien eligió
 * ese país. La ficha la arma el servidor en latino y la CDN guarda una copia
 * para todos, así que el cambio se hace acá. Para los demás no pide nada.
 */

type Ficha = { title?: string; name?: string; overview?: string | null }

const pedidos = new Map<string, Promise<Ficha | null>>()

function pedir(tipo: 'movie' | 'tv', id: number): Promise<Ficha | null> {
  const clave = `${tipo}/${id}`
  let p = pedidos.get(clave)
  if (!p) {
    p = fetch(`https://api.themoviedb.org/3/${clave}?api_key=${process.env.NEXT_PUBLIC_TMDB_API_KEY}&language=${DE_ESPANA}`)
      .then(r => (r.ok ? (r.json() as Promise<Ficha>) : null))
      .catch(() => null)
    pedidos.set(clave, p)
  }
  return p
}

export default function TextoEspana({ tipo, id, que, children }: {
  tipo: 'movie' | 'tv'
  id: number
  que: 'titulo' | 'sinopsis'
  /** Lo que armó el servidor. */
  children: string
}) {
  const { country } = useCountry()
  const castellano = useIdioma() === 'es'
  const [texto, setTexto] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    setTexto(null)
    if (castellano && titulosDeEspana()) {
      void pedir(tipo, id).then(f => {
        const nuevo = (que === 'titulo' ? f?.title ?? f?.name : f?.overview)?.trim()
        if (vivo && nuevo) setTexto(nuevo)
      })
    }
    return () => { vivo = false }
  }, [country, castellano, tipo, id, que])

  return <>{texto ?? children}</>
}
