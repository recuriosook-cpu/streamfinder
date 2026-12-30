import type { SupabaseClient } from '@supabase/supabase-js'
import { tr, type Idioma } from './idioma'
import { enPlataformaPt } from './plataforma-pt'
import { getGuideBySlug } from './guides'
import { notificationUrl, type NotificationRow } from './notification-url'

export { notificationUrl, type NotificationRow }

/**
 * Tipo de notificación → a dónde lleva y qué dice.
 *
 * Este módulo existe porque ese mapeo estaba escrito tres veces:
 *
 *   - `app/api/push/on-notification/route.ts` — para el texto de la push.
 *   - `components/Navbar.tsx` → `handleNotifClick()` — para el dropdown de la web.
 *   - Y hacía falta una cuarta para la pantalla de notificaciones de la app.
 *
 * Tres copias de la misma tabla de decisiones es la forma garantizada de que
 * una push y la campanita terminen llevando a lugares distintos. De hecho ya
 * pasaba: para `review_like` la push abría `/review/{id}` y el dropdown de la
 * web abría `/{media_type}/{media_id}`. Misma notificación, dos destinos.
 *
 * ── Por qué está partido en dos ────────────────────────────────────────────
 *
 * `notificationUrl()` es **pura**: no hace I/O y no importa nada del servidor,
 * así que la puede usar un client component como el Navbar. Vive aparte, en
 * `notification-url.ts`, porque este módulo lee los archivos de las guías y no
 * puede ir al navegador.
 *
 * `buildNotificationContent()` además arma el texto, y para eso necesita leer
 * la base con la service role (resolver el nombre del actor, el texto del
 * comentario, el título de la reseña). Sólo corre en el servidor.
 *
 * Si algún día hay que agregar un tipo nuevo, se agrega acá y aparece en los
 * tres lados solo.
 */

/**
 * Lo que guarda el cron en `notifications.datos` para redactar en cada
 * idioma. `entity_title` igual lleva la frase en castellano, para la
 * campanita de la web, que arma su propio texto.
 */
export interface DatosAviso {
  /** El famoso. */
  persona?: string
  /** 'cast' = actúa; 'crew' = dirige, escribe o creó la serie. */
  rol?: 'cast' | 'crew'
  titulo_es?: string
  titulo_en?: string | null
  /** Sólo en las de quien usa Glynbox en portugués (`lib/avisos-push.ts`). */
  titulo_pt?: string | null
  /** El nombre de la plataforma, para la disponibilidad. */
  plataforma?: string
  /** Cuántas personas leyeron la reseña en la semana (`resena_leida`). */
  lecturas?: number
}

/** Lo que se guarda en `plataforma` cuando no se sabe el nombre. */
export const PLATAFORMA_SIN_NOMBRE = 'tu plataforma'

function datosDe(row: NotificationRow): DatosAviso {
  return row.datos && typeof row.datos === 'object' ? (row.datos as DatosAviso) : {}
}

/** Los tipos que este módulo sabe redactar. Un tipo fuera de acá no tiene texto. */
export const KNOWN_TYPES = new Set([
  'follow', 'review_like', 'review_comment', 'comment_reply', 'mention',
  'level_up', 'list_like', 'list_comment', 'actor_birthday', 'new_release',
  'famoso_proyecto', 'famoso_disponible', 'watchlist_disponible',
  'resena_leida', 'resena_destacada',
])

export interface NotificationContent {
  title: string
  body: string
  url: string
  /**
   * Lo que hizo el actor, sin su nombre ("comentó tu reseña"), en las que
   * tienen actor. La bandeja de la app muestra el nombre aparte, con el tilde
   * de verificado, y esto al lado. El push sigue usando `title`.
   */
  accion?: string
}

/** Recorta en el espacio más cercano para no cortar una palabra al medio. */
function excerpt(text: string | null | undefined, max = 90): string {
  if (!text) return ''
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max)
  const lastSpace = cut.lastIndexOf(' ')
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut) + '…'
}

