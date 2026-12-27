/**
 * Inserta una notificación.
 *
 * Las preferencias del destinatario no se miran acá: las aplica la base
 * (trigger notificaciones_respetan_preferencias, supabase-profiles-columnas-
 * 2026-09.sql), que descarta al insertar una notificación que el destinatario
 * tiene apagada. Antes esto leía las preferencias de otro usuario desde el
 * navegador, y eso es justo lo que la etapa 2 de columnas va a cerrar.
 *
 * NOTE 2: actor_birthday and new_release are system notifications (no user actor).
 * For these types actor_id is omitted.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

export type NotifType =
  | 'follow'
  | 'review_like'
  | 'review_comment'
  | 'comment_reply'
  | 'mention'
  | 'level_up'
  | 'list_like'
  | 'list_comment'
  | 'actor_birthday'
  | 'new_release'
  | 'famoso_proyecto'
  | 'famoso_disponible'
  | 'watchlist_disponible'
  | 'resena_leida'
  | 'resena_destacada'

export interface NotifPayload {
  user_id:       string
  actor_id?:     string       // omitted for system notifications (birthday, new_release)
  type:          NotifType
  review_id?:    string
  review_title?: string
  read?:         boolean
  comment_id?:   string
  actor_username?: string
  actor_avatar?:   string
  entity_id?:    string       // list id / actor id / movie id
  entity_type?:  string       // 'list' | 'person' | 'movie'
  entity_title?: string       // list name / actor name / movie title
}

export async function sendNotification(
  supabase: SupabaseClient,
  payload: NotifPayload
): Promise<void> {
  const { error } = await supabase.from('notifications').insert(payload)
  if (error) console.error(`[notify] ${payload.type}:`, error.message)

  // El push no se manda desde acá. Lo manda `/api/push/on-notification`, que
  // Supabase llama con cada fila nueva de `notifications` y que arma el texto
  // desde la base (el nombre del actor sale de su perfil por `actor_id`).
  //
  // Antes esto además llamaba a `/api/send-push` con el nombre y el título que
  // mandaba el navegador, y esa ruta mandaba el push tal cual: cualquier
  // usuario logueado podía hacerle llegar a cualquier otro "Fulano te empezó a
  // seguir" con el nombre que quisiera. Se borró el 2026-09-24. De paso, cada
  // notificación hecha desde la web sonaba dos veces (esa ruta + el webhook).
}
