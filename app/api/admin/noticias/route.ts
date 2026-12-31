import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireAdmin } from '@/lib/admin-sesion'
import { requireAdminClient } from '@/lib/service-role'
import { purgarNoticias } from '@/lib/noticias-purga'
import { todasLasFilas } from '@/lib/todas-las-filas'
import { avisoDe, recomendacionDeHoy } from '@/lib/noticias-aviso'
import {
  AVISOS_ENCENDIDOS, LARGO, diaArgentina, esUrlWeb, faltaParaPublicar, slugDe,
  type Etiqueta, type Foto, type NoticiaAdmin, type LecturasNoticia, type NoticiaDatos, type NoticiaResumen, type ResultadoAviso, type TipoEtiqueta,
} from '@/lib/noticias'

/**
 * /api/admin/noticias — el panel `/admin/noticias`.
 *
 *   GET               todas, sin el texto, de la última tocada a la más vieja
 *   GET ?id=…         una entera
 *   GET ?avisos       lo que hace falta para el aviso: la recomendación que ya salió hoy
 *   POST { id?, datos, accion, publicarEn? }   crea (sin id) o guarda
 *   DELETE ?id=…      la borra, con sus comentarios y me gusta
 *
 * `accion`:
 *   guardar     cambia el contenido y deja el estado como estaba
 *   publicar    sale ahora. Si ya había estado publicada, conserva su fecha
 *   programar   sale en `publicarEn`
 *   borrador    la saca de publicada o programada
 *
 * La dirección (slug) sigue al título hasta que la noticia sale; después queda
 * fija, para no romper los links ya compartidos.
 */

export const runtime = 'nodejs'

type Accion = 'guardar' | 'publicar' | 'programar' | 'borrador'
const ACCIONES: Accion[] = ['guardar', 'publicar', 'programar', 'borrador']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const RUTA_TMDB = /^\/[\w-]+\.(?:jpg|jpeg|png|webp)$/i
const RUTA_PROPIA = /^fotos\/[0-9a-f]{16}\.webp$/
const MAX_ETIQUETAS = 20

const COLUMNAS_LISTA =
  'id, slug, titulo, foto_origen, foto_ruta, foto_ancho, foto_alto, estado, publicada_en, actualizada_en, noticia_etiquetas(tipo, tmdb_id, nombre, imagen, anio, orden)'
const COLUMNAS = `${COLUMNAS_LISTA}, cuerpo, pregunta, foto_credito, fuente_nombre, fuente_url, avisar, aviso, salida_en`

interface Fila {
  id: string; slug: string; titulo: string
  foto_origen: Foto['origen'] | null; foto_ruta: string | null; foto_ancho: number | null; foto_alto: number | null
  estado: 'borrador' | 'publicada'; publicada_en: string | null; actualizada_en: string
  noticia_etiquetas: { tipo: TipoEtiqueta; tmdb_id: number; nombre: string; imagen: string | null; anio: number | null; orden: number }[]
}
type FilaEntera = Fila & {
  cuerpo: string; pregunta: string; foto_credito: string | null; fuente_nombre: string | null; fuente_url: string | null
  avisar: boolean; aviso: ResultadoAviso | null; salida_en: string | null
}

const yaSalio = (f: { publicada_en: string | null }) => f.publicada_en !== null && Date.parse(f.publicada_en) <= Date.now()

function aResumen(f: Fila): Omit<NoticiaResumen, 'lecturas'> {
  return {
    id: f.id, slug: f.slug, titulo: f.titulo,
    foto: f.foto_ruta && f.foto_origen ? { origen: f.foto_origen, ruta: f.foto_ruta, ancho: f.foto_ancho!, alto: f.foto_alto! } : null,
    etiquetas: [...f.noticia_etiquetas].sort((a, b) => a.orden - b.orden)
      .map(e => ({ tipo: e.tipo, tmdbId: e.tmdb_id, nombre: e.nombre, imagen: e.imagen, anio: e.anio })),
    estado: f.estado === 'borrador' ? 'borrador' : yaSalio(f) ? 'publicada' : 'programada',
    publicadaEn: f.publicada_en, actualizadaEn: f.actualizada_en,
  }
}

