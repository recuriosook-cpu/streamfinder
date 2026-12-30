import { fotoRecortada, loadShareAssets, MEDIDAS_FOTO_NOTICIA, NoticiaLink, NoticiaPost, NoticiaStory, renderShareImage, SIZES } from '@/lib/share-image'
import { fechaCorta, fotoUrl } from '@/lib/noticias'
import { leerNoticia, tagImagenNoticia } from '@/lib/noticias-publicas'

/**
 * La imagen de una noticia para compartir, siempre en JPEG.
 *   ?formato=historia     1080 × 1920 (default)
 *   ?formato=publicacion  1080 × 1350
 *   ?formato=link         1200 × 630, la vista previa de los links
 *   ?v=...                versión (fecha de edición); sólo cambia la URL
 *
 * Se cachea un día y el panel la purga al editar o sacar la noticia. Si no se
 * pudo bajar la foto, responde error: sin foto quedaría guardada todo el día.
 */
const DISENOS = { historia: NoticiaStory, publicacion: NoticiaPost, link: NoticiaLink }

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const pedido = new URL(req.url).searchParams.get('formato')
  const formato = pedido === 'publicacion' || pedido === 'link' ? pedido : 'historia'
  const n = await leerNoticia((await params).slug)
  if (!n) return new Response('No encontrada', { status: 404 })

  const { ancho, alto } = MEDIDAS_FOTO_NOTICIA[formato]
  const [foto, { logo, logoOscuro }] = await Promise.all([fotoRecortada(fotoUrl(n.foto), ancho, alto), loadShareAssets()])
  if (!foto) return new Response('No se pudo armar la imagen', { status: 503, headers: { 'Cache-Control': 'no-store' } })

  const Diseno = DISENOS[formato]
  const res = await renderShareImage(
    <Diseno n={{ titulo: n.titulo, foto, fecha: fechaCorta(n.publicadaEn), credito: n.fotoCredito.trim() }} logo={logo} logoOscuro={logoOscuro} />,
    SIZES[formato], { cache: 'publica', jpeg: true })
  res.headers.set('Vercel-Cache-Tag', tagImagenNoticia(n.slug))
  return res
}
