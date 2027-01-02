import Papa from 'papaparse'
import { fetchTmdb } from '@/lib/tmdb-castellano'
import type JSZip from 'jszip'
import type { SupabaseClient } from '@supabase/supabase-js'
import { tieneLink } from './sin-links'

/**
 * Importar el historial de otra app: Letterboxd, Sofa Time o IMDb.
 *
 * Cada fuente tiene su lector, que devuelve `ItemImportado[]`; reconocer el
 * título en TMDB y guardarlo es igual para las tres. Corre en el navegador de
 * la persona, con su sesión (`app/importar/page.tsx`).
 *
 * Nunca pisa: lo que la persona ya tiene en Glynbox queda como está.
 */

export type Fuente = 'letterboxd' | 'sofatime' | 'imdb'
export type Tipo = 'movie' | 'tv'
export type Destino = 'watched' | 'ratings' | 'watchlist' | 'favorites' | 'reviews'

export interface ItemImportado {
  destino: Destino
  titulo: string
  anio?: string
  tipo?: Tipo
  tmdb?: number
  imdb?: string
  /** De 0,5 a 5. */
  nota?: number
  /** ISO. Sin fecha, la de ahora. */
  fecha?: string
  texto?: string
}

export interface Lectura {
  items: ItemImportado[]
  /** Lo que se deja afuera a propósito: episodios, videojuegos, reseñas con links, lo que dejó de ver. */
  ignorados: number
}

export interface ResultadoImportacion {
  nuevos: Record<Destino, number>
  yaEstaban: number
  ignorados: number
  noReconocidos: string[]
  /** Por un corte de TMDB o de la base: volver a importar los trae. */
  fallidos: string[]
}

// ── Lectores ────────────────────────────────────────────────────────────────

type Fila = Record<string, string | undefined>

export function leerCsv(texto: string): { filas: Fila[]; columnas: string[] } {
  const r = Papa.parse<Fila>(texto.replace(/^\uFEFF/, ''), {
    header: true, skipEmptyLines: true, transformHeader: h => h.trim(),
  })
  return { filas: r.data, columnas: r.meta.fields ?? [] }
}

/** Los exports viejos de IMDb venían en windows-1252; los de ahora, en UTF-8. */
export function decodificar(datos: ArrayBuffer): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(datos) }
  catch { return new TextDecoder('windows-1252').decode(datos) }
}

/** Una nota de 1 a 10 en nuestras estrellas, de a medias. */
export function notaDeDiez(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''))
  return n > 0 ? Math.min(5, Math.max(0.5, Math.round(n) / 2)) : undefined
}

/**
 * Una fecha sin hora ("2026-01-20", o la medianoche UTC con que Sofa Time
 * guarda los días) va al mediodía: a medianoche UTC, en América es el día anterior.
 */
export function fechaIso(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const dia = /^(\d{4}-\d{2}-\d{2})(?:T00:00:00(?:\.0+)?Z)?$/.exec(v.trim())
  const d = new Date(dia ? `${dia[1]}T12:00:00Z` : v)
  return isNaN(d.getTime()) ? undefined : d.toISOString()
}

export const ARCHIVOS_LETTERBOXD = ['watched', 'ratings', 'watchlist', 'reviews'] as const
export type ArchivoLetterboxd = (typeof ARCHIVOS_LETTERBOXD)[number]

/** Las fechas de Letterboxd no se usan: el Wrapped y los puntos ya cuentan con eso. */
export function leerLetterboxd(archivos: Partial<Record<ArchivoLetterboxd, string>>): Lectura {
  const items: ItemImportado[] = []
  let ignorados = 0
  for (const destino of ARCHIVOS_LETTERBOXD) {
    for (const f of leerCsv(archivos[destino] ?? '').filas) {
      if (!f.Name) continue
      const n = parseFloat(f.Rating ?? '')
      const nota = isNaN(n) ? undefined : Math.max(0.5, Math.min(5, n))
      const texto = f.Review?.trim()
      if (destino === 'ratings' && nota === undefined) continue
      if (destino === 'reviews' && !texto) continue
      if (texto && tieneLink(texto)) { ignorados++; continue }
      items.push({
        destino, titulo: f.Name, anio: f.Year, tipo: 'movie',
        ...(destino === 'ratings' || destino === 'reviews' ? { nota } : {}),
        ...(destino === 'reviews' ? { texto } : {}),
      })
    }
  }
  return { items, ignorados }
}