/**
 * Nombre de quien disparó la notificación.
 *
 * `actor_username` viene NULL en el 100% de las filas de la base: los triggers
 * de Postgres (`notify_on_follow`, `notify_on_review_like`) insertan sólo
 * `user_id, actor_id, type`, y `sendNotification()` tampoco lo completa desde
 * el cliente. Si confiáramos en la columna, todas las notificaciones dirían
 * "Alguien". Por eso se resuelve contra `profiles` con el `actor_id`, que sí
 * está siempre.
 */
async function resolveActor(
  admin: SupabaseClient,
  row: NotificationRow,
  alguien: string
): Promise<{ name: string; username: string | null }> {
  if (!row.actor_id) return { name: alguien, username: row.actor_username ?? null }

  const { data, error } = await admin
    .from('profiles')
    .select('username, display_name')
    .eq('id', row.actor_id)
    .maybeSingle()

  if (error) console.error('[on-notification] no se pudo leer el perfil del actor:', error.message)

  const profile = data as { username: string | null; display_name: string | null } | null
  const name =
    profile?.display_name?.trim() ||
    profile?.username?.trim() ||
    row.actor_username?.trim() ||
    alguien

  return { name, username: profile?.username ?? row.actor_username ?? null }
}

/**
 * Texto del comentario que originó la notificación.
 *
 * `comment_id` también viene NULL en todas las filas actuales, así que el
 * camino principal es el fallback: el último comentario de ese actor en esa
 * reseña. Como el webhook dispara en el mismo instante del INSERT, es
 * prácticamente seguro que sea ése. Si algún día se empieza a completar
 * `comment_id`, ese camino tiene prioridad y deja de ser heurística.
 *
 * El comentario tiene que ser del actor. `comment_id` lo manda el cliente: sin
 * ese filtro, alguien podía apuntarlo al comentario de otra persona y hacerlo
 * aparecer en el push bajo su nombre. (En `comment_reply` la web manda el
 * comentario *respondido*, que es del destinatario: con el filtro cae al
 * fallback y el push muestra la respuesta, que es lo que tenía que mostrar.)
 */
async function resolveCommentText(
  admin: SupabaseClient,
  row: NotificationRow
): Promise<string> {
  try {
    if (row.comment_id && row.actor_id) {
      const { data } = await admin
        .from('review_comments')
        .select('content')
        .eq('id', row.comment_id)
        .eq('user_id', row.actor_id)
        .maybeSingle()
      const content = (data as { content: string | null } | null)?.content
      if (content) return excerpt(content)
    }

    if (row.review_id && row.actor_id) {
      const { data } = await admin
        .from('review_comments')
        .select('content')
        .eq('review_id', row.review_id)
        .eq('user_id', row.actor_id)
        .order('created_at', { ascending: false })
        .limit(1)
      const content = (data as { content: string | null }[] | null)?.[0]?.content
      if (content) return excerpt(content)
    }
  } catch (err: unknown) {
    console.error('[on-notification] no se pudo leer el comentario:', (err as Error).message)
  }
  return ''
}

/**
 * Título de la reseña (el de la película o serie), leído de la base.
 *
 * No se usa `row.review_title`: lo manda el cliente, y alguien podía poner
 * cualquier texto y hacerlo llegar como "Tu reseña de {texto}".
 */
async function resolveReviewTitle(
  admin: SupabaseClient,
  row: NotificationRow
): Promise<string> {
  if (!row.review_id) return ''
  const { data } = await admin
    .from('reviews')
    .select('title')
    .eq('id', row.review_id)
    .maybeSingle()
  return (data as { title: string | null } | null)?.title?.trim() ?? ''
}

/**
 * Nombre de la lista, leído de la base. Mismo motivo que `resolveReviewTitle`:
 * `entity_title` lo manda el cliente y llegaba tal cual al push.
 */
