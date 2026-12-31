import { cleanId, cleanUuid } from '@/lib/analytics-sanitize'

/**
 * Los eventos del inicio de la app, tal como los pide `inicio_registrar`
 * (supabase-inicio-medicion-2026-12-31.sql). Funciones puras: llega cualquier
 * cosa y sale una fila buena o `null`.
 */

export interface LoteInicio {
  visitas: FilaVisita[]
  toques: FilaToque[]
  fichas: FilaFicha[]
}

interface Quien { a: string; u: string | null }
interface FilaVisita extends Quien {
  visita: string; sistema: string | null; version: string | null
  vistas: Record<string, number>; hasta: string | null; hasta_posicion: number | null; titulos: string[]
}
interface FilaToque extends Quien {
  visita: string; seccion: string; posicion: number; destino: string; lugar: number | null
}
interface FilaFicha extends Quien {
  visita: string; seccion: string; posicion: number; media_type: 'movie' | 'tv'; media_id: number
}

type Props = Record<string, unknown>

const SECCION = /^[a-z][a-z-]{1,30}$/
const TITULO = /^(movie|tv):\d{1,9}$/
/** 'movie:603', 'plataforma:prime-video', 'perfil'. */
const DESTINO = /^[a-z-]{1,20}(:[a-z0-9_-]{1,90})?$/i
const MAX_SECCIONES = 30
const MAX_TITULOS = 60

const entero = (v: unknown, max: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= max ? v : null
const seccionDe = (v: unknown) => (typeof v === 'string' && SECCION.test(v) ? v : null)
const lista = (v: unknown, max: number) => (typeof v === 'string' ? v.split(',').slice(0, max) : [])

export function filaVisita(p: Props, quien: Quien, sistema: string | null): FilaVisita | null {
  const visita = cleanUuid(p.visita)
  if (!visita) return null
  const vistas: Record<string, number> = {}
  for (const par of lista(p.vistas, MAX_SECCIONES)) {
    const [clave, n] = par.split(':')
    const seccion = seccionDe(clave)
    const posicion = entero(Number(n), 100)
    if (seccion && posicion) vistas[seccion] = posicion
  }
  const hasta = seccionDe(p.hasta)
  return {
    ...quien, visita, sistema, version: cleanId(p.version, 20), vistas, hasta,
    hasta_posicion: hasta ? entero(p.hasta_posicion, 100) : null,
    titulos: lista(p.titulos, MAX_TITULOS).filter(t => TITULO.test(t)),
  }
}

export function filaToque(p: Props, quien: Quien): FilaToque | null {
  const visita = cleanUuid(p.visita)
  const seccion = seccionDe(p.seccion)
  const posicion = entero(p.posicion, 100)
  if (!visita || !seccion || !posicion) return null
  if (typeof p.destino !== 'string' || !DESTINO.test(p.destino)) return null
  return { ...quien, visita, seccion, posicion, destino: p.destino, lugar: entero(p.lugar, 1000) }
}

/** Un `media_opened` que vino del inicio. Los demás dan `null`. */
export function filaFicha(p: Props, quien: Quien): FilaFicha | null {
  if (p.desde !== 'inicio') return null
  const visita = cleanUuid(p.visita)
  const seccion = seccionDe(p.seccion)
  const posicion = entero(p.posicion, 100)
  const media_id = entero(p.media_id, 2_147_483_647)
  if (!visita || !seccion || !posicion || !media_id) return null
  if (p.media_type !== 'movie' && p.media_type !== 'tv') return null
  return { ...quien, visita, seccion, posicion, media_type: p.media_type, media_id }
}
