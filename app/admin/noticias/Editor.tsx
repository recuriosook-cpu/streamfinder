'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, ArrowLeft, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  LARGO, PALABRAS_MAX, PALABRAS_MIN, aHoraArgentina, contarPalabras, deHoraArgentina, faltaParaPublicar, fechaLarga,
  type NoticiaAdmin, type NoticiaDatos,
} from '@/lib/noticias'
import { Bloque, Campo, Estado, botonAmarillo, botonGris, input, mensaje, pedir } from './_partes'
import { Etiquetas } from './Etiquetas'
import { FotoNoticia } from './FotoNoticia'
import { AvisoAlCelular } from './AvisoAlCelular'
import ArticuloNoticia from '@/components/noticias/ArticuloNoticia'

type Accion = 'guardar' | 'publicar' | 'programar' | 'borrador'
type Pregunta = 'publicar' | 'borrador' | 'borrar' | 'salir'

const HECHO: Record<Accion, string> = {
  guardar: 'Guardada.', publicar: 'Publicada.', programar: 'Programada.', borrador: 'Volvió a borrador.',
}

function soloDatos(n: NoticiaDatos): NoticiaDatos {
  const { titulo, cuerpo, pregunta, foto, fotoCredito, fuenteNombre, fuenteUrl, etiquetas, avisar } = n
  return { titulo, cuerpo, pregunta, foto, fotoCredito, fuenteNombre, fuenteUrl, etiquetas, avisar }
}

