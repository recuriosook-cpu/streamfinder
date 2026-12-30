import { getAllGuides } from '@/lib/guides'
import { ALL_PLATFORMS } from '@/lib/providers'
import { GENRE_NAMES } from '@/app/generos/[id]/genre-constants'
import { esResenaIndexable, filtroIndexable, MIN_ITEMS_LISTA } from '@/lib/ficha-indexable'
import { indiceEstrenos } from '@/lib/estrenos'
import { conIdioma } from '@/lib/idioma'

/**
 * Los sitemaps de glynbox.com. `/sitemap.xml` es un índice con cinco:
 *
 *   · páginas    — las fijas, guías, géneros, plataformas, los estrenos de la
 *                  semana (sólo las páginas indexables), listas públicas,
 *                  reseñas largas escritas en Glynbox y perfiles con reseñas.
 *   · actividad  — las fichas en castellano con algo propio de Glynbox
 *                  (`fichasIndexables`): reseñas escritas acá o
 *                  recomendaciones de creadores.
 *   · noticias   — las publicadas (`noticiasXml`), sólo en castellano.
 *   · en, pt     — las mismas, en inglés y en portugués (con la regla de cada uno).
 *
 * Sólo van páginas indexables: una ficha `noindex` en el sitemap es una
 * señal contradictoria. Hasta diciembre de 2026 había también uno con lo más
 * popular de TMDB en streaming (`sitemap-populares.xml`): fichas sin nada
 * propio que Google rastreaba y no indexaba.
 *
 * Son rutas dinámicas con cache de 24 h en la CDN (`respuestaXml`), no ISR:
 * ver la nota de `app/movie/[id]/ficha.tsx` sobre lo que costaron las
 * escrituras de ISR. Los pedidos van sin Data Cache por lo mismo.
 *
 * `lastmod` sólo donde hay una fecha cierta (última reseña o nota, la guía, la
 * lista). Poner la de hoy en todas haría que Google deje de creerle al
 * `lastmod` del sitio entero.
 */

export const BASE = 'https://www.glynbox.com'

export interface Entrada { url: string; lastmod?: string | Date }

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

// ── XML ──────────────────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const fecha = (d: string | Date) => new Date(d).toISOString()

export function urlset(entradas: Entrada[]): string {
  const filas = entradas.map(e =>
    `<url><loc>${esc(e.url)}</loc>${e.lastmod ? `<lastmod>${fecha(e.lastmod)}</lastmod>` : ''}</url>`)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${filas.join('\n')}\n</urlset>\n`
}

export function indice(sitemaps: string[]): string {
  const filas = sitemaps.map(s => `<sitemap><loc>${esc(s)}</loc></sitemap>`)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${filas.join('\n')}\n</sitemapindex>\n`
}

/** 24 h en la CDN de Vercel y 1 h en el navegador o el rastreador. */
export function respuestaXml(xml: string): Response {
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
      'Vercel-CDN-Cache-Control': 'max-age=86400',
    },
  })
}

// ── Pedidos ──────────────────────────────────────────────────────────────────

/**
 * Una tabla de Supabase entera, de a 1000 filas (el máximo de PostgREST).
 *
 * Pagina por `id` (`id=gt.<último>`) y no con `offset`: con offset la base
 * vuelve a recorrer todo lo anterior en cada página, y `ratings` (60.000
 * filas) tardaba 52 s. `select` tiene que incluir `id`.
 */
