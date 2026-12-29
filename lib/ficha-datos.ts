import { cache } from 'react'
import { createServerClient } from '@/lib/supabase-server'
import { getMovieDetails, getTVDetails } from '@/lib/tmdb'
import type { NotaGlynbox, ResenaFicha, ResenasIniciales } from '@/components/ReviewsSection'
import { FERLAGE_ID } from '@/lib/ferlage'
import { RESENA_COMPLETA, RESENA_DESTACADA, ordenarResenas } from '@/lib/lecturas'
import { esIndexable } from '@/lib/ficha-indexable'
import { tr, type Idioma } from '@/lib/idioma'

/**
 * Lo propio de Glynbox que la ficha manda ya escrito en el HTML: la nota de la
 * comunidad y las primeras reseñas. Antes lo pedía sólo el navegador y Google
 * veía una ficha igual a la de cualquier otro sitio con datos de TMDB.
 *
 * Con `cache()` de React: `generateMetadata` (la nota va en la descripción) y
 * la página lo piden una sola vez por render. La ficha queda 24 h en la CDN,
 * así que esto corre una vez por ficha y por día, no por visita; el cliente
 * igual vuelve a pedirlo al cargar, como antes.
 *
 * La nota, las vistas, "Ver después" y las listas salen de `ficha_glynbox`,
 * precalculada (supabase-ficha-glynbox-2026-12.sql); las reseñas, en vivo.
 */

type Tipo = 'movie' | 'tv'

/** Cuántas reseñas van en el HTML. El cliente después completa hasta 10. */
export const RESENAS_EN_HTML = 5

/** Una lista pública donde aparece el título (`ficha_glynbox.listas`). */
export interface ListaConTitulo { id: string; titulo: string; usuario: string; items: number }

/**
 * La fila de `ficha_glynbox`: lo propio de Glynbox del título, precalculado
 * cada 6 horas (supabase-ficha-glynbox-2026-12.sql). `null` si no tiene
 * ninguna actividad. Un error se tira: `null` quiere decir "nada propio" y
 * con eso la ficha sale `noindex`.
 */
export interface DatosGlynbox {
  /** Calificaciones reales: sin los toques del onboarding ni del modo deslizar. */
  notas: number
  promedio: number | null
  dist: Record<string, number>
  /** Reseñas con texto. */
  resenas: number
  /** De ésas, las escritas en Glynbox: sin las importadas de Letterboxd. */
  resenas_propias: number
  /** Reseñas con traducción al inglés (las de @Ferlageok). */
  resenas_en: number
  /** Reseñas con traducción al portugués (las de @Ferlageok). */
  resenas_pt: number
  recomendaciones: number
  ver_despues: number
  vistas: number
  listas_total: number
  listas: ListaConTitulo[]
  ultima_actividad: string | null
}

