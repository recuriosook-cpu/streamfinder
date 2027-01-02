// SERVER-ONLY — lee perfiles, listas y tokens con la service role.

import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchTmdb } from '@/lib/tmdb-castellano'
import { todasLasFilas } from './todas-las-filas'
import { ALL_PLATFORMS, PLATAFORMAS_GRANDES } from './providers'
import { elegidasEnElPais, plataformasDelPais, type PlataformaPais } from './plataformas-pais'
import { deleteDeadTokens, sendExpoPushMessages, type ExpoMessage, type ExpoTicketRef } from './expo-push'
import { envioApagado, faltaLaTabla } from './push-envios'
import { recomendacionesPorPersona } from './recomendaciones-envio'
import { eligieronEspana, idiomaDe, idiomaTmdb, idiomasDe, type Idioma } from './idioma'
import { enPlataformaPt } from './plataforma-pt'

/**
 * "Tu resumen semanal": los viernes a las 18 de Argentina, una push por
 * persona con un título armado para ella. La corre `/api/cron/resumen-semanal`
 * y la prueba el botón del panel (`/api/admin/semanal`).
 *
 * ── Qué se recomienda ──────────────────────────────────────────────────────
 *
 *   a. Algo de su watchlist que esté en una de sus plataformas
 *      (`favorite_platforms`) en su país, suscripción o gratis.
 *      "Ya está en Netflix: X, que tenías guardada".
 *   b. Si no hay, un estreno reciente en sus plataformas que coincida con sus
 *      géneros favoritos Y con lo que calificó con 4 o más.
 *      "Para este finde en Netflix: X".
 *   c. Si nada encaja, esa semana no se manda nada.
 *
 * TMDB no dice desde cuándo un título está en una plataforma, sólo si está
 * hoy. Así que (a) es "está disponible y nunca se lo mandamos", empezando por
 * lo último que guardó; y (b) es "estrenado hace poco y disponible hoy".
 *
 * ── El país ────────────────────────────────────────────────────────────────
 *
 * El de cada persona (`profiles.country`; si no se sabe, Argentina): de ahí salen
 * qué hay en cada plataforma y los estrenos. Sus plataformas se miran contra la
 * lista de ese país (`lib/plataformas-pais.ts`): lo que ahí no existe no cuenta,
 * y si no queda ninguna, esa semana no se le manda nada. La hora de la corrida
 * sigue siendo una sola, los viernes a las 18 de Argentina.
 *
 * ── Qué nunca se recomienda ────────────────────────────────────────────────
 *
 * Lo que vio, calificó o reseñó; lo que ya se le mandó en una semanal
 * (`push_semanal_enviados`, único por persona y título); y lo que salió en
 * "Ferlage te recomienda ver", que les llega a todos.
 *
 * ── Cuándo se saltea a alguien ─────────────────────────────────────────────
 *
 * Si apagó "Tu resumen semanal", si no eligió plataformas, o si en los últimos
 * 7 días ya recibió 3 notificaciones o más: las filas de `notifications` (cada
 * una sale como push) más las de "Ferlage te recomienda ver" que le salieron.
 * La semanal del viernes anterior no cuenta.
 *
 * ── El idioma ──────────────────────────────────────────────────────────────
 *
 * Se elige igual para todos; después, a quien usa Glynbox en inglés o en
 * portugués (`profiles.idioma`, ver `lib/idioma.ts`) se le cambian el título de la push,
 * el texto y el nombre de la película o serie. El panel y
 * `push_semanal_enviados` guardan lo que de verdad se mandó.
 */

export const TITULO_SEMANAL = 'Tu resumen semanal'

export const TITULO_POR_IDIOMA: Record<Idioma, string> = {
  es: TITULO_SEMANAL,
  en: 'Your weekly recap',
  pt: 'Seu resumo semanal',
}

export const LIMITE_NOTIFICACIONES = 3
const DIA_MS = 24 * 60 * 60 * 1000
const SEMANA_MS = 7 * DIA_MS

/** Argentina no tiene horario de verano: siempre UTC-3. */
const AR_OFFSET_MS = 3 * 60 * 60 * 1000

/** Cuántos títulos de la watchlist se miran por persona, de los últimos guardados. */
const WATCHLIST_A_MIRAR = 40
/** Calificaciones de 4 o más que arman el gusto. */
const ALTOS_A_MIRAR = 12
/** De ésas, a cuántas se les piden las recomendaciones de TMDB. */
const ALTOS_CON_RECOS = 5
const NOTA_MINIMA = 4
/** Un estreno con menos que esto en TMDB no se recomienda. */
const VOTO_MINIMO = 6.5

const TMDB = 'https://api.themoviedb.org/3'

type MediaType = 'movie' | 'tv'
type Motivo = 'watchlist' | 'estreno'

const clave = (mediaType: string, id: number) => `${mediaType}:${id}`

// ── Géneros ────────────────────────────────────────────────────────────────

/** Nombre de género (como lo guarda `profiles.favorite_genres`) → id de TMDB. */
const GENERO_ID: Record<string, number> = {
  'Acción': 28, 'Comedia': 35, 'Drama': 18, 'Terror': 27,
  'Ciencia ficción': 878, 'Thriller': 53, 'Animación': 16,
  'Romance': 10749, 'Documental': 99, 'Aventura': 12,
  'Fantasía': 14, 'Misterio': 9648, 'Historia': 36,
  'Crimen': 80, 'Musical': 10402, 'Western': 37, 'Guerra': 10752,
  'Familia': 10751,
}

/**
 * Los géneros de series que TMDB junta en uno, llevados a los de película,
 * que son los de `favorite_genres`. "Action & Adventure" es acción y aventura.
 */
const GENERO_SERIE: Record<number, number[]> = {
  10759: [28, 12],
  10765: [878, 14],
  10768: [10752],
  10762: [10751],
}

function generosComoPelicula(ids: number[]): number[] {
  return ids.flatMap(id => GENERO_SERIE[id] ?? [id])
}

// ── Plataformas ────────────────────────────────────────────────────────────

/**
 * Las plataformas de alguien: id de proveedor de TMDB → nombre para el texto.
 *
 * Cada plataforma grande es una familia de ids (`PLATAFORMAS_GRANDES`): quien
 * eligió el 384, el id viejo de Max, también tiene el 1899 de hoy.
 */
export function plataformasDe(favoritas: string[] | null): Map<number, string> {
  const mapa = new Map<number, string>()
  for (const fav of favoritas ?? []) {
    const id = Number(fav)
    if (!Number.isInteger(id)) continue
    const familia = PLATAFORMAS_GRANDES.find(f => f.ids.includes(id))
    if (familia) {
      for (const otro of familia.ids) mapa.set(otro, familia.name)
      continue
    }
    mapa.set(id, ALL_PLATFORMS.find(p => p.id === id)?.name ?? '')
  }
  return mapa
}

// ── TMDB, con memoria por corrida ──────────────────────────────────────────

