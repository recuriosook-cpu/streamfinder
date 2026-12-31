/**
 * Las noticias: tipos y reglas que comparten el panel y su API. Funciones
 * puras, sin red ni base. Las tablas y lo que se puede ver están en
 * `supabase-noticias-2026-12-30.sql`.
 */

export const FIRMA = 'Por Fer Lage'

/**
 * El aviso al celular. Apagado hasta que la app sepa abrir `/noticias` (etapa
 * 5): hoy tocarlo no llevaría a ningún lado. Se prende con esta variable en
 * Vercel y un deploy. Mientras tanto el panel no deja marcarlo y no sale nada.
 */
export const AVISOS_ENCENDIDOS = process.env.NEXT_PUBLIC_AVISOS_NOTICIAS === 'true'
export const BUCKET_NOTICIAS = 'noticias'

export const PALABRAS_MIN = 150
export const PALABRAS_MAX = 300
/** Lo que recomienda Google para que una noticia salga con la foto grande. */
export const ANCHO_RECOMENDADO = 1200

/** Los mismos topes que los CHECK de la base. */
export const LARGO = { titulo: 160, cuerpo: 10_000, pregunta: 300, credito: 160, fuenteNombre: 120, fuenteUrl: 1000 } as const

export type TipoEtiqueta = 'movie' | 'tv' | 'person'
export const NOMBRE_ETIQUETA: Record<TipoEtiqueta, string> = { movie: 'Película', tv: 'Serie', person: 'Persona' }

export interface Etiqueta { tipo: TipoEtiqueta; tmdbId: number; nombre: string; imagen: string | null; anio: number | null }

export const rutaEtiqueta = (e: Pick<Etiqueta, 'tipo' | 'tmdbId'>) => `/${e.tipo === 'person' ? 'actor' : e.tipo}/${e.tmdbId}`

export type OrigenFoto = 'tmdb' | 'prensa' | 'propia'
/** `ruta`: en TMDB, la de image.tmdb.org (`/abc.jpg`); si no, la del bucket. */
export interface Foto { origen: OrigenFoto; ruta: string; ancho: number; alto: number }

/** Lo que se escribe en el panel. */
export interface NoticiaDatos {
  titulo: string
  cuerpo: string
  pregunta: string
  foto: Foto | null
  fotoCredito: string
  fuenteNombre: string
  fuenteUrl: string
  etiquetas: Etiqueta[]
  /** Mandar una push cuando salga. */
  avisar: boolean
}

/** Qué pasó con el aviso. `dia_ocupado`: ese día ya había salido otro. `vieja`: habían pasado más de 3 horas. */
export type ResultadoAviso = 'enviado' | 'apagado' | 'dia_ocupado' | 'vieja'
export interface AvisoNoticia { resultado: ResultadoAviso; destinatarios: number; enviados: number | null; abiertas: number }

export type EstadoNoticia = 'borrador' | 'programada' | 'publicada'

export interface NoticiaAdmin extends NoticiaDatos {
  id: string
  slug: string
  estado: EstadoNoticia
  publicadaEn: string | null
  actualizadaEn: string
  /** `null`: todavía no se procesó, o no estaba marcada. */
  aviso: AvisoNoticia | null
  /** Ya salió y se procesó: marcar o desmarcar el aviso no cambia nada. */
  avisoCerrado: boolean
}

/** Personas que entraron a leerla, una vez cada 24 horas. Ver `supabase-noticias-lecturas-2026-12-30.sql`. */
export interface LecturasNoticia { web: number; app: number }

/** En la lista, sin el texto. */
export type NoticiaResumen = Pick<NoticiaAdmin, 'id' | 'slug' | 'titulo' | 'foto' | 'etiquetas' | 'estado' | 'publicadaEn' | 'actualizadaEn'>
  & { lecturas: LecturasNoticia }

export const NOTICIA_VACIA: NoticiaDatos = {
  titulo: '', cuerpo: '', pregunta: '', foto: null, fotoCredito: '', fuenteNombre: '', fuenteUrl: '', etiquetas: [], avisar: false,
}

export function contarPalabras(texto: string): number {
  return texto.trim().split(/\s+/).filter(Boolean).length
}

/** Los párrafos se separan con una línea en blanco; un salto suelto queda como salto. */
export function parrafos(cuerpo: string): string[] {
  return cuerpo.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
}

/** "¿Vuelve Dark? Sí" → "vuelve-dark-si". Hasta 80 caracteres, sin cortar palabras. */
export function slugDe(titulo: string): string {
  const s = titulo.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  if (s.length <= 80) return s || 'noticia'
  const corto = s.slice(0, 81)
  const fin = corto.lastIndexOf('-')
  return fin > 0 ? corto.slice(0, fin) : corto.slice(0, 80)
}

export function fotoUrl(foto: Pick<Foto, 'origen' | 'ruta'>, tamanioTmdb = 'w1280'): string {
  return foto.origen === 'tmdb'
    ? `https://image.tmdb.org/t/p/${tamanioTmdb}${foto.ruta}`
    : `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BUCKET_NOTICIAS}/${foto.ruta}`
}

export function esUrlWeb(texto: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(texto).protocol)
  } catch {
    return false
  }
}

/** Lo que falta para publicar o programar. Lo mismo exige la base (`noticias_publicable`). */
export function faltaParaPublicar(n: NoticiaDatos): string[] {
  const falta: string[] = []
  if (!n.titulo.trim()) falta.push('el título')
  if (!n.cuerpo.trim()) falta.push('el texto')
  if (!n.foto) falta.push('la foto')
  else if (n.foto.origen === 'prensa' && !n.fotoCredito.trim()) falta.push('el crédito de la foto de prensa')
  if (!n.pregunta.trim()) falta.push('la pregunta para el debate')
  return falta
}

// ── Fechas: siempre en hora argentina (UTC−3 todo el año) ───────────────────

const ARGENTINA_MS = 3 * 60 * 60 * 1000

/** Para `<input type="datetime-local">`: "2026-12-30T18:00". */
export function aHoraArgentina(iso: string | number): string {
  return new Date(new Date(iso).getTime() - ARGENTINA_MS).toISOString().slice(0, 16)
}

/** Lo contrario: de lo que da el input a ISO en UTC. `null` si no es una fecha. */
export function deHoraArgentina(local: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null
  const t = Date.parse(`${local}:00-03:00`)
  return Number.isNaN(t) ? null : new Date(t).toISOString()
}

/** El día en Argentina: "2026-12-30". */
export const diaArgentina = (iso: string | number) => aHoraArgentina(iso).slice(0, 10)

export function fechaCorta(iso: string): string {
  return new Date(iso).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: 'numeric', month: 'long', year: 'numeric' })
}

export function fechaLarga(iso: string): string {
  return new Date(iso).toLocaleString('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  })
}
