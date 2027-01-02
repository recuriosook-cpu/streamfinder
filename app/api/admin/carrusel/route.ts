import { NextResponse, type NextRequest } from 'next/server'
import { fetchTmdb } from '@/lib/tmdb-castellano'
import { requireAdmin } from '@/lib/admin-sesion'
import { requireAdminClient } from '@/lib/service-role'

/**
 * /api/admin/carrusel — la tarjeta fijada del carrusel del inicio de la app.
 *
 *   GET      la que hay, vigente o vencida, o `null`
 *   POST     { mediaType, tmdbId, textos, hasta }   la pone (reemplaza a la que hubiera)
 *   DELETE   la saca
 *
 * La app lee `carrusel_fijada` directo de la base, que sólo le deja ver la
 * vigente: acá no hay nada que purgar.
 */

export const runtime = 'nodejs'

const TMDB_KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY
const IDIOMAS = ['es', 'en', 'pt'] as const
const MAX_ETIQUETA = 20
const MAX_FECHA = 40

export interface TextosFijada { etiqueta: string; fecha: string }
export interface Fijada {
  mediaType: 'movie' | 'tv'
  tmdbId: number
  textos: Partial<Record<(typeof IDIOMAS)[number], TextosFijada>>
  /** El último día que se muestra, en Argentina: '2027-02-11'. */
  hasta: string
  vigente: boolean
  /** `null` si TMDB no contestó. */
  titulo: string | null
  imagen: string | null
}

interface Fila {
  media_type: 'movie' | 'tv'; tmdb_id: number; textos: Fijada['textos']; hasta: string
}

const error = (status: number, message: string) => NextResponse.json({ message }, { status })

/** Medianoche argentina (UTC-3, sin horario de verano) del día siguiente. */
const finDelDia = (dia: string) => new Date(Date.parse(`${dia}T00:00:00-03:00`) + 24 * 3600_000)
const ultimoDia = (hasta: string) => new Date(Date.parse(hasta) - 27 * 3600_000).toISOString().slice(0, 10)

/** `null` si TMDB no contestó; `'no-existe'` si la ficha no está. */
async function fichaDe(tipo: 'movie' | 'tv', id: number) {
  try {
    const res = await fetchTmdb(`https://api.themoviedb.org/3/${tipo}/${id}?api_key=${TMDB_KEY}&language=es-MX`, { cache: 'no-store' })
    if (res.status === 404) return 'no-existe' as const
    if (!res.ok) return null
    const d = await res.json() as { title?: string; name?: string; backdrop_path: string | null }
    return { titulo: d.title ?? d.name ?? '', imagen: d.backdrop_path }
  } catch {
    return null
  }
}

function aFijada(f: Fila, ficha: Awaited<ReturnType<typeof fichaDe>>): Fijada {
  const datos = ficha === 'no-existe' ? null : ficha
  return {
    mediaType: f.media_type, tmdbId: f.tmdb_id, textos: f.textos, hasta: ultimoDia(f.hasta),
    vigente: Date.parse(f.hasta) > Date.now(), titulo: datos?.titulo ?? null, imagen: datos?.imagen ?? null,
  }
}

export async function GET() {
  if (!await requireAdmin()) return error(401, 'No autorizado.')
  const { admin, failure } = requireAdminClient('admin/carrusel')
  if (failure) return failure
  const { data, error: err } = await admin
    .from('carrusel_fijada').select('media_type, tmdb_id, textos, hasta').maybeSingle<Fila>()
  if (err) return error(500, err.message)
  return NextResponse.json({ fijada: data && aFijada(data, await fichaDe(data.media_type, data.tmdb_id)) })
}

/** Los textos de cada idioma, o el mensaje de qué falta. En inglés y portugués son opcionales. */
function leerTextos(v: unknown): Fijada['textos'] | string {
  const textos: Fijada['textos'] = {}
  for (const idioma of IDIOMAS) {
    const t = (v as Record<string, Partial<TextosFijada>> | null)?.[idioma]
    const etiqueta = typeof t?.etiqueta === 'string' ? t.etiqueta.trim() : ''
    const fecha = typeof t?.fecha === 'string' ? t.fecha.trim() : ''
    if (!etiqueta && !fecha && idioma !== 'es') continue
    if (!etiqueta || !fecha) return `Faltan la etiqueta o el texto de fecha${idioma === 'es' ? '' : idioma === 'en' ? ' en inglés' : ' en portugués'}.`
    if (etiqueta.length > MAX_ETIQUETA || fecha.length > MAX_FECHA) {
      return `La etiqueta va hasta ${MAX_ETIQUETA} letras y el texto de fecha hasta ${MAX_FECHA}.`
    }
    textos[idioma] = { etiqueta, fecha }
  }
  return textos
}

export async function POST(req: NextRequest) {
  if (!await requireAdmin()) return error(401, 'No autorizado.')
  const { admin, failure } = requireAdminClient('admin/carrusel')
  if (failure) return failure

  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  const tipo = body?.mediaType
  const id = body?.tmdbId
  if ((tipo !== 'movie' && tipo !== 'tv') || typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
    return error(400, 'Elegí una película o una serie.')
  }
  const textos = leerTextos(body?.textos)
  if (typeof textos === 'string') return error(400, textos)

  const dia = typeof body?.hasta === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.hasta) ? body.hasta : ''
  const hasta = finDelDia(dia)
  if (Number.isNaN(hasta.getTime())) return error(400, 'Falta hasta qué día se muestra.')
  if (hasta.getTime() <= Date.now()) return error(400, 'Ese día ya pasó.')

  const ficha = await fichaDe(tipo, id)
  if (ficha === null) return error(502, 'TMDB no contestó. Probá de nuevo en un rato.')
  if (ficha === 'no-existe') return error(400, 'Ese título ya no está en TMDB.')
  if (!ficha.imagen) return error(400, `${ficha.titulo} todavía no tiene imagen de fondo en TMDB: el carrusel se vería vacío.`)

  const fila: Fila = { media_type: tipo, tmdb_id: id, textos, hasta: hasta.toISOString() }
  const { error: err } = await admin.from('carrusel_fijada').upsert({ id: 1, ...fila, actualizada_en: new Date().toISOString() })
  if (err) return error(500, err.message)
  return NextResponse.json({ fijada: aFijada(fila, ficha) })
}

export async function DELETE() {
  if (!await requireAdmin()) return error(401, 'No autorizado.')
  const { admin, failure } = requireAdminClient('admin/carrusel')
  if (failure) return failure
  const { error: err } = await admin.from('carrusel_fijada').delete().eq('id', 1)
  if (err) return error(500, err.message)
  return NextResponse.json({ ok: true })
}
