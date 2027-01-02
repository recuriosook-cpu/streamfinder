// SERVER-ONLY — lee calificaciones y plataformas con la service role.

import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchTmdb } from '@/lib/tmdb-castellano'
import { todasLasFilas } from './todas-las-filas'
import { plataformasDe } from './resumen-semanal'
import { idiomaTmdb, type Idioma } from './idioma'
import { elegidasEnElPais, plataformasDelPais } from './plataformas-pais'
import type { Duracion, Tipo } from './que-veo-hoy-opciones'

/**
 * "¿Qué veo hoy?" (octubre de 2026): cuatro preguntas —película o serie, con
 * quién, qué ganas y cuánto tiempo— y UNA recomendación de sus plataformas, con
 * "Porque te gustó X". Reemplaza al
 * recomendador por ánimo (`/api/mood-recommendations` y `lib/mood.ts` de la
 * app). Lo usan la web y la app por `/api/que-veo-hoy`, así hay un solo
 * motor.
 *
 * ── De dónde sale ─────────────────────────────────────────────────────────
 *
 *   1. De lo que calificó con 4 o más: las recomendaciones de TMDB de esos
 *      títulos, filtradas por las respuestas y confirmadas en sus plataformas,
 *      en su país. Es lo que deja decir "Porque te gustó X".
 *   2. Si eso no alcanza, conocidas de sus plataformas con los géneros de las
 *      respuestas ("Popular en Netflix").
 *
 * Nunca algo que ya vio, calificó o reseñó, ni lo que la app o la web le
 * mostraron hace poco (`excluir`). Devuelve hasta 4: la primera y las 3 de
 * "Otra".
 */

export type Compania = 'solo' | 'pareja' | 'amigos' | 'familia'
export type Ganas = 'reirme' | 'emocionarme' | 'asustarme' | 'accion' | 'intriga'
export type { Duracion, Tipo } from './que-veo-hoy-opciones'
export { DURACIONES_POR_TIPO, TIPOS } from './que-veo-hoy-opciones'

export const COMPANIAS: Compania[] = ['solo', 'pareja', 'amigos', 'familia']
export const GANAS: Ganas[] = ['reirme', 'emocionarme', 'asustarme', 'accion', 'intriga']
export const DURACIONES: Duracion[] = ['corta', 'hasta2', 'larga', 'capitulo', 'sinApuro']

/**
 * Las ganas de antes de las cinco actuales (23/10). Las sigue mandando una
 * pestaña de la web abierta desde antes del cambio.
 */
export const GANAS_VIEJAS: Record<string, Ganas> = {
  tension: 'intriga',
  liviano: 'reirme',
  sorprendeme: 'accion',
}

export const RESULTADOS = 4

type MediaType = 'movie' | 'tv'

export interface ResultadoQueVeoHoy {
  mediaType: MediaType
  id: number
  titulo: string
  anio: string | null
  posterPath: string | null
  backdropPath: string | null
  nota: number
  /** La plataforma suya donde está, o `null` si no eligió plataformas. */
  plataforma: { id: number; nombre: string; logoPath?: string | null } | null
  /** El título que calificó alto y la trajo; `null` si vino de las populares. */
  porque: string | null
  /** Minutos: la película, o un episodio de la serie. `null` si no se miró o TMDB no lo sabe. */
  duracion: number | null
}

// ── Géneros de cada respuesta ──────────────────────────────────────────────

