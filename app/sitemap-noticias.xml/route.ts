import { noticiasXml } from '@/lib/sitemap'

/** Las noticias; las de las últimas 48 horas, con los datos que pide Google Noticias. Ver `lib/sitemap.ts`. */
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    // La CDN lo guarda 10 minutos y se purga al publicar (`next.config.ts`).
    return new Response(await noticiasXml(), {
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
    })
  } catch (e) {
    console.error('[sitemap-noticias]', e)
    return new Response('No se pudo armar el sitemap', { status: 503, headers: { 'Retry-After': '600', 'Vercel-CDN-Cache-Control': 'no-store' } })
  }
}