interface Ficha {
  nombre: string
  generos: number[]
  /** En el país pedido, por suscripción, gratis o con publicidad. En el orden de TMDB. */
  proveedores: { id: number; nombre: string }[]
}

interface Candidato {
  mediaType: MediaType
  id: number
  generos: number[]
  voto: number
  popularidad: number
}

/** Una ficha de TMDB con sólo lo que se usa, para todos los países a la vez. */
interface FichaGuardada {
  nombre: string
  generos: number[]
  porPais: Record<string, Ficha['proveedores']>
}

/** Más que esto en memoria y se empieza de cero (cada ficha guardada pesa ~1 KB). */
const TMDB_MAXIMO = 30_000

/**
 * Las mismas fichas y los mismos estrenos se repiten entre personas: cada
 * pedido a TMDB se hace una sola vez, y lo que se guarda es lo recortado (no
 * la respuesta entera), así la memoria sirve para toda la corrida: todas las
 * tandas que caen en la misma instancia (ver `tmdbCompartido`). Un pedido que
 * falla no se guarda: se vuelve a intentar con la persona siguiente.
 */
class Tmdb {
  private memoria = new Map<string, Promise<unknown>>()

  constructor(private key: string) {}

  private recordar<T>(clave: string, fn: () => Promise<T | null>): Promise<T | null> {
    let p = this.memoria.get(clave) as Promise<T | null> | undefined
    if (!p) {
      if (this.memoria.size >= TMDB_MAXIMO) this.memoria.clear()
      p = fn().catch(() => null)
      this.memoria.set(clave, p)
      p.then(v => { if (v === null) this.memoria.delete(clave) })
    }
    return p
  }

  /** Las plataformas del país. `null` si TMDB no respondió. */
  plataformasDe(pais: string): Promise<PlataformaPais[] | null> {
    return this.recordar(`plataformas:${pais}`, () => plataformasDelPais(pais))
  }

  private async get<T>(ruta: string, params: Record<string, string> = {}): Promise<T | null> {
    const qs = new URLSearchParams({ api_key: this.key, language: idiomaTmdb('es'), ...params })
    const r = await fetchTmdb(`${TMDB}${ruta}?${qs}`, { cache: 'no-store' })
    return r.ok ? ((await r.json()) as T) : null
  }

  private fichaGuardada(mediaType: MediaType, id: number): Promise<FichaGuardada | null> {
    return this.recordar(`ficha:${mediaType}:${id}`, async () => {
      type Proveedor = { provider_id: number; provider_name: string }
      const json = await this.get<{
        title?: string; name?: string
        genres?: { id: number }[]
        'watch/providers'?: { results?: Record<string, { flatrate?: Proveedor[]; free?: Proveedor[]; ads?: Proveedor[] }> }
      }>(`/${mediaType}/${id}`, { append_to_response: 'watch/providers' })
      if (!json) return null
      const nombre = (mediaType === 'movie' ? json.title : json.name)?.trim()
      // Sin nombre no sirve, pero la respuesta llegó: se guarda para no volver a pedirla.
      const porPais: FichaGuardada['porPais'] = {}
      for (const [pais, region] of Object.entries(json['watch/providers']?.results ?? {})) {
        const proveedores: Ficha['proveedores'] = []
        for (const p of [...(region?.flatrate ?? []), ...(region?.free ?? []), ...(region?.ads ?? [])]) {
          if (!proveedores.some(x => x.id === p.provider_id)) {
            proveedores.push({ id: p.provider_id, nombre: p.provider_name })
          }
        }
        if (proveedores.length > 0) porPais[pais] = proveedores
      }
      return { nombre: nombre ?? '', generos: generosComoPelicula((json.genres ?? []).map(g => g.id)), porPais }
    })
  }

  async ficha(mediaType: MediaType, id: number, pais: string): Promise<Ficha | null> {
    const f = await this.fichaGuardada(mediaType, id)
    if (!f || !f.nombre) return null
    return { nombre: f.nombre, generos: f.generos, proveedores: f.porPais[pais] ?? [] }
  }

  /** Estrenos recientes disponibles hoy en alguna de esas plataformas, en ese país. */
  estrenos(mediaType: MediaType, proveedores: number[], pais: string): Promise<Candidato[]> {
    const lista = [...proveedores].sort((a, b) => a - b).join('|')
    return this.recordar(`estrenos:${mediaType}:${pais}:${lista}:${fechaArgentina(0)}`, () =>
      this.estrenosDeTmdb(mediaType, lista, pais)
    ).then(c => c ?? [])
  }

  private async estrenosDeTmdb(mediaType: MediaType, lista: string, pais: string): Promise<Candidato[] | null> {
    const hoy = fechaArgentina(0)
    const desde = fechaArgentina(mediaType === 'movie' ? 180 : 90)
    const campo = mediaType === 'movie' ? 'primary_release_date' : 'first_air_date'
    const params = {
      watch_region: pais,
      with_watch_providers: lista,
      with_watch_monetization_types: 'flatrate|free|ads',
      sort_by: 'popularity.desc',
      include_adult: 'false',
      'vote_count.gte': mediaType === 'movie' ? '30' : '15',
      [`${campo}.gte`]: desde,
      [`${campo}.lte`]: hoy,
    }
    type Resultado = { id: number; genre_ids?: number[]; vote_average?: number; popularity?: number }
    const paginas = await Promise.all(
      ['1', '2'].map(page => this.get<{ results?: Resultado[] }>(`/discover/${mediaType}`, { ...params, page }).catch(() => null))
    )
    // Si alguna página falló no se guarda: la próxima persona la vuelve a pedir.
    if (paginas.some(p => p === null)) return null
    return paginas.flatMap(p => p?.results ?? []).map(r => ({
      mediaType,
      id: r.id,
      generos: generosComoPelicula(r.genre_ids ?? []),
      voto: r.vote_average ?? 0,
      popularidad: r.popularity ?? 0,
    }))
  }

  /** Sólo el nombre, en otro idioma que el de la ficha. */
  nombreEn(mediaType: MediaType, id: number, idioma: Idioma, espana = false): Promise<string | null> {
    return this.recordar(`nombre:${mediaType}:${id}:${idiomaTmdb(idioma, espana)}`, async () => {
      const json = await this.get<{ title?: string; name?: string }>(`/${mediaType}/${id}`, { language: idiomaTmdb(idioma, espana) })
      return (mediaType === 'movie' ? json?.title : json?.name)?.trim() || null
    })
  }

  recomendaciones(mediaType: MediaType, id: number): Promise<string[]> {
    return this.recordar(`recos:${mediaType}:${id}`, async () => {
      const json = await this.get<{ results?: { id: number; media_type?: string }[] }>(
        `/${mediaType}/${id}/recommendations`
      )
      return json ? (json.results ?? []).map(r => clave(r.media_type ?? mediaType, r.id)) : null
    }).then(r => r ?? [])
  }
}

