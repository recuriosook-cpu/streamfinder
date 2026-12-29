import { loadShareAssets, renderShareImage, MediaStory, LinkPreview, SIZES, pideJpeg } from '@/lib/share-image'
import { idiomaDeImagen, loadShareMedia } from '@/lib/share-data'

/**
 * Imagen de una ficha (película o serie) para compartir.
 *   ?formato=historia  1080 × 1920 PNG (default); con `&jpg=1`, JPEG
 *   ?formato=link      1200 × 630 JPEG, la vista previa de los links
 *   ?lang=pt           en portugués
 */
export async function GET(req: Request, { params }: { params: Promise<{ type: string; id: string }> }) {
  const { type, id } = await params
  if ((type !== 'movie' && type !== 'tv') || !/^\d+$/.test(id)) {
    return new Response('No encontrada', { status: 404 })
  }
  const formato = new URL(req.url).searchParams.get('formato') ?? 'historia'

  const idioma = idiomaDeImagen(req)
  const [media, { logo }] = await Promise.all([loadShareMedia(type, Number(id), idioma), loadShareAssets()])
  if (!media) return new Response('No encontrada', { status: 404 })

  return formato === 'link'
    ? renderShareImage(<LinkPreview media={media} logo={logo} idioma={idioma} />, SIZES.link, { cache: 'publica', jpeg: true })
    : renderShareImage(<MediaStory media={media} logo={logo} idioma={idioma} />, SIZES.historia, { cache: 'publica', jpeg: pideJpeg(req) })
}
