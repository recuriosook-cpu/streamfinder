'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, ArrowLeft, Check, Download, Eye, Heart, Loader2, Search, Star } from 'lucide-react'
import type { EstadoDestacadas, ResenaElegible, TituloConResenas } from '@/app/api/admin/resena-destacada/route'
import { reviewImagePath } from '@/lib/share-urls'
import { getPosterUrl } from '@/lib/tmdb'

/**
 * "Reseña destacada": se busca un título, se ven las reseñas que escribieron
 * los usuarios (por me gusta y lecturas) y se marca una. Queda primera en la
 * ficha, abre "Últimas reseñas" del inicio y le avisa al autor. Hay una por
 * título; marcar otra la reemplaza. Ver `/api/admin/resena-destacada`.
 */

const RUTA = '/api/admin/resena-destacada'
const input =
  'w-full bg-[#0A0A0F] border border-[#2A2A3A] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-[#FFFD02]/60'

async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message ?? `Error ${res.status}`)
  return data as T
}

const mensaje = (e: unknown) => (e instanceof Error ? e.message : 'Algo falló.')

function BotonImagen({ r }: { r: ResenaElegible }) {
  const [bajando, setBajando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function bajar() {
    setBajando(true)
    setError(null)
    try {
      const res = await fetch(reviewImagePath(r.id, 'destacada', r.editadaEn ?? r.creadaEn))
      if (!res.ok) throw new Error('No se pudo armar la imagen.')
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = `resena-destacada-${r.username}-${r.mediaId}.jpg`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setBajando(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void bajar()}
        disabled={bajando}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#2A2A3A] text-xs font-semibold text-white hover:border-[#FFFD02]/60 disabled:opacity-50"
      >
        {bajando ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
        Imagen para Instagram
      </button>
      {error && <span className="text-xs text-red-300">{error}</span>}
    </>
  )
}

function Resena({ r, conTitulo, ocupada, onMarcar, onSacar }: {
  r: ResenaElegible; conTitulo?: boolean; ocupada: boolean; onMarcar: () => void; onSacar: () => void
}) {
  return (
    <li className={`rounded-xl border bg-[#0A0A0F] px-4 py-3 space-y-2.5 ${r.destacada ? 'border-[#FFFD02]/60' : 'border-[#2A2A3A]'}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#A0A0B0]">
        {r.destacada && !conTitulo && <span className="font-bold text-[#FFFD02]">⭐ Destacada</span>}
        {conTitulo && (
          <a href={`/${r.mediaType}/${r.mediaId}`} target="_blank" className="font-semibold text-white hover:underline">{r.title}</a>
        )}
        <a href={`/review/${r.id}`} target="_blank" className="text-white hover:underline">@{r.username}</a>
        {r.rating != null && <span className="inline-flex items-center gap-1"><Star size={12} fill="#FFFD02" className="text-[#FFFD02]" />{r.rating.toLocaleString('es-AR')}</span>}
        <span className="inline-flex items-center gap-1"><Heart size={12} />{r.likes} me gusta</span>
        <span className="inline-flex items-center gap-1"><Eye size={12} />{r.lecturas} {r.lecturas === 1 ? 'lectura' : 'lecturas'}</span>
      </div>
      <p className="text-sm text-zinc-300 whitespace-pre-line line-clamp-6">{r.body}</p>
      {r.spoiler && (
        <p className="text-[11px] text-amber-300">
          Tiene spoilers: no sale en el inicio, y la imagen no muestra el texto.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {r.destacada ? (
          <>
            <button type="button" onClick={onSacar} disabled={ocupada}
              className="px-3 py-2 rounded-lg border border-[#2A2A3A] text-xs text-[#A0A0B0] hover:text-white disabled:opacity-50">
              Sacar de destacada
            </button>
            {!r.impedimento && <BotonImagen r={r} />}
          </>
        ) : r.impedimento ? (
          <span className="text-xs text-zinc-500">No se puede elegir. {r.impedimento}.</span>
        ) : (
          <button type="button" onClick={onMarcar} disabled={ocupada}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#FFFD02] text-black text-xs font-semibold disabled:opacity-50">
            {ocupada ? <Loader2 size={13} className="animate-spin" /> : <Star size={13} />}
            Destacar y avisarle
          </button>
        )}
      </div>
    </li>
  )
}

export function ResenaDestacada({ recargar }: { recargar: number }) {
  const [buscar, setBuscar] = useState('')
  const [estado, setEstado] = useState<EstadoDestacadas | null>(null)
  const [titulo, setTitulo] = useState<TituloConResenas | null>(null)
  const [resenas, setResenas] = useState<ResenaElegible[] | null>(null)
  const [ocupada, setOcupada] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let vigente = true
    const t = setTimeout(() => {
      pedir<EstadoDestacadas>(`${RUTA}?buscar=${encodeURIComponent(buscar.trim())}`)
        .then(d => { if (vigente) { setEstado(d); setError(null) } })
        .catch(e => { if (vigente) setError(mensaje(e)) })
    }, 300)
    return () => { vigente = false; clearTimeout(t) }
  }, [buscar, version, recargar])

  useEffect(() => {
    if (!titulo) return
    let vigente = true
    pedir<{ resenas: ResenaElegible[] }>(`${RUTA}?tipo=${titulo.mediaType}&id=${titulo.mediaId}`)
      .then(d => { if (vigente) setResenas(d.resenas) })
      .catch(e => { if (vigente) { setResenas([]); setError(mensaje(e)) } })
    return () => { vigente = false }
  }, [titulo, version])

  function elegir(t: TituloConResenas | null) {
    setTitulo(t)
    setResenas(null)
    setHecho(null)
    setError(null)
  }

  async function cambiar(r: ResenaElegible, marcar: boolean) {
    setOcupada(r.id)
    setHecho(null)
    setError(null)
    try {
      if (marcar) {
        const d = await pedir<{ avisado: boolean }>(RUTA, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.id }),
        })
        setHecho(d.avisado
          ? `Listo: la reseña de @${r.username} es la destacada de ${r.title} y ya le avisamos.`
          : `Listo: la reseña de @${r.username} es la destacada de ${r.title}. No salió otro aviso: ya lo había recibido o lo tiene apagado.`)
      } else {
        await pedir(`${RUTA}?id=${r.id}`, { method: 'DELETE' })
        setHecho(`La reseña de @${r.username} ya no es la destacada de ${r.title}.`)
      }
      setVersion(v => v + 1)
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setOcupada(null)
    }
  }

  const fila = (r: ResenaElegible, conTitulo = false) => (
    <Resena key={r.id} r={r} conTitulo={conTitulo} ocupada={ocupada === r.id}
      onMarcar={() => void cambiar(r, true)} onSacar={() => void cambiar(r, false)} />
  )

  return (
    <section className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5 space-y-4">
      <div className="flex items-start gap-3">
        <Star size={16} className="text-[#FFFD02] shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-white">Reseña destacada</p>
          <p className="text-[11px] text-[#A0A0B0] mt-0.5">
            Queda primera en la ficha y abre &quot;Últimas reseñas&quot; del inicio (la última que elijas). Al autor le
            llega un aviso. Hay una por título.
          </p>
        </div>
      </div>

      {error && (
        <p className="text-sm text-red-300 flex items-start gap-2"><AlertCircle size={15} className="shrink-0 mt-0.5" />{error}</p>
      )}
      {hecho && (
        <p className="text-sm text-emerald-300 flex items-start gap-2"><Check size={15} className="shrink-0 mt-0.5" />{hecho}</p>
      )}

      {titulo ? (
        <div className="space-y-3">
          <button type="button" onClick={() => elegir(null)} className="inline-flex items-center gap-1.5 text-xs text-[#A0A0B0] hover:text-white">
            <ArrowLeft size={13} /> Elegir otro título
          </button>
          <p className="text-sm font-semibold text-white">{titulo.title}</p>
          {resenas === null ? <Loader2 size={16} className="animate-spin text-[#A0A0B0]" />
            : resenas.length === 0 ? <p className="text-sm text-[#A0A0B0]">No hay reseñas de usuarios.</p>
            : <ul className="space-y-2.5 max-h-[560px] overflow-y-auto">{resenas.map(r => fila(r))}</ul>}
        </div>
      ) : (
        <>
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600" />
            <input className={`${input} pl-9`} placeholder="Buscar película o serie con reseñas" value={buscar}
              onChange={e => setBuscar(e.target.value)} />
          </div>
          {estado && (
            estado.titulos.length === 0
              ? <p className="text-sm text-[#A0A0B0]">Ningún título con reseñas de usuarios coincide.</p>
              : (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {estado.titulos.map(t => (
                    <li key={`${t.mediaType}-${t.mediaId}`}>
                      <button type="button" onClick={() => elegir(t)}
                        className="w-full flex items-center gap-3 rounded-xl border border-[#2A2A3A] bg-[#0A0A0F] p-2 text-left hover:border-[#FFFD02]/60">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={getPosterUrl(t.posterPath, 'w185')} alt="" className="w-9 h-[54px] rounded object-cover bg-[#1C1C27]" />
                        <span className="min-w-0">
                          <span className="block text-sm text-white truncate">{t.title}</span>
                          <span className="block text-xs text-[#A0A0B0]">
                            {t.mediaType === 'tv' ? 'Serie' : 'Película'} · {t.resenas} {t.resenas === 1 ? 'reseña' : 'reseñas'}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )
          )}
          {!!estado?.actuales.length && (
            <div className="space-y-2.5">
              <p className="text-[11px] uppercase tracking-wide text-[#A0A0B0]">Destacadas ahora</p>
              <ul className="space-y-2.5">{estado.actuales.map(r => fila(r, true))}</ul>
            </div>
          )}
        </>
      )}
    </section>
  )
}
