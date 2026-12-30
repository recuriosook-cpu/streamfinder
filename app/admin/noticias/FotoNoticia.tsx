'use client'

import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Loader2, Upload } from 'lucide-react'
import type { ImagenTmdb } from '@/app/api/admin/noticias/imagenes/route'
import { ANCHO_RECOMENDADO, LARGO, fotoUrl, type Etiqueta, type Foto } from '@/lib/noticias'
import { Campo, botonGris, input, mensaje, pedir } from './_partes'

/** Achica en el navegador: Vercel corta los pedidos de más de 4,5 MB. */
async function achicar(archivo: File): Promise<Blob> {
  let mapa: ImageBitmap
  try {
    mapa = await createImageBitmap(archivo)
  } catch {
    throw new Error('Este navegador no puede leer esa foto. Probá con JPG, PNG o WebP.')
  }
  const escala = Math.min(1, 2000 / mapa.width, 4000 / mapa.height)
  const lienzo = document.createElement('canvas')
  lienzo.width = Math.max(1, Math.round(mapa.width * escala))
  lienzo.height = Math.max(1, Math.round(mapa.height * escala))
  const ctx = lienzo.getContext('2d')!
  // El JPEG no tiene transparencia: sin esto, el fondo de un PNG sale negro.
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, lienzo.width, lienzo.height)
  ctx.drawImage(mapa, 0, 0, lienzo.width, lienzo.height)
  mapa.close()
  return new Promise((ok, mal) => lienzo.toBlob(b => (b ? ok(b) : mal(new Error('No se pudo preparar la foto.'))), 'image/jpeg', 0.92))
}