function fechaArgentina(diasAtras: number): string {
  return new Date(Date.now() - AR_OFFSET_MS - diasAtras * DIA_MS).toISOString().slice(0, 10)
}

export function esViernesEnArgentina(ahora = Date.now()): boolean {
  return new Date(ahora - AR_OFFSET_MS).getUTCDay() === 5
}

/** El próximo viernes a las 18 de Argentina (21 UTC). */
export function proximaCorrida(ahora = Date.now()): string {
  const d = new Date(ahora)
  d.setUTCHours(21, 0, 0, 0)
  const dias = (5 - d.getUTCDay() + 7) % 7
  d.setUTCDate(d.getUTCDate() + dias)
  if (d.getTime() <= ahora) d.setUTCDate(d.getUTCDate() + 7)
  return d.toISOString()
}

export async function enParalelo<T, R>(items: T[], cuantos: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const salida: R[] = new Array(items.length)
  let siguiente = 0
  await Promise.all(
    Array.from({ length: Math.min(cuantos, items.length) }, async () => {
      while (siguiente < items.length) {
        const i = siguiente++
        salida[i] = await fn(items[i])
      }
    })
  )
  return salida
}

// ── La elección ────────────────────────────────────────────────────────────

export interface Perfil {
  id: string
  country: string | null
  favorite_platforms: string[] | null
  favorite_genres: string[] | null
  notification_preferences: unknown
}

export interface Eleccion {
  motivo: Motivo
  mediaType: MediaType
  tmdbId: number
  nombre: string
  plataforma: string
  cuerpo: string
  /** La ruta que abre la app: la ficha. */
  url: string
}

export type SinEleccion = 'sin_plataformas' | 'sin_plataformas_en_su_pais' | 'nada_encaja'

const PAIS_POR_DEFECTO = 'AR'

/** El país de la persona. El que no se sabe, Argentina. */
function paisDe(perfil: Perfil): string {
  return perfil.country && /^[A-Z]{2}$/.test(perfil.country) ? perfil.country : PAIS_POR_DEFECTO
}

type Fila = { media_id: number; media_type: string }

async function filasDe<T>(
  admin: SupabaseClient,
  tabla: string,
  columnas: string,
  userId: string,
  orden?: string
): Promise<T[]> {
  // En todas estas tablas, tipo + id del título no se repite para una persona.
  const columnaId = tabla === 'push_semanal_enviados' ? 'tmdb_id' : 'media_id'
  try {
    return await todasLasFilas<T>((d, h) => {
      let q = admin.from(tabla).select(columnas).eq('user_id', userId)
      if (orden) q = q.order(orden, { ascending: false })
      return q.order('media_type').order(columnaId).range(d, h)
    })
  } catch (e) {
    throw new Error(`${tabla}: ${(e as Error).message}`)
  }
}

export function cuerpoDe(motivo: Motivo, plataforma: string, nombre: string, idioma: Idioma): string {
  if (idioma === 'en') {
    return motivo === 'watchlist'
      ? `Now on ${plataforma}: ${nombre}, from your watchlist`
      : `For this weekend on ${plataforma}: ${nombre}`
  }
  if (idioma === 'pt') {
    return motivo === 'watchlist'
      ? `Já está ${enPlataformaPt(plataforma)}: ${nombre}, que você salvou`
      : `Para este fim de semana ${enPlataformaPt(plataforma)}: ${nombre}`
  }
  return motivo === 'watchlist'
    ? `Ya está en ${plataforma}: ${nombre}, que tenías guardada`
    : `Para este finde en ${plataforma}: ${nombre}`
}

/**
 * La elección, en el idioma de la persona. En castellano queda igual, salvo que
 * haya elegido España (`espana`: el título de allá); si TMDB
 * no da el nombre en su idioma, va el de castellano con el resto traducido.
 */
async function enSuIdioma(tmdb: Tmdb, e: Eleccion, idioma: Idioma, espana: boolean): Promise<Eleccion> {
  if (idioma === 'es' && !espana) return e
  const nombre = (await tmdb.nombreEn(e.mediaType, e.tmdbId, idioma, espana)) ?? e.nombre
  return { ...e, nombre, cuerpo: cuerpoDe(e.motivo, e.plataforma, nombre, idioma) }
}

/** Primer título de la lista que esté en alguna de sus plataformas. */
async function primeroDisponible(
  tmdb: Tmdb,
  titulos: { mediaType: MediaType; id: number }[],
  plataformas: Map<number, string>,
  motivo: Motivo,
  pais: string
): Promise<Eleccion | null> {
  // De a tandas, para respetar el orden sin mirar uno por uno.
  for (let i = 0; i < titulos.length; i += 6) {
    const tanda = titulos.slice(i, i + 6)
    const fichas = await Promise.all(tanda.map(t => tmdb.ficha(t.mediaType, t.id, pais)))
    for (let j = 0; j < tanda.length; j++) {
      const ficha = fichas[j]
      if (!ficha) continue
      const proveedor = ficha.proveedores.find(p => plataformas.has(p.id))
      if (!proveedor) continue
      const plataforma = plataformas.get(proveedor.id) || proveedor.nombre
      const { mediaType, id } = tanda[j]
      return {
        motivo,
        mediaType,
        tmdbId: id,
        nombre: ficha.nombre,
        plataforma,
        cuerpo: cuerpoDe(motivo, plataforma, ficha.nombre, 'es'),
        url: `/${mediaType}/${id}`,
      }
    }
  }
  return null
}

/**
 * Lo que le tocaría a una persona esta semana, o por qué nada.
 *
 * `yaRecomendados` son los títulos de "Ferlage te recomienda ver", que se
 * buscan una sola vez por corrida.
 */