/** Géneros de TMDB de cine (los de series se traducen abajo). */
function generosPara(ganas: Ganas, compania: Compania): number[] {
  if (compania === 'familia') {
    // Nada de terror ni suspenso en familia (`NO_EN_FAMILIA`): "asustarme" es
    // misterio y fantasía para chicos.
    return {
      reirme: [35, 10751, 16],
      emocionarme: [18, 10751, 16],
      asustarme: [9648, 14, 16],
      accion: [12, 28, 16, 10751],
      intriga: [9648, 12, 14],
    }[ganas]
  }
  if (compania === 'pareja') {
    return {
      reirme: [35, 10749],
      emocionarme: [10749, 18],
      asustarme: [27, 53],
      accion: [28, 12, 53],
      intriga: [53, 9648, 80],
    }[ganas]
  }
  if (compania === 'amigos') {
    return {
      reirme: [35],
      emocionarme: [18, 10752],
      asustarme: [27, 53],
      accion: [28, 12, 878],
      intriga: [53, 80, 9648],
    }[ganas]
  }
  return {
    reirme: [35],
    emocionarme: [18, 10749],
    asustarme: [27, 53],
    accion: [28, 12, 878],
    intriga: [53, 9648, 80],
  }[ganas]
}

// ── Duración ───────────────────────────────────────────────────────────────

/** Hasta cuántos minutos es un episodio corto, y uno de "un rato". */
const EPISODIO_CORTO = 35
const EPISODIO_MEDIO = 60

/** Si se puede recomendar ese tipo: el que pidió, y que la duración lo deje. */
function tipoPermitido(tipo: MediaType, duracion: Duracion, pedido: Tipo): boolean {
  if (pedido === 'pelicula' && tipo === 'tv') return false
  if (pedido === 'serie' && tipo === 'movie') return false
  if (duracion === 'capitulo') return tipo === 'tv'
  if (duracion === 'larga') return tipo === 'movie'
  return true
}

/** Si hace falta mirar los minutos de ese título para saber si entra. */
function hayQueMedir(tipo: MediaType, duracion: Duracion): boolean {
  if (duracion === 'sinApuro' || duracion === 'capitulo') return false
  return tipo === 'movie' || duracion === 'corta' || duracion === 'hasta2'
}

/**
 * Si los minutos entran. Una película sin duración conocida no entra (no se
 * puede prometer "menos de 1:30 h"), ni una serie cuando pidió episodios cortos.
 * En "hasta 1 h", una serie sin duración sí: casi todos los episodios duran eso.
 */
function entraEnElTiempo(tipo: MediaType, minutos: number | null, duracion: Duracion): boolean {
  if (!hayQueMedir(tipo, duracion)) return true
  if (tipo === 'tv') {
    if (minutos === null) return duracion !== 'corta'
    return minutos <= (duracion === 'corta' ? EPISODIO_CORTO : EPISODIO_MEDIO)
  }
  if (minutos === null) return false
  if (duracion === 'corta') return minutos < 90
  if (duracion === 'hasta2') return minutos <= 120
  return minutos > 120
}

/** Para que TMDB filtre de entrada (en series, `with_runtime` mira el episodio). */
function filtroDuracion(duracion: Duracion, tipo: MediaType): Record<string, string> {
  if (tipo === 'tv') {
    if (duracion === 'corta') return { 'with_runtime.lte': String(EPISODIO_CORTO) }
    if (duracion === 'hasta2') return { 'with_runtime.lte': String(EPISODIO_MEDIO) }
    return {}
  }
  if (duracion === 'corta') return { 'with_runtime.lte': '89' }
  if (duracion === 'hasta2') return { 'with_runtime.lte': '120' }
  if (duracion === 'larga') return { 'with_runtime.gte': '121' }
  return {}
}

/** Lo que nunca va en familia: terror, suspenso, crimen, guerra. */
const NO_EN_FAMILIA = new Set([27, 53, 80, 10752])

/** Los géneros de series de TMDB, llevados a los de cine. */
const SERIE_A_CINE: Record<number, number[]> = {
  10759: [28, 12], 10765: [878, 14], 10768: [10752], 10762: [10751],
}
const comoCine = (ids: number[]) => ids.flatMap(id => SERIE_A_CINE[id] ?? [id])

/** Para pedir series por género: los de cine que tienen equivalente. */
const CINE_A_SERIE: Record<number, number> = {
  35: 35, 18: 18, 80: 80, 9648: 9648, 16: 16, 10751: 10751, 99: 99,
  28: 10759, 12: 10759, 14: 10765, 878: 10765, 10752: 10768,
}

// ── TMDB, con memoria por pedido ───────────────────────────────────────────