async function resolveListTitle(
  admin: SupabaseClient,
  row: NotificationRow
): Promise<string> {
  if (!row.entity_id) return ''
  const { data } = await admin
    .from('lists')
    .select('title')
    .eq('id', row.entity_id)
    .maybeSingle()
  return (data as { title: string | null } | null)?.title?.trim() ?? ''
}

/** Último comentario del actor en la lista, de la base. */
async function resolveListCommentText(
  admin: SupabaseClient,
  row: NotificationRow
): Promise<string> {
  if (!row.entity_id || !row.actor_id) return ''
  const { data } = await admin
    .from('list_comments')
    .select('content')
    .eq('list_id', row.entity_id)
    .eq('user_id', row.actor_id)
    .order('created_at', { ascending: false })
    .limit(1)
  return excerpt((data as { content: string | null }[] | null)?.[0]?.content)
}

/**
 * Título de la guía, de sus archivos y no de `entity_title`, que lo manda el
 * cliente (mismo motivo que `resolveReviewTitle`).
 */
function resolveGuideTitle(row: NotificationRow, idioma: Idioma): string {
  if (!row.entity_id) return ''
  return getGuideBySlug(row.entity_id, idioma)?.title?.trim() ?? ''
}

/** Último comentario del actor en la guía, de la base. */
async function resolveGuideCommentText(
  admin: SupabaseClient,
  row: NotificationRow
): Promise<string> {
  if (!row.entity_id || !row.actor_id) return ''
  const { data } = await admin
    .from('guide_comments')
    .select('content')
    .eq('guide_slug', row.entity_id)
    .eq('user_id', row.actor_id)
    .order('created_at', { ascending: false })
    .limit(1)
  return excerpt((data as { content: string | null }[] | null)?.[0]?.content)
}

/** La noticia (`entity_id` es su slug): su título y el último comentario del actor, de la base. */
async function resolveNoticia(admin: SupabaseClient, row: NotificationRow): Promise<{ titulo: string; comentario: string }> {
  if (!row.entity_id) return { titulo: '', comentario: '' }
  const { data } = await admin.from('noticias').select('id, titulo').eq('slug', row.entity_id).maybeSingle()
  const noticia = data as { id: string; titulo: string } | null
  if (!noticia || !row.actor_id) return { titulo: noticia?.titulo ?? '', comentario: '' }
  const { data: filas } = await admin.from('noticia_comments').select('content')
    .eq('noticia_id', noticia.id).eq('user_id', row.actor_id).order('created_at', { ascending: false }).limit(1)
  return { titulo: noticia.titulo, comentario: excerpt((filas as { content: string | null }[] | null)?.[0]?.content) }
}

/**
 * Los nombres de los niveles, como los escribe `add_points` en la fila
 * ("🎬 Cinéfilo"). Se cambia sólo el nombre y queda el emoji.
 */
const NIVELES: Record<string, { en: string; pt: string }> = {
  Espectador: { en: 'Viewer', pt: 'Espectador' },
  Cinéfilo: { en: 'Film Buff', pt: 'Cinéfilo' },
  Crítico: { en: 'Critic', pt: 'Crítico' },
  Experto: { en: 'Expert', pt: 'Especialista' },
  Maestro: { en: 'Master', pt: 'Mestre' },
}

export function nivelEn(nivel: string, idioma: Idioma): string {
  if (idioma === 'es') return nivel
  return nivel.replace(/Espectador|Cinéfilo|Crítico|Experto|Maestro/, (n) => NIVELES[n]?.[idioma] ?? n)
}

/** El título en el idioma del destinatario. En portugués, sin el suyo, el de inglés. */
function tituloDe(d: DatosAviso, idioma: Idioma): string {
  const es = d.titulo_es || ''
  return tr(idioma, es, d.titulo_pt || d.titulo_en || es, d.titulo_en || es)
}