function DeTmdb({ etiquetas, elegida, onElegir }: { etiquetas: Etiqueta[]; elegida: string | null; onElegir: (f: Foto) => void }) {
  const [cual, setCual] = useState('')
  const [datos, setDatos] = useState<{ de: string; imagenes: ImagenTmdb[]; error: string | null } | null>(null)
  const claves = etiquetas.map(e => `${e.tipo}/${e.tmdbId}`)
  const actual = claves.includes(cual) ? cual : claves[0]

  useEffect(() => {
    if (!actual) return
    let vigente = true
    const [tipo, id] = actual.split('/')
    pedir<{ imagenes: ImagenTmdb[] }>(`/api/admin/noticias/imagenes?tipo=${tipo}&id=${id}`)
      .then(d => { if (vigente) setDatos({ de: actual, imagenes: d.imagenes, error: null }) })
      .catch(e => { if (vigente) setDatos({ de: actual, imagenes: [], error: mensaje(e) }) })
    return () => { vigente = false }
  }, [actual])

  if (!actual) return <p className="text-xs text-[#A0A0B0]">Primero agregá una etiqueta: acá aparecen sus imágenes de TMDB.</p>
  const listo = datos?.de === actual ? datos : null

  return (
    <div className="space-y-3">
      <select value={actual} onChange={e => setCual(e.target.value)} aria-label="Imágenes de" className={input}>
        {etiquetas.map((e, i) => <option key={claves[i]} value={claves[i]}>{e.nombre}{e.anio ? ` (${e.anio})` : ''}</option>)}
      </select>
      {!listo ? <Loader2 size={16} className="animate-spin text-[#A0A0B0]" />
        : listo.error ? <p className="text-xs text-red-300">{listo.error}</p>
        : listo.imagenes.length === 0 ? <p className="text-xs text-[#A0A0B0]">TMDB no tiene imágenes de esta etiqueta.</p>
        : (
          <ul className="flex max-h-80 flex-wrap gap-2 overflow-y-auto">
            {listo.imagenes.map(i => (
              <li key={i.ruta}>
                <button type="button" onClick={() => onElegir({ origen: 'tmdb', ...i })} aria-label={`Elegir imagen de ${i.ancho} por ${i.alto}`} aria-pressed={elegida === i.ruta}
                  className={`relative block overflow-hidden rounded-lg border-2 ${elegida === i.ruta ? 'border-[#FFFD02]' : 'border-transparent hover:border-[#A0A0B0]'}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={fotoUrl({ origen: 'tmdb', ruta: i.ruta }, 'w300')} alt="" loading="lazy" className="h-24 w-auto" style={{ aspectRatio: `${i.ancho} / ${i.alto}` }} />
                  <span className="absolute bottom-0 right-0 rounded-tl bg-black/70 px-1 text-[10px] text-zinc-200">{i.ancho} px</span>
                </button>
              </li>
            ))}
          </ul>
        )}
    </div>
  )
}

/** La foto principal: de TMDB, o subida (material de prensa o propia). */
export function FotoNoticia({ foto, credito, etiquetas, onFoto, onCredito, onSubiendo }: {
  foto: Foto | null; credito: string; etiquetas: Etiqueta[]
  onFoto: (f: Foto | null) => void; onCredito: (c: string) => void; onSubiendo: (s: boolean) => void
}) {
  const [modo, setModo] = useState<'tmdb' | 'subir'>(foto && foto.origen !== 'tmdb' ? 'subir' : 'tmdb')
  const [origen, setOrigen] = useState<'prensa' | 'propia'>(foto?.origen === 'propia' ? 'propia' : 'prensa')
  const [subiendo, setSubiendo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const archivoRef = useRef<HTMLInputElement>(null)

  async function subir(archivo: File) {
    setSubiendo(true)
    onSubiendo(true)
    setError(null)
    try {
      const d = await pedir<{ ruta: string; ancho: number; alto: number }>('/api/admin/noticias/foto', {
        method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: await achicar(archivo),
      })
      onFoto({ origen, ruta: d.ruta, ancho: d.ancho, alto: d.alto })
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setSubiendo(false)
      onSubiendo(false)
      if (archivoRef.current) archivoRef.current.value = ''
    }
  }

  function cambiarOrigen(o: 'prensa' | 'propia') {
    setOrigen(o)
    if (foto && foto.origen !== 'tmdb') onFoto({ ...foto, origen: o })
  }

  return (
    <div className="space-y-4">
      {foto && (
        <div className="space-y-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={fotoUrl(foto, 'w780')} alt="Foto elegida" className="max-h-64 rounded-xl" />
          <p className="text-xs text-[#A0A0B0]">
            {foto.ancho} × {foto.alto} px · <button type="button" onClick={() => onFoto(null)} className="underline hover:text-white">Sacar</button>
          </p>
          {foto.ancho < ANCHO_RECOMENDADO && (
            <p className="flex gap-1.5 text-xs text-amber-300">
              <AlertTriangle size={14} className="shrink-0" />
              Mide menos de {ANCHO_RECOMENDADO} px de ancho, lo que recomienda Google para noticias. Se puede usar igual.
            </p>
          )}
        </div>
      )}

      <div className="flex gap-2">
        {([['tmdb', 'De TMDB'], ['subir', 'Subir una foto']] as const).map(([m, nombre]) => (
          <button key={m} type="button" onClick={() => setModo(m)} aria-pressed={modo === m}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${modo === m ? 'bg-[#2A2A3A] text-white' : 'text-[#A0A0B0] hover:text-white'}`}>
            {nombre}
          </button>
        ))}
      </div>

      {modo === 'tmdb' ? (
        <DeTmdb etiquetas={etiquetas} elegida={foto?.origen === 'tmdb' ? foto.ruta : null} onElegir={onFoto} />
      ) : (
        <div className="space-y-3">
          <fieldset className="flex flex-wrap gap-4 text-sm text-white">
            <legend className="sr-only">De dónde es la foto</legend>
            {([['prensa', 'Material de prensa'], ['propia', 'Mía']] as const).map(([o, nombre]) => (
              <label key={o} className="flex items-center gap-2">
                <input type="radio" name="origen-foto" checked={origen === o} onChange={() => cambiarOrigen(o)} className="accent-[#FFFD02]" />
                {nombre}
              </label>
            ))}
          </fieldset>
          <input ref={archivoRef} type="file" accept="image/*" className="hidden" aria-label="Archivo de la foto"
            onChange={e => { const a = e.target.files?.[0]; if (a) void subir(a) }} />
          <button type="button" onClick={() => archivoRef.current?.click()} disabled={subiendo} className={botonGris}>
            {subiendo ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
            {subiendo ? 'Subiendo…' : 'Elegir archivo'}
          </button>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}

      <Campo label="Crédito de la foto" ayuda={foto?.origen === 'prensa' ? 'Obligatorio en las de prensa' : 'Opcional'}>
        <input value={credito} onChange={e => onCredito(e.target.value)} maxLength={LARGO.credito} placeholder="Gentileza de Netflix" className={input} />
      </Campo>
    </div>
  )
}
