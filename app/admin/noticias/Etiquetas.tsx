'use client'

import { useEffect, useState } from 'react'
import { Loader2, Search, X } from 'lucide-react'
import type { ResultadoBusqueda } from '@/lib/search-ranking'
import { NOMBRE_ETIQUETA, type Etiqueta } from '@/lib/noticias'
import { getPosterUrl } from '@/lib/tmdb'
import { input, mensaje, pedir } from './_partes'

const clave = (e: Etiqueta) => `${e.tipo}/${e.tmdbId}`

function Miniatura({ imagen }: { imagen: string | null }) {
  return imagen
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={getPosterUrl(imagen, 'w92')} alt="" className="h-12 w-8 shrink-0 rounded object-cover" />
    : <span className="h-12 w-8 shrink-0 rounded bg-[#2A2A3A]" />
}

/** Las películas, series y personas de las que habla la noticia, con el buscador del sitio. */
export function Etiquetas({ valor, onCambio }: { valor: Etiqueta[]; onCambio: (e: Etiqueta[]) => void }) {
  const [q, setQ] = useState('')
  const [resultados, setResultados] = useState<{ q: string; filas: Etiqueta[]; error: string | null } | null>(null)
  const buscado = q.trim()

  useEffect(() => {
    if (buscado.length < 2) return
    let vigente = true
    const t = setTimeout(() => {
      pedir<ResultadoBusqueda>(`/api/search?q=${encodeURIComponent(buscado)}`)
        .then(d => {
          if (!vigente) return
          const filas = d.results.slice(0, 8).map((r): Etiqueta => ({
            tipo: r.media_type, tmdbId: r.id, nombre: r.title ?? r.name ?? '',
            imagen: (r.media_type === 'person' ? r.profile_path : r.poster_path) ?? null,
            anio: Number((r.release_date ?? r.first_air_date ?? '').slice(0, 4)) || null,
          })).filter(e => e.nombre)
          setResultados({ q: buscado, filas, error: null })
        })
        .catch(e => { if (vigente) setResultados({ q: buscado, filas: [], error: mensaje(e) }) })
    }, 300)
    return () => { vigente = false; clearTimeout(t) }
  }, [buscado])

  const puestas = new Set(valor.map(clave))
  const listo = resultados?.q === buscado ? resultados : null

  return (
    <div className="space-y-3">
      {valor.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {valor.map(e => (
            <li key={clave(e)} className="flex items-center gap-2 rounded-xl border border-[#2A2A3A] bg-[#0A0A0F] p-1.5 pr-2">
              <Miniatura imagen={e.imagen} />
              <span className="text-xs">
                <span className="block font-semibold text-white">{e.nombre}</span>
                <span className="text-[#A0A0B0]">{NOMBRE_ETIQUETA[e.tipo]}{e.anio ? ` · ${e.anio}` : ''}</span>
              </span>
              <button type="button" aria-label={`Sacar ${e.nombre}`} onClick={() => onCambio(valor.filter(x => clave(x) !== clave(e)))}
                className="p-1 text-[#A0A0B0] hover:text-white"><X size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
        <input type="search" value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar etiquetas"
          placeholder="Buscá una película, serie, actor o director" className={`${input} pl-10`} />
      </div>
      {buscado.length >= 2 && (
        !listo ? <Loader2 size={16} className="animate-spin text-[#A0A0B0]" />
          : listo.error ? <p className="text-xs text-red-300">{listo.error}</p>
          : listo.filas.length === 0 ? <p className="text-xs text-[#A0A0B0]">No encontré nada con ese nombre.</p>
          : (
            <ul className="divide-y divide-[#2A2A3A] rounded-xl border border-[#2A2A3A] bg-[#0A0A0F]">
              {listo.filas.map(e => (
                <li key={clave(e)}>
                  <button type="button" disabled={puestas.has(clave(e))} onClick={() => { onCambio([...valor, e]); setQ('') }}
                    className="flex w-full items-center gap-3 p-2 text-left hover:bg-[#1C1C27] disabled:opacity-40">
                    <Miniatura imagen={e.imagen} />
                    <span className="min-w-0 text-sm">
                      <span className="block truncate text-white">{e.nombre}</span>
                      <span className="text-xs text-[#A0A0B0]">
                        {NOMBRE_ETIQUETA[e.tipo]}{e.anio ? ` · ${e.anio}` : ''}{puestas.has(clave(e)) ? ' · ya está' : ''}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )
      )}
    </div>
  )
}