const TMDB = 'https://api.themoviedb.org/3'

type Fila = {
  id: number; title?: string; name?: string; genre_ids?: number[]
  origin_country?: string[]; original_language?: string
  vote_average?: number; vote_count?: number; popularity?: number
  poster_path?: string | null; backdrop_path?: string | null
  release_date?: string; first_air_date?: string
}

class Tmdb {
  private memoria = new Map<string, Promise<unknown>>()
  constructor(private key: string, private idioma: Idioma, private espana = false) {}

  get<T>(ruta: string, params: Record<string, string> = {}): Promise<T | null> {
    const qs = new URLSearchParams({ api_key: this.key, language: idiomaTmdb(this.idioma, this.espana), ...params })
    const url = `${TMDB}${ruta}?${qs}`
    let p = this.memoria.get(url) as Promise<T | null> | undefined
    if (!p) {
      p = fetchTmdb(url, { next: { revalidate: 3600 } })
        .then(r => (r.ok ? (r.json() as Promise<T>) : null))
        .catch(() => null)
      this.memoria.set(url, p)
    }
    return p
  }

  async recomendaciones(tipo: MediaType, id: number): Promise<Fila[]> {
    return (await this.get<{ results?: Fila[] }>(`/${tipo}/${id}/recommendations`))?.results ?? []
  }

  /** Los proveedores de un título en un país: suscripción, gratis o con publicidad. */
  async proveedores(tipo: MediaType, id: number, pais: string): Promise<number[]> {
    type P = { provider_id: number }
    const json = await this.get<{ results?: Record<string, { flatrate?: P[]; free?: P[]; ads?: P[] }> }>(
      `/${tipo}/${id}/watch/providers`
    )
    const r = json?.results?.[pais]
    return [...(r?.flatrate ?? []), ...(r?.free ?? []), ...(r?.ads ?? [])].map(p => p.provider_id)
  }

  /** Los minutos de la película o de un episodio de la serie; `null` si TMDB no los tiene. */
  async minutos(tipo: MediaType, id: number): Promise<number | null> {
    type Detalle = {
      runtime?: number | null
      episode_run_time?: number[]
      last_episode_to_air?: { runtime?: number | null } | null
    }
    const d = await this.get<Detalle>(`/${tipo}/${id}`)
    const m = tipo === 'movie' ? d?.runtime : (d?.episode_run_time?.[0] ?? d?.last_episode_to_air?.runtime)
    return m && m > 0 ? m : null
  }

  /** `todas`: las tres páginas, para cuando pidió un solo tipo y el pozo es más chico. */
  async descubrir(tipo: MediaType, params: Record<string, string>, todas = false): Promise<Fila[]> {
    if (todas) {
      const paginas = await Promise.all(['1', '2', '3'].map(page =>
        this.get<{ results?: Fila[] }>(`/discover/${tipo}`, { ...params, page })))
      return paginas.flatMap(p => p?.results ?? [])
    }
    const pagina = String(1 + Math.floor(Math.random() * 3))
    const filas = (await this.get<{ results?: Fila[] }>(`/discover/${tipo}`, { ...params, page: pagina }))?.results ?? []
    if (filas.length > 0 || pagina === '1') return filas
    // Con filtros angostos (episodios cortos de un género) puede no haber esa página.
    return (await this.get<{ results?: Fila[] }>(`/discover/${tipo}`, { ...params, page: '1' }))?.results ?? []
  }
}

// ── La elección ────────────────────────────────────────────────────────────

const clave = (tipo: string, id: number) => `${tipo}:${id}`

/** Conocida y bien puntuada: lo que se recomienda sin dudar. */
const VOTOS_MINIMOS = 300
/**
 * El último intento, antes de decir "no encontramos nada": con cualquiera de sus
 * géneros y menos votos. Hay pocas series de intriga de 30 minutos, y las que hay
 * tienen la comedia como género principal (Only Murders in the Building).
 */
const VOTOS_MINIMOS_AMPLIO = 50