export const datosGlynbox = cache(async (tipo: Tipo, id: number): Promise<DatosGlynbox | null> => {
  const { data, error } = await createServerClient()
    .from('ficha_glynbox')
    // Todas: nombrar una columna que falte (`resenas_pt` antes de correr supabase-portugues-web-2026-12-28.sql)
    // dejaría a la ficha sin nota ni reseñas en los tres idiomas.
    .select('*')
    .eq('media_type', tipo).eq('media_id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  return { ...data, promedio: data.promedio == null ? null : Number(data.promedio) } as DatosGlynbox
})

/**
 * La nota de Glynbox con las calificaciones reales (ver `DatosGlynbox.notas`).
 * Antes se calculaba bajando las filas de `ratings`: contaba los toques del
 * onboarding y del modo deslizar (casi todas de 4 estrellas: Interstellar daba
 * 4,0 con 9.265 en lugar de 4,4 con 409) y PostgREST cortaba en 1.000 filas.
 */
export const notaGlynbox = cache(async (tipo: Tipo, id: number): Promise<NotaGlynbox | null> => {
  const d = await datosGlynbox(tipo, id)
  return notaDe(d)
})

export function notaDe(d: DatosGlynbox | null): NotaGlynbox | null {
  if (!d || d.notas <= 0 || d.promedio == null) return null
  const dist: Record<number, number> = {}
  for (const [k, v] of Object.entries(d.dist ?? {})) dist[Number(k)] = v
  return { avg: d.promedio, count: d.notas, dist }
}

/**
 * Las más recientes, con el mismo pedido que hace `ReviewsSection`: al completar
 * la lista no cambia el orden. Primero la destacada y la de @Ferlageok, aunque
 * sean más viejas.
 */
export const resenasIniciales = cache(async (tipo: Tipo, id: number): Promise<Omit<ResenasIniciales, 'stats'> | null> => {
  const supabase = createServerClient()
  const [lista, suya, destacada] = await Promise.all([
    supabase
      .from('reviews')
      .select(RESENA_COMPLETA, { count: 'exact' })
      .eq('media_id', id)
      .eq('media_type', tipo)
      .order('created_at', { ascending: false })
      .limit(RESENAS_EN_HTML),
    supabase
      .from('reviews')
      .select(RESENA_COMPLETA)
      .eq('media_id', id)
      .eq('media_type', tipo)
      .eq('user_id', FERLAGE_ID)
      .maybeSingle(),
    supabase
      .from('reviews')
      .select(RESENA_DESTACADA)
      .eq('media_id', id)
      .eq('media_type', tipo)
      .maybeSingle(),
  ])
  const { data: raw, error, count } = lista
  if (error) throw error
  if (!raw) return null
  type Fila = Omit<ResenaFicha, 'profile'>
  const filas = ordenarResenas(destacada.data as Fila | null, suya.data as Fila | null, raw as Fila[])
  const userIds = [...new Set(filas.map(r => r.user_id))]
  const perfiles = new Map<string, ResenaFicha['profile']>()
  if (userIds.length) {
    const { data } = await supabase.from('profiles').select('id, username, display_name, avatar_url').in('id', userIds)
    for (const p of (data ?? []) as ResenaFicha['profile'][]) perfiles.set(p.id, p)
  }
  return {
    reviews: filas.map(r => ({ ...r, profile: perfiles.get(r.user_id) ?? { id: r.user_id, username: null, display_name: null, avatar_url: null } })),
    total: count ?? filas.length,
  }
})

/**
 * Lo que la metadata de la ficha necesita para el índice: si esta versión va a
 * Google, los hreflang (`idiomas`: las versiones indexables, y ninguna si ésta
 * no lo es o es la única) y cuántas reseñas cuentan para el título en este idioma.
 */
export async function seoFicha(tipo: Tipo, id: number, idioma: Idioma): Promise<{
  indexable: boolean
  idiomas: Idioma[]
  resenas: number
}> {
  try {
    const d = await datosGlynbox(tipo, id)
    const indexable = esIndexable(d, idioma)
    const idiomas = (['es', 'en', 'pt'] as const).filter(i => esIndexable(d, i))
    return {
      indexable,
      idiomas: indexable && idiomas.length > 1 ? idiomas : [],
      resenas: tr(idioma, d?.resenas, d?.resenas_pt, d?.resenas_en) ?? 0,
    }
  } catch {
    // Si Supabase falla, ante la duda, indexable (si no, una ficha buena
    // quedaría `noindex` las 24 h que dura en la CDN) y sin hreflang.
    return { indexable: true, idiomas: [], resenas: 0 }
  }
}

/**
 * La sinopsis en castellano (o en portugués) o, si TMDB no tiene, la de inglés. `ingles` avisa
 * para marcar el párrafo con `lang="en"`.
 */
export const sinopsis = cache(async (tipo: Tipo, id: number, enSuIdioma: string | null | undefined): Promise<{ texto: string; ingles: boolean } | null> => {
  if (enSuIdioma?.trim()) return { texto: enSuIdioma.trim(), ingles: false }
  try {
    const en = await (tipo === 'movie' ? getMovieDetails(id, 'en-US') : getTVDetails(id, 'en-US'))
    const texto = (en?.overview as string | undefined)?.trim()
    return texto ? { texto, ingles: true } : null
  } catch {
    return null
  }
})
