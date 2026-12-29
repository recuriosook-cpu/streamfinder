// SERVER-ONLY — lee con la service role.

import { cache } from 'react'
import { diaArgentina } from './cron-tmdb'
import { PAGINAS_ESTRENOS, type PaginaEstrenos } from './estrenos-paginas'
import { getAdminClient } from './service-role'
import { localeDe, tr, type Idioma } from './idioma'
import { titulosEn } from './titulos-idioma'

/**
 * Los datos de `/estrenos` y `/estrenos/[plataforma]/[pais]`: lo que llegó a
 * cada plataforma en los últimos 7 días, de la foto diaria del catálogo
 * (`lib/catalogo.ts`, tablas de supabase-estrenos-2026-12.sql).
 *
 * Si la base falla, tiran: con ISR, Next se queda con la última página buena.
 */

/** Cuántos lista cada página (y cuántos se piden en portugués). Prime Video suma cientos en una semana: van los más nuevos. */
export const MAXIMO_EN_LISTA = 100

/** Con menos que esto en la semana, la página va `noindex` y fuera del sitemap. */
export const MIN_TITULOS_INDEXABLE = 5
/** Si la foto tiene más días que esto, "esta semana" ya no es cierto: `noindex`. */
const DIAS_VENCIDA = 3

const DIA_MS = 864e5
const sumarDias = (dia: string, n: number) => new Date(Date.parse(dia) + n * DIA_MS).toISOString().slice(0, 10)

interface Estado {
  /** El día de la primera foto. */
  primera: string | null
  /** El día de la última. */
  hasta: string | null
  /** El de la última del más atrasado, entre cine y series. */
  al_dia: string | null
  /** 2 cuando están las dos fotos, la de cine y la de series. */
  partes: number
}

/**
 * Si la semana que se muestra está medida entera: la primera foto no tiene
 * llegadas, así que hacen falta 7 días más.
 */
export function semanaCompleta(e: Estado): boolean {
  return !!e.primera && !!e.al_dia && e.partes === 2 && sumarDias(e.primera, 7) <= e.al_dia
}

export function esIndexableEstrenos(e: Estado, titulos: number, hoy = diaArgentina()): boolean {
  return titulos >= MIN_TITULOS_INDEXABLE && semanaCompleta(e) && sumarDias(e.al_dia!, DIAS_VENCIDA) >= hoy
}

export interface TituloEstreno {
  tipo: 'movie' | 'tv'
  id: number
  /** El día en que se vio por primera vez en la plataforma (Argentina). */
  dia: string
  titulo: string
  poster: string
  /** Estreno original o primera emisión. */
  fecha: string
  notas: number
  promedio: number | null
  ver_despues: number
}

export interface SemanaEstrenos extends Estado {
  titulos: TituloEstreno[]
  desde: string
  fin: string
  completa: boolean
  indexable: boolean
}

/** `cache`: la metadata y la página piden lo mismo en el mismo render. */
export const semanaDe = cache(async (plataforma: string, codigoPais: string, idioma: Idioma = 'es'): Promise<SemanaEstrenos> => {
  const { data, error } = await getAdminClient().rpc('estrenos_pagina', { p_plataforma: plataforma, p_pais: codigoPais }, { get: true })
  if (error) throw new Error(`estrenos_pagina: ${error.message}`)
  const d = data as Estado & { titulos: TituloEstreno[] }
  if (idioma !== 'es') {
    // La foto del catálogo guarda los títulos en castellano.
    const esperada = d.titulos.reduce<TituloEstreno[]>((max, t) => (t.ver_despues > (max[0]?.ver_despues ?? 0) ? [t] : max), [])
    const tmdb = await titulosEn([...d.titulos.slice(0, MAXIMO_EN_LISTA), ...esperada], idioma)
    d.titulos = d.titulos.map(t => {
      const x = tmdb[`${t.tipo}/${t.id}`]
      return x ? { ...t, titulo: x.titulo, poster: x.poster ?? t.poster } : t
    })
  }
  const fin = d.hasta ?? diaArgentina()
  return {
    ...d, fin, desde: sumarDias(fin, -6),
    completa: semanaCompleta(d),
    indexable: esIndexableEstrenos(d, d.titulos.length),
  }
})

export interface PaginaConEstado { pagina: PaginaEstrenos; titulos: number; indexable: boolean; hasta: string | null }

export const indiceEstrenos = cache(async (): Promise<PaginaConEstado[]> => {
  const { data, error } = await getAdminClient().rpc('estrenos_indice', {}, { get: true })
  // El índice se genera en el build: con la base caída sale sin números (y
  // `noindex`) hasta la hora siguiente, en vez de frenar el deploy.
  const enBuild = process.env.NEXT_PHASE === 'phase-production-build'
  if (error && !enBuild) throw new Error(`estrenos_indice: ${error.message}`)
  const filas = (error ? [] : data) as (Estado & { plataforma: string; pais: string; titulos: number })[]
  return PAGINAS_ESTRENOS.map(pagina => {
    const f = filas.find(x => x.plataforma === pagina.plataforma.slug && x.pais === pagina.pais.codigo)
    return { pagina, titulos: f?.titulos ?? 0, indexable: !!f && esIndexableEstrenos(f, f.titulos), hasta: f?.hasta ?? null }
  })
})

// ── Fechas en texto ───────────────────────────────────────────────────────────

const enTexto = (dia: string, idioma: Idioma, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(localeDe(idioma), { ...o, timeZone: 'UTC' }).format(new Date(`${dia}T12:00:00Z`))

/** "2 al 8 de enero", "28 de diciembre al 3 de enero" ("2 a 8 de janeiro" en portugués, "January 2–8" en inglés). */
export function rangoSemana(desde: string, hasta: string, idioma: Idioma = 'es'): string {
  const mes = (d: string) => enTexto(d, idioma, { month: 'long' })
  const n = (d: string) => Number(d.slice(8))
  if (idioma === 'en') return `${mes(desde)} ${n(desde)}–${mes(desde) === mes(hasta) ? '' : `${mes(hasta)} `}${n(hasta)}`
  const al = tr(idioma, 'al', 'a')
  return mes(desde) === mes(hasta)
    ? `${n(desde)} ${al} ${n(hasta)} de ${mes(hasta)}`
    : `${n(desde)} de ${mes(desde)} ${al} ${n(hasta)} de ${mes(hasta)}`
}

/** "lunes 4 de enero" ("segunda-feira, 4 de janeiro" en portugués, "Monday, January 4" en inglés). */
export function diaLargo(dia: string, idioma: Idioma = 'es'): string {
  if (idioma === 'en') return enTexto(dia, idioma, { weekday: 'long', month: 'long', day: 'numeric' })
  return `${enTexto(dia, idioma, { weekday: 'long' })}${tr(idioma, '', ',')} ${Number(dia.slice(8))} de ${enTexto(dia, idioma, { month: 'long' })}`
}