/** Ya se mandó o ya salió: el aviso no se puede cambiar. */
const avisoCerrado = (f: FilaEntera) => f.aviso === 'enviado' || (yaSalio(f) && f.salida_en !== null)

async function aNoticia(admin: SupabaseClient, f: FilaEntera): Promise<NoticiaAdmin> {
  return {
    ...aResumen(f), cuerpo: f.cuerpo, pregunta: f.pregunta, fotoCredito: f.foto_credito ?? '',
    fuenteNombre: f.fuente_nombre ?? '', fuenteUrl: f.fuente_url ?? '',
    avisar: f.avisar, aviso: f.aviso ? await avisoDe(admin, f.id, f.aviso) : null, avisoCerrado: avisoCerrado(f),
  }
}

const error = (status: number, message: string) => NextResponse.json({ message }, { status })

function falla(e: unknown) {
  const message = e instanceof Error ? e.message : (e as { message?: string } | null)?.message ?? 'Error'
  console.error('[admin/noticias]', message)
  return error(500, message)
}

async function leer(admin: SupabaseClient, id: string): Promise<FilaEntera | null> {
  const { data, error: e } = await admin.from('noticias').select(COLUMNAS).eq('id', id).maybeSingle()
  if (e) throw new Error(e.message)
  return data as FilaEntera | null
}

/** Lo que llegó del panel, limpio. Un texto si algo no va. */
function revisar(x: unknown): NoticiaDatos | string {
  const d = (x ?? {}) as Record<string, unknown>
  const texto = (k: string) => (typeof d[k] === 'string' ? (d[k] as string).replace(/\r\n?/g, '\n').trim() : '')
  const n: NoticiaDatos = {
    titulo: texto('titulo').replace(/\s+/g, ' '), cuerpo: texto('cuerpo'), pregunta: texto('pregunta'), foto: null,
    fotoCredito: texto('fotoCredito'), fuenteNombre: texto('fuenteNombre'), fuenteUrl: texto('fuenteUrl'), etiquetas: [],
    avisar: d.avisar === true && AVISOS_ENCENDIDOS,
  }
  if (!n.titulo) return 'Ponele un título para poder guardarla.'
  const topes: [string, string, number][] = [
    ['El título', n.titulo, LARGO.titulo], ['El texto', n.cuerpo, LARGO.cuerpo], ['La pregunta', n.pregunta, LARGO.pregunta],
    ['El crédito', n.fotoCredito, LARGO.credito], ['El nombre de la fuente', n.fuenteNombre, LARGO.fuenteNombre],
    ['El link de la fuente', n.fuenteUrl, LARGO.fuenteUrl],
  ]
  for (const [que, valor, tope] of topes) if (valor.length > tope) return `${que} no puede tener más de ${tope} caracteres.`
  if (n.fuenteUrl && !esUrlWeb(n.fuenteUrl)) return 'El link de la fuente tiene que empezar con https://'

  if (d.foto) {
    const f = d.foto as Partial<Foto>
    const rutaOk = typeof f.ruta === 'string' && (f.origen === 'tmdb' ? RUTA_TMDB : RUTA_PROPIA).test(f.ruta)
    if (!f.origen || !['tmdb', 'prensa', 'propia'].includes(f.origen) || !rutaOk
      || !Number.isInteger(f.ancho) || !Number.isInteger(f.alto) || f.ancho! <= 0 || f.alto! <= 0) return 'La foto no es válida. Elegila de nuevo.'
    n.foto = { origen: f.origen, ruta: f.ruta!, ancho: f.ancho!, alto: f.alto! }
  }

  const etiquetas = Array.isArray(d.etiquetas) ? (d.etiquetas as Partial<Etiqueta>[]) : []
  if (etiquetas.length > MAX_ETIQUETAS) return `No puede tener más de ${MAX_ETIQUETAS} etiquetas.`
  const vistas = new Set<string>()
  for (const e of etiquetas) {
    if (!e || !['movie', 'tv', 'person'].includes(e.tipo ?? '') || !Number.isSafeInteger(e.tmdbId) || e.tmdbId! <= 0
      || typeof e.nombre !== 'string' || !e.nombre.trim()) return 'Hay una etiqueta que no es válida. Sacala y agregala de nuevo.'
    const clave = `${e.tipo}/${e.tmdbId}`
    if (vistas.has(clave)) continue
    vistas.add(clave)
    n.etiquetas.push({
      tipo: e.tipo!, tmdbId: e.tmdbId!, nombre: e.nombre.trim().slice(0, 300),
      imagen: typeof e.imagen === 'string' && RUTA_TMDB.test(e.imagen) ? e.imagen : null,
      anio: Number.isInteger(e.anio) && e.anio! > 1800 && e.anio! < 2200 ? e.anio! : null,
    })
  }
  return n
}