interface ItemSofa {
  tmdb?: number; imdb?: string; type?: string; title?: string
  rating?: number; ratedAt?: string; watchedAt?: string; listedAt?: string; addedDate?: string
}

/**
 * A dónde va cada archivo de Sofa Time, por su nombre; `null` si no se usa:
 * las listas "reviews" repiten las notas, y `personal_notes` no tiene
 * equivalente en Glynbox. `stopWatching*` no se importa, pero dice qué sacar
 * de las vistas: Sofa Time deja ahí también lo que la persona abandonó.
 */
export function destinoSofa(nombre: string): 'watched' | 'watchlist' | 'favorites' | 'dejadas' | null {
  const n = nombre.split('/').pop() ?? ''
  if (/^watched(Movie|Show)_/i.test(n)) return 'watched'
  if (/^watchlist(Movie|Show)_/i.test(n)) return 'watchlist'
  if (/^sofatime_favorites.*\.stlist$/i.test(n)) return 'favorites'
  if (/^stopWatching(Movie|Show)_/i.test(n)) return 'dejadas'
  if (/^(reviews|personal_notes)/i.test(n)) return null
  if (/_listid_/i.test(n)) return 'watchlist'
  return null
}

/** Tira si un archivo que se usa no es una lista en JSON. */
export function leerSofaTime(archivos: { nombre: string; texto: string }[]): Lectura {
  const items: ItemImportado[] = []
  let ignorados = 0
  const leidos = archivos.flatMap(({ nombre, texto }) => {
    const destino = destinoSofa(nombre)
    if (!destino) return []
    const filas = JSON.parse(texto) as ItemSofa[]
    if (!Array.isArray(filas)) throw new Error(`${nombre}: no es una lista`)
    return [{ destino, filas }]
  })
  const clave = (f: ItemSofa) => `${f.type}:${f.tmdb}`
  const dejadas = new Set(leidos.filter(l => l.destino === 'dejadas').flatMap(l => l.filas.map(clave)))
  for (const { destino, filas } of leidos) {
    if (destino === 'dejadas') continue
    for (const f of filas) {
      const tipo: Tipo | null = f.type === 'movie' ? 'movie' : f.type === 'tv' ? 'tv' : null
      if (!tipo) { ignorados++; continue }
      const base = { titulo: f.title ?? `TMDB ${f.tmdb}`, tipo, tmdb: f.tmdb, imdb: f.imdb }
      const agregado = fechaIso(f.listedAt) ?? fechaIso(f.addedDate)
      if (destino !== 'watched') { items.push({ ...base, destino, fecha: agregado }); continue }
      // Tampoco la nota: en Glynbox, calificar es haberla visto.
      if (dejadas.has(clave(f))) { ignorados++; continue }
      const vista = fechaIso(f.watchedAt) ?? agregado
      items.push({ ...base, destino, fecha: vista })
      const nota = notaDeDiez(f.rating)
      if (nota) items.push({ ...base, destino: 'ratings', nota, fecha: fechaIso(f.ratedAt) ?? vista })
    }
  }
  return { items, ignorados }
}

/** Los archivos que usa `leerSofaTime`, del ZIP tal cual lo manda Sofa Time. */
export async function abrirZipSofa(zip: JSZip): Promise<{ nombre: string; texto: string }[]> {
  const entradas = Object.values(zip.files).filter(e =>
    !e.dir && !e.name.startsWith('__MACOSX') && destinoSofa(e.name))
  return Promise.all(entradas.map(async e => ({ nombre: e.name, texto: await e.async('string') })))
}

/**
 * Cuál de los dos CSV de IMDb es, por sus columnas y no por el nombre (el
 * navegador lo cambia: "ratings (1).csv"). La Watchlist también trae "Your
 * Rating" y "Date Rated"; "Created" sólo está en las listas.
 */
export function tipoCsvImdb(texto: string): 'ratings' | 'watchlist' | null {
  const { columnas } = leerCsv(texto)
  if (!columnas.includes('Const')) return null
  if (columnas.includes('Created')) return 'watchlist'
  return columnas.includes('Your Rating') ? 'ratings' : null
}

/** "TV Mini Series" (hoy) y "tvMiniSeries" (exports viejos) son lo mismo. */
const NO_SON_TITULOS = /^(tvepisode|videogame|musicvideo|podcast.*)$/

