// SERVER-ONLY — lee y escribe con la service role.

import type { SupabaseClient } from '@supabase/supabase-js'
import { LATINO, sinTraducir } from './tmdb-castellano'
import { diaArgentina, enParalelo, tmdbJson } from './cron-tmdb'
import { PAGINAS_ESTRENOS, type PaginaEstrenos } from './estrenos-paginas'

/**
 * La foto diaria del catálogo de cada plataforma y país de `/estrenos`.
 *
 * TMDB sólo dice dónde está un título hoy. Se baja el catálogo entero
 * (`/discover`), se compara con el del día anterior (`catalogo_foto`) y lo que
 * antes no estaba se anota en `catalogo_llegadas` con el día en que se vio.
 * La primera foto no anota nada: no hay con qué comparar.
 *
 * ── Repartida ──────────────────────────────────────────────────────────────
 *
 * Son 92 catálogos (46 páginas, cine y series por separado) y unas 12.000
 * páginas de TMDB por día. `/api/cron/catalogo` se llama una vez por hora y
 * hace una tanda de ~700 pedidos, empezando por el que hace más que no se
 * mira. Cada uno se fotografía una vez por día, siempre a una hora parecida.
 * En la base es una lectura y dos escrituras por catálogo.
 *
 * ── Lo que no cuenta como llegada ──────────────────────────────────────────
 *
 *   · Lo que faltó hace poco y volvió (`ausentes`): TMDB pierde títulos por
 *     unos días, y a veces una plataforma entera.
 *   · Lo que no tiene póster o fecha: no hay qué mostrar.
 *   · Un salto enorme (`saltoMasivo`): es TMDB que cambió cómo carga la
 *     plataforma, no 2.000 estrenos. La foto se toma como nueva base.
 *
 * Una foto incompleta (una página que TMDB no dio) no se guarda: se reintenta
 * en la hora siguiente y se compara contra la última buena.
 */

/** Pedidos a TMDB por tanda. Un catálogo empezado se termina aunque se pase. */
const PEDIDOS_POR_TANDA = 700
/** No se empieza otro catálogo después de esto (la función corta a los 300 s). */
const PRESUPUESTO_MS = 150_000
const EN_PARALELO = 6
/** TMDB no deja pedir más allá de la página 500. */
const PAGINA_MAXIMA = 500
const AUSENTE_DIAS = 30

type Tipo = 'movie' | 'tv'
interface Resultado {
  id: number; title?: string; name?: string; poster_path: string | null
  original_title?: string; original_name?: string; original_language?: string
  release_date?: string; first_air_date?: string; popularity?: number
}
interface Pagina { total_pages: number; total_results: number; results: Resultado[] }

export interface Llegada { id: number; titulo: string; poster: string; fecha: string; popularidad: number }
interface FotoPrevia { ids: number[]; ausentes: Record<string, string>; primera: string }

const saltoMasivo = (llegaron: number, antes: number) => llegaron > Math.max(200, antes * 0.08)

/**
 * La comparación, sin red ni base. `hoy` es el catálogo de hoy; lo que se
 * devuelve en `llegadas` son ids.
 */
export function comparar(previa: FotoPrevia, hoy: Set<number>, dia: string): {
  llegadas: number[]; ausentes: Record<string, string>; masivo: boolean
} {
  const antes = new Set(previa.ids)
  const limite = new Date(Date.parse(dia) - AUSENTE_DIAS * 864e5).toISOString().slice(0, 10)
  const ausentes: Record<string, string> = {}
  for (const [id, desde] of Object.entries(previa.ausentes)) {
    if (desde >= limite && !hoy.has(Number(id))) ausentes[id] = desde
  }
  for (const id of antes) if (!hoy.has(id)) ausentes[id] = dia
  const llegadas = [...hoy].filter(id => {
    if (antes.has(id)) return false
    const seFue = previa.ausentes[id]
    return !seFue || seFue < limite
  })
  const masivo = saltoMasivo(llegadas.length, antes.size)
  return { llegadas: masivo ? [] : llegadas, ausentes, masivo }
}

/** Baja catálogos contando los pedidos. */
class Lector {
  pedidos = 0

