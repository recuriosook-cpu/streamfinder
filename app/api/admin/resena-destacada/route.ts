import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireAdminClient } from '@/lib/service-role'
import { tagFicha } from '@/lib/creator-recommendations'
import { FERLAGE_ID } from '@/lib/ferlage'
import { RESENA_COMPLETA, esDestacada, lecturasDe, type ExtrasResena } from '@/lib/lecturas'

/**
 * /api/admin/resena-destacada — la "Reseña destacada" de cada título.
 *
 *   GET ?buscar=odisea       títulos con reseñas de usuarios (sin `buscar`, los
 *                            que más tienen) y las últimas destacadas
 *   GET ?tipo=movie&id=123   las reseñas de ese título, por me gusta y lecturas
 *   POST { id }              la marca (reemplaza a la que hubiera) y le avisa al
 *                            autor, una sola vez por reseña (`destacar_resena`)
 *   DELETE ?id=…             la saca
 *
 * Sólo reseñas con texto, y nunca las de @Ferlageok. Marcar y sacar purgan la
 * ficha de la CDN, que si no la seguiría mostrando igual hasta 24 horas.
 */

export const runtime = 'nodejs'

export interface TituloConResenas {
  mediaType: 'movie' | 'tv'
  mediaId: number
  title: string
  posterPath: string | null
  resenas: number
}

export interface ResenaElegible {
  id: string
  mediaType: 'movie' | 'tv'
  mediaId: number
  title: string
  body: string
  rating: number | null
  spoiler: boolean
  creadaEn: string
  editadaEn: string | null
  username: string
  likes: number
  lecturas: number
  destacada: boolean
  /** Por qué no se puede elegir, o `null` si se puede. */
  impedimento: string | null
}

export interface EstadoDestacadas { titulos: TituloConResenas[]; actuales: ResenaElegible[] }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Mismo criterio que el resto de `/api/admin`. */
async function requireAdmin() {
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll() },
        setAll(cs) { cs.forEach(({ name, value, options }) => { try { cookieStore.set(name, value, options) } catch { /**/ } }) },
      },
    }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: profile } = await supabase.from('profiles').select('username').eq('id', user.id).single()
  return profile?.username === 'Ferlageok' ? user : null
}

type Fila = ExtrasResena & {
  id: string; user_id: string; media_id: number; media_type: 'movie' | 'tv'; title: string
  body: string | null; rating: number | null; has_spoiler: boolean | null
  created_at: string; updated_at: string | null; review_likes: { user_id: string }[]
}

async function armar(admin: SupabaseClient, filas: Fila[]): Promise<ResenaElegible[]> {
  const autores = [...new Set(filas.map(f => f.user_id))]
  const { data, error } = autores.length
    ? await admin.from('profiles').select('id, username, hide_activity, blocked').in('id', autores)
    : { data: [], error: null }
  if (error) throw new Error(error.message)
  const perfiles = new Map((data ?? []).map(p => [p.id as string, p]))
  return filas.filter(f => f.body?.trim()).map(f => {
    const p = perfiles.get(f.user_id)
    return {
      id: f.id, mediaType: f.media_type, mediaId: Number(f.media_id), title: f.title,
      body: f.body!.trim(), rating: f.rating === null ? null : Number(f.rating),
      spoiler: f.has_spoiler === true, creadaEn: f.created_at, editadaEn: f.updated_at,
      username: p?.username ?? 'Usuario', likes: f.review_likes.length,
      lecturas: lecturasDe(f), destacada: esDestacada(f),
      impedimento: !p || p.blocked ? 'La cuenta está suspendida'
        : p.hide_activity ? 'Tiene "Ocultar actividad" prendido'
        : null,
    }
  })
}

const error500 = (e: unknown) => {
  const message = e instanceof Error ? e.message : 'Error'
  console.error('[resena-destacada]', message)
  return NextResponse.json({ message }, { status: 500 })
}