async function elegir(
  admin: SupabaseClient,
  tmdb: Tmdb,
  perfil: Perfil,
  yaRecomendados: Set<string>
): Promise<Eleccion | SinEleccion> {
  let plataformas = plataformasDe(perfil.favorite_platforms)
  if (plataformas.size === 0) return 'sin_plataformas'

  // Las de su país, con los ids de ahí (Prime Video es 9 en Estados Unidos) y el
  // nombre de las que no son de las conocidas. Si TMDB no responde, lo que eligió.
  const pais = paisDe(perfil)
  const lista = await tmdb.plataformasDe(pais)
  if (lista) {
    plataformas = new Map(
      [...elegidasEnElPais(perfil.favorite_platforms, lista)].map(([id, p]) => [id, p.name] as [number, string])
    )
    if (plataformas.size === 0) return 'sin_plataformas_en_su_pais'
  }

  const [watchlist, vistas, notas, resenas, enviadas, avisadas] = await Promise.all([
    filasDe<Fila>(admin, 'watchlist', 'media_id, media_type', perfil.id, 'added_at'),
    filasDe<Fila>(admin, 'watched', 'media_id, media_type', perfil.id),
    filasDe<Fila & { rating: number | null }>(admin, 'ratings', 'media_id, media_type, rating', perfil.id, 'rated_at'),
    filasDe<Fila & { rating: number | null }>(admin, 'reviews', 'media_id, media_type, rating', perfil.id, 'created_at'),
    filasDe<{ media_type: string; tmdb_id: number }>(admin, 'push_semanal_enviados', 'media_type, tmdb_id', perfil.id),
    // Lo que ya le avisó "Ya está en…" del cron diario (`lib/disponibilidad.ts`).
    filasDe<Fila>(admin, 'avisos_disponibilidad', 'media_id, media_type', perfil.id),
  ])

  const excluidos = new Set<string>(yaRecomendados)
  for (const f of [...vistas, ...notas, ...resenas]) excluidos.add(clave(f.media_type, f.media_id))
  for (const f of enviadas) excluidos.add(clave(f.media_type, f.tmdb_id))
  for (const f of avisadas) excluidos.add(clave(f.media_type, f.media_id))

  const esTipo = (t: string): t is MediaType => t === 'movie' || t === 'tv'

  // a. La watchlist, de lo último guardado a lo más viejo.
  const guardados = watchlist
    .filter(f => esTipo(f.media_type) && !excluidos.has(clave(f.media_type, f.media_id)))
    .slice(0, WATCHLIST_A_MIRAR)
    .map(f => ({ mediaType: f.media_type as MediaType, id: f.media_id }))
  const deLaLista = await primeroDisponible(tmdb, guardados, plataformas, 'watchlist', pais)
  if (deLaLista) return deLaLista

  // b. Un estreno que encaje con sus géneros y con lo que calificó alto.
  const favoritos = new Set(
    (perfil.favorite_genres ?? []).map(g => GENERO_ID[g]).filter((id): id is number => id !== undefined)
  )
  const altos: { mediaType: MediaType; id: number }[] = []
  for (const f of [...notas, ...resenas]) {
    if (!esTipo(f.media_type) || (f.rating ?? 0) < NOTA_MINIMA) continue
    if (altos.some(a => a.mediaType === f.media_type && a.id === f.media_id)) continue
    altos.push({ mediaType: f.media_type, id: f.media_id })
    if (altos.length >= ALTOS_A_MIRAR) break
  }
  // Sin nada calificado alto no hay con qué decir que un estreno "encaja":
  // los géneros solos le darían a todos lo mismo.
  if (altos.length === 0) return 'nada_encaja'

  const [fichasAltas, recos] = await Promise.all([
    Promise.all(altos.map(a => tmdb.ficha(a.mediaType, a.id, pais))),
    Promise.all(altos.slice(0, ALTOS_CON_RECOS).map(a => tmdb.recomendaciones(a.mediaType, a.id))),
  ])
  const gusto = new Map<number, number>()
  for (const ficha of fichasAltas) {
    for (const g of new Set(ficha?.generos ?? [])) gusto.set(g, (gusto.get(g) ?? 0) + 1)
  }
  const recomendados = new Set(recos.flat())

  const enLista = new Set(watchlist.map(f => clave(f.media_type, f.media_id)))
  const proveedores = [...plataformas.keys()]
  const [peliculas, series] = await Promise.all([
    tmdb.estrenos('movie', proveedores, pais),
    tmdb.estrenos('tv', proveedores, pais),
  ])

  const puntuados = [...peliculas, ...series]
    .filter(c => {
      const k = clave(c.mediaType, c.id)
      return !excluidos.has(k) && !enLista.has(k) && c.voto >= VOTO_MINIMO
    })
    .map(c => {
      const generos = [...new Set(c.generos)]
      const deFavoritos = generos.filter(g => favoritos.has(g)).length
      // Qué parte de lo que calificó alto comparte algún género con el estreno.
      const deGusto = generos.reduce((s, g) => Math.max(s, gusto.get(g) ?? 0), 0) / altos.length
      const recomendado = recomendados.has(clave(c.mediaType, c.id))
      // Tiene que coincidir con sus géneros (si eligió) y con lo que calificó alto.
      const encaja =
        (favoritos.size === 0 || deFavoritos > 0) &&
        (deGusto > 0 || recomendado)
      // En proporción y no en cantidad: si no, gana el título con más géneros.
      const puntaje =
        (recomendado ? 5 : 0) +
        deGusto * 3 +
        (generos.length > 0 ? (deFavoritos / generos.length) * 2 : 0) +
        c.voto / 2
      return { c, encaja, puntaje }
    })
    .filter(p => p.encaja)
    .sort((a, b) => b.puntaje - a.puntaje || b.c.popularidad - a.c.popularidad)
    .slice(0, 6)
    .map(p => ({ mediaType: p.c.mediaType, id: p.c.id }))

  // Se confirma con la ficha en qué plataforma está: discover puede estar atrasado.
  return (await primeroDisponible(tmdb, puntuados, plataformas, 'estreno', pais)) ?? 'nada_encaja'
}

// ── Lo que comparten la corrida y la prueba ────────────────────────────────

function nuevoTmdb(): Tmdb {
  const key = process.env.NEXT_PUBLIC_TMDB_API_KEY
  if (!key) throw new Error('Falta NEXT_PUBLIC_TMDB_API_KEY.')
  return new Tmdb(key)
}

/** Lo que dura la memoria compartida: más que una corrida, menos que una semana. */
const TMDB_VIDA_MS = 6 * 60 * 60 * 1000
let tmdbDeLaInstancia: { tmdb: Tmdb; desde: number } | null = null

/**
 * La misma memoria de TMDB para todas las tandas que caen en esta instancia:
 * con Fluid Compute las invocaciones seguidas (cada 5 minutos, de pg_cron)
 * suelen reusarla, y las fichas y estrenos de la tanda anterior ya están.
 */
function tmdbCompartido(): Tmdb {
  if (!tmdbDeLaInstancia || Date.now() - tmdbDeLaInstancia.desde > TMDB_VIDA_MS) {
    tmdbDeLaInstancia = { tmdb: nuevoTmdb(), desde: Date.now() }
  }
  return tmdbDeLaInstancia.tmdb
}

/** Los títulos que salieron en "Ferlage te recomienda ver". */
async function titulosRecomendados(admin: SupabaseClient): Promise<Set<string>> {
  const filas = await todasLasFilas<{ media_type: string; tmdb_id: number }>((d, h) =>
    admin.from('push_envios').select('media_type, tmdb_id')
      .eq('tipo', 'recomendacion').eq('prueba', false).order('id').range(d, h))
  return new Set(filas.map(r => clave(r.media_type, r.tmdb_id)))
}

/**
 * Cuántas notificaciones recibió cada uno en los últimos 7 días: sus filas de
 * `notifications`, las recomendaciones de Ferlage que le salieron
 * (`recomendacionesPorPersona`), y las semanales y del día 1 que le llegaron
 * (`push_semanal_enviados`, `push_dia1_enviados`).
 *
 * La usan la semanal y la del día 1 (`lib/push-dia1.ts`) para el límite de 3.
 * La semanal va con `sinSemanal`: la del viernes anterior salió hace 7 días
 * menos unos minutos, y contarla dejaba afuera a casi todos con sólo dos
 * recomendaciones en la semana (el 25/12/2026, a 6.860 personas).
 */