function plataformaDe(d: DatosAviso, idioma: Idioma): string {
  if (!d.plataforma) return tr(idioma, 'tus plataformas', 'suas plataformas', 'your platforms')
  if (idioma === 'pt' && d.plataforma === PLATAFORMA_SIN_NOMBRE) return 'sua plataforma'
  return d.plataforma
}

/** "Con Ricardo Darín" si actúa, "De Lucrecia Martel" si dirige o escribe. */
function conQuien(d: DatosAviso, idioma: Idioma): string {
  if (!d.persona) return ''
  if (d.rol === 'crew') return tr(idioma, `De ${d.persona}`, `De ${d.persona}`, `From ${d.persona}`)
  return tr(idioma, `Con ${d.persona}`, `Com ${d.persona}`, `With ${d.persona}`)
}

/**
 * Tipo + fila → { title, body, url }.
 *
 * Los textos van cortos y con el nombre adelante: en la bandeja del teléfono
 * se ven ~40 caracteres del título, así que lo primero tiene que ser quién lo
 * hizo. En rioplatense, o en el idioma en que la persona usa Glynbox (ver
 * `lib/idioma.ts`). Sin `idioma`, español.
 *
 * Las URLs son rutas reales de glynbox.com. El assetlinks.json declara
 * `handle_all_urls` para com.glynbox.app, así que en Android el link abre la app
 * directo; en la web el service worker las abre con `clients.openWindow`.
 *
 * Devuelve `null` para un tipo desconocido — y quien llama loguea cuál era.
 */
