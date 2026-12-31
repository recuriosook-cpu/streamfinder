'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, Check, Loader2, Pin, Trash2 } from 'lucide-react'
import { Etiquetas } from '@/app/admin/noticias/Etiquetas'
import { Bloque, Campo, botonAmarillo, botonGris, input, mensaje, pedir } from '@/app/admin/noticias/_partes'
import type { Fijada } from '@/app/api/admin/carrusel/route'
import type { Etiqueta } from '@/lib/noticias'

/**
 * La tarjeta fijada del carrusel del inicio de la app: qué título, la etiqueta,
 * el texto de fecha y hasta qué día. Va en el segundo lugar de los cinco. Sin
 * una vigente, el carrusel muestra los cinco destacados de siempre.
 */

const RUTA = '/api/admin/carrusel'
type Idioma = 'es' | 'en' | 'pt'
type Textos = Record<Idioma, { etiqueta: string; fecha: string }>

const VACIOS: Textos = {
  es: { etiqueta: 'Estreno', fecha: '' }, en: { etiqueta: '', fecha: '' }, pt: { etiqueta: '', fecha: '' },
}
const EJEMPLOS: Record<Idioma, [string, string]> = {
  es: ['Estreno', 'En cines el 11 de febrero'],
  en: ['New release', 'In theaters February 11'],
  pt: ['Estreia', 'Nos cinemas em 11 de fevereiro'],
}
const imagen = (ruta: string) => `https://image.tmdb.org/t/p/w780${ruta}`
const dia = (d: string) =>
  new Date(`${d}T12:00:00-03:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })

export default function AdminInicioPage() {
  const [actual, setActual] = useState<Fijada | null | undefined>(undefined)
  const [titulo, setTitulo] = useState<Etiqueta | null>(null)
  const [textos, setTextos] = useState<Textos>(VACIOS)
  const [hasta, setHasta] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [sacar, setSacar] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    pedir<{ fijada: Fijada | null }>(RUTA).then(d => setActual(d.fijada)).catch(e => setError(mensaje(e)))
  }, [])

  async function hacer(tarea: () => Promise<string>) {
    setOcupado(true)
    setHecho(null)
    setError(null)
    try {
      setHecho(await tarea())
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setOcupado(false)
      setSacar(false)
    }
  }

  const fijar = () => hacer(async () => {
    const { fijada } = await pedir<{ fijada: Fijada }>(RUTA, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mediaType: titulo?.tipo, tmdbId: titulo?.tmdbId, textos, hasta }),
    })
    setActual(fijada)
    setTitulo(null)
    setTextos(VACIOS)
    setHasta('')
    return `Listo: ${fijada.titulo} queda fijada hasta el ${dia(fijada.hasta)} inclusive.`
  })

  const quitar = () => hacer(async () => {
    await pedir(RUTA, { method: 'DELETE' })
    setActual(null)
    return 'Listo: el carrusel vuelve a las 5 destacadas de siempre.'
  })

  const cambiar = (idioma: Idioma, campo: 'etiqueta' | 'fecha', valor: string) =>
    setTextos(t => ({ ...t, [idioma]: { ...t[idioma], [campo]: valor } }))

  const campos = (idioma: Idioma) => (
    <div className="grid gap-3 sm:grid-cols-2">
      <Campo label="Etiqueta" ayuda="Hasta 20 letras">
        <input className={input} maxLength={20} value={textos[idioma].etiqueta} placeholder={EJEMPLOS[idioma][0]}
          onChange={e => cambiar(idioma, 'etiqueta', e.target.value)} />
      </Campo>
      <Campo label="Texto de fecha" ayuda="Hasta 40 letras">
        <input className={input} maxLength={40} value={textos[idioma].fecha} placeholder={EJEMPLOS[idioma][1]}
          onChange={e => cambiar(idioma, 'fecha', e.target.value)} />
      </Campo>
    </div>
  )

  const listo = titulo && textos.es.etiqueta.trim() && textos.es.fecha.trim() && hasta

  return (
    <div className="min-h-screen pb-20">
      <div className="border-b border-[#2A2A3A] bg-[#13131A] px-6 py-5">
        <h1 className="text-xl font-bold text-white">Inicio de la app</h1>
        <p className="mt-0.5 text-sm text-[#A0A0B0]">La tarjeta fijada del carrusel. Va en el segundo lugar de los cinco.</p>
      </div>

      <div className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6">
        {error && <p className="flex items-start gap-2 text-sm text-red-300"><AlertCircle size={15} className="mt-0.5 shrink-0" />{error}</p>}
        {hecho && <p className="flex items-start gap-2 text-sm text-emerald-300"><Check size={15} className="mt-0.5 shrink-0" />{hecho}</p>}

        <Bloque titulo="Ahora">
          {actual === undefined ? (
            error ? null : <Loader2 size={18} className="animate-spin text-[#FFFD02]" />
          ) : actual === null ? (
            <p className="text-sm text-[#A0A0B0]">No hay ninguna fijada. El carrusel muestra las 5 destacadas de siempre.</p>
          ) : (
            <div className="space-y-3">
              <div className="relative aspect-video overflow-hidden rounded-xl bg-[#0A0A0F]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {actual.imagen && <img src={imagen(actual.imagen)} alt="" className={`h-full w-full object-cover ${actual.vigente ? '' : 'opacity-40'}`} />}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0A0A0F] to-transparent p-4 pt-16">
                  <span className="rounded-full bg-[#FFFD02] px-2.5 py-1 text-xs font-extrabold text-black">{actual.textos.es?.etiqueta}</span>
                  <p className="mt-2 text-xl font-bold text-white">{actual.titulo ?? `${actual.mediaType}/${actual.tmdbId}`}</p>
                  <p className="text-sm text-[#A0A0B0]">{actual.textos.es?.fecha}</p>
                </div>
              </div>
              <p className={`text-sm ${actual.vigente ? 'text-white' : 'text-amber-300'}`}>
                {actual.vigente ? `Se muestra hasta el ${dia(actual.hasta)} inclusive` : `Venció el ${dia(actual.hasta)}: ya no se muestra`}
                <span className="text-[#A0A0B0]"> · Idiomas: {Object.keys(actual.textos).join(', ')}</span>
              </p>
              {sacar ? (
                <div className="flex gap-2">
                  <button type="button" className={botonGris} disabled={ocupado} onClick={() => void quitar()}>Sí, sacarla</button>
                  <button type="button" className={botonGris} disabled={ocupado} onClick={() => setSacar(false)}>No</button>
                </div>
              ) : (
                <button type="button" className={botonGris} disabled={ocupado} onClick={() => setSacar(true)}><Trash2 size={14} /> Sacar</button>
              )}
            </div>
          )}
        </Bloque>

        <Bloque titulo={actual ? 'Reemplazarla por otra' : 'Fijar un título'}>
          {/* El buscador de las noticias, con un solo título y sin personas. */}
          <Etiquetas valor={titulo ? [titulo] : []} onCambio={lista => {
            const nuevo = lista.at(-1) ?? null
            setError(nuevo?.tipo === 'person' ? 'Tiene que ser una película o una serie.' : null)
            if (nuevo?.tipo !== 'person') setTitulo(nuevo)
          }} />
          {campos('es')}
          <Campo label="Se muestra hasta" ayuda="Ese día inclusive, hora argentina">
            <input type="date" className={`${input} [color-scheme:dark]`} value={hasta} onChange={e => setHasta(e.target.value)} />
          </Campo>
          <details className="rounded-xl border border-[#2A2A3A] p-3.5">
            <summary className="cursor-pointer text-xs font-semibold text-[#A0A0B0]">En inglés y portugués (opcional)</summary>
            <p className="my-3 text-xs text-[#A0A0B0]">Sin estos textos, quien usa la app en ese idioma ve las 5 destacadas de siempre.</p>
            <div className="space-y-4">
              <div className="space-y-2"><p className="text-xs font-bold text-white">Inglés</p>{campos('en')}</div>
              <div className="space-y-2"><p className="text-xs font-bold text-white">Portugués</p>{campos('pt')}</div>
            </div>
          </details>
          <button type="button" className={botonAmarillo} disabled={!listo || ocupado} onClick={() => void fijar()}>
            {ocupado ? <Loader2 size={15} className="animate-spin" /> : <Pin size={15} />} Fijar en el carrusel
          </button>
        </Bloque>
      </div>
    </div>
  )
}
