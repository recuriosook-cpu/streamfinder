/**
 * Compartidos: qué se comparte, por qué red y cómo se marca el link. Sin nada
 * del navegador: lo usan los botones, `/api/track` y el panel.
 *
 * Un link compartido lleva `?s=<red>` y, si quien comparte tiene la sesión
 * iniciada, `&u=<su id>` en 22 caracteres. Quien lo abre no lo ve: la marca se
 * lee al entrar y se saca de la barra de direcciones (`lib/compartir.ts`). La
 * canonical de cada página ya va sin parámetros.
 */

export const TIPOS_COMPARTIDO = [
  'pelicula', 'serie', 'resena', 'lista', 'guia', 'top3', 'calificacion',
  'que_veo_hoy', 'ruleta', 'wrapped', 'estadistica', 'perfil', 'noticia',
] as const
export type TipoCompartido = (typeof TIPOS_COMPARTIDO)[number]

export const NOMBRE_DE_TIPO: Record<TipoCompartido, string> = {
  pelicula: 'Películas',
  serie: 'Series',
  resena: 'Reseñas',
  lista: 'Listas',
  guia: 'Guías',
  top3: 'Mi Top 3',
  calificacion: 'Calificaciones',
  que_veo_hoy: '¿Qué veo hoy?',
  ruleta: 'La Ruleta',
  wrapped: 'Wrapped',
  estadistica: 'Estadísticas del perfil',
  perfil: 'Perfiles',
  noticia: 'Noticias',
}

/**
 * `menu` es el menú del sistema (no se sabe qué app eligió),
 * `descarga` es bajar la imagen y `feed`, publicarla en el feed de Glynbox.
 */
export const REDES = ['wa', 'ig', 'x', 'fb', 'link', 'menu', 'descarga', 'feed'] as const
export type Red = (typeof REDES)[number]

export const NOMBRE_DE_RED: Record<Red, string> = {
  wa: 'WhatsApp',
  ig: 'Instagram',
  x: 'X',
  fb: 'Facebook',
  link: 'Copiar link',
  menu: 'Menú del sistema',
  descarga: 'Descargar imagen',
  feed: 'Feed de Glynbox',
}

export const esTipo = (v: unknown): v is TipoCompartido => (TIPOS_COMPARTIDO as readonly unknown[]).includes(v)
export const esRed = (v: unknown): v is Red => (REDES as readonly unknown[]).includes(v)

/** El uuid en 22 caracteres (base64url), para que el link no quede larguísimo. */
export function idCorto(uuid: string): string | null {
  const hex = uuid.replace(/-/g, '')
  if (!/^[0-9a-f]{32}$/i.test(hex)) return null
  const bytes = hex.match(/../g)!.map(h => parseInt(h, 16))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function idLargo(corto: string | null): string | null {
  if (!corto || !/^[\w-]{22}$/.test(corto)) return null
  try {
    const hex = Array.from(atob(corto.replace(/-/g, '+').replace(/_/g, '/')), c =>
      c.charCodeAt(0).toString(16).padStart(2, '0')).join('')
    return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
  } catch {
    return null
  }
}

/** El link con la marca. `quien`: el id de quien comparte, si tiene sesión. */
export function marcarLink(url: string, red: Red, quien: string | null): string {
  const u = new URL(url)
  u.searchParams.set('s', red)
  const corto = quien ? idCorto(quien) : null
  if (corto) u.searchParams.set('u', corto)
  return u.toString()
}

/** La marca de una querystring, o `null` si no viene de un link compartido. */
export function leerMarca(search: string): { red: Red; de: string | null } | null {
  const q = new URLSearchParams(search)
  const red = q.get('s')
  return esRed(red) ? { red, de: idLargo(q.get('u')) } : null
}