export async function notificacionesDeLaSemana(
  admin: SupabaseClient,
  perfiles: { id: string; notification_preferences: unknown }[],
  opciones: { sinSemanal?: boolean } = {}
): Promise<Map<string, number>> {
  const desde = new Date(Date.now() - SEMANA_MS).toISOString()
  const cuenta = new Map<string, number>()

  const ids = perfiles.map(p => p.id)
  for (const [id, n] of await recomendacionesPorPersona(admin, perfiles, desde)) cuenta.set(id, n)

  for (let i = 0; i < ids.length; i += 100) {
    const tanda = ids.slice(i, i + 100)
    for (let desdeFila = 0; ; desdeFila += 1000) {
      // Las filas del cron diario con `sin_push` sólo cuentan si salieron como
      // push (`push_enviado_en`): las otras quedaron en la bandeja, sin sonar.
      const { data, error: e } = await admin
        .from('notifications')
        .select('user_id')
        .in('user_id', tanda)
        .gte('created_at', desde)
        .or('sin_push.eq.false,push_enviado_en.not.is.null')
        .order('id')
        .range(desdeFila, desdeFila + 999)
      if (e) throw new Error(`notifications: ${e.message}`)
      for (const row of (data ?? []) as { user_id: string }[]) {
        cuenta.set(row.user_id, (cuenta.get(row.user_id) ?? 0) + 1)
      }
      if (!data || data.length < 1000) break
    }

    // Las armadas para cada persona. Sin la tabla (falta el SQL), no suman.
    for (const tabla of opciones.sinSemanal ? ['push_dia1_enviados'] : ['push_semanal_enviados', 'push_dia1_enviados']) {
      let filas: { user_id: string }[]
      try {
        filas = await todasLasFilas((d, h) => admin.from(tabla).select('user_id')
          .in('user_id', tanda).gte('creado_en', desde).order('user_id').order('creado_en').range(d, h))
      } catch (e) {
        if (faltaLaTabla(e as { code?: string; message: string })) continue
        throw new Error(`${tabla}: ${(e as Error).message}`)
      }
      for (const row of filas) {
        cuenta.set(row.user_id, (cuenta.get(row.user_id) ?? 0) + 1)
      }
    }
  }
  return cuenta
}

/** user_id → sus tokens. */
async function tokensPorUsuario(admin: SupabaseClient, userId?: string): Promise<Map<string, string[]>> {
  const porUsuario = new Map<string, Set<string>>()
  for (let desde = 0; ; desde += 1000) {
    let q = admin.from('user_devices').select('user_id, push_token').order('push_token').range(desde, desde + 999)
    if (userId) q = q.eq('user_id', userId)
    const { data, error } = await q
    if (error) throw new Error(`user_devices: ${error.message}`)
    for (const row of (data ?? []) as { user_id: string; push_token: string | null }[]) {
      if (!row.push_token) continue
      const set = porUsuario.get(row.user_id) ?? new Set<string>()
      set.add(row.push_token)
      porUsuario.set(row.user_id, set)
    }
    if (!data || data.length < 1000) break
  }
  return new Map([...porUsuario].map(([id, set]) => [id, [...set]]))
}

async function perfilesDe(admin: SupabaseClient, ids: string[]): Promise<Perfil[]> {
  const perfiles: Perfil[] = []
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await admin
      .from('profiles')
      .select('id, country, favorite_platforms, favorite_genres, notification_preferences')
      .in('id', ids.slice(i, i + 200))
    if (error) throw new Error(`profiles: ${error.message}`)
    perfiles.push(...((data ?? []) as Perfil[]))
  }
  return perfiles
}

// ── La corrida de los viernes, por tandas ──────────────────────────────────
//
// Hasta el 2026-11 se armaba y se mandaba todo en una sola invocación de 5
// minutos como mucho; con más de 5.000 aparatos ya no alcanzaba (el 20/11 se
// cortó después de mandar y quedó en "Armando…"; el 27/11 no salió).
//
// Ahora (supabase-semanal-por-tandas-2026-11.sql):
//
//   - `semanal_empezar` da la corrida de la semana, y la crea una sola vez.
//   - Cada invocación toma el turno (`semanal_tomar`: nadie más trabaja con
//     esa corrida mientras tanto) y sigue desde `cursor`: las personas van en
//     orden de user_id, de a `TANDA`. Después de cada tanda guarda el cursor,
//     los totales y los tickets, y actualiza la fila de `push_envios`, así el
//     panel ve cómo va. Con tiempo de sobra sigue con otra tanda.
//   - pg_cron la vuelve a llamar cada 5 minutos los viernes de 18 a 21 de
//     Argentina hasta que termina; ahí la fila queda con el resumen y los
//     tickets, y los recibos se revisan como en los demás envíos.
//
// Nunca dos a la misma persona: `semanal_reservar` anota a cada una antes de
// mandar, con un único por envío y persona. Si una invocación se corta en el
// medio de una tanda, la siguiente la repite, saltea a quien ya quedó anotado
// y manda al resto. Quien quedó anotado justo antes del corte puede quedarse
// sin la push esa semana: mejor eso que mandarle dos.

/** Personas por tanda. */
const TANDA = 400
/**
 * Otra tanda en la misma invocación sólo si, tardando 1,5 veces lo que tardó
 * la última, termina antes de esto (el máximo de la función es 300 s). Medido
 * el 2026-11-29: una tanda de 400 tarda ~55-70 s.
 */
const PRESUPUESTO_MS = 230 * 1000
/** El turno vence después de lo que puede durar una invocación: si sigue tomado, la anterior sigue viva. */
const TURNO_S = 330
/** Una corrida que no terminó en esto se cierra con lo que llegó a mandar. */
const VIDA_CORRIDA_MS = 6 * 60 * 60 * 1000
/** Personas eligiéndose a la vez (cada una hace varios pedidos a TMDB). */
const EN_PARALELO = 6

export interface ResumenCorrida {
  envioId: number | null
  /** Por qué no corrió, si no corrió. */
  saltada?: string
  /** Si con esta invocación la corrida quedó terminada. */
  terminada: boolean
  /** Personas con aparato en total, y cuántas ya se revisaron. */
  total: number
  revisados: number
  tandas: number
  conAparato: number
  apagada: number
  sinPlataformas: number
  porLimite: number
  nadaEncaja: number
  errores: number
  /** Ya estaban anotadas en esta corrida (una tanda repetida tras un corte). */
  yaAnotadas: number
  deLaWatchlist: number
  estrenos: number
  destinatarios: number
  enviados: number
  fallidos: number
  tokensBorrados: number
}

