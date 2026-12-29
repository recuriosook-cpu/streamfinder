'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import Image from 'next/image'
import Link from '@/components/Enlace'
import { useParams } from 'next/navigation'
import { useRouter } from '@/components/useRouter'
import { Heart, Plus, Eye, Pencil, Tag, Search } from 'lucide-react'
import Breadcrumb from '@/components/Breadcrumb'
import { createClient } from '@/lib/supabase'
import { getPosterUrl } from '@/lib/tmdb'
import { sendNotification } from '@/lib/notify'
import VerifiedBadge from '@/components/VerifiedBadge'
import CompartirHistoria from '@/components/CompartirHistoria'
import ComentariosHilo from '@/components/comentarios/ComentariosHilo'
import { useIdioma, useTr } from '@/components/useIdioma'
import { localeDe, tr, type Idioma } from '@/lib/idioma'

interface ListData {
  id: string; user_id: string; title: string; description: string | null
  tags: string[]; is_public: boolean; created_at: string
}
interface ListItem {
  id: string; media_id: number; media_type: string; title: string
  poster_path: string | null; position: number
  release_year?: number | null; vote_average?: number | null
}
interface Author {
  id: string; username: string | null; display_name: string | null; avatar_url: string | null
}

function timeAgo(d: string, idioma: Idioma) {
  const diff = Date.now() - new Date(d).getTime()
  const days = Math.floor(diff / 86400000)
  if (days === 0) return tr(idioma, 'hoy', 'hoje', 'today')
  if (days === 1) return tr(idioma, 'ayer', 'ontem', 'yesterday')
  if (days < 7) return tr(idioma, `hace ${days} días`, `há ${days} dias`, `${days} days ago`)
  return new Date(d).toLocaleDateString(localeDe(idioma), { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function ListPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const supabase = useRef(createClient()).current
  const idioma = useIdioma()
  const t = useTr()

  const [list,     setList]     = useState<ListData | null>(null)
  const [items,    setItems]    = useState<ListItem[]>([])
  const [author,   setAuthor]   = useState<Author | null>(null)
  const [likeCount, setLikeCount] = useState(0)
  const [liked,     setLiked]    = useState(false)
  const [likeBusy,  setLikeBusy] = useState(false)
  const [watchedIds, setWatchedIds] = useState<Set<string>>(new Set())
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [search, setSearch] = useState('')
  const [sortOrder, setSortOrder] = useState<'original' | 'az' | 'za' | 'year_desc' | 'year_asc' | 'rating'>('original')

  useEffect(() => {
    if (!id) return
    async function load() {
      const [authRes, listRes] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from('lists').select('*').eq('id', id).maybeSingle(),
      ])
      const uid = authRes.data.user?.id ?? null
      setCurrentUserId(uid)

      if (!listRes.data) { setNotFound(true); setLoading(false); return }
      const listData = listRes.data as ListData
      setList(listData)

      const [itemsRes, authorRes, likesRes] = await Promise.all([
        supabase.from('list_items').select('*').eq('list_id', id).order('position').limit(1000),
        supabase.from('profiles').select('id,username,display_name,avatar_url').eq('id', listData.user_id).maybeSingle(),
        supabase.from('list_likes').select('user_id').eq('list_id', id),
      ])

      setItems((itemsRes.data ?? []) as ListItem[])
      setAuthor(authorRes.data as Author | null)
      setLikeCount((likesRes.data ?? []).length)
      setLiked(!!(uid && (likesRes.data ?? []).some((l: { user_id: string }) => l.user_id === uid)))

      // Watched items for progress
      if (uid && itemsRes.data?.length) {
        const ids = (itemsRes.data as ListItem[]).map(i => i.media_id)
        const { data: watched } = await supabase.from('watched')
          .select('media_id,media_type')
          .eq('user_id', uid)
          .in('media_id', ids)
        setWatchedIds(new Set((watched ?? []).map(w => `${w.media_type}:${w.media_id}`)))
      }
      setLoading(false)
    }
    load()
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleLike = async () => {
    if (!currentUserId || likeBusy) return
    setLikeBusy(true)
    if (liked) {
      await supabase.from('list_likes').delete().eq('list_id', id).eq('user_id', currentUserId)
      setLiked(false); setLikeCount(c => c - 1)
    } else {
      const { error } = await supabase.from('list_likes').insert({ list_id: id, user_id: currentUserId })
      if (!error && list && list.user_id !== currentUserId) {
        // Fire-and-forget — non-critical
        sendNotification(supabase as Parameters<typeof sendNotification>[0], {
          user_id:      list.user_id,
          actor_id:     currentUserId,
          type:         'list_like',
          entity_id:    id,
          entity_type:  'list',
          entity_title: list.title,
        })
      }
      setLiked(true); setLikeCount(c => c + 1)
    }
    setLikeBusy(false)
  }

  const displayItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = q ? items.filter(i => i.title.toLowerCase().includes(q)) : items
    if (sortOrder === 'original') return filtered
    return [...filtered].sort((a, b) => {
      switch (sortOrder) {
        case 'az': return a.title.localeCompare(b.title, t('es', 'pt-BR', 'en'))
        case 'za': return b.title.localeCompare(a.title, t('es', 'pt-BR', 'en'))
        case 'year_desc': {
          if (!a.release_year && !b.release_year) return 0
          if (!a.release_year) return 1
          if (!b.release_year) return -1
          return b.release_year - a.release_year
        }
        case 'year_asc': {
          if (!a.release_year && !b.release_year) return 0
          if (!a.release_year) return 1
          if (!b.release_year) return -1
          return a.release_year - b.release_year
        }
        case 'rating': {
          if (!a.vote_average && !b.vote_average) return 0
          if (!a.vote_average) return 1
          if (!b.vote_average) return -1
          return b.vote_average - a.vote_average
        }
        default: return 0
      }
    })
  }, [items, search, sortOrder, t])

  if (loading) return (
    <div className="flex justify-center items-center min-h-[60vh]">
      <div className="w-8 h-8 border-2 border-[#FFFD02] border-t-transparent rounded-full animate-spin" />
    </div>
  )
  if (notFound || !list) return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 px-4">
      <p className="text-[#A0A0B0]">{t('Esta lista no existe o es privada.', 'Esta lista não existe ou é privada.', "This list doesn't exist or is private.")}</p>
      <Link href="/listas" className="text-[#FFFD02] hover:underline">{t('Ver todas las listas', 'Ver todas as listas', 'See all lists')}</Link>
    </div>
  )

  const isOwner = currentUserId === list.user_id
  const watchedCount = items.filter(i => watchedIds.has(`${i.media_type}:${i.media_id}`)).length
  const pct = items.length > 0 ? Math.round((watchedCount / items.length) * 100) : 0

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <Breadcrumb items={[
        { label: t('Listas', 'Listas', 'Lists'), href: '/listas' },
        { label: list.title },
      ]} />

      {/* Header */}
      <div className="mb-8">
        <div className="flex items-start justify-between gap-4 mb-4">
          <h1 className="text-3xl sm:text-4xl font-bold text-white leading-tight">{list.title}</h1>
          <div className="shrink-0 flex items-center gap-3">
          <CompartirHistoria
            que="lista"
            contenido={id}
            desde="lista"
            // `v` cambia con lo que se ve en la imagen: la pública se cachea un día.
            imagen={`/api/share/lista/${id}?v=${items.length}-${encodeURIComponent(list.title)}-${items.slice(0, 10).map(i => i.id).join('.')}${t('', '&lang=pt', '&lang=en')}`}
            mensaje={t(`Mirá mi lista "${list.title}" en Glynbox`, `Olha a minha lista "${list.title}" no Glynbox`, `Check out my list "${list.title}" on Glynbox`)}
            etiqueta={t('Compartir lista', 'Compartilhar lista', 'Share list')}
          />
          {isOwner && (
            <Link href={`/listas/nueva?edit=${id}`}
              className="shrink-0 flex items-center gap-1.5 text-sm text-[#A0A0B0] hover:text-white border border-[#2A2A3A] hover:border-[#FFFD02] px-3 py-1.5 rounded-lg transition-all">
              <Pencil size={13} /> {t('Editar', 'Editar', 'Edit')}
            </Link>
          )}
          </div>
        </div>

        {/* Author */}
        {author && (
          author.username === 'Ferlageok' ? (
            <div className="flex items-center gap-2.5 mb-4 w-fit">
              <div className="w-8 h-8 rounded-full overflow-hidden bg-zinc-700 shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/favicon-96.png" alt="Glynbox" className="w-full h-full object-cover" />
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-white">Glynbox</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                  style={{ backgroundColor: '#FFFD02', color: '#000' }}>
                  {t('Oficial', 'Oficial', 'Official')}
                </span>
                <span className="text-xs text-[#A0A0B0]">{timeAgo(list.created_at, idioma)}</span>
              </div>
            </div>
          ) : (
            <Link href={`/usuario/${author.username}`} className="flex items-center gap-2.5 mb-4 group w-fit">
              <div className="w-8 h-8 rounded-full overflow-hidden bg-zinc-700 shrink-0">
                {author.avatar_url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={author.avatar_url} alt={author.display_name ?? ''} className="w-full h-full object-cover" />
                  : <div className="w-full h-full flex items-center justify-center text-xs font-bold bg-[#2A2A3A] text-[#FFFD02]">{(author.display_name ?? author.username ?? '?')[0]?.toUpperCase()}</div>
                }
              </div>
              <div>
                <span className="text-sm font-semibold text-white group-hover:text-[#FFFD02] transition-colors">{author.display_name ?? author.username}</span>
                <VerifiedBadge userId={author.id} size={13} className="ml-1" />
                <span className="text-xs text-[#A0A0B0] ml-2">{timeAgo(list.created_at, idioma)}</span>
              </div>
            </Link>
          )
        )}

        {list.description && <p className="text-[#A0A0B0] leading-relaxed mb-4">{list.description}</p>}

        {/* Tags */}
        {list.tags.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-4">
            {list.tags.map(tag => (
              <span key={tag} className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border border-[#2A2A3A] text-[#A0A0B0]">
                <Tag size={10} />{tag}
              </span>
            ))}
          </div>
        )}

        {/* Stats row */}
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <span className="text-white font-semibold">{items.length} {items.length === 1 ? t('título', 'título', 'title') : t('títulos', 'títulos', 'titles')}</span>
          <button onClick={toggleLike} disabled={likeBusy}
            className={`flex items-center gap-1.5 transition-colors ${liked ? 'text-red-400' : 'text-[#A0A0B0] hover:text-red-400'}`}>
            <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
            {likeCount} {likeCount === 1 ? t('like', 'curtida', 'like') : t('likes', 'curtidas', 'likes')}
          </button>
          {isOwner && (
            <Link href={`/listas/nueva?edit=${id}`}
              className="flex items-center gap-1.5 text-[#A0A0B0] hover:text-[#FFFD02] transition-colors">
              <Plus size={16} /> {t('Agregar película', 'Adicionar filme', 'Add movie')}
            </Link>
          )}
        </div>

        {/* Progress bar (only when logged in) */}
        {currentUserId && items.length > 0 && (
          <div className="mt-5 p-4 bg-[#13131A] border border-[#2A2A3A] rounded-xl">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm text-white font-medium">{t('Tu progreso', 'Seu progresso', 'Your progress')}</p>
              <span className="text-sm font-bold text-[#FFFD02]">{pct}%</span>
            </div>
            <div className="w-full h-2 bg-[#1C1C27] rounded-full overflow-hidden mb-1.5">
              <div className="h-full rounded-full transition-all duration-700 bg-[#FFFD02]" style={{ width: `${pct}%` }} />
            </div>
            <p className="text-xs text-[#A0A0B0]">
              {t('Viste', 'Você viu', "You've seen")} {watchedCount} {t('de', 'de', 'of')} {items.length} {items.length === 1 ? t('título', 'título', 'title') : t('títulos', 'títulos', 'titles')} {t('de esta lista', 'desta lista', 'on this list')}
            </p>
          </div>
        )}
      </div>

      {/* Search + Sort */}
      {items.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-2 mb-5">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#A0A0B0] pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t('Buscar en esta lista...', 'Buscar nesta lista...', 'Search this list...')}
              className="w-full bg-[#13131A] border border-[#2A2A3A] focus:border-[#FFFD02] rounded-xl pl-8 pr-4 py-2.5 text-sm text-white placeholder-zinc-600 outline-none transition-colors"
            />
          </div>
          <select
            value={sortOrder}
            onChange={e => setSortOrder(e.target.value as typeof sortOrder)}
            className="bg-[#13131A] border border-[#2A2A3A] focus:border-[#FFFD02] rounded-xl px-3 py-2.5 text-sm text-white outline-none transition-colors cursor-pointer"
          >
            <option value="original">{t('Orden original', 'Ordem original', 'Original order')}</option>
            <option value="az">{t('Nombre A-Z', 'Nome A-Z', 'Name A-Z')}</option>
            <option value="za">{t('Nombre Z-A', 'Nome Z-A', 'Name Z-A')}</option>
            <option value="year_desc">{t('Año (más nuevo)', 'Ano (mais recente)', 'Year (newest)')}</option>
            <option value="year_asc">{t('Año (más antiguo)', 'Ano (mais antigo)', 'Year (oldest)')}</option>
            <option value="rating">{t('Mejor calificación', 'Melhor nota', 'Highest rated')}</option>
          </select>
        </div>
      )}

      {/* Grid */}
      {items.length === 0 ? (
        <div className="text-center py-16 text-[#A0A0B0]">
          {isOwner ? (
            <div className="flex flex-col items-center gap-3">
              <p>{t('Esta lista está vacía.', 'Esta lista está vazia.', 'This list is empty.')}</p>
              <Link href={`/listas/nueva?edit=${id}`}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold text-black bg-[#FFFD02] hover:bg-[#E5EB00] transition-colors">
                <Plus size={16} /> {t('Agregar películas', 'Adicionar filmes', 'Add movies')}
              </Link>
            </div>
          ) : <p>{t('Esta lista no tiene títulos todavía.', 'Esta lista ainda não tem títulos.', "This list doesn't have any titles yet.")}</p>}
        </div>
      ) : displayItems.length === 0 ? (
        <div className="text-center py-16 text-[#A0A0B0]">
          <p>{t('No hay resultados para', 'Nenhum resultado para', 'No results for')} <span className="text-white">&ldquo;{search}&rdquo;</span></p>
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3 mb-12">
          {displayItems.map(item => {
            const seen = watchedIds.has(`${item.media_type}:${item.media_id}`)
            return (
              <Link prefetch={false} key={item.id} href={`/${item.media_type}/${item.media_id}`} className="group relative">
                <div className="aspect-[2/3] rounded-lg overflow-hidden bg-[#1C1C27]">
                  {item.poster_path ? (
                    <Image src={getPosterUrl(item.poster_path, 'w185')} alt={item.title} fill
                      className="object-cover group-hover:scale-105 transition-transform duration-300" sizes="160px" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-[#2A2A3A] text-[#FFFD02] text-[10px] text-center p-1">{item.title}</div>
                  )}
                  {/* Hover overlay */}
                  <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    {seen && <Eye size={20} className="text-[#FFFD02]" />}
                  </div>
                  {/* Seen badge */}
                  {seen && (
                    <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#FFFD02]/20 border border-[#FFFD02]/60 flex items-center justify-center">
                      <Eye size={10} className="text-[#FFFD02]" />
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-zinc-400 mt-1 line-clamp-2 leading-tight group-hover:text-white transition-colors">{item.title}</p>
              </Link>
            )
          })}
        </div>
      )}

      {/* Comentarios: respuestas, me gusta y reportar (`ComentariosHilo`). */}
      <ComentariosHilo tipo="list" destino={id} tituloDestino={list.title} duenioId={list.user_id} />
    </div>
  )
}