export async function GET(req: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ message: 'No autorizado' }, { status: 401 })
  const { admin, failure } = requireAdminClient('admin/resena-destacada')
  if (failure) return failure
  const q = req.nextUrl.searchParams

  try {
    const id = Number(q.get('id'))
    if (q.has('id')) {
      if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ message: 'id inválido' }, { status: 400 })
      const { data, error } = await admin
        .from('reviews').select(RESENA_COMPLETA)
        .eq('media_id', id).eq('media_type', q.get('tipo') === 'tv' ? 'tv' : 'movie')
        .neq('user_id', FERLAGE_ID).not('body', 'is', null).limit(500)
      if (error) throw new Error(error.message)
      const resenas = await armar(admin, (data ?? []) as Fila[])
      resenas.sort((a, b) => b.likes - a.likes || b.lecturas - a.lecturas || b.creadaEn.localeCompare(a.creadaEn))
      return NextResponse.json({ resenas })
    }

    const [titulos, actuales] = await Promise.all([
      admin.rpc('titulos_con_resenas', { p_buscar: q.get('buscar') ?? '', p_excluir: FERLAGE_ID, p_limite: 12 }),
      admin.from('resenas_destacadas').select(`elegida_en, reviews(${RESENA_COMPLETA})`)
        .order('elegida_en', { ascending: false }).limit(10),
    ])
    if (titulos.error) throw new Error(titulos.error.message)
    if (actuales.error) throw new Error(actuales.error.message)
    const filas = (actuales.data as unknown as { reviews: Fila | null }[]).map(d => d.reviews).filter((r): r is Fila => !!r)
    return NextResponse.json({
      titulos: (titulos.data as { media_type: 'movie' | 'tv'; media_id: number; title: string; poster_path: string | null; resenas: number }[])
        .map(t => ({ mediaType: t.media_type, mediaId: t.media_id, title: t.title, posterPath: t.poster_path, resenas: t.resenas })),
      actuales: await armar(admin, filas),
    } satisfies EstadoDestacadas)
  } catch (e) {
    return error500(e)
  }
}

export async function POST(req: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ message: 'No autorizado' }, { status: 401 })
  const { admin, failure } = requireAdminClient('admin/resena-destacada')
  if (failure) return failure
  const { id } = (await req.json().catch(() => ({}))) as { id?: unknown }
  if (typeof id !== 'string' || !UUID.test(id)) return NextResponse.json({ message: 'id inválido' }, { status: 400 })

  try {
    const { data: fila, error: errFila } = await admin.from('reviews').select(RESENA_COMPLETA).eq('id', id).maybeSingle()
    if (errFila) throw new Error(errFila.message)
    const [resena] = fila && (fila as Fila).user_id !== FERLAGE_ID ? await armar(admin, [fila as Fila]) : []
    if (!resena) return NextResponse.json({ message: 'Esa reseña ya no existe o no se puede elegir.' }, { status: 404 })
    if (resena.impedimento) return NextResponse.json({ message: `No se puede destacar. ${resena.impedimento}.` }, { status: 409 })

    const { data, error } = await admin.rpc('destacar_resena', { p_review: id })
    if (error) throw new Error(error.message)
    revalidateTag(tagFicha(resena.mediaType, resena.mediaId), { expire: 0 })
    return NextResponse.json({ ok: true, avisado: (data as { avisado: boolean } | null)?.avisado ?? false })
  } catch (e) {
    return error500(e)
  }
}

export async function DELETE(req: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ message: 'No autorizado' }, { status: 401 })
  const { admin, failure } = requireAdminClient('admin/resena-destacada')
  if (failure) return failure
  const id = req.nextUrl.searchParams.get('id') ?? ''
  if (!UUID.test(id)) return NextResponse.json({ message: 'id inválido' }, { status: 400 })

  const { data, error } = await admin.from('resenas_destacadas').delete().eq('review_id', id).select('media_type, media_id').maybeSingle()
  if (error) return error500(new Error(error.message))
  if (data) revalidateTag(tagFicha(data.media_type as 'movie' | 'tv', data.media_id), { expire: 0 })
  return NextResponse.json({ ok: true })
}