/** Los contadores que se suman tanda por tanda. */
const CONTADORES = [
  'conAparato', 'apagada', 'sinPlataformas', 'porLimite', 'nadaEncaja', 'errores', 'yaAnotadas',
  'deLaWatchlist', 'estrenos', 'destinatarios', 'enviados', 'fallidos', 'tokensBorrados',
] as const
type Contadores = Record<(typeof CONTADORES)[number], number>

function contadoresVacios(): Contadores {
  return Object.fromEntries(CONTADORES.map(c => [c, 0])) as Contadores
}

function sumar(a: Contadores, b: Contadores) {
  for (const c of CONTADORES) a[c] += b[c]
}

interface FilaCorrida {
  envio_id: number
  cursor: string | null
  revisados: number
  tandas: number
  resumen: Partial<Contadores> & { total?: number }
  tickets: ExpoTicketRef[]
  terminada_en: string | null
  creada_en: string
}

export interface OpcionesCorrida {
  /** Sólo estas personas (la prueba). */
  soloUsuarios?: string[]
  /** No mira el tope de 3 notificaciones en 7 días (la prueba). */
  ignorarTope?: boolean
  /** Personas por tanda; por defecto `TANDA`. */
  tanda?: number
  /** Elige pero no anota ni manda nada (para medir una tanda). */
  simular?: boolean
}

function resumenDe(fila: FilaCorrida, extra: Partial<ResumenCorrida> = {}): ResumenCorrida {
  return {
    ...contadoresVacios(),
    ...fila.resumen,
    envioId: fila.envio_id,
    terminada: !!fila.terminada_en,
    total: fila.resumen.total ?? 0,
    revisados: fila.revisados,
    tandas: fila.tandas,
    ...extra,
  }
}

async function leerCorrida(admin: SupabaseClient, envioId: number): Promise<FilaCorrida | null> {
  const { data, error } = await admin
    .from('push_semanal_corridas')
    .select('envio_id, cursor, revisados, tandas, resumen, tickets, terminada_en, creada_en')
    .eq('envio_id', envioId)
    .maybeSingle()
  if (faltaLaTabla(error)) throw new Error('Falta correr supabase-semanal-por-tandas-2026-11.sql.')
  if (error) throw new Error(`push_semanal_corridas: ${error.message}`)
  return data as FilaCorrida | null
}

/**
 * Lo que llama el cron: empieza la corrida de la semana o sigue la que está
 * en curso. Se puede llamar todas las veces que haga falta.
 */
export async function correrSemanal(admin: SupabaseClient): Promise<ResumenCorrida> {
  const { data, error } = await admin.rpc('semanal_empezar', { p_titulo: TITULO_SEMANAL })
  if (error) {
    if (/semanal_empezar/.test(error.message)) throw new Error('Falta correr supabase-semanal-por-tandas-2026-11.sql.')
    throw new Error(`semanal_empezar: ${error.message}`)
  }
  const envioId = ((data ?? []) as { envio_id: number }[])[0]?.envio_id
  if (!envioId) throw new Error('semanal_empezar no devolvió la corrida.')

  const fila = await leerCorrida(admin, envioId)
  const vacia = { ...contadoresVacios(), envioId, terminada: true, total: 0, revisados: 0, tandas: 0 }
  // Una corrida de antes de las tandas (sin fila de progreso): ya pasó.
  if (!fila) return { ...vacia, saltada: 'Ya corrió esta semana.' }
  if (fila.terminada_en) return resumenDe(fila, { saltada: 'Ya terminó esta semana.' })
  if (Date.now() - Date.parse(fila.creada_en) > VIDA_CORRIDA_MS) {
    await cerrarCorrida(admin, fila, resumenDe(fila), true)
    return resumenDe(fila, { terminada: true, saltada: 'Se cerró con lo que llegó a mandar: pasaron más de 6 horas.' })
  }
  return seguirCorrida(admin, envioId)
}

/**
 * Una prueba de la corrida por tandas, de punta a punta, sólo para estas
 * personas: queda como envío de prueba (`prueba: true`) en el historial.
 */
export async function probarCorridaPorTandas(
  admin: SupabaseClient,
  userIds: string[],
  opciones: Omit<OpcionesCorrida, 'soloUsuarios'> = {}
): Promise<ResumenCorrida> {
  const { data: fila, error } = await admin
    .from('push_envios')
    .insert({ tipo: 'semanal', prueba: true, titulo: TITULO_SEMANAL, cuerpo: 'Empezando…', url: '/', destinatarios: 0, enviado_por: userIds[0] ?? null })
    .select('id')
    .single()
  if (error || !fila) throw new Error(error?.message ?? 'No se pudo registrar la prueba.')
  const { error: e } = await admin.from('push_semanal_corridas').insert({ envio_id: fila.id })
  if (e) throw new Error(`push_semanal_corridas: ${e.message}`)
  return seguirCorrida(admin, fila.id, { ...opciones, soloUsuarios: userIds })
}

/** Toma el turno y procesa tandas hasta terminar o quedarse sin tiempo. */
export async function seguirCorrida(
  admin: SupabaseClient,
  envioId: number,
  opciones: OpcionesCorrida = {}
): Promise<ResumenCorrida> {
  const inicio = Date.now()
  const { data: tomada, error } = await admin.rpc('semanal_tomar', { p_envio: envioId, p_segundos: TURNO_S })
  if (error) throw new Error(`semanal_tomar: ${error.message}`)
  const fila = ((tomada ?? []) as FilaCorrida[])[0]
  if (!fila) {
    const actual = await leerCorrida(admin, envioId)
    if (!actual) throw new Error(`No existe la corrida ${envioId}.`)
    return resumenDe(actual, {
      saltada: actual.terminada_en ? 'Ya terminó.' : 'Otra invocación está trabajando con esta corrida.',
    })
  }

  try {
    const tamano = opciones.tanda ?? TANDA
    const tokens = await tokensPorUsuario(admin)
    // El orden de user_id es el del cursor: el mismo en todas las invocaciones.
    let ids = [...tokens.keys()].sort()
    if (opciones.soloUsuarios) {
      const solo = new Set(opciones.soloUsuarios)
      ids = ids.filter(id => solo.has(id))
    }
    const tmdb = tmdbCompartido()
    const yaRecomendados = await titulosRecomendados(admin)

    const acumulado: Contadores = { ...contadoresVacios(), ...fila.resumen }
    let { cursor, revisados, tandas } = fila
    let tickets = fila.tickets ?? []

    for (;;) {
      const desde = cursor
      const pendientes = desde ? ids.filter(id => id > desde) : ids
      const tanda = pendientes.slice(0, tamano)
      const inicioTanda = Date.now()
      if (tanda.length > 0) {
        const parcial = await procesarTanda(admin, envioId, tanda, tokens, tmdb, yaRecomendados, opciones)
        sumar(acumulado, parcial.contadores)
        tickets = [...tickets, ...parcial.tickets]
        cursor = tanda[tanda.length - 1]
        revisados += tanda.length
        tandas++
      }

      const progreso = {
        cursor, revisados, tandas, tickets,
        resumen: { ...acumulado, total: ids.length },
        ocupada_hasta: new Date(Date.now() + TURNO_S * 1000).toISOString(),
      }
      const { error: e } = await admin.from('push_semanal_corridas').update(progreso).eq('envio_id', envioId)
      if (e) throw new Error(`push_semanal_corridas: ${e.message}`)
      const actual: FilaCorrida = { ...fila, ...progreso }

      if (pendientes.length <= tamano) {
        await cerrarCorrida(admin, actual, resumenDe(actual), false)
        return resumenDe(actual, { terminada: true })
      }
      await guardarAvance(admin, envioId, resumenDe(actual))
      const ultima = Date.now() - inicioTanda
      if (Date.now() - inicio + ultima * 1.5 > PRESUPUESTO_MS) return resumenDe(actual)
    }
  } finally {
    // Se suelta el turno: la próxima llamada sigue sin esperar a que venza.
    await admin.from('push_semanal_corridas').update({ ocupada_hasta: null }).eq('envio_id', envioId)
  }
}