export function leerImdb(textos: string[]): Lectura {
  const items: ItemImportado[] = []
  let ignorados = 0
  for (const texto of textos) {
    const cual = tipoCsvImdb(texto)
    if (!cual) continue
    for (const f of leerCsv(texto).filas) {
      const imdb = f.Const?.trim()
      const clase = (f['Title Type'] ?? '').toLowerCase().replace(/[^a-z]/g, '')
      if (!imdb || !/^tt\d+$/.test(imdb) || NO_SON_TITULOS.test(clase)) { ignorados++; continue }
      const base: Omit<ItemImportado, 'destino'> = {
        titulo: f.Title || imdb, anio: f.Year, imdb,
        tipo: clase === 'tvseries' || clase === 'tvminiseries' ? 'tv' : 'movie',
      }
      if (cual === 'watchlist') { items.push({ ...base, destino: 'watchlist', fecha: fechaIso(f.Created) }); continue }
      const fecha = fechaIso(f['Date Rated'])
      items.push({ ...base, destino: 'watched', fecha })
      const nota = notaDeDiez(f['Your Rating'])
      if (nota) items.push({ ...base, destino: 'ratings', nota, fecha })
    }
  }
  return { items, ignorados }
}

// ── Reconocer en TMDB ───────────────────────────────────────────────────────

interface Ficha { id: number; tipo: Tipo; titulo: string; poster: string | null; generos: number[] }

interface FichaTmdb {
  id: number; title?: string; name?: string; poster_path?: string | null
  genre_ids?: number[]; genres?: { id: number }[]
}

/** Pedidos a TMDB a la vez. Su límite es ~50 por segundo; así se queda lejos. */
const A_LA_VEZ = 6
const INTENTOS = 5

const esperar = (ms: number) => new Promise(r => setTimeout(r, ms))

export interface OpcionesTmdb { clave: string; idioma: string }

/** `null` si TMDB no lo tiene; tira si no contestó. */
async function pedirTmdb<T>(ruta: string, params: Record<string, string>, o: OpcionesTmdb): Promise<T | null> {
  const q = new URLSearchParams({ api_key: o.clave, language: o.idioma, ...params })
  for (let i = 1; ; i++) {
    let res: Response | null = null
    try { res = await fetchTmdb(`https://api.themoviedb.org/3${ruta}?${q}`) } catch { /* sin red: se reintenta */ }
    if (res?.ok) return await res.json() as T
    if (res && res.status !== 429 && res.status < 500) {
      if (res.status === 404) return null
      throw new Error(`TMDB ${res.status}`)
    }
    if (i === INTENTOS) throw new Error(`TMDB ${res?.status ?? 'sin red'}`)
    // En un 429 TMDB dice cuánto esperar; si no, cada vez más.
    const pedida = Number(res?.headers.get('retry-after')) * 1000
    await esperar(Math.min(15_000, pedida || 500 * 2 ** i))
  }
}

function aFicha(f: FichaTmdb, tipo: Tipo, titulo: string): Ficha {
  return {
    id: f.id, tipo, titulo: f.title ?? f.name ?? titulo, poster: f.poster_path ?? null,
    generos: f.genre_ids ?? f.genres?.map(g => g.id) ?? [],
  }
}

async function reconocer(it: ItemImportado, o: OpcionesTmdb): Promise<Ficha | null> {
  if (it.tmdb && it.tipo) {
    const f = await pedirTmdb<FichaTmdb>(`/${it.tipo}/${it.tmdb}`, {}, o)
    if (f) return aFicha(f, it.tipo, it.titulo)
  }
  if (it.imdb) {
    const r = await pedirTmdb<{ movie_results?: FichaTmdb[]; tv_results?: FichaTmdb[] }>(
      `/find/${encodeURIComponent(it.imdb)}`, { external_source: 'imdb_id' }, o)
    const peli = r?.movie_results?.[0], serie = r?.tv_results?.[0]
    if (serie && (it.tipo === 'tv' || !peli)) return aFicha(serie, 'tv', it.titulo)
    return peli ? aFicha(peli, 'movie', it.titulo) : null
  }
  if (it.tmdb) return null
  const buscar = (extra: Record<string, string>) =>
    pedirTmdb<{ results?: FichaTmdb[] }>('/search/movie', { query: it.titulo, page: '1', ...extra }, o)
  // `year` a secas toma cualquier fecha: "Parasite" (2019) daba un corto sin estrenar.
  const f = (it.anio && ((await buscar({ primary_release_year: it.anio }))?.results?.[0]
    ?? (await buscar({ year: it.anio }))?.results?.[0])) || (await buscar({}))?.results?.[0]
  return f ? aFicha(f, 'movie', it.titulo) : null
}

// ── Guardar ─────────────────────────────────────────────────────────────────