  private async pagina(params: Record<string, string>, tipo: Tipo, page: number): Promise<Pagina> {
    const qs = new URLSearchParams({ api_key: process.env.NEXT_PUBLIC_TMDB_API_KEY ?? '', ...params, page: String(page) })
    let ultimo = ''
    for (let intento = 0; intento < 4; intento++) {
      if (intento > 0) await new Promise(r => setTimeout(r, 1000 * intento))
      this.pedidos++
      try {
        // Sin caché de datos de Vercel: se cobra por escritura (ver lib/cron-tmdb.ts).
        const res = await fetch(`https://api.themoviedb.org/3/discover/${tipo}?${qs}`, {
          cache: 'no-store', signal: AbortSignal.timeout(10_000),
        })
        if (res.ok) return (await res.json()) as Pagina
        ultimo = `HTTP ${res.status}`
      } catch (e) {
        ultimo = (e as Error).name
      }
    }
    // Sin la URL: lleva la clave de TMDB.
    throw new Error(`TMDB ${tipo} página ${page}: ${ultimo}`)
  }

  /**
   * El catálogo entero. Los que pasan las 500 páginas (Prime Video en Estados
   * Unidos) se parten por fecha, a la mitad las veces que haga falta.
   */
  async catalogo(p: PaginaEstrenos, tipo: Tipo): Promise<Map<number, Resultado>> {
    const campo = tipo === 'movie' ? 'primary_release_date' : 'first_air_date'
    const base: Record<string, string> = {
      watch_region: p.pais.codigo,
      with_watch_providers: p.plataforma.ids.join('|'),
      with_watch_monetization_types: 'flatrate|free|ads',
      include_adult: 'false',
      language: LATINO,
      // Un orden que no se mueve mientras se recorre (la popularidad, sí).
      sort_by: `${campo}.desc`,
    }
    const todos = new Map<number, Resultado>()

    const recorrer = async (desde?: number, hasta?: number): Promise<void> => {
      const dia = (t: number) => new Date(t).toISOString().slice(0, 10)
      const params = desde === undefined ? base : { ...base, [`${campo}.gte`]: dia(desde), [`${campo}.lte`]: dia(hasta!) }
      const primera = await this.pagina(params, tipo, 1)
      if (primera.total_pages > PAGINA_MAXIMA) {
        const a = desde ?? Date.UTC(1890, 0, 1)
        const b = hasta ?? Date.now() + 730 * 864e5
        if (b - a < 2 * 864e5) throw new Error(`${p.ruta} ${tipo}: más de ${PAGINA_MAXIMA} páginas en un día`)
        // El primer corte en 2015: a la mitad exacta de 1890-hoy no hay casi nada.
        const medio = desde === undefined ? Date.UTC(2015, 0, 1) : a + Math.floor((b - a) / 2 / 864e5) * 864e5
        await recorrer(a, medio)
        await recorrer(medio + 864e5, b)
        return
      }
      const vistos = new Set<number>()
      const sumar = (pg: Pagina) => { for (const r of pg.results) { vistos.add(r.id); todos.set(r.id, r) } }
      sumar(primera)
      let siguiente = 2
      await Promise.all(Array.from({ length: EN_PARALELO }, async () => {
        while (siguiente <= primera.total_pages) sumar(await this.pagina(params, tipo, siguiente++))
      }))
      // Si el catálogo cambió mientras se bajaba, alguno puede quedar entre dos páginas.
      if (vistos.size < primera.total_results * 0.99) {
        throw new Error(`${p.ruta} ${tipo}: ${vistos.size} de ${primera.total_results}`)
      }
    }
    await recorrer()
    return todos
  }
}

export interface ResumenCatalogo {
  dia: string
  hechos: { pagina: string; tipo: Tipo; total: number; llegadas: number; nueva?: boolean; masivo?: boolean }[]
  pendientes: number
  pedidos: number
  errores: string[]
}

