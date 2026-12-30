// SERVER-ONLY — lo que comparten las rutas de noticias para la app.

import { NextResponse } from 'next/server'
import { FIRMA, fotoUrl } from '@/lib/noticias'
import { TAG_NOTICIAS, type NoticiaFicha } from '@/lib/noticias-publicas'

/**
 * Las noticias para la app (`/api/noticias…`). Públicas, iguales para todos y
 * sólo en castellano. Los comentarios y los me gusta no van acá: la app los lee
 * de la base, como los de las reseñas.
 */

export const WEB = 'https://www.glynbox.com'

/** 10 minutos en la CDN, con la etiqueta que se purga al publicar, editar o borrar. */
export function responder(datos: unknown, status = 200) {
  return NextResponse.json(datos, {
    status,
    headers: { 'Cache-Control': 'public, max-age=0, must-revalidate', 'Vercel-CDN-Cache-Control': 'max-age=600', 'Vercel-Cache-Tag': TAG_NOTICIAS },
  })
}

/** Que un corte no quede guardado en la CDN. */
export function noDisponible(donde: string, e: unknown) {
  console.error(`[api/noticias] ${donde}:`, (e as Error).message)
  return NextResponse.json({ error: 'No disponible' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
}

export const fichaParaApp = (n: NoticiaFicha) => ({
  id: n.id, slug: n.slug, titulo: n.titulo, firma: FIRMA, publicadaEn: n.publicadaEn, url: `${WEB}/noticias/${n.slug}`,
  foto: { url: fotoUrl(n.foto), chica: fotoUrl(n.foto, 'w780'), ancho: n.foto.ancho, alto: n.foto.alto },
})
