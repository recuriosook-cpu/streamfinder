import { fichaParaApp, noDisponible, responder, WEB } from '@/lib/noticias-api'
import { parrafos } from '@/lib/noticias'
import { leerNoticia } from '@/lib/noticias-publicas'
import { noticiaImagePath } from '@/lib/share-urls'

/** GET /api/noticias/{slug} — una noticia entera para la app. 404 si no existe o no salió. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const n = await leerNoticia((await params).slug)
    if (!n) return responder({ error: 'No encontrada' }, 404)
    const imagen = (formato: 'historia' | 'publicacion') => `${WEB}${noticiaImagePath(n.slug, formato, n.actualizadaEn)}`
    return responder({
      noticia: {
        ...fichaParaApp(n), bajada: n.bajada, parrafos: parrafos(n.cuerpo), pregunta: n.pregunta, fotoCredito: n.fotoCredito,
        fuente: n.fuenteNombre || n.fuenteUrl ? { nombre: n.fuenteNombre, url: n.fuenteUrl } : null,
        etiquetas: n.etiquetas.map(e => ({ ...e, imagen: e.imagen && `https://image.tmdb.org/t/p/w185${e.imagen}` })),
        compartir: { historia: imagen('historia'), publicacion: imagen('publicacion') },
      },
    })
  } catch (e) {
    return noDisponible('noticia', e)
  }
}
