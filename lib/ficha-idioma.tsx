import type { ReactNode } from 'react'
import { nombreGenero } from '@/app/generos/[id]/genre-constants'
import { localeDe, rutaFicha, rutaTemporada, type Idioma } from '@/lib/idioma'

/**
 * Lo que necesitan las fichas para salir en castellano, inglés o portugués (ver
 * `lib/idioma.ts`): los textos fijos, los hreflang y los nombres de idioma.
 *
 * Los textos en castellano son exactamente los de siempre (y armados igual, con
 * los mismos nodos de texto en JSX): la ficha en castellano no cambia.
 */

const BASE = 'https://www.glynbox.com'

/** Los hreflang de las versiones de `idiomas`, con `x-default` en la de castellano. */
function hreflang(idiomas: Idioma[], ruta: (idioma: Idioma) => string): Record<string, string> {
  const url = (idioma: Idioma) => `${BASE}${ruta(idioma)}`
  return {
    ...(idiomas.includes('es') && { es: url('es') }),
    ...(idiomas.includes('en') && { en: url('en') }),
    ...(idiomas.includes('pt') && { 'pt-BR': url('pt') }),
    ...(idiomas.includes('es') && { 'x-default': url('es') }),
  }
}

/**
 * Los hreflang de una ficha, para `alternates.languages` de la metadata: sólo
 * las versiones indexables (`idiomas`, de `seoFicha`).
 */
export function alternativas(tipo: 'movie' | 'tv', id: number | string, idiomas: Idioma[]): Record<string, string> {
  return hreflang(idiomas, i => rutaFicha(i, tipo, id))
}

/** Lo mismo para una temporada (la regla del índice es una sola para los tres idiomas). */
export function alternativasTemporada(id: number | string, n: number | string): Record<string, string> {
  return hreflang(['es', 'en', 'pt'], i => rutaTemporada(i, id, n))
}

/** "Japanese" para 'ja' ("Japonês" en portugués). `undefined` si `Intl` no lo conoce. */
export function nombreIdioma(code: string, idioma: Idioma = 'en'): string | undefined {
  try {
    const n = new Intl.DisplayNames([localeDe(idioma)], { type: 'language' }).of(code)
    return n && n !== code ? n.charAt(0).toUpperCase() + n.slice(1) : undefined
  } catch {
    return undefined
  }
}

/**
 * El país de producción. TMDB los nombra siempre en inglés; en portugués se
 * traducen con el código ("United States of America" → "Estados Unidos").
 */
export function nombrePaisProduccion(c: { iso_3166_1?: string; name: string }, idioma: Idioma): string {
  if (idioma !== 'pt' || !c.iso_3166_1) return c.name
  try {
    return new Intl.DisplayNames(['pt-BR'], { type: 'region' }).of(c.iso_3166_1) ?? c.name
  } catch {
    return c.name
  }
}

/** El género como lo nombra el resto del sitio en portugués ("Suspense"); si no, el de TMDB. */
export function nombreGeneroFicha(g: { id: number; name: string }, idioma: Idioma): string {
  return (idioma === 'pt' && nombreGenero(g.id, 'pt')) || g.name
}

/** 1234 → "1.2K" ("1,2 mil" en portugués). */
export function cantidadCorta(n: number, idioma: Idioma): string {
  if (n < 1000) return String(n)
  const miles = (n / 1000).toFixed(1)
  return idioma === 'pt' ? `${miles.replace('.', ',')} mil` : `${miles}K`
}

/** 160000000 → "$160M" ("US$ 160 mi" en portugués). */
export function dinero(n: number, idioma: Idioma): string {
  if (idioma === 'pt') return n >= 1e9 ? `US$ ${(n / 1e9).toFixed(1).replace('.', ',')} bi` : `US$ ${(n / 1e6).toFixed(0)} mi`
  return n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : `$${(n / 1e6).toFixed(0)}M`
}

/** El estado de TMDB ("Ended") en portugués. */
export function estadoEnPortugues(status: string, tipo: 'movie' | 'tv'): string {
  const o = tipo === 'movie' ? 'o' : 'a'
  const ESTADOS: Record<string, string> = {
    Released: `Lançad${o}`, 'In Production': 'Em produção', 'Post Production': 'Pós-produção', Planned: `Planejad${o}`,
    Rumored: 'Em rumores', Canceled: `Cancelad${o}`, 'Returning Series': 'Em exibição', Ended: `Finalizad${o}`, Pilot: 'Piloto',
  }
  return ESTADOS[status] ?? status
}

/** La sinopsis de la ficha en inglés: sólo la de TMDB en inglés (sin ella, `null`). */
export function sinopsisEn(overview: string | null | undefined): { texto: string; ingles: boolean } | null {
  const texto = overview?.trim()
  return texto ? { texto, ingles: false } : null
}

export function textosFicha(idioma: Idioma) {
  if (idioma === 'en') {
    return {
      queVer: 'What to watch',
      sinImagen: 'No image',
      tituloOriginal: 'Original title: ',
      idioma: 'Language',
      pais: 'Country',
      red: 'Network',
      presupuesto: 'Budget',
      recaudacion: 'Box office',
      enGlynbox: 'On Glynbox',
      laVieron: (n: string): ReactNode => <>👁 {n} watched it</>,
      sinopsis: 'Overview',
      temporadas: (n: number): ReactNode => <>{n} season{n !== 1 ? 's' : ''}</>,
      serie: 'Series',
      creadores: 'Creators',
      creador: 'Creator',
    }
  }
  if (idioma === 'pt') {
    return {
      queVer: 'O que ver',
      sinImagen: 'Sem imagem',
      tituloOriginal: 'Título original: ',
      idioma: 'Idioma',
      pais: 'País',
      red: 'Emissora',
      presupuesto: 'Orçamento',
      recaudacion: 'Bilheteria',
      enGlynbox: 'No Glynbox',
      laVieron: (n: string): ReactNode => <>👁 {n} já viram</>,
      sinopsis: 'Sinopse',
      temporadas: (n: number): ReactNode => <>{n} temporada{n !== 1 ? 's' : ''}</>,
      serie: 'Série',
      creadores: 'Criadores',
      creador: 'Criação',
    }
  }
  return {
    queVer: 'Qué ver',
    sinImagen: 'Sin imagen',
    tituloOriginal: 'Título original: ',
    idioma: 'Idioma',
    pais: 'País',
    red: 'Red',
    presupuesto: 'Presupuesto',
    recaudacion: 'Recaudación',
    enGlynbox: 'En Glynbox',
    laVieron: (n: string): ReactNode => <>👁 {n} la vieron</>,
    sinopsis: 'Sinopsis',
    temporadas: (n: number): ReactNode => <>{n} temporada{n !== 1 ? 's' : ''}</>,
    serie: 'Serie',
    creadores: 'Creadores',
    creador: 'Creador/a',
  }
}
