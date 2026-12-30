// SERVER-ONLY — borrar las copias de la CDN cuando cambia una noticia.

import { revalidateTag } from 'next/cache'
import { TAG_NOTICIAS, tagFichaConNoticias, tagImagenNoticia } from '@/lib/noticias-publicas'
import type { Etiqueta } from '@/lib/noticias'

/**
 * El listado, las noticias, su sitemap y la lista de fichas con noticias; las
 * imágenes de compartir de las que cambiaron, y las fichas donde aparecen. Al
 * editar hay que pasar la de antes y la de ahora: si se le sacó una etiqueta,
 * esa ficha también cambia.
 */
export function purgarNoticias(noticias: { slug: string; etiquetas: Pick<Etiqueta, 'tipo' | 'tmdbId'>[] }[]): void {
  const tags = new Set([TAG_NOTICIAS])
  for (const n of noticias) {
    tags.add(tagImagenNoticia(n.slug))
    for (const e of n.etiquetas) tags.add(tagFichaConNoticias(e.tipo, e.tmdbId))
  }
  for (const tag of tags) revalidateTag(tag, { expire: 0 })
}
