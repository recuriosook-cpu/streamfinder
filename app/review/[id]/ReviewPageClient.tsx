'use client'

import { useState, useEffect, useRef } from 'react'
import Image from 'next/image'
import Link from '@/components/Enlace'
import { useRouter } from '@/components/useRouter'
import { ArrowLeft, Flag, Heart, MessageSquare, Send, Share2, Trash2, X } from 'lucide-react'
import { getPosterUrl } from '@/lib/tmdb'
import { createClient } from '@/lib/supabase'
import StarDisplay from '@/components/StarDisplay'
import MentionTextarea from '@/components/MentionTextarea'
import ShareDropdown from '@/components/ShareDropdown'
import { reviewImagePath } from '@/lib/share-urls'
import { sendNotification } from '@/lib/notify'
import VerifiedBadge from '@/components/VerifiedBadge'
import { EtiquetaDestacada, Lecturas } from '@/components/ExtrasResena'
import ReportModal from '@/components/ReportModal'
import MeGustaComentario from '@/components/comentarios/MeGustaComentario'
import { useMeGustaComentarios } from '@/lib/comentarios'
import { toast } from 'sonner'
import { avisoDeLinksEn, esRechazoPorLinks, mensajeSinLinks } from '@/lib/sin-links'
import { useIdioma, useTr } from '@/components/useIdioma'
import { localeDe } from '@/lib/idioma'

// ── Render @mentions as yellow links ──────────────────────────────────────
function WithMentions({ text }: { text: string }) {
  return (
    <>
      {text.split(/(@\w+)/g).map((part, i) =>
        /^@\w+$/.test(part) ? (
          <Link key={i} href={`/usuario/${part.slice(1)}`} style={{ color: '#FFFD02' }} className="hover:underline">
            {part}
          </Link>
        ) : <span key={i}>{part}</span>
      )}
    </>
  )
}

// ── Types ──────────────────────────────────────────────────────────────────

interface ReviewData {
  id: string
  authorId: string
  authorUsername: string
  authorDisplayName: string | null
  authorAvatarUrl: string | null
  mediaId: number
  mediaType: 'movie' | 'tv'
  mediaTitle: string
  mediaPosterPath: string | null
  mediaYear: string | null
  rating: number | null
  recommended: boolean
  body: string | null
  date: string
  updatedAt: string | null
}

interface CommentData {
  id: string
  user_id: string
  parent_id: string | null
  content: string
  created_at: string
  author: {
    username: string | null
    display_name: string | null
    avatar_url: string | null
  } | null
}

interface Props {
  review: ReviewData
  initialLikeCount: number
  lecturas: number
  destacada: boolean
}

// ── Component ──────────────────────────────────────────────────────────────

