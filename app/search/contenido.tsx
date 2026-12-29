import { buscar } from '@/lib/search'
import { createServerClient } from '@/lib/supabase-server'
import MediaCard from '@/components/MediaCard'
import Link from '@/components/Enlace'
import Image from 'next/image'
import { Search, UserCircle } from 'lucide-react'
import SearchNoResultsTracker from '@/components/SearchNoResultsTracker'
import VerifiedBadge from '@/components/VerifiedBadge'
import { tr, type Idioma } from '@/lib/idioma'

/** Los resultados de búsqueda, en castellano, en portugués o en inglés. */
export interface Props {
  searchParams: Promise<{ q?: string; page?: string }>
}

interface UserResult {
  id: string
  username: string | null
  display_name: string | null
  avatar_url: string | null
}

export default async function ContenidoSearch({ searchParams, idioma }: Props & { idioma: Idioma }) {
  const t = (es: string, pt: string, en: string) => tr(idioma, es, pt, en)
  const { q = '', page = '1' } = await searchParams

  if (!q) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <Search size={48} className="mx-auto text-zinc-600 mb-4" />
        <p className="text-[#A0A0B0] text-lg">{t('Ingresá un término para buscar', 'Digite um termo para buscar', 'Enter something to search for')}</p>
      </div>
    )
  }

  // Fetch media results and user results in parallel
  const supabase = createServerClient()
  const [mediaData, usersRes] = await Promise.all([
    buscar(q, 'all', Number(page) || 1, idioma),
    supabase
      .from('profiles')
      .select('id, username, display_name, avatar_url')
      .ilike('username', `%${q}%`)
      .limit(6),
  ])

  const mediaResults = mediaData.results.filter(
    item => item.media_type === 'movie' || item.media_type === 'tv'
  )

  const userResults: UserResult[] = (usersRes.data ?? []).filter(
    (u: UserResult) => u.username // only users with a username set
  )

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">
          {t('Resultados para:', 'Resultados para:', 'Results for:')} <span className="text-[#FFFD02]">"{q}"</span>
        </h1>
        <p className="text-[#A0A0B0] text-sm mt-1">
          {mediaData.total_results ?? 0} {mediaData.total_results !== 1 ? t('resultados', 'resultados', 'results') : t('resultado', 'resultado', 'result')} {t('de películas y series', 'de filmes e séries', 'for movies and shows')}
        </p>
        {mediaData.correction && (
          <p className="text-[#A0A0B0] text-sm mt-1">
            {t('Mostrando resultados para', 'Mostrando resultados para', 'Showing results for')} <span className="text-white font-medium">{mediaData.correction}</span>
          </p>
        )}
      </div>

      {/* ── Users section ──────────────────────────────────────── */}
      {userResults.length > 0 && (
        <div className="mb-8">
          <h2 className="text-sm font-semibold text-[#A0A0B0] uppercase tracking-wider mb-3 flex items-center gap-2">
            <UserCircle size={15} /> {t('Usuarios', 'Usuários', 'Users')}
          </h2>
          <div className="flex flex-wrap gap-3">
            {userResults.map(u => {
              const display = u.display_name ?? u.username ?? t('Usuario', 'Usuário', 'User')
              return (
                <Link
                  key={u.id}
                  href={`/usuario/${u.username}`}
                  className="flex items-center gap-3 bg-[#1C1C27] hover:bg-zinc-700 border border-[#2A2A3A]/50 rounded-xl px-4 py-3 transition-colors group"
                >
                  <div className="w-10 h-10 rounded-full bg-zinc-700 overflow-hidden ring-2 ring-zinc-600 group-hover:ring-[#FFFD02] transition-all shrink-0">
                    {u.avatar_url ? (
                      <Image
                        src={u.avatar_url}
                        alt={display}
                        width={40}
                        height={40}
                        className="w-full h-full object-cover"
                        unoptimized
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-base font-bold bg-[#2A2A3A] text-[#FFFD02]">
                        {display[0]?.toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white group-hover:text-[#FFFD02] transition-colors flex items-center gap-1">
                      {display}
                      <VerifiedBadge userId={u.id} size={14} />
                    </p>
                    {u.display_name && (
                      <p className="text-xs text-[#A0A0B0]">@{u.username}</p>
                    )}
                  </div>
                </Link>
              )
            })}
          </div>
        </div>
      )}

      {/* ── Media section ──────────────────────────────────────── */}
      {mediaResults.length === 0 && userResults.length === 0 ? (
        <div className="text-center py-20">
          {/* `tipo: 'multi'` porque esta pantalla busca películas, series y
              usuarios a la vez, y el evento sólo salta cuando los tres dan cero.
              Queda el campo por si mañana se instrumenta otro buscador. */}
          <SearchNoResultsTracker query={q} tipo="multi" />
          <p className="text-[#A0A0B0]">{t('No se encontraron resultados para', 'Nenhum resultado encontrado para', 'No results found for')} "{q}"</p>
        </div>
      ) : mediaResults.length > 0 ? (
        <>
          {userResults.length > 0 && (
            <h2 className="text-sm font-semibold text-[#A0A0B0] uppercase tracking-wider mb-3 flex items-center gap-2">
              <Search size={15} /> {t('Películas y series', 'Filmes e séries', 'Movies and shows')}
            </h2>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {mediaResults.map(item => (
              <MediaCard
                key={`${item.media_type}-${item.id}`}
                id={item.id}
                title={item.title ?? item.name ?? ''}
                posterPath={item.poster_path ?? null}
                rating={item.vote_average ?? 0}
                year={(item.release_date ?? item.first_air_date ?? '').slice(0, 4)}
                mediaType={item.media_type as 'movie' | 'tv'}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}