/** El slug del título, con un número atrás si ya lo usa otra noticia. */
async function slugLibre(admin: SupabaseClient, titulo: string, id: string | null): Promise<string> {
  const base = slugDe(titulo)
  const { data, error: e } = await admin.from('noticias').select('id, slug').like('slug', `${base}%`).limit(1000)
  if (e) throw new Error(e.message)
  const usados = new Set((data ?? []).filter(f => f.id !== id).map(f => f.slug as string))
  if (!usados.has(base)) return base
  let n = 2
  while (usados.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}

export async function GET(req: NextRequest) {
  if (!(await requireAdmin())) return error(401, 'No autorizado')
  const { admin, failure } = requireAdminClient('admin/noticias')
  if (failure) return failure
  const id = req.nextUrl.searchParams.get('id')

  try {
    if (req.nextUrl.searchParams.has('avisos')) return NextResponse.json({ recomendacionHoy: await recomendacionDeHoy(admin) })
    if (id !== null) {
      if (!UUID.test(id)) return error(400, 'id inválido')
      const fila = await leer(admin, id)
      return fila ? NextResponse.json({ noticia: await aNoticia(admin, fila) }) : error(404, 'Esa noticia ya no existe.')
    }
    const filas = await todasLasFilas<Fila & { noticia_lecturas_total: LecturasNoticia | null }>((d, h) =>
      admin.from('noticias').select(`${COLUMNAS_LISTA}, noticia_lecturas_total(web, app)`).order('actualizada_en', { ascending: false }).order('id').range(d, h))
    return NextResponse.json({ noticias: filas.map((f): NoticiaResumen => ({ ...aResumen(f), lecturas: f.noticia_lecturas_total ?? { web: 0, app: 0 } })) })
  } catch (e) {
    return falla(e)
  }
}

export async function POST(req: NextRequest) {
  if (!(await requireAdmin())) return error(401, 'No autorizado')
  const { admin, failure } = requireAdminClient('admin/noticias')
  if (failure) return failure

  const body = (await req.json().catch(() => null)) as { id?: unknown; datos?: unknown; accion?: unknown; publicarEn?: unknown } | null
  const id = body?.id ?? null
  if (id !== null && (typeof id !== 'string' || !UUID.test(id))) return error(400, 'id inválido')
  const accion = body?.accion as Accion
  if (!ACCIONES.includes(accion)) return error(400, 'accion inválida')
  const datos = revisar(body?.datos)
  if (typeof datos === 'string') return error(400, datos)

  try {
    const antes = id ? await leer(admin, id) : null
    if (id && !antes) return error(404, 'Esa noticia ya no existe.')
    const salio = antes !== null && yaSalio(antes)

    let estado: Fila['estado'] = antes?.estado ?? 'borrador'
    let publicadaEn = antes?.publicada_en ?? null
    if (accion === 'publicar') {
      estado = 'publicada'
      if (!salio) publicadaEn = new Date().toISOString()
    } else if (accion === 'programar') {
      const t = typeof body?.publicarEn === 'string' ? Date.parse(body.publicarEn) : NaN
      if (Number.isNaN(t)) return error(400, 'Elegí el día y la hora.')
      if (t <= Date.now()) return error(400, 'Esa hora ya pasó. Elegí una más adelante o publicala ahora.')
      if (salio) return error(409, 'Esta noticia ya salió: no se puede programar de nuevo.')
      estado = 'publicada'
      publicadaEn = new Date(t).toISOString()
    } else if (accion === 'borrador') {
      estado = 'borrador'
      // La que ya salió guarda su fecha, por si vuelve; la programada la pierde.
      if (!salio) publicadaEn = null
    }

    if (estado === 'publicada') {
      const falta = faltaParaPublicar(datos)
      if (falta.length) return error(400, `Para que salga falta ${new Intl.ListFormat('es').format(falta)}.`)
    }

    const avisar = antes && avisoCerrado(antes) ? antes.avisar : datos.avisar
    const { data, error: e } = await admin.rpc('noticia_guardar', {
      p_id: id,
      p_datos: {
        slug: salio ? antes!.slug : await slugLibre(admin, datos.titulo, id as string | null),
        titulo: datos.titulo, cuerpo: datos.cuerpo, pregunta: datos.pregunta,
        foto_origen: datos.foto?.origen ?? null, foto_ruta: datos.foto?.ruta ?? null,
        foto_ancho: datos.foto?.ancho ?? null, foto_alto: datos.foto?.alto ?? null,
        foto_credito: datos.fotoCredito || null, fuente_nombre: datos.fuenteNombre || null, fuente_url: datos.fuenteUrl || null,
        estado, publicada_en: publicadaEn, avisar,
      },
      p_etiquetas: datos.etiquetas.map(t => ({ tipo: t.tipo, tmdb_id: t.tmdbId, nombre: t.nombre, imagen: t.imagen, anio: t.anio })),
    })
    if (e?.code === '23505' && e.message.includes('noticias_un_aviso_por_dia')) {
      return error(409, `El ${diaArgentina(publicadaEn!).split('-').reverse().join('/')} ya tiene otra noticia con aviso, y es uno por día. Sacale el aviso a una de las dos.`)
    }
    if (e?.code === 'P0002') return error(404, 'Esa noticia ya no existe.')
    if (e) throw new Error(e.message)
    const fila = await leer(admin, data as string)
    if (!fila) return error(404, 'Esa noticia ya no existe.')
    // Se ve (o se veía) en la web: que el cambio aparezca en la próxima visita.
    if (yaSalio(fila) && (fila.estado === 'publicada' || antes?.estado === 'publicada')) purgarNoticias([aResumen(fila), ...(antes ? [aResumen(antes)] : [])])
    return NextResponse.json({ noticia: await aNoticia(admin, fila) })
  } catch (e) {
    return falla(e)
  }
}

/** La foto queda en Storage, como las portadas de las recomendaciones: puede haber copias cacheadas que la usan. */
export async function DELETE(req: NextRequest) {
  if (!(await requireAdmin())) return error(401, 'No autorizado')
  const { admin, failure } = requireAdminClient('admin/noticias')
  if (failure) return failure
  const id = req.nextUrl.searchParams.get('id') ?? ''
  if (!UUID.test(id)) return error(400, 'id inválido')
  try {
    const antes = await leer(admin, id)
    const { error: e } = await admin.from('noticias').delete().eq('id', id)
    if (e) throw new Error(e.message)
    if (antes) purgarNoticias([aResumen(antes)])
    return NextResponse.json({ ok: true })
  } catch (e) {
    return falla(e)
  }
}
