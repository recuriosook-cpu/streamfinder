'use client'

import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, Loader2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import {
  NOTICIA_VACIA, fechaLarga, fotoUrl,
  type EstadoNoticia, type NoticiaAdmin, type NoticiaDatos, type NoticiaResumen,
} from '@/lib/noticias'
import { Estado, Lecturas, botonAmarillo, input, mensaje, pedir } from './_partes'
import { Editor } from './Editor'

/**
 * Noticias: la lista y, al abrir una, el editor. Todo pasa por
 * `/api/admin/noticias`; las reglas están en `lib/noticias.ts`.
 */

const FILTROS: [EstadoNoticia | 'todas', string][] = [
  ['todas', 'Todas'], ['borrador', 'Borradores'], ['programada', 'Programadas'], ['publicada', 'Publicadas'],
]

function cuandoDe(n: NoticiaResumen) {
  if (n.estado === 'programada') return `Sale el ${fechaLarga(n.publicadaEn!)}`
  if (n.estado === 'publicada') return `Salió el ${fechaLarga(n.publicadaEn!)}`
  return `Editada el ${fechaLarga(n.actualizadaEn)}`
}

export default function AdminNoticiasPage() {
  const [noticias, setNoticias] = useState<NoticiaResumen[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<EstadoNoticia | 'todas'>('todas')
  const [buscar, setBuscar] = useState('')
  const [abierta, setAbierta] = useState<NoticiaDatos | NoticiaAdmin | null>(null)
  const [abriendo, setAbriendo] = useState<string | null>(null)

  const cargar = useCallback(() => {
    pedir<{ noticias: NoticiaResumen[] }>('/api/admin/noticias')
      .then(d => { setNoticias(d.noticias); setError(null) })
      .catch(e => setError(mensaje(e)))
  }, [])
  useEffect(cargar, [cargar])

  async function abrir(id: string) {
    setAbriendo(id)
    try {
      setAbierta((await pedir<{ noticia: NoticiaAdmin }>(`/api/admin/noticias?id=${id}`)).noticia)
      window.scrollTo(0, 0)
    } catch (e) {
      toast.error(mensaje(e))
    } finally {
      setAbriendo(null)
    }
  }

  const q = buscar.trim().toLowerCase()
  const visibles = (noticias ?? []).filter(n =>
    (filtro === 'todas' || n.estado === filtro)
    && (!q || n.titulo.toLowerCase().includes(q) || n.etiquetas.some(e => e.nombre.toLowerCase().includes(q))))

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 pt-20 sm:p-8 sm:pt-20 lg:pt-8">
      {abierta ? (
        <Editor inicial={abierta} onVolver={() => { setAbierta(null); cargar() }} onCambio={cargar} />
      ) : (
        <>
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-white">Noticias</h1>
              <p className="mt-1 text-sm text-[#A0A0B0]">Las publicadas se ven en <a href="/noticias" target="_blank" className="text-[#FFFD02] hover:underline">glynbox.com/noticias</a>.</p>
            </div>
            <button type="button" onClick={() => setAbierta(NOTICIA_VACIA)} className={botonAmarillo}><Plus size={16} /> Nueva noticia</button>
          </header>

          <div className="flex flex-wrap items-center gap-2">
            {FILTROS.map(([f, nombre]) => (
              <button key={f} type="button" onClick={() => setFiltro(f)} aria-pressed={filtro === f}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${filtro === f ? 'bg-[#2A2A3A] text-white' : 'text-[#A0A0B0] hover:text-white'}`}>
                {nombre}{noticias && ` (${f === 'todas' ? noticias.length : noticias.filter(n => n.estado === f).length})`}
              </button>
            ))}
            <input type="search" value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Buscar por título o etiqueta"
              aria-label="Buscar noticias" className={`${input} sm:ml-auto sm:w-64`} />
          </div>

          {error && (
            <p role="alert" className="flex items-center gap-2 text-sm text-red-300">
              <AlertCircle size={16} />{error} <button type="button" onClick={cargar} className="underline">Reintentar</button>
            </p>
          )}
          {!noticias && !error && <Loader2 className="animate-spin text-[#A0A0B0]" />}
          {noticias && visibles.length === 0 && (
            <p className="rounded-2xl border border-dashed border-[#2A2A3A] p-8 text-center text-sm text-[#A0A0B0]">
              {noticias.length === 0 ? 'Todavía no hay ninguna noticia.' : 'Ninguna coincide.'}
            </p>
          )}
          <ul className="space-y-2">
            {visibles.map(n => (
              <li key={n.id}>
                <button type="button" onClick={() => void abrir(n.id)} disabled={abriendo !== null}
                  className="flex w-full items-center gap-4 rounded-2xl border border-[#2A2A3A] bg-[#13131A] p-3 text-left hover:border-[#FFFD02]/60">
                  {n.foto
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={fotoUrl(n.foto, 'w300')} alt="" className="h-16 w-24 shrink-0 rounded-lg object-cover" />
                    : <span className="flex h-16 w-24 shrink-0 items-center justify-center rounded-lg bg-[#2A2A3A] text-[10px] text-[#A0A0B0]">Sin foto</span>}
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm font-semibold text-white">{n.titulo}</span>
                    <span className="mt-0.5 block text-xs text-[#A0A0B0]">{cuandoDe(n)}</span>
                    {n.etiquetas.length > 0 && <span className="block truncate text-xs text-zinc-500">{n.etiquetas.map(e => e.nombre).join(' · ')}</span>}
                  </span>
                  {abriendo === n.id ? <Loader2 size={16} className="animate-spin text-[#A0A0B0]" /> : (
                    <span className="flex shrink-0 flex-col items-end gap-1.5">
                      <Estado estado={n.estado} />
                      {n.estado === 'publicada' && <Lecturas {...n.lecturas} />}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  )
}