/** La palabra clave "anime" de TMDB, para pedirle que no las traiga. */
const PALABRA_ANIME = '210024'

const ANIMACION = 16

/** Comedia, familia e infantiles: con "asustarme" no van (Henry Danger, Fantasmas). */
const NO_ASUSTAN = [35, 10751, 10762]

/** Animación japonesa. TMDB no tiene un género "anime". */
function esAnime(f: Fila): boolean {
  return (f.genre_ids ?? []).includes(ANIMACION) &&
    ((f.origin_country ?? []).includes('JP') || f.original_language === 'ja')
}
const NOTA_MINIMA = 6.3

function aResultado(
  f: Fila,
  tipo: MediaType,
  plataforma: ResultadoQueVeoHoy['plataforma'],
  porque: string | null,
  duracion: number | null
): ResultadoQueVeoHoy | null {
  const titulo = (tipo === 'movie' ? f.title : f.name)?.trim()
  if (!titulo || !f.poster_path) return null
  const fecha = tipo === 'movie' ? f.release_date : f.first_air_date
  return {
    mediaType: tipo,
    id: f.id,
    titulo,
    anio: fecha ? fecha.slice(0, 4) : null,
    posterPath: f.poster_path ?? null,
    backdropPath: f.backdrop_path ?? null,
    nota: f.vote_average ?? 0,
    plataforma,
    porque,
    duracion,
  }
}

/**
 * Si el título va con las respuestas.
 *
 *   · En familia tiene que ser del género familiar (las series infantiles
 *     cuentan), y nada de terror, suspenso, crimen ni guerra. Con "comedia" o
 *     "animación" se colaban cosas para adultos, como Rick y Morty.
 *     Ahí alcanza con cualquiera de sus géneros: casi ninguna serie familiar
 *     tiene "misterio" o "aventura" como principal, y lo importante en
 *     familia ya lo filtró lo anterior.
 *   · Si no, cuenta el género principal (el primero que da TMDB): con
 *     "cualquiera de sus géneros", un drama de guerra entraba en "emocionarme".
 *     En series, el principal traducido a cine ("Acción y aventura" es acción
 *     o aventura).
 */
function encaja(f: Fila, tipo: MediaType, generos: number[], compania: Compania, amplio = false): boolean {
  const ids = f.genre_ids ?? []
  const propios = tipo === 'tv' ? comoCine(ids) : ids
  if (compania === 'familia') {
    if (propios.some(g => NO_EN_FAMILIA.has(g))) return false
    if (!propios.includes(10751)) return false
    if (!generos.some(g => propios.includes(g))) return false
  } else if (amplio) {
    if (!generos.some(g => propios.includes(g))) return false
  } else {
    const principal = ids.length === 0 ? [] : tipo === 'tv' ? comoCine([ids[0]]) : [ids[0]]
    if (!principal.some(g => generos.includes(g))) return false
  }
  return (f.vote_count ?? 0) >= (amplio ? VOTOS_MINIMOS_AMPLIO : VOTOS_MINIMOS) && (f.vote_average ?? 0) >= NOTA_MINIMA
}

function mezclar<T>(lista: T[]): T[] {
  const copia = [...lista]
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copia[i], copia[j]] = [copia[j], copia[i]]
  }
  return copia
}

/** Lo que el recomendador le tiene que aclarar a la persona junto con el resultado. */
export type AvisoQueVeoHoy = 'series_largas'

/**
 * El recomendador con lo que hace si no encuentra nada: casi no hay series de
 * miedo de 20-30 minutos, así que en ese caso se amplía a episodios de hasta
 * 1 hora y se avisa. Es lo que usa `/api/que-veo-hoy`.
 */