async function supabaseTodo<T extends { id: string }>(tabla: string, query: string, tramo = ''): Promise<T[]> {
  if (!SUPABASE_URL || !SUPABASE_KEY) return []
  const filas: T[] = []
  for (let ultimo: string | null = null; ;) {
    const desde = ultimo ? `&id=gt.${ultimo}` : ''
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${tabla}?${query}${tramo}${desde}&order=id&limit=1000`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
      cache: 'no-store',
    })
    if (!res.ok) throw new Error(`Supabase ${tabla}: ${res.status}`)
    const lote = (await res.json()) as T[]
    filas.push(...lote)
    if (lote.length < 1000) return filas
    ultimo = lote[lote.length - 1].id
  }
}

/** `fn` sobre cada elemento, de a `n` a la vez. */
async function enTandas<T, R>(xs: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const salida: R[] = []
  for (let i = 0; i < xs.length; i += n) salida.push(...(await Promise.all(xs.slice(i, i + n).map(fn))))
  return salida
}

const masReciente = (a: string | undefined, b: string | null | undefined) => (!a || (b && b > a) ? (b ?? a) : a)

// ── Páginas ──────────────────────────────────────────────────────────────────

// Sin /que-ver: es `noindex` (app/que-ver/page.tsx).
const FIJAS = ['', '/comunidad', '/listas', '/guias', '/sobre', '/contacto', '/descargar', '/ruleta', '/privacidad', '/terminos', '/soporte', '/anunciantes', '/eliminar-cuenta']

/** Las mismas en portugués y en inglés, sin comunidad ni listas: ahí el texto es de los usuarios, en castellano, y van `noindex`. */
const FIJAS_TRADUCIDAS = (['pt', 'en'] as const).flatMap(idioma =>
  FIJAS.filter(r => r !== '/comunidad' && r !== '/listas').map(r => conIdioma(idioma, r || '/')))

/** Perfiles con al menos estas reseñas: los demás son casi vacíos. */
const MIN_RESENAS_PERFIL = 3

export async function paginas(): Promise<Entrada[]> {
  const entradas: Entrada[] = [...FIJAS, ...FIJAS_TRADUCIDAS].map(r => ({ url: `${BASE}${r}` }))

  try {
    for (const g of getAllGuides()) {
      for (const pre of ['', '/pt', '/en']) entradas.push({ url: `${BASE}${pre}/guias/${g.slug}`, lastmod: g.updatedAt })
    }
  } catch { /* sin guías: sigue lo demás */ }

  for (const pre of ['', '/pt', '/en']) {
    for (const id of Object.keys(GENRE_NAMES)) entradas.push({ url: `${BASE}${pre}/generos/${id}` })
    for (const p of ALL_PLATFORMS) entradas.push({ url: `${BASE}${pre}/platform/${p.slug}` })
  }

  // Estrenos de la semana: las que esta semana tienen 5 títulos o más. Las
  // demás salen `noindex` y entran solas cuando los tienen.
  try {
    const estrenos = (await indiceEstrenos()).filter(e => e.indexable)
    const ultima = estrenos.reduce((max, e) => (e.hasta! > max ? e.hasta! : max), '')
    for (const pre of ['', '/pt', '/en']) {
      if (ultima) entradas.push({ url: `${BASE}${pre}/estrenos`, lastmod: ultima })
      for (const e of estrenos) entradas.push({ url: `${BASE}${pre}${e.pagina.ruta}`, lastmod: e.hasta! })
    }
  } catch (e) {
    console.error('[sitemap] estrenos:', e)
  }

  const [listas, resenas] = await Promise.all([
    supabaseTodo<{ id: string; updated_at: string | null; list_items: { count: number }[] }>(
      'lists', 'select=id,updated_at,list_items(count)&is_public=eq.true').catch(() => []),
    supabaseTodo<{ id: string; user_id: string; body: string | null; origen: string | null; updated_at: string | null; created_at: string }>(
      'reviews', 'select=id,user_id,body,origen,updated_at,created_at').catch(() => []),
  ])
  // Las de menos de MIN_ITEMS_LISTA títulos salen `noindex` (app/listas/[id]/layout.tsx).
  for (const l of listas) if ((l.list_items?.[0]?.count ?? 0) >= MIN_ITEMS_LISTA) entradas.push({ url: `${BASE}/listas/${l.id}`, lastmod: l.updated_at ?? undefined })
  for (const r of resenas) {
    if (esResenaIndexable(r)) entradas.push({ url: `${BASE}/review/${r.id}`, lastmod: r.updated_at ?? r.created_at })
  }

  // Perfiles: los que tienen reseñas suficientes y no ocultan su actividad.
  const porUsuario = new Map<string, { n: number; ultima: string | undefined }>()
  for (const r of resenas) {
    const u = porUsuario.get(r.user_id) ?? { n: 0, ultima: undefined }
    porUsuario.set(r.user_id, { n: u.n + 1, ultima: masReciente(u.ultima, r.updated_at ?? r.created_at) })
  }
  const ids = [...porUsuario].filter(([, u]) => u.n >= MIN_RESENAS_PERFIL).map(([id]) => id)
  if (ids.length) {
    const perfiles = await enTandas(
      Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100)), 3,
      lote => supabaseTodo<{ id: string; username: string | null; hide_activity: boolean | null }>(
        'profiles', `select=id,username,hide_activity&id=in.(${lote.join(',')})`).catch(() => []),
    )
    for (const p of perfiles.flat()) {
      if (p.username && !p.hide_activity) entradas.push({ url: `${BASE}/usuario/${encodeURIComponent(p.username)}`, lastmod: porUsuario.get(p.id)?.ultima })
    }
  }
  return entradas
}

// ── Noticias ─────────────────────────────────────────────────────────────────

const DOS_DIAS = 48 * 60 * 60 * 1000

/**
 * Todas las publicadas, con la clave pública (la RLS esconde las demás). El
 * bloque `news:news` va sólo en las de las últimas 48 horas: es lo que pide
 * Google Noticias. El listado entra cuando tiene algo.
 */
export async function noticiasXml(): Promise<string> {
  const filas = await supabaseTodo<{ id: string; slug: string; titulo: string; publicada_en: string; actualizada_en: string }>(
    'noticias', 'select=id,slug,titulo,publicada_en,actualizada_en')
  filas.sort((a, b) => b.publicada_en.localeCompare(a.publicada_en))
  const urls = filas.map(n => {
    const nueva = Date.now() - Date.parse(n.publicada_en) < DOS_DIAS
    return `<url><loc>${BASE}/noticias/${esc(n.slug)}</loc><lastmod>${fecha(masReciente(n.publicada_en, n.actualizada_en)!)}</lastmod>`
      + (nueva ? `<news:news><news:publication><news:name>Glynbox</news:name><news:language>es</news:language></news:publication><news:publication_date>${fecha(n.publicada_en)}</news:publication_date><news:title>${esc(n.titulo)}</news:title></news:news>` : '')
      + '</url>'
  })
  if (filas.length > 0) urls.unshift(`<url><loc>${BASE}/noticias</loc><lastmod>${fecha(filas[0].publicada_en)}</lastmod></url>`)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${urls.join('\n')}\n</urlset>\n`
}

// ── Fichas indexables ────────────────────────────────────────────────────────

/**
 * Las fichas con contenido propio de Glynbox, la misma regla que decide su
 * `noindex` (`esIndexable` en lib/ficha-indexable.ts), con los números de
 * `ficha_glynbox` (se recalcula cada 6 horas). `lastmod`: la última
 * calificación real, reseña, recomendación o lista que la incluye.
 *
 * Antes este sitemap recorría `ratings` entera (60 páginas) y había otros dos
 * con lo más popular de TMDB en streaming (7.000 fichas en castellano y otras
 * tantas en inglés) sin nada propio: casi todas terminaban "rastreadas sin
 * indexar" y Google le bajaba la confianza al sitio entero.
 */
export async function fichasIndexables(idioma: 'es' | 'en' | 'pt'): Promise<Entrada[]> {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error('Faltan las variables de Supabase')
  const filas: { media_type: string; media_id: number; ultima_actividad: string | null }[] = []
  let filtro = filtroIndexable(idioma)
  // De a 1000 (el máximo de PostgREST), con un orden fijo.
  for (let desde = 0; ; desde += 1000) {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/ficha_glynbox?select=media_type,media_id,ultima_actividad`
      + `&or=${filtro}&order=media_type,media_id&offset=${desde}&limit=1000`,
      { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }, cache: 'no-store' },
    )
    // Falta correr supabase-portugues-web-2026-12-28.sql (no existe `resenas_pt`): sólo las recomendadas.
    if (res.status === 400 && idioma === 'pt' && filtro.includes('resenas_pt')) {
      filtro = '(recomendaciones.gt.0)'
      desde -= 1000
      continue
    }
    if (!res.ok) throw new Error(`Supabase ficha_glynbox: ${res.status}`)
    const lote = await res.json()
    filas.push(...lote)
    if (lote.length < 1000) break
  }
  const pre = idioma === 'es' ? '' : `/${idioma}`
  return filas.map(f => ({ url: `${BASE}${pre}/${f.media_type}/${f.media_id}`, lastmod: f.ultima_actividad ?? undefined }))
}
