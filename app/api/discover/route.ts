import { NextRequest, NextResponse } from 'next/server'
import { discoverMovies, discoverTV } from '@/lib/tmdb'
import { idiomaTmdb, normalizarIdioma, pideTitulosDeEspana } from '@/lib/idioma'

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const type = sp.get('type') ?? 'movie'
  const genre = sp.get('genre') ?? ''
  const provider = sp.get('provider') ?? ''
  const pais = (sp.get('country') ?? 'AR').toUpperCase()

  const params: Record<string, string> = { sort_by: 'popularity.desc' }
  const idioma = normalizarIdioma(sp.get('lang'))
  params.language = idiomaTmdb(idioma, pideTitulosDeEspana(sp))
  if (genre) params.with_genres = genre
  if (provider) {
    params.with_watch_providers = provider
    params.watch_region = /^[A-Z]{2}$/.test(pais) ? pais : 'AR'
  }

  const data = type === 'tv' ? await discoverTV(params) : await discoverMovies(params)
  return NextResponse.json(data)
}
