// SERVER-ONLY — lo que leen las páginas públicas de noticias.

import { createServerClient } from '@/lib/supabase-server'
import type { Etiqueta, Foto, TipoEtiqueta } from '@/lib/noticias'

/**
 * Se lee con la clave pública: la RLS es la que esconde los borradores y las
 * programadas (`supabase-noticias-2026-12-30.sql`).
 *
 * Si la base falla se reintenta una vez, y después tira: es mejor la página de
 * error que un listado vacío o un "no existe" falso. Con el `loading.tsx` raíz
 * esa página sale con 200, así que puede quedar en la CDN hasta 10 minutos.
 */
async function leer<T>(consulta: () => PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  let { data, error } = await consulta()
  if (error) {
    await new Promise(listo => setTimeout(listo, 400));
    ({ data, error } = await consulta())
  }
  if (error) throw new Error(`noticias: ${error.message}`)
  return data
}

/** La etiqueta de la CDN de todo lo de noticias (`next.config.ts`). Se purga al publicar, editar o borrar. */
export const TAG_NOTICIAS = 'noticias'
export const POR_PAGINA = 24
/** La imagen de compartir de una noticia, en la CDN. */
export const tagImagenNoticia = (slug: string) => `noticia-imagen-${slug}`
/**
 * La ficha de una película, serie o persona en la CDN (`next.config.ts`). En
 * películas y series es la misma etiqueta que `tagFicha`; la de persona la
 * llevan `/actor` y `/director`, sólo en castellano.
 */
export const tagFichaConNoticias = (tipo: TipoEtiqueta, tmdbId: number) => `ficha-${tipo}-${tmdbId}`
const MAX_EN_FICHA = 12

export interface NoticiaFicha { id: string; slug: string; titulo: string; foto: Foto; publicadaEn: string }
export interface NoticiaTarjeta extends NoticiaFicha { bajada: string }

export interface NoticiaPublica extends NoticiaTarjeta {
  cuerpo: string; pregunta: string; fotoCredito: string; fuenteNombre: string; fuenteUrl: string
  etiquetas: Etiqueta[]; actualizadaEn: string
}

interface Fila {
  id: string; slug: string; titulo: string; cuerpo: string; publicada_en: string
  foto_origen: Foto['origen']; foto_ruta: string; foto_ancho: number; foto_alto: number
}
type FilaEntera = Fila & {
  pregunta: string; foto_credito: string | null; fuente_nombre: string | null; fuente_url: string | null; actualizada_en: string
  noticia_etiquetas: { tipo: TipoEtiqueta; tmdb_id: number; nombre: string; imagen: string | null; anio: number | null; orden: number }[]
}

const COLUMNAS_FICHA = 'id, slug, titulo, publicada_en, foto_origen, foto_ruta, foto_ancho, foto_alto'
const COLUMNAS = `${COLUMNAS_FICHA}, cuerpo` as const

/** El comienzo del texto en una línea, sin cortar palabras. */
export function bajadaDe(cuerpo: string, max = 155): string {
  const s = cuerpo.replace(/\s+/g, ' ').trim()
  if (s.length <= max) return s
  const corto = s.slice(0, max)
  return `${corto.slice(0, Math.max(corto.lastIndexOf(' '), max - 30)).replace(/[\s,;:.]+$/, '')}…`
}

const aFicha = (f: Omit<Fila, 'cuerpo'>): NoticiaFicha => ({
  id: f.id, slug: f.slug, titulo: f.titulo, publicadaEn: f.publicada_en,
  foto: { origen: f.foto_origen, ruta: f.foto_ruta, ancho: f.foto_ancho, alto: f.foto_alto },
})
const aTarjeta = (f: Fila): NoticiaTarjeta => ({ ...aFicha(f), bajada: bajadaDe(f.cuerpo) })

