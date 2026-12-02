'use client'

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Idioma } from '@/lib/idioma'
import { textosWrapped, type WrappedExtremo, type WrappedPantalla, type WrappedPerfil, type WrappedPoster } from '@/lib/wrapped'
import s from './historias.module.css'

/**
 * El Wrapped en historias: una pantalla por dato. Avanza sola (la barra de
 * arriba se llena en DURACION y al terminar pasa a la siguiente), con un toque
 * a la derecha o la izquierda se pasa o se vuelve, manteniendo apretado se
 * pausa, y también con las flechas y la barra espaciadora. La última es la
 * tarjeta para compartir (`final`, armada en el servidor) y ahí se queda.
 *
 * Las pantallas llegan ya armadas (`armarPantallas` en lib/wrapped.ts): las
 * que no tienen datos ni están. Las animaciones son de CSS
 * (historias.module.css) y se apagan con `prefers-reduced-motion`.
 */

const DURACION_MS = 5500
/**
 * Alto que no es la pantalla de 9:16: el encabezado del sitio, el margen de
 * arriba de la página, las barras de progreso y un respiro abajo. Medido con
 * el encabezado de escritorio.
 */
const RESERVADO_PX = 150
/** Cuánto hay que mantener apretado para que sea pausa y no un toque. */
const PAUSA_MS = 220
const TMDB_IMG = 'https://image.tmdb.org/t/p'
const VIOLETA = '#8B5CF6'
const ROSA = '#EC4899'
const FONDO = '#0A0A0F'

/** Un fondo distinto para cada tipo de pantalla, todos de la misma familia. */
const FONDOS: Record<WrappedPantalla['tipo'], [string, string, string]> = {
  intro: [VIOLETA, ROSA, '#1A1033'],
  horas: ['#6366F1', VIOLETA, '#120F2E'],
  cantidad: [ROSA, '#F97316', '#2A0B1C'],
  genero: ['#14B8A6', VIOLETA, '#0B1F24'],
  persona: ['#F59E0B', ROSA, '#271405'],
  extremos: [VIOLETA, '#22D3EE', '#0D1530'],
  mes: ['#10B981', '#6366F1', '#0A2018'],
  comunidad: [ROSA, VIOLETA, '#22091A'],
  final: [VIOLETA, ROSA, FONDO],
}

function fondo(tipo: WrappedPantalla['tipo']): string {
  const [a, b, c] = FONDOS[tipo]
  return [
    `radial-gradient(ellipse 90% 55% at 0% 0%, ${a}70 0%, transparent 70%)`,
    `radial-gradient(ellipse 90% 55% at 100% 100%, ${b}60 0%, transparent 70%)`,
    `linear-gradient(160deg, ${c} 0%, ${FONDO} 50%, ${c} 100%)`,
  ].join(', ')
}

const retraso = (seg: number) => ({ '--retraso': `${seg}s` }) as CSSProperties

const degradeTexto: CSSProperties = {
  background: `linear-gradient(100deg, #FFFFFF 10%, #F5D0FE 50%, ${ROSA} 100%)`,
  WebkitBackgroundClip: 'text',
  backgroundClip: 'text',
  color: 'transparent',
}

interface Props {
  pantallas: WrappedPantalla[]
  perfil: WrappedPerfil
  anio: number
  idioma: Idioma
  /** La tarjeta para compartir: la última pantalla. */
  final: ReactNode
}

