'use client'

import { useEffect, useState } from 'react'
import Link from '@/components/Enlace'
import { toast } from 'sonner'
import { Loader2, MessageSquare, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { StarIcon } from '@/components/StarDisplay'
import { fechaLarga, nombreTemporada, sinEstrenar, type TmdbSeason } from '@/lib/seasons'
import VerifiedBadge from '@/components/VerifiedBadge'
import { localeDe } from '@/lib/idioma'
import { avisoDeLinksEn, esRechazoPorLinks, mensajeSinLinks } from '@/lib/sin-links'
import { useIdioma, useTr } from '@/components/useIdioma'
import { decimal } from '@/lib/decimal'

/**
 * Lo de Glynbox sobre una temporada: el promedio de la comunidad, tu nota y
 * reseña, y las reseñas de los demás (tabla `season_reviews`, ver
 * supabase-season-reviews.sql). Va en la página de la temporada, debajo de su
 * portada y datos. Sin estrenar: se ve, pero no se puede calificar.
 *
 * Los puntos (+5, una vez por temporada) los da la base con un trigger.
 */

interface SeasonReview {
  id: string
  user_id: string
  season_number: number
  rating: number
  body: string | null
  has_spoiler: boolean
  created_at: string
  profiles: { id: string; username: string | null; display_name: string | null; avatar_url: string | null } | null
}

const MAX_RESENIAS = 30

export default function SeasonReviewPanel({
  seriesId,
  seriesTitle,
  seriesPoster,
  temporada,
}: {
  seriesId: number
  seriesTitle: string
  seriesPoster: string | null
  temporada: Pick<TmdbSeason, 'season_number' | 'name' | 'air_date' | 'poster_path'>
}) {
  const [supabase] = useState(createClient)
  const [userId, setUserId] = useState<string | null>(null)
  // Si tiene una guardada, aunque no esté entre las 30 más recientes de la lista.
  const [tengoGuardada, setTengoGuardada] = useState(false)
  const n = temporada.season_number
  const bloqueada = sinEstrenar(temporada)
  const nombre = nombreTemporada(temporada)
  const idioma = useIdioma()
  const t = useTr()
  const fecha = fechaLarga(temporada.air_date, idioma)

  const [resenias, setResenias] = useState<SeasonReview[]>([])
  const [stats, setStats] = useState<{ avg: number; n: number } | null>(null)
  const [cargando, setCargando] = useState(true)

  const [nota, setNota] = useState(0)
  const [hover, setHover] = useState(0)
  const [texto, setTexto] = useState('')
  const [spoiler, setSpoiler] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [spoilersVisibles, setSpoilersVisibles] = useState<Set<string>>(new Set())

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null))
  }, [supabase])

  // Traer y aplicar van separados: traer no toca el estado, y el estado se
  // cambia recién en el .then (así el efecto no hace un render de más). El
  // panel se monta de nuevo en cada temporada (key), así que arranca cargando;
  // después de guardar o borrar se recarga sin volver al spinner.
  async function traer() {
    const [lista, notas] = await Promise.all([
      supabase
        .from('season_reviews')
        .select('id, user_id, season_number, rating, body, has_spoiler, created_at, profiles(id, username, display_name, avatar_url)')
        .eq('series_id', seriesId)
        .eq('season_number', n)
        .order('created_at', { ascending: false })
        .limit(MAX_RESENIAS),
      supabase.from('season_reviews').select('rating').eq('series_id', seriesId).eq('season_number', n),
    ])
    const ns = (notas.data ?? []).map(r => Number((r as { rating: number }).rating))
    return {
      filas: (lista.data ?? []) as unknown as SeasonReview[],
      stats: ns.length ? { avg: ns.reduce((x, y) => x + y, 0) / ns.length, n: ns.length } : null,
    }
  }

  function aplicar(r: Awaited<ReturnType<typeof traer>>) {
    setResenias(r.filas)
    setStats(r.stats)
    setCargando(false)
  }

  const cargar = () => traer().then(aplicar)

  // La propia se busca aparte: puede no estar entre las últimas 30.
  useEffect(() => {
    traer().then(aplicar)
    if (!userId) return
    supabase
      .from('season_reviews')
      .select('rating, body, has_spoiler')
      .eq('user_id', userId)
      .eq('series_id', seriesId)
      .eq('season_number', n)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return
        setTengoGuardada(true)
        const r = data as { rating: number; body: string | null; has_spoiler: boolean }
        setNota(Number(r.rating))
        setTexto(r.body ?? '')
        setSpoiler(r.has_spoiler)
      })
  }, [seriesId, n, userId]) // eslint-disable-line react-hooks/exhaustive-deps

  const yaTieneNota = tengoGuardada

  async function guardar() {
    if (!userId || nota <= 0 || guardando) return
    const aviso = avisoDeLinksEn(idioma, 'resena', texto)
    if (aviso) { toast.error(aviso); return }
    setGuardando(true)
    const { error } = await supabase.from('season_reviews').upsert(
      {
        user_id: userId,
        series_id: seriesId,
        season_number: n,
        series_title: seriesTitle,
        season_name: nombre,
        poster_path: temporada.poster_path ?? seriesPoster,
        rating: nota,
        body: texto.trim() || null,
        has_spoiler: texto.trim() ? spoiler : false,
      },
      { onConflict: 'user_id,series_id,season_number' },
    )
    setGuardando(false)
    if (error) {
      console.error('[season_reviews]', error)
      toast.error(esRechazoPorLinks(error) ? mensajeSinLinks('resena', idioma) : t('No se pudo guardar. Intentá de nuevo.', 'Não conseguimos salvar. Tente de novo.', "Couldn't save. Please try again."))
      return
    }
    setTengoGuardada(true)
    toast.success(t('Guardado', 'Salvo', 'Saved'))
    void cargar()
  }

  async function borrar() {
    if (!userId || !confirm(t('¿Borrar tu nota y reseña de esta temporada?', 'Excluir sua nota e resenha desta temporada?', 'Delete your rating and review for this season?'))) return
    const { error } = await supabase
      .from('season_reviews')
      .delete()
      .eq('user_id', userId)
      .eq('series_id', seriesId)
      .eq('season_number', n)
    if (error) {
      toast.error(t('No se pudo borrar.', 'Não conseguimos excluir.', "Couldn't delete it."))
      return
    }
    setTengoGuardada(false)
    setNota(0)
    setTexto('')
    setSpoiler(false)
    toast.success(t('Borrada', 'Excluída', 'Deleted'))
    void cargar()
  }

  const mostrada = hover || nota

  return (
    <div className="space-y-6">
      {/* ── Comunidad ── */}
      {stats && (
        <div className="bg-[#13131A] border border-[#2A2A3A] rounded-xl p-4 flex items-center gap-4">
          <p className="text-3xl font-bold leading-none" style={{ color: '#FFFD02' }}>{decimal(stats.avg, idioma, 1)}</p>
          <div className="text-sm text-[#A0A0B0]">
            <p>{t('de 5 en Glynbox', 'de 5 no Glynbox', 'out of 5 on Glynbox')}</p>
            <p className="text-xs text-zinc-600">{stats.n} {stats.n === 1 ? t('calificación', 'nota', 'rating') : t('calificaciones', 'notas', 'ratings')}</p>
          </div>
        </div>
      )}

      {/* ── Lo tuyo ── */}
      <div className="bg-[#13131A] border border-[#2A2A3A] rounded-xl p-4">
        {bloqueada ? (
          <p className="text-sm text-[#A0A0B0]">
            {t(
              <>{fecha ? `Se estrena el ${fecha}.` : 'Todavía no tiene fecha de estreno.'} Vas a poder calificarla cuando salga.</>,
              <>{fecha ? `Estreia em ${fecha}.` : 'Ainda não tem data de estreia.'} Você vai poder dar sua nota quando sair.</>,
              <>{fecha ? `Premieres ${fecha}.` : 'No release date yet.'}{" You'll be able to rate it once it's out."}</>,
            )}
          </p>
        ) : !userId ? (
          <p className="text-sm text-[#A0A0B0]">
            {t(
              <><Link href="/auth" className="text-[#FFFD02] hover:underline">Iniciá sesión</Link> para calificar esta temporada.</>,
              <><Link href="/auth" className="text-[#FFFD02] hover:underline">Entre</Link> para dar nota a esta temporada.</>,
              <><Link href="/auth" className="text-[#FFFD02] hover:underline">Sign in</Link> to rate this season.</>,
            )}
          </p>
        ) : (
          <>
            <div className="flex items-center gap-1.5">
              <span className="text-sm text-[#A0A0B0] mr-1">{t('Tu nota:', 'Sua nota:', 'Your rating:')}</span>
              {[1, 2, 3, 4, 5].map(s => {
                const fill: 'full' | 'half' | 'empty' = mostrada >= s ? 'full' : mostrada >= s - 0.5 ? 'half' : 'empty'
                return (
                  <button
                    key={s}
                    type="button"
                    aria-label={t(`Calificar ${s - 0.5} o ${s} estrellas`, `Dar ${decimal(s - 0.5, 'pt')} ou ${s} ${s === 1 ? 'estrela' : 'estrelas'}`, `Rate ${s - 0.5} or ${s} stars`)}
                    onMouseMove={e => {
                      const rect = e.currentTarget.getBoundingClientRect()
                      setHover(e.clientX - rect.left < rect.width / 2 ? s - 0.5 : s)
                    }}
                    onMouseLeave={() => setHover(0)}
                    onClick={e => {
                      const rect = e.currentTarget.getBoundingClientRect()
                      setNota(e.clientX - rect.left < rect.width / 2 ? s - 0.5 : s)
                    }}
                    className="transition-transform hover:scale-110"
                  >
                    <StarIcon fill={fill} size={24} />
                  </button>
                )
              })}
              {nota > 0 && <span className="text-sm text-[#A0A0B0] ml-1">{decimal(nota, idioma)}/5</span>}
            </div>

            <textarea
              value={texto}
              onChange={e => setTexto(e.target.value)}
              maxLength={10000}
              rows={3}
              placeholder={t('¿Qué te pareció? (opcional)', 'O que você achou? (opcional)', 'What did you think? (optional)')}
              className="mt-3 w-full bg-[#0A0A0F] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-[#FFFD02]/60"
            />
            {texto.trim() && (
              <label className="mt-2 flex items-center gap-2 text-sm text-[#A0A0B0]">
                <input type="checkbox" checked={spoiler} onChange={e => setSpoiler(e.target.checked)} />
                {t('Tiene spoilers', 'Tem spoilers', 'Contains spoilers')}
              </label>
            )}

            <div className="mt-3 flex items-center gap-3">
              <button
                onClick={guardar}
                disabled={nota <= 0 || guardando}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#FFFD02] text-black text-sm font-semibold disabled:opacity-40"
              >
                {guardando && <Loader2 size={14} className="animate-spin" />}
                {yaTieneNota ? t('Guardar cambios', 'Salvar alterações', 'Save changes') : t('Guardar', 'Salvar', 'Save')}
              </button>
              {tengoGuardada && (
                <button onClick={borrar} className="inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-red-400">
                  <Trash2 size={13} />{t(' Borrar', ' Excluir', ' Delete')}
                </button>
              )}
              {nota <= 0 && <span className="text-xs text-zinc-600">{t('Elegí una nota para guardar.', 'Escolha uma nota para salvar.', 'Pick a rating to save.')}</span>}
            </div>
          </>
        )}
      </div>

      {/* ── Reseñas de la temporada ── */}
      <div>
        <h3 className="text-lg font-bold flex items-center gap-2 mb-3">
          <MessageSquare size={17} />{t(' Reseñas de esta temporada', ' Resenhas desta temporada', ' Reviews of this season')}
        </h3>
        {cargando ? (
          <div className="flex justify-center py-6"><Loader2 size={20} className="animate-spin text-[#FFFD02]" /></div>
        ) : resenias.filter(r => r.body).length === 0 ? (
          <p className="text-sm text-[#A0A0B0]">{t('Todavía no hay reseñas de esta temporada.', 'Ainda não há resenhas desta temporada.', 'No reviews for this season yet.')}</p>
        ) : (
          <div className="space-y-3">
            {resenias.filter(r => r.body).map(r => {
              const autor = r.profiles?.display_name ?? r.profiles?.username ?? t('Usuario', 'Usuário', 'User')
              const oculto = r.has_spoiler && !spoilersVisibles.has(r.id)
              return (
                <div key={r.id} className="bg-[#13131A] border border-[#2A2A3A] rounded-xl p-4">
                  <div className="flex items-center gap-2">
                    {r.profiles?.username ? (
                      <Link href={`/usuario/${r.profiles.username}`} className="text-sm font-semibold text-white hover:text-[#FFFD02]">{autor}</Link>
                    ) : (
                      <span className="text-sm font-semibold text-white">{autor}</span>
                    )}
                    <VerifiedBadge userId={r.user_id} size={13} className="-ml-1" />
                    <span className="inline-flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map(s => (
                        <StarIcon key={s} size={12} fill={r.rating >= s ? 'full' : r.rating >= s - 0.5 ? 'half' : 'empty'} />
                      ))}
                    </span>
                    <span className="text-xs text-zinc-600 ml-auto">
                      {new Date(r.created_at).toLocaleDateString(localeDe(idioma), { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </div>
                  {oculto ? (
                    <button
                      onClick={() => setSpoilersVisibles(prev => new Set(prev).add(r.id))}
                      className="mt-2 text-sm text-[#A0A0B0] underline hover:text-white"
                    >
                      {t('Tiene spoilers — mostrar', 'Tem spoilers — mostrar', 'Contains spoilers — show')}
                    </button>
                  ) : (
                    <p className="mt-2 text-sm text-zinc-300 whitespace-pre-line">{r.body}</p>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
