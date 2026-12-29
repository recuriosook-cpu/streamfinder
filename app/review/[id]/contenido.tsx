import { createServerClient } from '@/lib/supabase-server'
import { reviewImageUrl } from '@/lib/share-urls'
import { getMovieDetails, getTVDetails } from '@/lib/tmdb'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { esResenaIndexable } from '@/lib/ficha-indexable'
import { itunesPara } from '@/lib/tiendas'
import { conIdioma, tr, localeOg, type Idioma } from '@/lib/idioma'
import { textoDeResena } from '@/lib/ferlage'
import { ponerPortugues } from '@/lib/resenas-pt'
import ReviewPageClient from './ReviewPageClient'

/**
 * La página de una reseña, en castellano (`/review/[id]`) y en portugués
 * (`/pt/review/[id]`). En portugués va siempre `noindex`: el texto es de los
 * usuarios, casi todo en castellano. Las de @Ferlageok salen traducidas
 * (`lib/resenas-pt.ts`).
 */

interface FilaResena {
  id: string; user_id: string; media_id: number; media_type: string; title: string
  poster_path: string | null; rating: number | null; body: string | null; body_pt?: string | null
  recommended: boolean; created_at: string; updated_at: string | null; origen: string | null
}

export async function metadataResena(id: string, idioma: Idioma): Promise<Metadata> {
  const supabase = createServerClient()

  const { data: review } = await supabase
    .from('reviews')
    .select('id, title, body, rating, poster_path, media_id, media_type, updated_at, user_id, origen')
    .eq('id', id)
    .maybeSingle<FilaResena>()

  if (!review) return {}
  await ponerPortugues(supabase, [review], idioma)

  const posterUrl = review.poster_path
    ? `https://image.tmdb.org/t/p/w500${review.poster_path}`
    : 'https://www.glynbox.com/logo.png'

  // La vista previa con la reseña (póster, estrellas, autor) sólo si el autor
  // no oculta su actividad: con "Ocultar actividad" /api/share no la dibuja
  // para visitantes y queda el póster.
  const { data: author } = await supabase
    .from('profiles')
    .select('hide_activity')
    .eq('id', review.user_id)
    .maybeSingle()
  const previewUrl = author && !author.hide_activity
    ? reviewImageUrl(id, 'link', review.updated_at, idioma)
    : null

  const stars = review.rating
    ? '★'.repeat(Math.floor(review.rating)) + (review.rating % 1 >= 0.5 ? '½' : '')
    : ''

  const title       = `${stars} ${review.title} — Glynbox`.trim()
  const description = textoDeResena(review, idioma)?.slice(0, 160)
    ?? tr(idioma, `Reseña de ${review.title} en Glynbox`, `Resenha de ${review.title} no Glynbox`, `Review of ${review.title} on Glynbox`)
  const url         = `https://www.glynbox.com${conIdioma(idioma, `/review/${id}`)}`

  return {
    // Corta o importada de Letterboxd: fuera del índice, pero Google sigue los links.
    ...((idioma !== 'es' || !esResenaIndexable(review)) && { robots: { index: false, follow: true } }),
    title,
    description,
    openGraph: {
      title:       `${stars} ${review.title} — Glynbox`.trim(),
      description,
      images:      previewUrl
        ? [{ url: previewUrl, width: 1200, height: 630, alt: review.title }]
        : [{ url: posterUrl, width: 500, height: 750, alt: review.title }],
      url,
      type:        'article',
      siteName:    'Glynbox',
      ...localeOg(idioma),
    },
    alternates: { canonical: url },
    itunes: itunesPara(`/review/${id}`),
    twitter: {
      card:        'summary_large_image',
      title,
      description,
      images:      [previewUrl ?? posterUrl],
    },
  }
}

export default async function PaginaResena({ id, idioma }: { id: string; idioma: Idioma }) {
  const supabase = createServerClient()

  // Fetch review
  const { data: review } = await supabase
    .from('reviews')
    .select('id, user_id, media_id, media_type, title, poster_path, rating, body, recommended, created_at, updated_at')
    .eq('id', id)
    .maybeSingle<FilaResena>()

  if (!review) notFound()
  await ponerPortugues(supabase, [review], idioma)

  // Fetch author profile + like count in parallel
  const [profileRes, likeRes, lecturasRes, destacadaRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('username, display_name, avatar_url')
      .eq('id', review.user_id)
      .maybeSingle(),
    supabase
      .from('review_likes')
      .select('*', { count: 'exact', head: true })
      .eq('review_id', id),
    supabase.from('resena_lecturas_total').select('lecturas').eq('review_id', id).maybeSingle(),
    supabase.from('resenas_destacadas').select('review_id').eq('review_id', id).maybeSingle(),
  ])

  // Fetch release year from TMDB (best-effort, cached 1h)
  let mediaYear: string | null = null
  try {
    const tmdb = review.media_type === 'movie'
      ? await getMovieDetails(review.media_id)
      : await getTVDetails(review.media_id)
    mediaYear = (tmdb.release_date ?? tmdb.first_air_date ?? '').slice(0, 4) || null
  } catch {
    // year is optional — fail silently
  }

  return (
    <ReviewPageClient
      review={{
        id:                review.id,
        authorId:          review.user_id,
        authorUsername:    profileRes.data?.username    ?? tr(idioma, 'Usuario', 'Usuário', 'User'),
        authorDisplayName: profileRes.data?.display_name ?? null,
        authorAvatarUrl:   profileRes.data?.avatar_url   ?? null,
        mediaId:           review.media_id,
        mediaType:         review.media_type  as 'movie' | 'tv',
        mediaTitle:        review.title,
        mediaPosterPath:   review.poster_path,
        mediaYear,
        rating:            review.rating,
        recommended:       review.recommended,
        body:              textoDeResena(review, idioma),
        date:              review.created_at,
        updatedAt:         review.updated_at ?? null,
      }}
      initialLikeCount={likeRes.count ?? 0}
      lecturas={lecturasRes.data?.lecturas ?? 0}
      destacada={!!destacadaRes.data}
    />
  )
}