export default function Historias({ pantallas, perfil, anio, idioma, final }: Props) {
  const t = textosWrapped(idioma)
  const [actual, setActual] = useState(0)
  const [pausada, setPausada] = useState(false)
  const apretado = useRef<{ timer: ReturnType<typeof setTimeout> | null; fuePausa: boolean }>({ timer: null, fuePausa: false })
  const ultima = pantallas.length - 1
  const pantalla = pantallas[actual]
  const enFinal = actual === ultima

  const ir = useCallback((i: number) => {
    setActual(Math.max(0, Math.min(ultima, i)))
  }, [ultima])

  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if (e.key === 'ArrowRight') ir(actual + 1)
      else if (e.key === 'ArrowLeft') ir(actual - 1)
      else if (e.key === ' ' && !enFinal) {
        e.preventDefault()
        setPausada(p => !p)
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [actual, enFinal, ir])

  // Mantener apretado pausa; soltar sigue. Un toque corto navega (onClick de las zonas).
  function alApretar() {
    if (enFinal) return
    apretado.current.fuePausa = false
    apretado.current.timer = setTimeout(() => {
      apretado.current.fuePausa = true
      setPausada(true)
    }, PAUSA_MS)
  }
  function alSoltar() {
    if (apretado.current.timer) clearTimeout(apretado.current.timer)
    apretado.current.timer = null
    if (apretado.current.fuePausa) setPausada(false)
  }
  function tocar(destino: number) {
    // Si fue para pausar, soltar no navega.
    if (apretado.current.fuePausa) {
      apretado.current.fuePausa = false
      return
    }
    ir(destino)
  }

  return (
    // `pausada` envuelve las barras: pausa la animación de la activa (historias.module.css).
    // El ancho también depende del alto de la ventana, para que la pantalla (y
    // la tarjeta final) de 9:16 entre entera sin bajar en una computadora.
    <div
      className={`flex flex-col gap-3 select-none ${pausada ? s.pausada : ''}`}
      style={{ width: `min(100%, 420px, calc((100dvh - ${RESERVADO_PX}px) * 9 / 16))` }}
    >
      {/* Barras de progreso */}
      <div className="flex gap-1.5 px-1" aria-hidden>
        {pantallas.map((p, i) => (
          <div key={i} className="h-1 flex-1 rounded-full bg-white/20 overflow-hidden">
            {i < actual || (i === actual && enFinal) ? (
              <div className="h-full w-full bg-white" />
            ) : i === actual ? (
              <div
                key={`activa-${actual}`}
                className={`h-full w-full bg-white origin-left ${s.barraActiva}`}
                style={{ '--duracion': `${DURACION_MS}ms` } as CSSProperties}
                onAnimationEnd={() => ir(actual + 1)}
              />
            ) : null}
          </div>
        ))}
      </div>

      <section
        className="relative w-full"
        style={{ containerType: 'inline-size' }}
        aria-roledescription={idioma === 'en' ? 'story' : 'historia'}
        aria-label={`${actual + 1} / ${pantallas.length}`}
        onPointerDown={alApretar}
        onPointerUp={alSoltar}
        onPointerLeave={alSoltar}
        onPointerCancel={alSoltar}
        onContextMenu={e => e.preventDefault()}
      >
        {enFinal ? (
          <div key="final">{final}</div>
        ) : (
          <div
            key={actual}
            className={`relative w-full overflow-hidden flex flex-col text-white ${s.fondo}`}
            style={{
              aspectRatio: '9 / 16',
              borderRadius: '5cqw',
              background: fondo(pantalla.tipo),
              padding: '9cqw 7cqw 7cqw',
              boxShadow: `0 0 0 1px rgba(255,255,255,0.08), 0 20px 60px -20px ${VIOLETA}80`,
            }}
          >
            <Encabezado anio={anio} />
            <div className="flex-1 flex flex-col justify-center">
              <Contenido pantalla={pantalla} perfil={perfil} anio={anio} idioma={idioma} />
            </div>
            <span className={`font-bold ${s.entra}`} style={{ fontSize: '3.6cqw', ...retraso(0.9) }}>glynbox.com</span>
          </div>
        )}

        {/* Zonas para tocar: izquierda vuelve, el resto avanza. En la tarjeta final no hay. */}
        {!enFinal && (
          <>
            <button
              type="button"
              aria-label={t.historias.anterior}
              className="absolute inset-y-0 left-0 w-[30%] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/60 rounded-l-[5cqw]"
              onClick={() => tocar(actual - 1)}
            />
            <button
              type="button"
              aria-label={t.historias.siguiente}
              className="absolute inset-y-0 right-0 w-[70%] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/60 rounded-r-[5cqw]"
              onClick={() => tocar(actual + 1)}
            />
            <button
              type="button"
              aria-label={pausada ? t.historias.seguir : t.historias.pausar}
              className="absolute top-[3cqw] right-[3cqw] z-10 flex items-center justify-center rounded-full bg-black/30 text-white"
              style={{ width: '9cqw', height: '9cqw', fontSize: '3.6cqw' }}
              onPointerDown={e => e.stopPropagation()}
              onClick={() => setPausada(p => !p)}
            >
              {pausada ? '▶' : '❚❚'}
            </button>
          </>
        )}
      </section>

      {enFinal && pantallas.length > 1 && (
        <button
          type="button"
          onClick={() => { setPausada(false); ir(0) }}
          className="text-center text-sm text-white/60 hover:text-white/90 transition-colors py-1"
        >
          ↺ {t.historias.deNuevo}
        </button>
      )}
    </div>
  )
}