/**
 * Mide tandas con gente real sin escribir nada: elige para las primeras
 * personas (en el orden de la corrida) y cuenta qué les tocaría. Las tandas
 * van seguidas con la misma memoria de TMDB, como en una corrida.
 */
export async function simularTandas(admin: SupabaseClient, cuantas = TANDA, veces = 2) {
  const tokens = await tokensPorUsuario(admin)
  const ids = [...tokens.keys()].sort()
  const tmdb = tmdbCompartido()
  const yaRecomendados = await titulosRecomendados(admin)
  const salida: { desde: number; personas: number; segundos: number; contadores: Contadores }[] = []
  for (let v = 0; v < veces; v++) {
    const tanda = ids.slice(v * cuantas, (v + 1) * cuantas)
    if (tanda.length === 0) break
    const inicio = Date.now()
    const { contadores } = await procesarTanda(admin, -1, tanda, tokens, tmdb, yaRecomendados, { simular: true })
    salida.push({ desde: v * cuantas, personas: tanda.length, segundos: (Date.now() - inicio) / 1000, contadores })
  }
  return { total: ids.length, tandas: salida }
}

function textoDe(r: ResumenCorrida): string {
  const personas = r.deLaWatchlist + r.estrenos
  return `${personas} ${personas === 1 ? 'persona' : 'personas'}: ${r.deLaWatchlist} de la watchlist, ${r.estrenos} estrenos`
}

/** Los números hasta ahora, en la fila del panel. Los tickets van recién al cerrar. */
async function guardarAvance(admin: SupabaseClient, envioId: number, r: ResumenCorrida) {
  const { error } = await admin
    .from('push_envios')
    .update({
      cuerpo: `Enviando… ${textoDe(r)} (${r.revisados} de ${r.total} revisadas)`,
      destinatarios: r.destinatarios,
      enviados: r.enviados,
      fallidos: r.fallidos,
      tokens_borrados: r.tokensBorrados,
    })
    .eq('id', envioId)
  if (error) console.error('[semanal] no se pudo guardar el avance:', error.message)
}

/** Deja la fila de `push_envios` como cualquier envío terminado y la corrida cerrada. */
async function cerrarCorrida(admin: SupabaseClient, fila: FilaCorrida, r: ResumenCorrida, cortada: boolean) {
  const tickets = fila.tickets ?? []
  const { error } = await admin
    .from('push_envios')
    .update({
      cuerpo: cortada ? `${textoDe(r)} · se cortó con ${r.revisados} de ${r.total} revisadas` : textoDe(r),
      destinatarios: r.destinatarios,
      enviados: r.enviados,
      fallidos: r.fallidos,
      tokens_borrados: r.tokensBorrados,
      tickets: tickets.length > 0 ? tickets : null,
      recibos_revisados_en: tickets.length > 0 ? null : new Date().toISOString(),
    })
    .eq('id', fila.envio_id)
  if (error) throw new Error(`push_envios: ${error.message}`)
  const { error: e } = await admin
    .from('push_semanal_corridas')
    // Los tickets ya están en push_envios: no se guardan dos veces.
    .update({ terminada_en: new Date().toISOString(), tickets: [] })
    .eq('envio_id', fila.envio_id)
  if (e) throw new Error(`push_semanal_corridas: ${e.message}`)
}

/** Elige, anota y manda a una tanda. */
async function procesarTanda(
  admin: SupabaseClient,
  envioId: number,
  ids: string[],
  tokens: Map<string, string[]>,
  tmdb: Tmdb,
  yaRecomendados: Set<string>,
  opciones: OpcionesCorrida
): Promise<{ contadores: Contadores; tickets: ExpoTicketRef[] }> {
  const c = contadoresVacios()

  // Quien ya quedó anotado en esta corrida (la tanda se repite tras un corte) no se vuelve a elegir.
  // De a 100: 400 ids en la URL de un solo pedido la hacen demasiado larga.
  const anotadas = new Set<string>()
  for (let i = 0; i < ids.length; i += 100) {
    const { data: previas, error: previasError } = await admin
      .from('push_semanal_enviados')
      .select('user_id')
      .eq('envio_id', envioId)
      .in('user_id', ids.slice(i, i + 100))
    if (previasError) throw new Error(`push_semanal_enviados: ${previasError.message}`)
    for (const r of (previas ?? []) as { user_id: string }[]) anotadas.add(r.user_id)
  }
  c.yaAnotadas = anotadas.size

  const perfiles = await perfilesDe(admin, ids.filter(id => !anotadas.has(id)))
  c.conAparato = perfiles.length
  const prendidos = perfiles.filter(p => !envioApagado(p.notification_preferences, 'semanal'))
  c.apagada = perfiles.length - prendidos.length
  const conPlataformas = prendidos.filter(p => plataformasDe(p.favorite_platforms).size > 0)
  c.sinPlataformas = prendidos.length - conPlataformas.length

  let candidatos = conPlataformas
  if (!opciones.ignorarTope) {
    const recibidas = await notificacionesDeLaSemana(admin, conPlataformas, { sinSemanal: true })
    candidatos = conPlataformas.filter(p => (recibidas.get(p.id) ?? 0) < LIMITE_NOTIFICACIONES)
    c.porLimite = conPlataformas.length - candidatos.length
  }

  const candidatosIds = candidatos.map(p => p.id)
  const [idiomas, deEspana] = await Promise.all([idiomasDe(admin, candidatosIds), eligieronEspana(admin, candidatosIds)])
  const elecciones = await enParalelo(candidatos, EN_PARALELO, async p => {
    try {
      const eleccion = await elegir(admin, tmdb, p, yaRecomendados)
      return {
        perfil: p,
        eleccion: typeof eleccion === 'string' ? eleccion : await enSuIdioma(tmdb, eleccion, idiomas.get(p.id) ?? 'es', deEspana.has(p.id)),
      }
    } catch (err) {
      console.error(`[semanal] ${p.id}:`, (err as Error).message)
      return { perfil: p, eleccion: null }
    }
  })

  const elegidos: { userId: string; eleccion: Eleccion }[] = []
  for (const { perfil, eleccion } of elecciones) {
    if (eleccion === null) c.errores++
    else if (eleccion === 'sin_plataformas' || eleccion === 'sin_plataformas_en_su_pais') c.sinPlataformas++
    else if (eleccion === 'nada_encaja') c.nadaEncaja++
    else elegidos.push({ userId: perfil.id, eleccion })
  }
  if (elegidos.length === 0) return { contadores: c, tickets: [] }
  if (opciones.simular) {
    for (const { eleccion: e } of elegidos) {
      if (e.motivo === 'watchlist') c.deLaWatchlist++
      else c.estrenos++
    }
    return { contadores: c, tickets: [] }
  }

  // Se anota a cada una antes de mandar: a quien no quedó anotada no se le manda.
  const { data: reservadas, error } = await admin.rpc('semanal_reservar', {
    p_envio: envioId,
    p_filas: elegidos.map(({ userId, eleccion: e }) => ({
      user_id: userId,
      media_type: e.mediaType,
      tmdb_id: e.tmdbId,
      motivo: e.motivo,
      plataforma: e.plataforma,
      cuerpo: e.cuerpo,
      aparatos: tokens.get(userId)?.length ?? 0,
    })),
  })
  if (error) throw new Error(`semanal_reservar: ${error.message}`)
  const reservados = new Set(((reservadas ?? []) as { user_id: string }[]).map(r => r.user_id))

  const mensajes: ExpoMessage[] = []
  for (const { userId, eleccion: e } of elegidos) {
    if (!reservados.has(userId)) continue
    if (e.motivo === 'watchlist') c.deLaWatchlist++
    else c.estrenos++
    for (const token of tokens.get(userId) ?? []) {
      mensajes.push({
        token,
        title: TITULO_POR_IDIOMA[idiomas.get(userId) ?? 'es'],
        body: e.cuerpo,
        // `entityId` es el envío: la app lo devuelve en `push_abierta`.
        data: { url: e.url, type: 'semanal', entityId: String(envioId) },
      })
    }
  }
  if (mensajes.length === 0) return { contadores: c, tickets: [] }

  const resultado = await sendExpoPushMessages(mensajes)
  c.destinatarios = mensajes.length
  c.enviados = resultado.aceptados.length
  c.fallidos = resultado.fallidos
  c.tokensBorrados = await deleteDeadTokens(admin, resultado.muertos)
  return { contadores: c, tickets: resultado.aceptados }
}

