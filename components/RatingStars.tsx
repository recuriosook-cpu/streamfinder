'use client'

import { useState, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import { StarIcon } from '@/components/StarDisplay'
import { track } from '@/lib/analytics'
import ResenaEnUnaFrase, { anotarFraseOfrecida, puedeOfrecerFrase } from '@/components/ResenaEnUnaFrase'
import CompartirHistoria from '@/components/CompartirHistoria'
import { useIdioma } from '@/components/useIdioma'

/**
 * Evento de ventana que avisa que calificar marcó un título como visto, para
 * que el botón "Ya la vi" de la misma ficha se actualice sin recargar.
 * `detail`: { mediaId, mediaType }.
 */
export const VISTA_POR_CALIFICAR = 'glynbox:vista-por-calificar'

interface Props {
  mediaId: number
  mediaType: 'movie' | 'tv'
  title: string
  posterPath: string | null
  /** Pass the stored rating to skip the initial DB fetch (used in profile page). */
  initialRating?: number
  /** Called after a rating is saved. */
  onChange?: (newRating: number) => void
  /**
   * Después de un 4 o 5, ofrecer "¿La resumís en una frase?" debajo
   * (`ResenaEnUnaFrase`). Sólo en las fichas: en el perfil no.
   */
  ofrecerFrase?: boolean
}

export default function RatingStars({
  mediaId,
  mediaType,
  title,
  posterPath,
  initialRating,
  onChange,
  ofrecerFrase = false,
}: Props) {
  const supabase = useRef(createClient()).current
  const router   = useRouter()
  const en       = useIdioma() === 'en'

  const [rating,  setRating]  = useState(initialRating ?? 0)
  const [hover,   setHover]   = useState(0)
  const [userId,  setUserId]  = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [frase,   setFrase]   = useState(false)

  // Single init effect: always fetch userId; fetch stored rating only when
  // no initialRating is provided (i.e. on movie/tv detail pages).
  useEffect(() => {
    async function init() {
      const { data: { user }, error: authErr } = await supabase.auth.getUser()
      if (authErr) console.error('[RatingStars] auth.getUser:', authErr)
      if (!user) { setLoading(false); return }

      setUserId(user.id)

      if (initialRating !== undefined) {
        // Parent already supplied the value — just capture the userId and stop.
        setRating(initialRating)
        setLoading(false)
        return
      }

      // Fetch the existing rating from the DB
      const { data, error } = await supabase
        .from('ratings')
        .select('rating')
        .eq('user_id', user.id)
        .eq('media_id', mediaId)
        .eq('media_type', mediaType)
        .maybeSingle()

      if (error) console.error('[RatingStars] fetch rating:', error)
      if (data) setRating(data.rating)
      setLoading(false)
    }
    init()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaId, mediaType])

  /**
   * Calificar es haberla visto: la marca como vista (y suma los puntos de la
   * vista, que los da el trigger `puntos_por_vista`).
   *
   * `ignoreDuplicates` = INSERT ... ON CONFLICT DO NOTHING: si ya estaba
   * marcada no se le pisa la fecha. Borrar la nota después no la desmarca.
   */
  const marcarVistaPorCalificar = async (uid: string) => {
    const { error } = await supabase.from('watched').upsert({
      user_id:     uid,
      media_id:    mediaId,
      media_type:  mediaType,
      title,
      poster_path: posterPath,
      watched_at:  new Date().toISOString(),
    }, { onConflict: 'user_id,media_id,media_type', ignoreDuplicates: true })
    if (error) { console.error('[RatingStars] marcar vista:', error); return }
    window.dispatchEvent(new CustomEvent(VISTA_POR_CALIFICAR, { detail: { mediaId, mediaType } }))
  }

  const handleRate = async (value: number) => {
    if (!userId) { router.push('/auth'); return }
    const newValue = value === rating ? 0 : value
    setLoading(true)

    if (newValue === 0) {
      const { error } = await supabase.from('ratings').delete()
        .eq('user_id', userId).eq('media_id', mediaId).eq('media_type', mediaType)
      if (error) console.error('[RatingStars] delete rating:', error)
    } else {
      const { error } = await supabase.from('ratings').upsert({
        user_id:    userId,
        media_id:   mediaId,
        media_type: mediaType,
        title,
        poster_path: posterPath,
        rating:      newValue,
        rated_at:    new Date().toISOString(),
      }, { onConflict: 'user_id,media_id,media_type' })
      if (error) console.error('[RatingStars] upsert rating:', error)
      else await marcarVistaPorCalificar(userId)
    }

    setRating(newValue)
    onChange?.(newValue)
    setLoading(false)

    if (!ofrecerFrase) return
    if (newValue < 4) { setFrase(false); return }
    if (frase) return
    if (await puedeOfrecerFrase(userId, mediaId, mediaType)) {
      anotarFraseOfrecida(userId)
      track('resena_frase_ofrecida', { media_type: mediaType, media_id: mediaId, nota: newValue })
      setFrase(true)
    }
  }

  const display = hover || rating

  return (
    <div>
    <div className="flex items-center gap-1.5">
      <span className="text-xs text-[#A0A0B0] mr-0.5">{en ? 'Your rating:' : 'Tu nota:'}</span>
      {[1, 2, 3, 4, 5].map(s => {
        const fill: 'full' | 'half' | 'empty' =
          display >= s ? 'full' : display >= s - 0.5 ? 'half' : 'empty'
        return (
          <button
            key={s}
            type="button"
            disabled={loading}
            onMouseMove={e => {
              const rect = e.currentTarget.getBoundingClientRect()
              setHover(e.clientX - rect.left < rect.width / 2 ? s - 0.5 : s)
            }}
            onMouseLeave={() => setHover(0)}
            onClick={e => {
              const rect = e.currentTarget.getBoundingClientRect()
              handleRate(e.clientX - rect.left < rect.width / 2 ? s - 0.5 : s)
            }}
            className="transition-transform hover:scale-125 disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label={en ? `Rate ${s - 0.5} or ${s} stars` : `Calificar ${s - 0.5} o ${s} estrellas`}
          >
            <StarIcon fill={fill} size={20} />
          </button>
        )
      })}
      {rating > 0 && (
        <span className="text-xs text-[#A0A0B0] ml-1">{rating}/5</span>
      )}
    </div>
    {ofrecerFrase && userId && rating > 0 && (
      <div className="mt-2">
        <CompartirHistoria
          que="calificacion"
          contenido={`${mediaType}/${mediaId}`}
          desde="ficha"
          imagen={`/api/share/calificacion/${mediaType}/${mediaId}?v=${rating}`}
          mensaje={en ? `I gave ${title} ${rating}★ on Glynbox` : `Le puse ${rating}★ a ${title} en Glynbox`}
          etiqueta={en ? 'Share your rating' : 'Compartí tu calificación'}
        />
      </div>
    )}
    {frase && userId && rating >= 4 && (
      <ResenaEnUnaFrase
        userId={userId}
        mediaId={mediaId}
        mediaType={mediaType}
        title={title}
        posterPath={posterPath}
        rating={rating}
        onClose={() => setFrase(false)}
      />
    )}
    </div>
  )
}