function Encabezado({ anio }: { anio: number }) {
  return (
    <div className="flex items-center justify-between" style={{ paddingRight: '11cqw' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="Glynbox" style={{ height: '6cqw', width: 'auto' }} />
      <span
        className="font-bold tracking-wider"
        style={{
          fontSize: '3cqw', padding: '1.2cqw 3cqw', borderRadius: '99px',
          background: `linear-gradient(90deg, ${VIOLETA}, ${ROSA})`,
        }}
      >
        WRAPPED {anio}
      </span>
    </div>
  )
}

function Contenido({ pantalla, perfil, anio, idioma }: {
  pantalla: WrappedPantalla; perfil: WrappedPerfil; anio: number; idioma: Idioma
}) {
  const t = textosWrapped(idioma)
  const h = t.historias
  const u = perfil.username
  const chico = { fontSize: '5.2cqw', color: 'rgba(255,255,255,0.8)' }
  const nota = { fontSize: '3.4cqw', color: 'rgba(255,255,255,0.6)', lineHeight: 1.35 }

  switch (pantalla.tipo) {
    case 'intro':
      return (
        <div className="flex flex-col items-center text-center" style={{ gap: '5cqw' }}>
          {perfil.avatar_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={perfil.avatar_url} alt=""
              className={`rounded-full object-cover ${s.foto}`}
              style={{ width: '32cqw', height: '32cqw', border: '1cqw solid rgba(255,255,255,0.25)' }}
            />
          )}
          <h1 className={`font-extrabold ${s.grande}`} style={{ fontSize: '9cqw', lineHeight: 1.1, ...degradeTexto }}>
            {h.intro(u, anio)}
          </h1>
          <p className={s.entra} style={{ ...nota, ...retraso(0.7) }}>{h.introAyuda}</p>
        </div>
      )

    case 'horas':
      return (
        <div className="flex flex-col" style={{ gap: '2cqw' }}>
          <span className={s.entra} style={chico}>{h.horasAntes(u)}</span>
          <span className={`font-extrabold leading-none ${s.grande}`} style={{ fontSize: pantalla.horas >= 1000 ? '24cqw' : '32cqw', letterSpacing: '-0.04em', ...degradeTexto }}>
            {t.num(pantalla.horas)}
          </span>
          <span className={`font-bold ${s.entra}`} style={{ fontSize: '8cqw', ...retraso(0.35) }}>{h.horas(pantalla.horas)}</span>
          <span className={s.entra} style={{ ...chico, ...retraso(0.5) }}>{h.horasDespues}</span>
          {pantalla.estimadas > 0 && (
            <span className={s.entra} style={{ ...nota, marginTop: '4cqw', ...retraso(0.8) }}>{h.horasEstimado(pantalla.estimadas)}</span>
          )}
        </div>
      )

    case 'cantidad': {
      const soloSeries = pantalla.peliculas === 0
      const n = soloSeries ? pantalla.series : pantalla.peliculas
      return (
        <div className="flex flex-col" style={{ gap: '2cqw' }}>
          <span className={s.entra} style={chico}>{h.cantidadAntes(u)}</span>
          <span className={`font-extrabold leading-none ${s.grande}`} style={{ fontSize: n >= 1000 ? '24cqw' : '32cqw', letterSpacing: '-0.04em', ...degradeTexto }}>
            {t.num(n)}
          </span>
          <span className={`font-bold ${s.entra}`} style={{ fontSize: '8cqw', ...retraso(0.35) }}>
            {soloSeries ? h.series(n) : h.peliculas(n)}
          </span>
          {!soloSeries && pantalla.series > 0 && (
            <span className={s.entra} style={{ ...chico, ...retraso(0.55) }}>{h.ySeries(pantalla.series)}</span>
          )}
        </div>
      )
    }

    case 'genero':
      return (
        <div className="flex flex-col" style={{ gap: '3cqw' }}>
          <span className={s.entra} style={chico}>{h.genero}</span>
          <span className={`font-extrabold ${s.grande}`} style={{ fontSize: pantalla.nombre.length > 12 ? '12cqw' : '16cqw', lineHeight: 1.05, ...degradeTexto }}>
            {pantalla.nombre}
          </span>
          <FilaPosters posters={pantalla.posters} demora={0.5} />
        </div>
      )

    case 'persona':
      return (
        <div className="flex flex-col items-center text-center" style={{ gap: '3cqw' }}>
          <span className={s.entra} style={chico}>{h.persona[pantalla.rol]}</span>
          <div
            className={`overflow-hidden rounded-full ${s.foto}`}
            style={{
              width: pantalla.persona.posters.length ? '40cqw' : '52cqw',
              height: pantalla.persona.posters.length ? '40cqw' : '52cqw',
              border: '1.2cqw solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.08)', ...retraso(0.2),
            }}
          >
            {pantalla.persona.foto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`${TMDB_IMG}/w342${pantalla.persona.foto}`} alt={pantalla.persona.nombre} className="w-full h-full object-cover" />
            ) : (
              <span className="w-full h-full flex items-center justify-center font-extrabold" style={{ fontSize: '18cqw' }} aria-hidden>
                {pantalla.persona.nombre.slice(0, 1)}
              </span>
            )}
          </div>
          <span className={`font-extrabold ${s.grande}`} style={{ fontSize: '9.5cqw', lineHeight: 1.1, ...retraso(0.45) }}>{pantalla.persona.nombre}</span>
          <span className={s.entra} style={{ ...chico, ...retraso(0.65) }}>{h.enTitulos(pantalla.persona.titulos, pantalla.rol)}</span>
          <FilaPosters posters={pantalla.persona.posters} demora={0.8} />
        </div>
      )

    case 'extremos':
      return (
        <div className="flex flex-col" style={{ gap: '5cqw' }}>
          <span className={`font-bold ${s.entra}`} style={{ fontSize: '7cqw', lineHeight: 1.15 }}>{h.extremos}</span>
          <div className="grid grid-cols-2" style={{ gap: '4cqw' }}>
            <Poster extremo={pantalla.mejor} etiqueta={h.mejor} demora={0.2} idioma={idioma} />
            <Poster extremo={pantalla.peor} etiqueta={h.peor} demora={0.45} idioma={idioma} />
          </div>
        </div>
      )

    case 'mes':
      return (
        <div className="flex flex-col" style={{ gap: '3cqw' }}>
          <span className={s.entra} style={chico}>{h.mes}</span>
          <span className={`font-extrabold ${s.grande}`} style={{ fontSize: '15cqw', lineHeight: 1.05, ...degradeTexto }}>
            {h.nombreMes(pantalla.mes)}
          </span>
          <span className={s.entra} style={{ ...chico, ...retraso(0.45) }}>{h.mesCantidad(pantalla.cantidad)}</span>
          <FilaPosters posters={pantalla.posters} demora={0.6} />
        </div>
      )

    case 'comunidad':
      return (
        <div className="flex flex-col" style={{ gap: '2cqw' }}>
          <span className={s.entra} style={chico}>{h.comunidadAntes}</span>
          <span className={`font-extrabold leading-none ${s.grande}`} style={{ fontSize: '30cqw', letterSpacing: '-0.04em', ...degradeTexto }}>
            {h.comunidad(pantalla.masQue)}
          </span>
          <span className={s.entra} style={{ ...chico, ...retraso(0.45) }}>{h.comunidadDespues}</span>
        </div>
      )

    case 'final':
      return null
  }
}

