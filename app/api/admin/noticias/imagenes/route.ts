import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin-sesion'

/**
 * GET /api/admin/noticias/imagenes?tipo=movie|tv|person&id=603 — las imágenes
 * de TMDB de una etiqueta: las apaisadas primero (sin texto antes que con
 * texto) y después los pósters; de una persona, sus fotos.
 */

export const runtime = 'nodejs'

export interface ImagenTmdb { ruta: string; ancho: number; alto: number }

interface Cruda { file_path: string; width: number; height: number; iso_639_1: string | null; vote_average: number }

const MAX_POR_GRUPO = 30

export async function GET(req: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ message: 'No autorizado' }, { status: 401 })
  const tipo = req.nextUrl.searchParams.get('tipo') ?? ''
  const id = Number(req.nextUrl.searchParams.get('id'))
  if (!['movie', 'tv', 'person'].includes(tipo) || !Number.isSafeInteger(id) || id <= 0) {
    return NextResponse.json({ message: 'tipo o id inválido' }, { status: 400 })
  }

  try {
    const res = await fetch(
      `https://api.themoviedb.org/3/${tipo}/${id}/images?api_key=${process.env.NEXT_PUBLIC_TMDB_API_KEY}&include_image_language=null,es,en`,
      { next: { revalidate: 3600 } },
    )
    if (!res.ok) throw new Error(`TMDB ${res.status}`)
    const d = (await res.json()) as { backdrops?: Cruda[]; posters?: Cruda[]; profiles?: Cruda[] }
    const orden = (a: Cruda, b: Cruda) => Number(a.iso_639_1 !== null) - Number(b.iso_639_1 !== null) || b.vote_average - a.vote_average
    const grupo = (xs: Cruda[] | undefined): ImagenTmdb[] =>
      [...(xs ?? [])].sort(orden).slice(0, MAX_POR_GRUPO).map(i => ({ ruta: i.file_path, ancho: i.width, alto: i.height }))
    return NextResponse.json({ imagenes: [...grupo(d.backdrops), ...grupo(d.posters), ...grupo(d.profiles)] })
  } catch (e) {
    console.error('[admin/noticias/imagenes]', e)
    return NextResponse.json({ message: 'TMDB no contestó. Probá de nuevo en un rato.' }, { status: 502 })
  }
}
