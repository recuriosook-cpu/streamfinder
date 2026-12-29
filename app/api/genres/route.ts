import { NextRequest, NextResponse } from 'next/server'
import { getMovieGenres, getTVGenres } from '@/lib/tmdb'
import { normalizarIdioma } from '@/lib/idioma'

export async function GET(req: NextRequest) {
  const type = req.nextUrl.searchParams.get('type') ?? 'movie'
  const language = normalizarIdioma(req.nextUrl.searchParams.get('lang')) === 'pt' ? 'pt-BR' : undefined
  const data = type === 'tv' ? await getTVGenres(language) : await getMovieGenres(language)
  return NextResponse.json(data)
}