export async function queVeoHoyConAviso(
  admin: SupabaseClient | null,
  opts: Parameters<typeof queVeoHoy>[1]
): Promise<{ resultados: ResultadoQueVeoHoy[]; aviso: AvisoQueVeoHoy | null }> {
  const resultados = await queVeoHoy(admin, opts)
  const seriesDeMiedoCortas = opts.tipo === 'serie' && opts.ganas === 'asustarme' &&
    opts.compania !== 'familia' && opts.duracion === 'corta'
  if (resultados.length > 0 || !seriesDeMiedoCortas) return { resultados, aviso: null }
  const masLargas = await queVeoHoy(admin, { ...opts, duracion: 'hasta2' })
  return { resultados: masLargas, aviso: masLargas.length > 0 ? 'series_largas' : null }
}

export async function queVeoHoy(
  admin: SupabaseClient | null,
  opts: {
    userId: string | null
    tipo: Tipo
    compania: Compania
    ganas: Ganas
    duracion: Duracion
    pais: string
    idioma: Idioma
    /** Los títulos de España (`pideTitulosDeEspana`). */
    espana?: boolean
    excluir: Set<string>
  }
): Promise<ResultadoQueVeoHoy[]> {
  const key = process.env.NEXT_PUBLIC_TMDB_API_KEY
  if (!key) throw new Error('Falta NEXT_PUBLIC_TMDB_API_KEY.')
  const tmdb = new Tmdb(key, opts.idioma, opts.espana)
  const generos = generosPara(opts.ganas, opts.compania)
  // TMDB no tiene terror ni suspenso entre los géneros de series: "asustarme"
  // sería siempre "no encontramos nada". Lo más cercano es misterio y lo sobrenatural.
  const generosDeSerie = opts.ganas === 'asustarme' && opts.compania !== 'familia' ? [9648, 878, 14] : generos
  const generosDe = (tipo: MediaType) => (tipo === 'tv' ? generosDeSerie : generos)
  // En familia no: ahí "asustarme" es a propósito misterio y fantasía para chicos.
  const quiereMiedo = opts.ganas === 'asustarme' && opts.compania !== 'familia'

  // Lo suyo: plataformas, lo que calificó alto y lo que ya marcó.
  let plataformas = new Map<number, string>()
  const logos = new Map<number, string | null>()
  const semillas: { tipo: MediaType; id: number; titulo: string }[] = []
  const marcados = new Set<string>(opts.excluir)
  /** Si la tiene entre sus géneros favoritos. Sin sesión, no. Sin eso, nada de anime. */
  let eligioAnimacion = false
  const descartada = (f: Fila): boolean => {
    if (!eligioAnimacion && esAnime(f)) return true
    if (!quiereMiedo) return false
    const g = f.genre_ids ?? []
    return g.some(id => NO_ASUSTAN.includes(id)) || (!eligioAnimacion && g.includes(ANIMACION))
  }
  if (admin && opts.userId) {
    const uid = opts.userId
    type N = { media_type: string; media_id: number; rating: number | string | null; title: string | null }
    // Si una lectura falla se sigue sin eso, como antes: es una sugerencia.
    const sinEso = (e: unknown) => { console.error('[que-veo-hoy]', (e as Error).message); return [] }
    const [perfil, notas, vistas, resenas] = await Promise.all([
      admin.from('profiles').select('favorite_platforms, favorite_genres').eq('id', uid).maybeSingle(),
      todasLasFilas<N>((d, h) => admin.from('ratings').select('media_type, media_id, rating, title').eq('user_id', uid)
        .order('rating', { ascending: false }).order('rated_at', { ascending: false }).order('id').range(d, h)).catch(sinEso),
      todasLasFilas<{ media_type: string; media_id: number }>((d, h) =>
        admin.from('watched').select('media_type, media_id').eq('user_id', uid).order('id').range(d, h)).catch(sinEso),
      todasLasFilas<{ media_type: string; media_id: number }>((d, h) =>
        admin.from('reviews').select('media_type, media_id').eq('user_id', uid).order('id').range(d, h)).catch(sinEso),
    ])
    const fila = perfil.data as { favorite_platforms: string[] | null; favorite_genres: string[] | null } | null
    const favoritas = fila?.favorite_platforms ?? null
    eligioAnimacion = (fila?.favorite_genres ?? []).includes('Animación')
    plataformas = plataformasDe(favoritas)
    // Contra la lista del país: los ids de ahí (Prime Video es otro en Estados
    // Unidos), los nombres y logos que no conoce `plataformasDe`, y afuera lo que
    // en este país no existe. Si no queda ninguna, como quien no eligió. Si TMDB
    // no responde, queda lo que eligió.
    const lista = await plataformasDelPais(opts.pais).catch(() => null)
    if (lista) {
      plataformas = new Map()
      for (const [id, p] of elegidasEnElPais(favoritas, lista)) {
        plataformas.set(id, p.name)
        logos.set(id, p.logoPath ?? p.fallbackLogoPath ?? null)
      }
    }
    for (const n of notas) {
      marcados.add(clave(n.media_type, n.media_id))
      if (Number(n.rating) >= 4 && (n.media_type === 'movie' || n.media_type === 'tv') && n.title) {
        semillas.push({ tipo: n.media_type, id: n.media_id, titulo: n.title })
      }
    }
    for (const f of [...vistas, ...resenas]) {
      marcados.add(clave(f.media_type, f.media_id))
    }
  }

  const resultados: ResultadoQueVeoHoy[] = []
  const usados = new Set<string>()
  /** Una por título calificado: si no, las cuatro son "porque te gustó" lo mismo. */
  const porQue = new Set<string>()

  // Su plataforma donde está (`null` si no eligió plataformas) y los minutos,
  // o `undefined` si no está en las suyas o no entra en el tiempo que tiene.
  async function revisar(tipo: MediaType, id: number): Promise<
    { plataforma: ResultadoQueVeoHoy['plataforma']; minutos: number | null } | undefined
  > {
    const [ids, minutos] = await Promise.all([
      plataformas.size > 0 ? tmdb.proveedores(tipo, id, opts.pais) : Promise.resolve([]),
      hayQueMedir(tipo, opts.duracion) ? tmdb.minutos(tipo, id) : Promise.resolve(null),
    ])
    if (!entraEnElTiempo(tipo, minutos, opts.duracion)) return undefined
    if (plataformas.size === 0) return { plataforma: null, minutos }
    const suya = ids.find(p => plataformas.has(p))
    return suya === undefined
      ? undefined
      : { plataforma: { id: suya, nombre: plataformas.get(suya) || '', logoPath: logos.get(suya) ?? null }, minutos }
  }

  // 1. De lo que calificó alto: las 12 más altas, en otro orden cada vez.
  const desde = mezclar(semillas.slice(0, 12)).slice(0, 8)
  const recos = await Promise.all(desde.map(s => tmdb.recomendaciones(s.tipo, s.id)))
  const candidatos: { f: Fila; tipo: MediaType; porque: string }[] = []
  desde.forEach((s, i) => {
    for (const f of recos[i]) {
      const k = clave(s.tipo, f.id)
      if (marcados.has(k) || descartada(f) || !tipoPermitido(s.tipo, opts.duracion, opts.tipo) || !encaja(f, s.tipo, generosDe(s.tipo), opts.compania)) continue
      candidatos.push({ f, tipo: s.tipo, porque: s.titulo })
    }
  })
  // Las mejores primero, con un poco de azar para que no salga siempre la misma.
  candidatos.sort((a, b) => (b.f.vote_average ?? 0) + Math.random() - ((a.f.vote_average ?? 0) + Math.random()))
  for (let i = 0; i < candidatos.length && resultados.length < RESULTADOS; i += 6) {
    const tanda = candidatos.slice(i, i + 6).filter(c => !usados.has(clave(c.tipo, c.f.id)) && !porQue.has(c.porque))
    const dondes = await Promise.all(tanda.map(c => revisar(c.tipo, c.f.id)))
    tanda.forEach((c, j) => {
      const donde = dondes[j]
      const k = clave(c.tipo, c.f.id)
      if (donde === undefined || resultados.length >= RESULTADOS || usados.has(k) || porQue.has(c.porque)) return
      const r = aResultado(c.f, c.tipo, donde.plataforma, c.porque, donde.minutos)
      if (!r) return
      usados.add(k)
      porQue.add(c.porque)
      resultados.push(r)
    })
  }

  // 2. Si no alcanzó: conocidas de sus plataformas, con los géneros pedidos.
  async function desdeElPozo(amplio: boolean): Promise<void> {
    const base: Record<string, string> = {
      sort_by: 'popularity.desc',
      include_adult: 'false',
      'vote_count.gte': amplio ? String(VOTOS_MINIMOS_AMPLIO) : '500',
      'vote_average.gte': String(NOTA_MINIMA),
      watch_region: opts.pais,
      with_watch_monetization_types: 'flatrate|free|ads',
    }
    if (plataformas.size > 0) base.with_watch_providers = [...plataformas.keys()].join('|')
    if (!eligioAnimacion) base.without_keywords = PALABRA_ANIME
    if (quiereMiedo) base.without_genres = [...NO_ASUSTAN, ...(eligioAnimacion ? [] : [ANIMACION])].join(',')
    // En familia, las series se piden por familiares e infantiles: el género
    // de las ganas lo mira `encaja`, entre todos los suyos.
    const generosSerie = opts.compania === 'familia'
      ? [10751, 10762]
      : [...new Set(generosDeSerie.map(g => CINE_A_SERIE[g]).filter(Boolean))]
    const unSoloTipo = opts.tipo !== 'igual'
    const pedidos: Promise<{ tipo: MediaType; filas: Fila[] }>[] = []
    if (tipoPermitido('movie', opts.duracion, opts.tipo)) {
      pedidos.push(
        tmdb.descubrir('movie', { ...base, ...filtroDuracion(opts.duracion, 'movie'), with_genres: generos.join('|') }, unSoloTipo)
          .then(filas => ({ tipo: 'movie' as const, filas }))
      )
    }
    if (tipoPermitido('tv', opts.duracion, opts.tipo) && generosSerie.length > 0) {
      pedidos.push(
        tmdb.descubrir('tv', { ...base, ...filtroDuracion(opts.duracion, 'tv'), 'vote_count.gte': amplio ? String(VOTOS_MINIMOS_AMPLIO) : '200', with_genres: generosSerie.join('|') }, unSoloTipo)
          .then(filas => ({ tipo: 'tv' as const, filas }))
      )
    }
    const pozo = mezclar((await Promise.all(pedidos)).flatMap(({ tipo, filas }) => filas.map(f => ({ tipo, f }))))
    for (let i = 0; i < pozo.length && resultados.length < RESULTADOS; i += 6) {
      const tanda = pozo.slice(i, i + 6).filter(c => {
        const k = clave(c.tipo, c.f.id)
        return !usados.has(k) && !marcados.has(k) && !descartada(c.f) && encaja(c.f, c.tipo, generosDe(c.tipo), opts.compania, amplio)
      })
      const dondes = await Promise.all(tanda.map(c => revisar(c.tipo, c.f.id)))
      tanda.forEach((c, j) => {
        const donde = dondes[j]
        if (donde === undefined || resultados.length >= RESULTADOS) return
        const r = aResultado(c.f, c.tipo, donde.plataforma, null, donde.minutos)
        if (!r) return
        usados.add(clave(c.tipo, c.f.id))
        resultados.push(r)
      })
    }
  }

  if (resultados.length < RESULTADOS) await desdeElPozo(false)
  if (resultados.length === 0) await desdeElPozo(true)

  // "Porque você gostou de X": la calificación guarda el título en el idioma en
  // que se puso, casi siempre castellano. Son 4 como mucho.
  if (opts.idioma && opts.idioma !== 'es') {
    await Promise.all(resultados.map(async r => {
      const s = r.porque ? semillas.find(x => x.titulo === r.porque) : undefined
      if (!s) return
      const d = await tmdb.get<{ title?: string; name?: string }>(`/${s.tipo}/${s.id}`)
      r.porque = (s.tipo === 'movie' ? d?.title : d?.name)?.trim() || r.porque
    }))
  }

  return resultados
}