/** Una página del listado, de la más nueva a la más vieja. */
export async function listarNoticias(pagina: number): Promise<{ noticias: NoticiaTarjeta[]; haySiguiente: boolean }> {
  const desde = (pagina - 1) * POR_PAGINA
  // Una de más, para saber si hay otra página sin contar todas.
  const data = await leer(() => createServerClient().from('noticias').select(COLUMNAS)
    .order('publicada_en', { ascending: false }).order('id').range(desde, desde + POR_PAGINA))
  const filas = (data ?? []) as Fila[]
  return { noticias: filas.slice(0, POR_PAGINA).map(aTarjeta), haySiguiente: filas.length > POR_PAGINA }
}

export async function leerNoticia(slug: string): Promise<NoticiaPublica | null> {
  if (!/^[a-z0-9-]{1,90}$/.test(slug)) return null
  const data = await leer(() => createServerClient().from('noticias')
    .select(`${COLUMNAS}, pregunta, foto_credito, fuente_nombre, fuente_url, actualizada_en, noticia_etiquetas(tipo, tmdb_id, nombre, imagen, anio, orden)`)
    .eq('slug', slug).maybeSingle())
  if (!data) return null
  const f = data as unknown as FilaEntera
  return {
    ...aTarjeta(f), cuerpo: f.cuerpo, pregunta: f.pregunta, fotoCredito: f.foto_credito ?? '',
    fuenteNombre: f.fuente_nombre ?? '', fuenteUrl: f.fuente_url ?? '',
    // La programada se escribió antes de salir: no puede figurar modificada antes de publicada.
    actualizadaEn: f.actualizada_en > f.publicada_en ? f.actualizada_en : f.publicada_en,
    etiquetas: [...f.noticia_etiquetas].sort((a, b) => a.orden - b.orden)
      .map(e => ({ tipo: e.tipo, tmdbId: e.tmdb_id, nombre: e.nombre, imagen: e.imagen, anio: e.anio })),
  }
}

/** Las últimas, sin la que se está leyendo. */
export async function otrasNoticias(id: string, cuantas: number): Promise<NoticiaTarjeta[]> {
  const data = await leer(() => createServerClient().from('noticias').select(COLUMNAS)
    .neq('id', id).order('publicada_en', { ascending: false }).order('id').limit(cuantas))
  return ((data ?? []) as Fila[]).map(aTarjeta)
}

/**
 * Qué fichas tienen noticias ("movie:603"). Va en la caché de datos de Vercel,
 * como la de recomendaciones (`lib/creator-recommendations.ts`): los bots
 * recorren miles de fichas por día y casi ninguna tiene noticias. La vence
 * `TAG_NOTICIAS` cuando sale o cambia una; el día es por las dudas.
 */
export async function conNoticias(): Promise<Set<string> | null> {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/noticias_etiquetadas`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    next: { tags: [TAG_NOTICIAS], revalidate: 86_400 },
  })
  return res.ok ? new Set((await res.json()) as string[]) : null
}

/** Las noticias de una ficha, de la más nueva a la más vieja. */
export async function leerNoticiasDeFicha(tipo: TipoEtiqueta, tmdbId: number): Promise<NoticiaFicha[]> {
  const claves = await conNoticias()
  if (claves && !claves.has(`${tipo}:${tmdbId}`)) return []
  const data = await leer(() => createServerClient().from('noticias').select(`${COLUMNAS_FICHA}, noticia_etiquetas!inner(tipo)`)
    .eq('noticia_etiquetas.tipo', tipo).eq('noticia_etiquetas.tmdb_id', tmdbId)
    .order('publicada_en', { ascending: false }).order('id').limit(MAX_EN_FICHA))
  return ((data ?? []) as unknown as Omit<Fila, 'cuerpo'>[]).map(aFicha)
}

/** Lo mismo para la web. Nunca tira: si algo falla, la ficha sale sin el carrusel. */
export async function noticiasDeFicha(tipo: TipoEtiqueta, tmdbId: number): Promise<NoticiaFicha[]> {
  try {
    return await leerNoticiasDeFicha(tipo, tmdbId)
  } catch (e) {
    console.error('[noticias] ficha:', (e as Error).message)
    return []
  }
}