export default function ReviewPageClient({ review, initialLikeCount, lecturas, destacada }: Props) {
  const supabase    = useRef(createClient()).current
  const inputRef    = useRef<HTMLTextAreaElement>(null)
  const router      = useRouter()
  const idioma      = useIdioma()
  const t           = useTr()
  const displayName = review.authorDisplayName ?? review.authorUsername
  const initials    = displayName[0]?.toUpperCase() ?? '?'

  const formattedDate = new Date(review.date).toLocaleDateString(localeDe(idioma), {
    day: 'numeric', month: 'long', year: 'numeric',
  })

  // ── Auth & like state ──────────────────────────────────────────
  const [currentUserId,    setCurrentUserId]    = useState<string | null>(null)
  const [likeCount,        setLikeCount]        = useState(initialLikeCount)
  const [liked,            setLiked]            = useState(false)
  const [likeBusy,         setLikeBusy]         = useState(false)

  // ── Share URLs ─────────────────────────────────────────────────
  // Con www: es el dominio que abre la app en iPhone (ver public/.well-known).
  // Sin `/pt`: esos links no abren la app. A quien usa la web en portugués, la web lo pasa sola.
  const reviewUrl  = `https://www.glynbox.com/review/${review.id}`
  const ratingStr  = review.rating ? `${review.rating}⭐` : ''
  const bodySlice100 = (review.body ?? '').slice(0, 100)
  const bodySlice80  = (review.body ?? '').slice(0, 80)
  const whatsappText = (link: string) => `${shareText}\n"${bodySlice100}${(review.body ?? '').length > 100 ? '...' : ''}"\n👉 ${link}`
  const stars      = review.rating ? '★'.repeat(Math.floor(review.rating)) + (review.rating % 1 >= 0.5 ? '½' : '') : ''
  const tweetText  = t(`Mi reseña de ${stars} de "${review.mediaTitle}" en @Glynboxapp`, `Minha resenha de ${stars} para "${review.mediaTitle}" no @Glynboxapp`, `My ${stars} review of "${review.mediaTitle}" on @Glynboxapp`)
  const shareText  = t(`${review.authorUsername} le dio ${ratingStr} a "${review.mediaTitle}" en Glynbox`, `${review.authorUsername} deu ${ratingStr} para "${review.mediaTitle}" no Glynbox`, `${review.authorUsername} gave "${review.mediaTitle}" ${ratingStr} on Glynbox`)

  // ── Comments state ─────────────────────────────────────────────
  const [commentsOpen,    setCommentsOpen]    = useState(false)
  const [comments,        setComments]        = useState<CommentData[]>([])
  const [commentsLoading, setCommentsLoading] = useState(false)
  const [commentsFetched, setCommentsFetched] = useState(false)
  const [newComment,      setNewComment]      = useState('')
  const [replyTo, setReplyTo] = useState<{ id: string; username: string; authorId: string } | null>(null)
  const [submitting,      setSubmitting]      = useState(false)
  const [reporte,         setReporte]         = useState<{ id: string; authorId: string } | null>(null)

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const uid = data.user?.id ?? null
      setCurrentUserId(uid)
      if (uid) {
        supabase.from('review_likes')
          .select('user_id')
          .eq('review_id', review.id)
          .eq('user_id', uid)
          .maybeSingle()
          .then(({ data: row }) => setLiked(!!row))
      }
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function toggleLike() {
    if (!currentUserId || likeBusy) return
    setLikeBusy(true)
    if (liked) {
      await supabase.from('review_likes').delete().eq('review_id', review.id).eq('user_id', currentUserId)
      setLiked(false)
      setLikeCount(c => c - 1)
    } else {
      await supabase.from('review_likes').insert({ review_id: review.id, user_id: currentUserId })
      setLiked(true)
      setLikeCount(c => c + 1)
    }
    setLikeBusy(false)
  }

  async function fetchComments() {
    setCommentsLoading(true)
    const { data } = await supabase
      .from('review_comments')
      .select('id, user_id, parent_id, content, created_at')
      .eq('review_id', review.id)
      .order('created_at', { ascending: true })

    if (!data?.length) {
      setCommentsLoading(false)
      setCommentsFetched(true)
      return
    }

    const userIds = [...new Set(data.map(c => c.user_id))]
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, username, display_name, avatar_url')
      .in('id', userIds)
    const profileMap = Object.fromEntries((profiles ?? []).map(p => [p.id, p]))

    setComments(data.map(c => ({ ...c, author: profileMap[c.user_id] ?? null })))
    setCommentsLoading(false)
    setCommentsFetched(true)
  }

  async function toggleComments() {
    const nowOpen = !commentsOpen
    setCommentsOpen(nowOpen)
    if (nowOpen && !commentsFetched) {
      await fetchComments()
    }
    if (nowOpen) setTimeout(() => inputRef.current?.focus(), 100)
  }

  async function submitComment() {
    if (!currentUserId || !newComment.trim() || submitting) return
    const aviso = avisoDeLinksEn(idioma, 'comentario', newComment)
    if (aviso) { toast.error(aviso); return }
    setSubmitting(true)

    const { data, error } = await supabase
      .from('review_comments')
      .insert({
        review_id: review.id,
        user_id:   currentUserId,
        parent_id: replyTo?.id ?? null,
        content:   newComment.trim(),
      })
      .select('id, user_id, parent_id, content, created_at')
      .single()
    if (esRechazoPorLinks(error)) toast.error(mensajeSinLinks('comentario', idioma))

    if (!error && data) {
      const { data: myProfile } = await supabase
        .from('profiles')
        .select('username, display_name, avatar_url')
        .eq('id', currentUserId)
        .maybeSingle()

      setComments(prev => [...prev, { ...data, author: myProfile ?? null }])

      const sb = supabase as Parameters<typeof sendNotification>[0]
      if (replyTo && replyTo.authorId !== currentUserId) {
        await sendNotification(sb, {
          user_id:      replyTo.authorId,
          actor_id:     currentUserId,
          type:         'comment_reply',
          review_id:    review.id,
          review_title: review.mediaTitle,
          read:         false,
          comment_id:   replyTo.id,
        })
      } else if (!replyTo && review.authorId !== currentUserId) {
        await sendNotification(sb, {
          user_id:      review.authorId,
          actor_id:     currentUserId,
          type:         'review_comment',
          review_id:    review.id,
          review_title: review.mediaTitle,
          read:         false,
        })
      }

      // Mention notifications
      const mentioned = [...new Set((data.content.match(/@(\w+)/g) ?? []).map((m: string) => m.slice(1)))]
      if (mentioned.length > 0) {
        const { data: mentionedProfiles } = await supabase
          .from('profiles').select('id').in('username', mentioned)
        for (const mp of mentionedProfiles ?? []) {
          if (mp.id !== currentUserId) {
            sendNotification(sb, {
              user_id:      mp.id,
              actor_id:     currentUserId,
              type:         'mention',
              review_id:    review.id,
              review_title: review.mediaTitle,
              read:         false,
            })
          }
        }
      }

      setNewComment('')
      setReplyTo(null)
    }
    setSubmitting(false)
  }

  async function deleteComment(commentId: string) {
    if (!window.confirm(t('¿Eliminar este comentario?', 'Excluir este comentário?', 'Delete this comment?'))) return
    await supabase.from('review_comments').delete().eq('id', commentId)
    setComments(prev => prev.filter(c => c.id !== commentId && c.parent_id !== commentId))
  }

  function startReply(comment: CommentData) {
    setReplyTo({
      id:       comment.id,
      username: comment.author?.username ?? t('usuario', 'usuário', 'user'),
      authorId: comment.user_id,
    })
    setNewComment('')
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  const topLevel   = comments.filter(c => !c.parent_id)
  const repliesMap = comments.reduce<Record<string, CommentData[]>>((acc, c) => {
    if (c.parent_id) acc[c.parent_id] = [...(acc[c.parent_id] ?? []), c]
    return acc
  }, {})
  const commentCount = comments.length
  const meGusta = useMeGustaComentarios('review', comments.map(c => c.id), currentUserId)

  return (
    <div className="min-h-screen bg-[#0A0A0F] py-10 px-4">
      <div className="max-w-2xl mx-auto">

        {/* ── Back button ─────────────────────────────────────── */}
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 text-sm text-[#A0A0B0] hover:text-white transition-colors mb-6"
        >
          <ArrowLeft size={16} />
          {t('Volver', 'Voltar', 'Back')}
        </button>

        {/* ── Main card ───────────────────────────────────────── */}
        <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl overflow-hidden">

          {/* Header */}
          <div className="p-6">
            {destacada && <EtiquetaDestacada idioma={idioma} className="mb-4" />}
            <div className="flex items-start justify-between gap-4">

              {/* Author info */}
              <div className="flex items-start gap-3 flex-1 min-w-0">
                <Link href={`/usuario/${review.authorUsername}`} className="shrink-0">
                  <div className="w-11 h-11 rounded-full overflow-hidden bg-zinc-700 ring-2 ring-zinc-700 hover:ring-[#FFFD02] transition-all">
                    {review.authorAvatarUrl ? (
                      <img src={review.authorAvatarUrl} alt={displayName} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-base font-bold bg-[#2A2A3A] text-[#FFFD02] select-none">
                        {initials}
                      </div>
                    )}
                  </div>
                </Link>
                <div className="flex-1 min-w-0 pt-0.5">
                  <div className="flex items-center gap-1">
                    <Link
                      href={`/usuario/${review.authorUsername}`}
                      className="text-base font-bold text-white hover:text-[#FFFD02] transition-colors"
                    >
                      {displayName}
                    </Link>
                    <VerifiedBadge userId={review.authorId} size={14} />
                  </div>
                  <p className="text-xs text-[#A0A0B0]">@{review.authorUsername}</p>
                </div>
              </div>

              {/* Poster thumbnail */}
              {review.mediaPosterPath && (
                <Link prefetch={false} href={`/${review.mediaType}/${review.mediaId}`} className="shrink-0">
                  <div className="relative w-16 aspect-[2/3] rounded-lg overflow-hidden bg-[#1C1C27] ring-1 ring-zinc-700 hover:ring-[#FFFD02] transition-all">
                    <Image
                      src={getPosterUrl(review.mediaPosterPath, 'w185')}
                      alt={review.mediaTitle}
                      fill
                      className="object-cover"
                      sizes="64px"
                    />
                  </div>
                </Link>
              )}
            </div>

            {/* Movie title + year */}
            <div className="mt-4 mb-3">
              <Link prefetch={false}
                href={`/${review.mediaType}/${review.mediaId}`}
                className="text-xl font-bold text-white hover:text-[#FFFD02] transition-colors"
              >
                {review.mediaTitle}
              </Link>
              {review.mediaYear && (
                <span className="ml-2 text-base text-[#A0A0B0] font-normal">{review.mediaYear}</span>
              )}
            </div>

            {/* Stars */}
            {review.rating != null && (
              <div className="flex flex-wrap items-center gap-3 mb-2">
                <StarDisplay rating={review.rating} size={16} color="text-[#FFFD02]" />
              </div>
            )}

            {/* Date */}
            <p className="text-xs text-zinc-600">{formattedDate}</p>
          </div>

          {/* Review body */}
          {review.body && (
            <div className="px-6 pb-6">
              <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap">{review.body}</p>
            </div>
          )}

          {/* Divider */}
          <div className="border-t border-[#2A2A3A]" />

          {/* Footer: likes + comments */}
          <div className="px-6 py-4 flex flex-wrap items-center gap-x-6 gap-y-3">
            <button
              onClick={toggleLike}
              disabled={!currentUserId || likeBusy}
              className={`flex items-center gap-2 text-sm font-medium transition-colors ${
                liked ? 'text-red-400' : 'text-[#A0A0B0] hover:text-red-400'
              } disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
              <span>{likeCount > 0 ? t(`${likeCount} me gusta`, `${likeCount} ${likeCount === 1 ? 'curtida' : 'curtidas'}`, `${likeCount} ${likeCount === 1 ? 'like' : 'likes'}`) : t('Me gusta', 'Curtir', 'Like')}</span>
            </button>

            <Lecturas cantidad={lecturas} idioma={idioma} size={16} className="text-sm" />

            <button
              onClick={toggleComments}
              className={`flex items-center gap-2 text-sm font-medium transition-colors ${
                commentsOpen ? 'text-[#FFFD02]' : 'text-[#A0A0B0] hover:text-zinc-300'
              }`}
            >
              <MessageSquare size={16} />
              <span>
                {commentsFetched && commentCount > 0
                  ? t(`${commentCount} comentario${commentCount !== 1 ? 's' : ''}`, `${commentCount} ${commentCount === 1 ? 'comentário' : 'comentários'}`, `${commentCount} ${commentCount !== 1 ? 'comments' : 'comment'}`)
                  : t('Comentar', 'Comentar', 'Comment')}
              </span>
            </button>

            <ShareDropdown
              tipo="resena"
              contenido={review.id}
              url={reviewUrl}
              whatsappText={whatsappText}
              tweetText={tweetText}
              shareText={shareText}
              triggerClassName="flex items-center gap-2 text-sm font-medium text-[#A0A0B0] hover:text-zinc-300 transition-colors"
              trigger={
                <span className="flex items-center gap-2">
                  <Share2 size={16} />
                  {t('Compartir', 'Compartilhar', 'Share')}
                </span>
              }
              // La imagen sólo para la reseña propia.
              image={currentUserId === review.authorId ? {
                historia:    reviewImagePath(review.id, 'historia', review.updatedAt, idioma),
                publicacion: reviewImagePath(review.id, 'publicacion', review.updatedAt, idioma),
                nombre:      'glynbox-resena',
              } : undefined}
            />
          </div>

          {/* ── Comments section ──────────────────────────────── */}
          {commentsOpen && (
            <div className="border-t border-[#2A2A3A] bg-[#0A0A0F]/40">

              {/* Input */}
              {currentUserId && (
                <div className="px-6 pt-4 pb-3">
                  {replyTo && (
                    <div className="flex items-center gap-1.5 mb-2 text-xs text-[#A0A0B0]">
                      <span>
                        {t('Respondiendo a', 'Respondendo a', 'Replying to')}{' '}
                        <span className="text-zinc-300 font-medium">@{replyTo.username}</span>
                      </span>
                      <button
                        onClick={() => setReplyTo(null)}
                        className="text-zinc-600 hover:text-white transition-colors ml-1"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  )}
                  <div className="flex gap-3">
                    <MentionTextarea
                      textareaRef={inputRef}
                      value={newComment}
                      onChange={setNewComment}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitComment() }
                      }}
                      placeholder={replyTo ? `${t('Responder a', 'Responder a', 'Reply to')} @${replyTo.username}...` : t('Escribí un comentario...', 'Escreva um comentário...', 'Write a comment...')}
                      rows={2}
                      className="flex-1 bg-[#1C1C27] border border-[#2A2A3A] focus:border-[#FFFD02] rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-600 outline-none resize-none"
                    />
                    <button
                      onClick={submitComment}
                      disabled={!newComment.trim() || submitting}
                      className="shrink-0 bg-[#FFFD02] hover:bg-[#E5EB00] disabled:opacity-40 disabled:cursor-not-allowed text-black px-4 py-2.5 rounded-xl transition-colors self-end"
                      title={t('Publicar', 'Publicar', 'Post')}
                    >
                      <Send size={15} />
                    </button>
                  </div>
                </div>
              )}

              {/* List */}
              <div className="px-6 pb-5">
                {commentsLoading ? (
                  <div className="flex justify-center py-6">
                    <div className="w-5 h-5 border-2 border-[#FFFD02] border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : topLevel.length === 0 && commentsFetched ? (
                  <p className="text-sm text-zinc-600 text-center py-4">{t('Sin comentarios todavía.', 'Ainda não há comentários.', 'No comments yet.')}</p>
                ) : (
                  <div className="space-y-4">
                    {topLevel.map(comment => {
                      const replies = repliesMap[comment.id] ?? []
                      const cName   = comment.author?.display_name ?? comment.author?.username ?? t('Usuario', 'Usuário', 'User')
                      const cDate   = new Date(comment.created_at).toLocaleDateString(localeDe(idioma), {
                        day: 'numeric', month: 'short', year: 'numeric',
                      })
                      return (
                        <div key={comment.id}>
                          <div className="flex gap-3 group/comment">
                            <Link href={`/usuario/${comment.author?.username ?? ''}`} className="shrink-0 mt-0.5">
                              <div className="w-7 h-7 rounded-full overflow-hidden bg-zinc-700">
                                {comment.author?.avatar_url ? (
                                  <img src={comment.author.avatar_url} alt={cName} className="w-full h-full object-cover" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-xs font-bold bg-[#2A2A3A] text-[#FFFD02]">
                                    {cName[0]?.toUpperCase()}
                                  </div>
                                )}
                              </div>
                            </Link>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1 flex-wrap">
                                <Link
                                  href={`/usuario/${comment.author?.username ?? ''}`}
                                  className="text-sm font-semibold text-white hover:text-[#FFFD02] transition-colors"
                                >
                                  {cName}
                                </Link>
                                <VerifiedBadge userId={comment.user_id} size={14} />
                                <span className="text-xs text-zinc-600">{cDate}</span>
                                {comment.user_id === currentUserId ? (
                                  <button
                                    onClick={() => deleteComment(comment.id)}
                                    className="ml-auto opacity-0 group-hover/comment:opacity-100 text-[#A0A0B0] hover:text-red-400 transition-all"
                                    title={t('Eliminar comentario', 'Excluir comentário', 'Delete comment')}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                ) : currentUserId ? (
                                  <button
                                    onClick={() => setReporte({ id: comment.id, authorId: comment.user_id })}
                                    className="ml-auto opacity-0 group-hover/comment:opacity-100 text-[#A0A0B0] hover:text-[#FFFD02] transition-all"
                                    title={t('Reportar comentario', 'Denunciar comentário', 'Report comment')}
                                  >
                                    <Flag size={12} />
                                  </button>
                                ) : null}
                              </div>
                              <p className="text-sm text-zinc-300 mt-0.5 leading-relaxed"><WithMentions text={comment.content} /></p>
                              <div className="flex items-center gap-3 mt-1">
                                <MeGustaComentario
                                  cantidad={meGusta.cuenta[comment.id] ?? 0}
                                  mio={meGusta.mios.has(comment.id)}
                                  onClick={() => void meGusta.alternar(comment.id)}
                                  puedeTocar={!!currentUserId}
                                  size={12}
                                />
                                {currentUserId && (
                                  <button
                                    onClick={() => startReply(comment)}
                                    className="text-xs text-zinc-600 hover:text-[#A0A0B0] transition-colors"
                                  >
                                    {t('Responder', 'Responder', 'Reply')}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Replies */}
                          {replies.length > 0 && (
                            <div className="ml-10 mt-3 space-y-3 border-l-2 border-[#2A2A3A] pl-4">
                              {replies.map(reply => {
                                const rName = reply.author?.display_name ?? reply.author?.username ?? t('Usuario', 'Usuário', 'User')
                                const rDate = new Date(reply.created_at).toLocaleDateString(localeDe(idioma), {
                                  day: 'numeric', month: 'short',
                                })
                                return (
                                  <div key={reply.id} className="flex gap-2.5 group/reply">
                                    <Link href={`/usuario/${reply.author?.username ?? ''}`} className="shrink-0 mt-0.5">
                                      <div className="w-6 h-6 rounded-full overflow-hidden bg-zinc-700">
                                        {reply.author?.avatar_url ? (
                                          <img src={reply.author.avatar_url} alt={rName} className="w-full h-full object-cover" />
                                        ) : (
                                          <div className="w-full h-full flex items-center justify-center text-[10px] font-bold bg-[#2A2A3A] text-[#FFFD02]">
                                            {rName[0]?.toUpperCase()}
                                          </div>
                                        )}
                                      </div>
                                    </Link>
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center gap-1 flex-wrap">
                                        <Link
                                          href={`/usuario/${reply.author?.username ?? ''}`}
                                          className="text-sm font-semibold text-white hover:text-[#FFFD02] transition-colors"
                                        >
                                          {rName}
                                        </Link>
                                        <VerifiedBadge userId={reply.user_id} size={14} />
                                        <span className="text-xs text-zinc-600">{rDate}</span>
                                        {reply.user_id === currentUserId ? (
                                          <button
                                            onClick={() => deleteComment(reply.id)}
                                            className="ml-auto opacity-0 group-hover/reply:opacity-100 text-[#A0A0B0] hover:text-red-400 transition-all"
                                            title={t('Eliminar respuesta', 'Excluir resposta', 'Delete reply')}
                                          >
                                            <Trash2 size={12} />
                                          </button>
                                        ) : currentUserId ? (
                                          <button
                                            onClick={() => setReporte({ id: reply.id, authorId: reply.user_id })}
                                            className="ml-auto opacity-0 group-hover/reply:opacity-100 text-[#A0A0B0] hover:text-[#FFFD02] transition-all"
                                            title={t('Reportar comentario', 'Denunciar comentário', 'Report comment')}
                                          >
                                            <Flag size={11} />
                                          </button>
                                        ) : null}
                                      </div>
                                      <p className="text-sm text-zinc-300 mt-0.5 leading-relaxed"><WithMentions text={reply.content} /></p>
                                      <div className="mt-1">
                                        <MeGustaComentario
                                          cantidad={meGusta.cuenta[reply.id] ?? 0}
                                          mio={meGusta.mios.has(reply.id)}
                                          onClick={() => void meGusta.alternar(reply.id)}
                                          puedeTocar={!!currentUserId}
                                        />
                                      </div>
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {reporte && (
        <ReportModal
          contentType="comment"
          contentId={reporte.id}
          contentAuthorId={reporte.authorId}
          isOpen
          onClose={() => setReporte(null)}
        />
      )}
    </div>
  )
}