/** Crear o editar una noticia. `inicial` sin id es una nueva. */
export function Editor({ inicial, onVolver, onCambio }: {
  inicial: NoticiaDatos | NoticiaAdmin; onVolver: () => void; onCambio: () => void
}) {
  const [guardada, setGuardada] = useState<NoticiaAdmin | null>('id' in inicial ? inicial : null)
  const [datos, setDatos] = useState<NoticiaDatos>(() => soloDatos(inicial))
  const [limpio, setLimpio] = useState(() => JSON.stringify(soloDatos(inicial)))
  const [cuando, setCuando] = useState('id' in inicial && inicial.estado === 'programada' ? aHoraArgentina(inicial.publicadaEn!) : '')
  const [previa, setPrevia] = useState(false)
  const [ocupado, setOcupado] = useState<Accion | 'borrar' | null>(null)
  const [subiendo, setSubiendo] = useState(false)
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const [error, setError] = useState<string | null>(null)

  const estado = guardada?.estado ?? 'borrador'
  const sucio = JSON.stringify(datos) !== limpio
  const trabado = ocupado !== null || subiendo
  const falta = faltaParaPublicar(datos)
  const palabras = contarPalabras(datos.cuerpo)
  const fueraDeLargo = palabras > 0 && (palabras < PALABRAS_MIN || palabras > PALABRAS_MAX)
  const yaSalio = estado !== 'programada' && guardada?.publicadaEn != null

  useEffect(() => {
    if (!sucio) return
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', avisar)
    return () => window.removeEventListener('beforeunload', avisar)
  }, [sucio])

  function poner(cambio: Partial<NoticiaDatos>) {
    setDatos(d => ({ ...d, ...cambio }))
    setError(null)
  }

  async function mandar(accion: Accion) {
    setPregunta(null)
    setError(null)
    const publicarEn = accion === 'programar' ? deHoraArgentina(cuando) : undefined
    if (publicarEn === null) return setError('Elegí el día y la hora.')
    setOcupado(accion)
    try {
      const { noticia } = await pedir<{ noticia: NoticiaAdmin }>('/api/admin/noticias', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: guardada?.id ?? null, datos, accion, publicarEn }),
      })
      setGuardada(noticia)
      setDatos(soloDatos(noticia))
      setLimpio(JSON.stringify(soloDatos(noticia)))
      setCuando(noticia.estado === 'programada' ? aHoraArgentina(noticia.publicadaEn!) : '')
      toast.success(HECHO[accion])
      onCambio()
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setOcupado(null)
    }
  }

  async function borrar() {
    if (!guardada) return
    setPregunta(null)
    setOcupado('borrar')
    try {
      await pedir(`/api/admin/noticias?id=${guardada.id}`, { method: 'DELETE' })
      toast.success('Borrada.')
      onCambio()
      onVolver()
    } catch (e) {
      setError(mensaje(e))
      setOcupado(null)
    }
  }

  const PREGUNTAS: Record<Pregunta, { texto: string; boton: string; si: () => void }> = {
    publicar: { texto: datos.avisar && !guardada?.avisoCerrado ? '¿Publicarla ahora? El aviso sale en los próximos 5 minutos.' : '¿Publicarla ahora?', boton: 'Sí, publicar', si: () => void mandar('publicar') },
    borrador: { texto: 'Deja de estar publicada. Sus comentarios y me gusta se guardan.', boton: 'Volver a borrador', si: () => void mandar('borrador') },
    borrar: { texto: 'Se borra para siempre, con sus comentarios y me gusta.', boton: 'Sí, borrar', si: () => void borrar() },
    salir: { texto: 'Hay cambios sin guardar.', boton: 'Salir sin guardar', si: onVolver },
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => (sucio ? setPregunta('salir') : onVolver())} disabled={trabado}
          className="inline-flex items-center gap-1.5 text-sm text-[#A0A0B0] hover:text-white">
          <ArrowLeft size={15} /> Todas las noticias
        </button>
        <Estado estado={estado} />
        <span className="text-xs text-[#A0A0B0]">
          {guardada?.publicadaEn && estado !== 'borrador' && `${estado === 'programada' ? 'Sale el' : 'Salió el'} ${fechaLarga(guardada.publicadaEn)} · `}
          {sucio ? 'Con cambios sin guardar' : guardada ? 'Todo guardado' : 'Nueva'}
        </span>
        {estado === 'publicada' && guardada && (
          <a href={`/noticias/${guardada.slug}`} target="_blank" className="text-sm font-semibold text-[#FFFD02] hover:underline">Ver en el sitio</a>
        )}
        <button type="button" onClick={() => setPrevia(p => !p)} className="text-sm font-semibold text-[#FFFD02] hover:underline">
          {previa ? 'Seguir editando' : 'Vista previa'}
        </button>
      </div>

      {previa && (
        <div className="rounded-2xl border border-[#2A2A3A] bg-[#0A0A0F] p-5 sm:p-8">
          <ArticuloNoticia n={datos} fecha={guardada?.publicadaEn ?? deHoraArgentina(cuando)} enlaces={false} />
        </div>
      )}

      {/* Oculto y no desmontado: la vista previa no corta una foto que se está subiendo. */}
      <div className={previa ? 'hidden' : 'space-y-5'}>
        <Bloque titulo="Texto">
          <Campo label="Título" ayuda={`${datos.titulo.length} de ${LARGO.titulo}`}>
            <input value={datos.titulo} onChange={e => poner({ titulo: e.target.value })} maxLength={LARGO.titulo} className={`${input} text-base font-semibold`} />
          </Campo>
          <Campo label="Noticia" ayuda={
            <span className={fueraDeLargo ? 'text-amber-300' : ''}>
              {palabras} {palabras === 1 ? 'palabra' : 'palabras'}{fueraDeLargo && ` · lo ideal es entre ${PALABRAS_MIN} y ${PALABRAS_MAX}`}
            </span>
          }>
            <textarea value={datos.cuerpo} onChange={e => poner({ cuerpo: e.target.value })} maxLength={LARGO.cuerpo} rows={14}
              placeholder="Dejá una línea en blanco entre párrafos." className={`${input} leading-relaxed`} />
          </Campo>
          <Campo label="Pregunta para el debate" ayuda={`${datos.pregunta.length} de ${LARGO.pregunta}`}>
            <input value={datos.pregunta} onChange={e => poner({ pregunta: e.target.value })} maxLength={LARGO.pregunta} className={input} />
          </Campo>
        </Bloque>

        <Bloque titulo="De quién habla">
          <Etiquetas valor={datos.etiquetas} onCambio={etiquetas => poner({ etiquetas })} />
        </Bloque>

        <Bloque titulo="Foto principal">
          <FotoNoticia foto={datos.foto} credito={datos.fotoCredito} etiquetas={datos.etiquetas}
            onFoto={foto => poner({ foto })} onCredito={fotoCredito => poner({ fotoCredito })} onSubiendo={setSubiendo} />
        </Bloque>

        <Bloque titulo="Fuente (cuando corresponda)">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo label="Nombre">
              <input value={datos.fuenteNombre} onChange={e => poner({ fuenteNombre: e.target.value })} maxLength={LARGO.fuenteNombre} placeholder="Variety" className={input} />
            </Campo>
            <Campo label="Link">
              <input type="url" value={datos.fuenteUrl} onChange={e => poner({ fuenteUrl: e.target.value })} maxLength={LARGO.fuenteUrl} placeholder="https://…" className={input} />
            </Campo>
          </div>
        </Bloque>
      </div>

      <AvisoAlCelular avisar={datos.avisar} onCambio={avisar => poner({ avisar })} guardada={guardada}
        sale={estado === 'publicada' ? guardada!.publicadaEn : deHoraArgentina(cuando)} />

      <Bloque titulo="Guardar y publicar">
        {error && <p role="alert" className="flex gap-2 text-sm text-red-300"><AlertCircle size={16} className="mt-0.5 shrink-0" />{error}</p>}
        {falta.length > 0 && <p className="text-xs text-[#A0A0B0]">Para que salga falta {new Intl.ListFormat('es').format(falta)}.</p>}

        {pregunta ? (
          <div role="alertdialog" aria-label={PREGUNTAS[pregunta].texto} className="flex flex-wrap items-center gap-3 rounded-xl border border-[#FFFD02]/40 bg-[#0A0A0F] p-4">
            <p className="mr-auto text-sm text-white">{PREGUNTAS[pregunta].texto}</p>
            <button type="button" onClick={() => setPregunta(null)} className={botonGris}>Cancelar</button>
            <button type="button" onClick={PREGUNTAS[pregunta].si} className={botonAmarillo}>{PREGUNTAS[pregunta].boton}</button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={() => void mandar('guardar')} disabled={trabado || !sucio || !datos.titulo.trim() || (estado !== 'borrador' && falta.length > 0)}
                className={estado === 'borrador' ? botonGris : botonAmarillo}>
                {ocupado === 'guardar' && <Loader2 size={15} className="animate-spin" />}
                {estado === 'borrador' ? 'Guardar borrador' : 'Guardar cambios'}
              </button>
              {estado !== 'publicada' && (
                <button type="button" onClick={() => setPregunta('publicar')} disabled={trabado || falta.length > 0} className={botonAmarillo}>
                  {ocupado === 'publicar' && <Loader2 size={15} className="animate-spin" />}
                  Publicar ahora
                </button>
              )}
              {estado !== 'borrador' && (
                <button type="button" onClick={() => (estado === 'publicada' ? setPregunta('borrador') : void mandar('borrador'))} disabled={trabado} className={botonGris}>
                  {estado === 'publicada' ? 'Volver a borrador' : 'Cancelar la programación'}
                </button>
              )}
              {guardada && (
                <button type="button" onClick={() => setPregunta('borrar')} disabled={trabado}
                  className="ml-auto inline-flex items-center gap-1.5 px-2 text-sm text-red-300 hover:text-red-200 disabled:opacity-40">
                  <Trash2 size={15} /> Borrar
                </button>
              )}
            </div>
            {!yaSalio && (
              <div className="flex flex-wrap items-end gap-3 border-t border-[#2A2A3A] pt-4">
                <div className="w-full sm:w-64">
                  <Campo label="Programar (hora de Argentina)">
                    <input type="datetime-local" value={cuando} onChange={e => { setCuando(e.target.value); setError(null) }} className={`${input} [color-scheme:dark]`} />
                  </Campo>
                </div>
                <button type="button" onClick={() => void mandar('programar')} disabled={trabado || !cuando || falta.length > 0} className={botonGris}>
                  {ocupado === 'programar' && <Loader2 size={15} className="animate-spin" />}
                  {estado === 'programada' ? 'Cambiar la hora' : 'Programar'}
                </button>
              </div>
            )}
          </>
        )}
      </Bloque>
    </div>
  )
}