/** Hasta 4 pósters en fila, entrando de a uno. Sin pósters, nada. */
function FilaPosters({ posters, demora }: { posters: WrappedPoster[]; demora: number }) {
  if (posters.length === 0) return null
  return (
    <div className="grid w-full grid-cols-4" style={{ gap: '2.5cqw', marginTop: '3cqw' }}>
      {posters.slice(0, 4).map((p, i) => (
        <div
          key={p.poster_path}
          className={`overflow-hidden ${s.foto}`}
          style={{ aspectRatio: '2 / 3', borderRadius: '2cqw', background: 'rgba(255,255,255,0.08)', ...retraso(demora + i * 0.12) }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${TMDB_IMG}/w185${p.poster_path}`} alt={p.titulo ?? ''} title={p.titulo ?? undefined} className="w-full h-full object-cover" />
        </div>
      ))}
    </div>
  )
}

function Poster({ extremo, etiqueta, demora, idioma }: { extremo: WrappedExtremo; etiqueta: string; demora: number; idioma: Idioma }) {
  const t = textosWrapped(idioma)
  return (
    <div className="flex flex-col" style={{ gap: '2cqw' }}>
      <span className={`font-semibold ${s.entra}`} style={{ fontSize: '3.8cqw', color: 'rgba(255,255,255,0.7)', ...retraso(demora) }}>{etiqueta}</span>
      <div
        className={`overflow-hidden ${s.foto}`}
        style={{ aspectRatio: '2 / 3', borderRadius: '3cqw', background: 'rgba(255,255,255,0.08)', ...retraso(demora) }}
      >
        {extremo.poster_path && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`${TMDB_IMG}/w342${extremo.poster_path}`} alt={extremo.titulo ?? ''} className="w-full h-full object-cover" />
        )}
      </div>
      <span className={`font-bold ${s.entra}`} style={{ fontSize: '4.2cqw', lineHeight: 1.2, ...retraso(demora + 0.2) }}>
        {extremo.titulo}
      </span>
      <span className={`font-extrabold ${s.entra}`} style={{ fontSize: '5.5cqw', ...retraso(demora + 0.3) }}>
        {t.num(extremo.puntaje, Number.isInteger(extremo.puntaje) ? 0 : 1)} <span style={{ color: '#FFFD02' }}>★</span>
      </span>
    </div>
  )
}
