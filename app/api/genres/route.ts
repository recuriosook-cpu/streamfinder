import { NextRequest, NextResponse } from 'next/server'
import { getMovieGenres, getTVGenres } from '@/lib/tmdb'
import { idiomaTmdb, normalizarIdioma } from '@/lib/idioma'

export async function GET(req: NextRequest) {
  const type = req.nextUrl.searchParams.get('type') ?? 'movie'
  const idioma = normalizarIdioma(req.nextUrl.searchParams.get('lang'))
  const language = idioma === 'es' ? undefined : idiomaTmdb(idioma)
  const data = type === 'tv' ? await getTVGenres(language) : await getMovieGenres(language)
  return NextResponse.json(data)
}