async function fotografiar(admin: SupabaseClient, lector: Lector, p: PaginaEstrenos, tipo: Tipo, dia: string) {
  const clave = { plataforma: p.plataforma.slug, pais: p.pais.codigo, media_type: tipo }
  const catalogo = await lector.catalogo(p, tipo)
  const { data, error } = await admin.from('catalogo_foto').select('ids, ausentes, primera').match(clave).maybeSingle()
  if (error) throw new Error(`catalogo_foto: ${error.message}`)
  const previa = data as FotoPrevia | null
  // TMDB contestó bien pero sin nada: es una falla suya, no una plataforma que cerró.
  if (catalogo.size === 0 && (previa?.ids.length ?? 0) > 0) throw new Error(`${p.ruta} ${tipo}: catálogo vacío`)

  const c = previa ? comparar(previa, new Set(catalogo.keys()), dia) : null
  const llegadas = c?.llegadas ?? []
  // Los que TMDB no tiene en latino, de a uno y sólo los que llegaron: completar
  // el catálogo entero duplicaría los pedidos.
  const deEspana = new Map<number, string>()
  await enParalelo(llegadas.filter(id => sinTraducir(catalogo.get(id)!)), 6, async id => {
    const f = await tmdbJson<Resultado>(`/${tipo}/${id}`, { language: LATINO })
    const t = (f?.title ?? f?.name)?.trim()
    if (t) deEspana.set(id, t)
  })
  const filas = llegadas.flatMap(id => {
    const r = catalogo.get(id)!
    const titulo = deEspana.get(id) ?? (r.title ?? r.name)?.trim()
    const fecha = r.release_date || r.first_air_date
    return titulo && fecha && r.poster_path
      ? [{ plataforma: clave.plataforma, pais: clave.pais, media_type: tipo, media_id: id, dia, titulo, poster_path: r.poster_path, fecha, popularidad: r.popularity ?? 0 }]
      : []
  })
  // Primero las llegadas y después la foto: si se corta en el medio, la hora
  // siguiente las vuelve a encontrar y las escribe encima.
  for (let i = 0; i < filas.length; i += 500) {
    const { error: e } = await admin.from('catalogo_llegadas').upsert(filas.slice(i, i + 500), { onConflict: 'plataforma,pais,dia,media_type,media_id' })
    if (e) throw new Error(`catalogo_llegadas: ${e.message}`)
  }
  const { error: e } = await admin.from('catalogo_foto').upsert({
    ...clave, ids: [...catalogo.keys()].sort((a, b) => a - b), total: catalogo.size,
    ausentes: c?.ausentes ?? {}, primera: previa?.primera ?? dia, dia, tomada_en: new Date().toISOString(),
  }, { onConflict: 'plataforma,pais,media_type' })
  if (e) throw new Error(`catalogo_foto: ${e.message}`)
  return { pagina: p.ruta, tipo, total: catalogo.size, llegadas: filas.length, ...(previa ? {} : { nueva: true }), ...(c?.masivo ? { masivo: true } : {}) }
}

/** Una tanda: los catálogos que hoy no se miraron, del que hace más al que hace menos. */
export async function fotografiarCatalogos(
  admin: SupabaseClient,
  { pedidos = PEDIDOS_POR_TANDA, ms = PRESUPUESTO_MS } = {},
): Promise<ResumenCatalogo> {
  if (!process.env.NEXT_PUBLIC_TMDB_API_KEY) throw new Error('Falta NEXT_PUBLIC_TMDB_API_KEY')
  const inicio = Date.now()
  const dia = diaArgentina()
  const { data, error } = await admin.from('catalogo_foto').select('plataforma, pais, media_type, dia, tomada_en')
  if (error) throw new Error(`catalogo_foto: ${error.message}`)
  const ultima = new Map((data ?? []).map(f => [`${f.plataforma}|${f.pais}|${f.media_type}`, f as { dia: string; tomada_en: string }]))

  const cola = PAGINAS_ESTRENOS
    .flatMap(p => (['movie', 'tv'] as const).map(tipo => ({ p, tipo, u: ultima.get(`${p.plataforma.slug}|${p.pais.codigo}|${tipo}`) })))
    .filter(x => !x.u || x.u.dia < dia)
    .sort((a, b) => (a.u?.tomada_en ?? '').localeCompare(b.u?.tomada_en ?? ''))

  const lector = new Lector()
  const resumen: ResumenCatalogo = { dia, hechos: [], pendientes: cola.length, pedidos: 0, errores: [] }
  for (const { p, tipo } of cola) {
    if (lector.pedidos >= pedidos || Date.now() - inicio > ms) break
    try {
      resumen.hechos.push(await fotografiar(admin, lector, p, tipo, dia))
      resumen.pendientes--
    } catch (e) {
      resumen.errores.push((e as Error).message)
    }
  }
  resumen.pedidos = lector.pedidos
  return resumen
}