// ── La prueba del panel ────────────────────────────────────────────────────

export interface ResultadoPrueba {
  eleccion: Eleccion | null
  /** Por qué no hay nada para mandar. */
  sinEleccion: string | null
  /** Cosas que harían que el viernes no le llegue, aunque la prueba salga. */
  avisos: string[]
  envioId: number | null
  destinatarios: number
  enviados: number
  fallidos: number
}

/**
 * Arma la semanal de una persona y se la manda sólo a ella. No reserva el
 * título: el viernes le puede tocar el mismo.
 */
export async function probarSemanal(admin: SupabaseClient, userId: string): Promise<ResultadoPrueba> {
  const [perfil] = await perfilesDe(admin, [userId])
  if (!perfil) throw new Error('No se encontró tu perfil.')
  const tokens = (await tokensPorUsuario(admin, userId)).get(userId) ?? []

  const avisos: string[] = []
  if (envioApagado(perfil.notification_preferences, 'semanal')) {
    avisos.push('Tenés apagado "Tu resumen semanal" en los ajustes de la app: el viernes no te llegaría.')
  }
  const recibidas = (await notificacionesDeLaSemana(admin, [perfil], { sinSemanal: true })).get(userId) ?? 0
  if (recibidas >= LIMITE_NOTIFICACIONES) {
    avisos.push(`En los últimos 7 días recibiste ${recibidas} notificaciones: si fuera viernes, la tuya se saltearía.`)
  }

  const vacio = { avisos, envioId: null, destinatarios: 0, enviados: 0, fallidos: 0 }
  const tmdb = nuevoTmdb()
  const idioma = await idiomaDe(admin, userId)
  const elegida = await elegir(admin, tmdb, perfil, await titulosRecomendados(admin))
  const eleccion = typeof elegida === 'string' ? elegida : await enSuIdioma(tmdb, elegida, idioma, (await eligieronEspana(admin, [userId])).has(userId))
  if (eleccion === 'sin_plataformas') {
    return { ...vacio, eleccion: null, sinEleccion: 'No elegiste plataformas en tu perfil: no te tocaría ninguna.' }
  }
  if (eleccion === 'sin_plataformas_en_su_pais') {
    return { ...vacio, eleccion: null, sinEleccion: `Ninguna de tus plataformas está en tu país (${paisDe(perfil)}): no te tocaría ninguna.` }
  }
  if (eleccion === 'nada_encaja') {
    return {
      ...vacio,
      eleccion: null,
      sinEleccion: 'Nada de tu watchlist está en tus plataformas y ningún estreno encaja con tus géneros y tus calificaciones: esta semana no te llegaría nada.',
    }
  }
  if (tokens.length === 0) {
    return { ...vacio, eleccion, sinEleccion: 'Tu usuario no tiene ningún aparato con notificaciones activadas.' }
  }

  const { data: fila, error } = await admin
    .from('push_envios')
    .insert({
      tipo: 'semanal',
      prueba: true,
      media_type: eleccion.mediaType,
      tmdb_id: eleccion.tmdbId,
      titulo: TITULO_POR_IDIOMA[idioma],
      cuerpo: eleccion.cuerpo,
      url: eleccion.url,
      destinatarios: tokens.length,
      enviado_por: userId,
    })
    .select('id')
    .single()
  if (faltaLaTabla(error)) throw new Error('Falta correr supabase-push-semanal-2026-10.sql.')
  if (error || !fila) throw new Error(error?.message ?? 'No se pudo registrar la prueba.')

  const resultado = await sendExpoPushMessages(tokens.map(token => ({
    token,
    title: TITULO_POR_IDIOMA[idioma],
    body: eleccion.cuerpo,
    data: { url: eleccion.url, type: 'semanal', entityId: String(fila.id) },
  })))
  const borrados = await deleteDeadTokens(admin, resultado.muertos)
  await admin
    .from('push_envios')
    .update({
      enviados: resultado.aceptados.length,
      fallidos: resultado.fallidos,
      tokens_borrados: borrados,
      tickets: resultado.aceptados.length > 0 ? resultado.aceptados : null,
      recibos_revisados_en: resultado.aceptados.length > 0 ? null : new Date().toISOString(),
    })
    .eq('id', fila.id)

  return {
    eleccion,
    sinEleccion: null,
    avisos,
    envioId: fila.id,
    destinatarios: tokens.length,
    enviados: resultado.aceptados.length,
    fallidos: resultado.fallidos,
  }
}
