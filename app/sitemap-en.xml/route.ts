import { fichasIndexables, respuestaXml, urlset } from '@/lib/sitemap'

/** Las fichas en inglés con contenido propio de Glynbox. Ver `lib/sitemap.ts`. */
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    return respuestaXml(urlset(await fichasIndexables('en')))
  } catch (e) {
    // Sin cache: mejor un 503 que Google reintenta que un sitemap vacío por 24 h.
    console.error('[sitemap-en]', e)
    return new Response('No se pudo armar el sitemap', { status: 503, headers: { 'Retry-After': '3600' } })
  }
}