export async function buildNotificationContent(
  admin: SupabaseClient,
  type: string,
  row: NotificationRow,
  idioma: Idioma = 'es',
  /**
   * Sólo la push de `review_like`: cuántas personas más le dieron me gusta a
   * esa reseña desde la última push (las que quedaron en la bandeja sin sonar,
   * ver `supabase-resenas-2026-12.sql` de glynbox-mobile). La bandeja no lo
   * pasa: ahí cada me gusta tiene su fila.
   */
  opciones: { otros?: number } = {}
): Promise<NotificationContent | null> {
  const t = (es: string, pt: string, en: string) => tr(idioma, es, pt, en)
  const { name: actor, username } = await resolveActor(admin, row, t('Alguien', 'Alguém', 'Someone'))

  // El destino sale de `notificationUrl()`, que es la única tabla tipo → ruta
  // del proyecto. Acá sólo se redacta el texto.
  const url = notificationUrl(type, row, username)

  switch (type) {
    case 'follow':
      // Sin cuerpo: el título ya lo dice todo y una segunda línea vacía se ve mal.
      return {
        title: t(`${actor} te empezó a seguir`, `${actor} começou a seguir você`, `${actor} started following you`),
        accion: t('te empezó a seguir', 'começou a seguir você', 'started following you'),
        body: '',
        url,
      }

    case 'review_like': {
      // "A @ana le gustó tu reseña de Dune", o "A @ana y 3 más les gustó…"
      // cuando la push resume varios. Con @usuario si lo tiene; si no, el nombre.
      const titulo = await resolveReviewTitle(admin, row)
      const quien = username ? `@${username}` : actor
      const otros = Math.max(0, opciones.otros ?? 0)
      const deQue = titulo ? t(` de ${titulo}`, ` de ${titulo}`, ` of ${titulo}`) : ''
      const title = otros > 0
        ? t(
            `A ${quien} y ${otros} más les gustó tu reseña${deQue}`,
            `${quien} e mais ${otros} curtiram sua resenha${deQue}`,
            `${quien} and ${otros} ${otros === 1 ? 'other' : 'others'} liked your review${deQue}`,
          )
        : t(
            `A ${quien} le gustó tu reseña${deQue}`,
            `${quien} curtiu sua resenha${deQue}`,
            `${quien} liked your review${deQue}`,
          )
      return {
        title,
        accion: t('le gustó tu reseña', 'curtiu sua resenha', 'liked your review'),
        // Sin cuerpo: la película ya va en el título, como en `follow`.
        body: '',
        url,
      }
    }

    case 'review_comment': {
      const [comment, reviewTitle] = await Promise.all([
        resolveCommentText(admin, row),
        resolveReviewTitle(admin, row),
      ])
      return {
        title: t(`${actor} comentó tu reseña`, `${actor} comentou sua resenha`, `${actor} commented on your review`),
        accion: t('comentó tu reseña', 'comentou sua resenha', 'commented on your review'),
        body:  comment || (reviewTitle ? t(`Tu reseña de ${reviewTitle}`, `Sua resenha de ${reviewTitle}`, `Your review of ${reviewTitle}`) : ''),
        url,
      }
    }

    case 'comment_reply': {
      if (row.entity_type === 'noticia') {
        const { titulo, comentario } = await resolveNoticia(admin, row)
        return {
          title: titulo
            ? t(`${actor} respondió tu comentario en ${titulo}`, `${actor} respondeu ao seu comentário em ${titulo}`, `${actor} replied to your comment on ${titulo}`)
            : t(`${actor} respondió tu comentario`, `${actor} respondeu ao seu comentário`, `${actor} replied to your comment`),
          accion: t('respondió tu comentario', 'respondeu ao seu comentário', 'replied to your comment'),
          body: comentario,
          url,
        }
      }
      // En una lista o una guía (desde 2026-10) el lugar va en `entity_*`; en
      // una reseña, en `review_id`.
      if (row.entity_type === 'list' || row.entity_type === 'guide') {
        const guia = row.entity_type === 'guide'
        const [comment, lugar] = await Promise.all([
          guia ? resolveGuideCommentText(admin, row) : resolveListCommentText(admin, row),
          guia ? Promise.resolve(resolveGuideTitle(row, idioma)) : resolveListTitle(admin, row),
        ])
        return {
          title: lugar
            ? t(
                `${actor} respondió tu comentario en ${lugar}`,
                `${actor} respondeu ao seu comentário em ${lugar}`,
                `${actor} replied to your comment on ${lugar}`,
              )
            : t(`${actor} respondió tu comentario`, `${actor} respondeu ao seu comentário`, `${actor} replied to your comment`),
          accion: t('respondió tu comentario', 'respondeu ao seu comentário', 'replied to your comment'),
          body:  comment,
          url,
        }
      }
      const comment = await resolveCommentText(admin, row)
      return {
        title: t(`${actor} respondió tu comentario`, `${actor} respondeu ao seu comentário`, `${actor} replied to your comment`),
        accion: t('respondió tu comentario', 'respondeu ao seu comentário', 'replied to your comment'),
        body:  comment,
        url,
      }
    }

    case 'mention': {
      const [comment, reviewTitle] = await Promise.all([
        resolveCommentText(admin, row),
        resolveReviewTitle(admin, row),
      ])
      return {
        title: t(`${actor} te mencionó`, `${actor} mencionou você`, `${actor} mentioned you`),
        accion: t('te mencionó', 'mencionou você', 'mentioned you'),
        body:  comment || (reviewTitle ? t(`En su reseña de ${reviewTitle}`, `Na resenha de ${reviewTitle}`, `In their review of ${reviewTitle}`) : ''),
        url,
      }
    }

    case 'level_up': {
      // El nivel viaja en review_title (así lo inserta add_points) o en entity_title.
      const level = row.entity_title?.trim() || row.review_title?.trim() || ''
      return {
        title: t('¡Subiste de nivel!', 'Você subiu de nível!', 'You leveled up!'),
        body:  level ? `${t('Ahora sos', 'Agora você é', "You're now")} ${nivelEn(level, idioma)}` : '',
        url,
      }
    }

    case 'list_like':
      return {
        title: t(`A ${actor} le gustó tu lista`, `${actor} curtiu sua lista`, `${actor} liked your list`),
        accion: t('le gustó tu lista', 'curtiu sua lista', 'liked your list'),
        body:  await resolveListTitle(admin, row),
        url,
      }

    case 'list_comment': {
      // Antes buscaba el comentario en `review_comments` (tabla equivocada:
      // nunca lo encontraba) y caía al nombre de lista que mandaba el cliente.
      const [comment, listTitle] = await Promise.all([
        resolveListCommentText(admin, row),
        resolveListTitle(admin, row),
      ])
      return {
        title: t(`${actor} comentó tu lista`, `${actor} comentou sua lista`, `${actor} commented on your list`),
        accion: t('comentó tu lista', 'comentou sua lista', 'commented on your list'),
        body:  comment || listTitle,
        url,
      }
    }

    case 'actor_birthday': {
      const who = row.entity_title?.trim() || t('Alguien que seguís', 'Alguém que você segue', 'Someone you follow')
      return {
        title: t(`🎂 ${who} cumple años`, `🎂 ${who} faz aniversário`, `🎂 It's ${who}'s birthday`),
        body:  '',
        url,
      }
    }

    case 'new_release': {
      const d = datosDe(row)
      // Las filas de antes de 2026-10 no tienen `datos`: traen la frase
      // armada en castellano en `entity_title` ("Nueva de X: título").
      if (!d.titulo_es) {
        return { title: t('Nuevo estreno', 'Nova estreia', 'New release'), body: row.entity_title?.trim() || '', url }
      }
      const titulo = tituloDe(d, idioma)
      return {
        title: t(`Estreno: ${titulo}`, `Estreia: ${titulo}`, `Out now: ${titulo}`),
        body: conQuien(d, idioma),
        url,
      }
    }

    case 'famoso_proyecto': {
      const d = datosDe(row)
      const persona = d.persona || t('Alguien que seguís', 'Alguém que você segue', 'Someone you follow')
      return {
        title: t(`Proyecto nuevo de ${persona}`, `Novo projeto de ${persona}`, `New project from ${persona}`),
        body:  tituloDe(d, idioma) || row.entity_title?.trim() || '',
        url,
      }
    }

    case 'famoso_disponible':
    case 'watchlist_disponible': {
      const d = datosDe(row)
      const titulo = tituloDe(d, idioma)
      const plataforma = plataformaDe(d, idioma)
      return {
        title: t(`Ya está en ${plataforma}: ${titulo}`, `Já está ${enPlataformaPt(plataforma)}: ${titulo}`, `Now on ${plataforma}: ${titulo}`),
        body:  type === 'watchlist_disponible'
          ? t('Lo tenías en "Ver después"', 'Estava no seu "Ver depois"', 'From your watchlist')
          : conQuien(d, idioma),
        url,
      }
    }

    case 'resena_leida': {
      const n = datosDe(row).lecturas ?? 0
      const titulo = await resolveReviewTitle(admin, row)
      return {
        title: t(
          `Tu reseña${titulo ? ` de ${titulo}` : ''} la leyeron ${n} personas esta semana`,
          `${n} pessoas leram sua resenha${titulo ? ` de ${titulo}` : ''} esta semana`,
          `${n} people read your review${titulo ? ` of ${titulo}` : ''} this week`,
        ),
        body: '',
        url,
      }
    }

    case 'resena_destacada': {
      const titulo = await resolveReviewTitle(admin, row)
      return {
        title: t(
          `Tu reseña${titulo ? ` de ${titulo}` : ''} fue elegida como reseña destacada de Glynbox`,
          `Sua resenha${titulo ? ` de ${titulo}` : ''} foi escolhida como resenha em destaque do Glynbox`,
          `Your review${titulo ? ` of ${titulo}` : ''} was picked as a Glynbox featured review`,
        ),
        body: '',
        url,
      }
    }

    default:
      return null
  }
}