const POR_TANDA = 100
const DESTINOS: Destino[] = ['watched', 'ratings', 'watchlist', 'favorites', 'reviews']

function aFila(it: ItemImportado, f: Ficha, userId: string, fuente: Fuente) {
  const fecha = it.fecha ?? new Date().toISOString()
  const base = { user_id: userId, media_id: f.id, media_type: f.tipo, title: f.titulo, poster_path: f.poster }
  switch (it.destino) {
    // `origen`: los triggers de puntos lo miran y no suman (importar no es mirar).
    case 'watched':   return { ...base, watched_at: fecha, genre_ids: f.generos, origen: fuente }
    case 'watchlist': return { ...base, added_at: fecha, origen: fuente }
    case 'ratings':   return { ...base, rating: it.nota, rated_at: fecha }
    case 'favorites': return { ...base, created_at: fecha, genre_ids: f.generos }
    case 'reviews':   return {
      ...base, body: it.texto, rating: it.nota ?? null, recommended: true, has_spoiler: false,
      created_at: fecha, origen: fuente,
    }
  }
}

const claveDe = (it: ItemImportado) =>
  `${it.tipo ?? ''}|${it.tmdb ?? ''}|${it.imdb ?? ''}|${it.tmdb || it.imdb ? '' : `${it.titulo}|${it.anio ?? ''}`}`

export async function importar(
  supabase: SupabaseClient, userId: string, fuente: Fuente, lectura: Lectura, tmdb: OpcionesTmdb,
  avisos: { alAvanzar?: (hechos: number, total: number) => void; alAnotar?: (it: ItemImportado, estado: 'ok' | 'no') => void } = {},
): Promise<ResultadoImportacion> {
  const r: ResultadoImportacion = {
    nuevos: { watched: 0, ratings: 0, watchlist: 0, favorites: 0, reviews: 0 },
    yaEstaban: 0, ignorados: lectura.ignorados, noReconocidos: [], fallidos: [],
  }
  const nombre = (it: ItemImportado) => it.anio ? `${it.titulo} (${it.anio})` : it.titulo

  // Un pedido por título, aunque esté visto, calificado y en una lista.
  const titulos = new Map<string, ItemImportado>()
  for (const it of lectura.items) if (!titulos.has(claveDe(it))) titulos.set(claveDe(it), it)
  const fichas = new Map<string, Ficha>()
  const cola = [...titulos]
  let hechos = 0
  await Promise.all(Array.from({ length: A_LA_VEZ }, async () => {
    for (let par = cola.shift(); par; par = cola.shift()) {
      const [clave, it] = par
      try {
        const f = await reconocer(it, tmdb)
        if (f) fichas.set(clave, f)
        else r.noReconocidos.push(nombre(it))
        avisos.alAnotar?.(it, f ? 'ok' : 'no')
      } catch { r.fallidos.push(nombre(it)) }
      avisos.alAvanzar?.(++hechos, titulos.size)
    }
  }))

  for (const destino of DESTINOS) {
    // Dos ítems pueden ser el mismo título de TMDB: queda el primero.
    const filas = new Map<string, ReturnType<typeof aFila>>()
    for (const it of lectura.items) {
      const f = it.destino === destino ? fichas.get(claveDe(it)) : undefined
      if (f && !filas.has(`${f.tipo}:${f.id}`)) filas.set(`${f.tipo}:${f.id}`, aFila(it, f, userId, fuente))
    }
    // Con `ignoreDuplicates` la base saltea lo que ya está y devuelve sólo lo que entró.
    const guardar = (tanda: ReturnType<typeof aFila>[]) => supabase.from(destino)
      .upsert(tanda, { onConflict: 'user_id,media_id,media_type', ignoreDuplicates: true })
      .select('media_id')
    const todas = [...filas.values()]
    for (let i = 0; i < todas.length; i += POR_TANDA) {
      const tanda = todas.slice(i, i + POR_TANDA)
      const { data, error } = await guardar(tanda)
      if (!error) {
        r.nuevos[destino] += data.length
        r.yaEstaban += tanda.length - data.length
        continue
      }
      // Una fila que la base rechaza voltea la tanda entera: de a una, sólo se pierde ésa.
      for (const fila of tanda) {
        const uno = await guardar([fila])
        if (uno.error) r.fallidos.push(fila.title)
        else if (uno.data.length) r.nuevos[destino]++
        else r.yaEstaban++
      }
    }
  }
  r.noReconocidos = [...new Set(r.noReconocidos)]
  r.fallidos = [...new Set(r.fallidos)]
  return r
}
