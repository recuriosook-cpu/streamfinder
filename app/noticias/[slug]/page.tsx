import { cache } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import Link from '@/components/Enlace'
import ArticuloNoticia from '@/components/noticias/ArticuloNoticia'
import CompartirNoticia from '@/components/noticias/CompartirNoticia'
import MeGustaNoticia from '@/components/noticias/MeGustaNoticia'
import TarjetaNoticia from '@/components/noticias/TarjetaNoticia'
import ComentariosHilo from '@/components/comentarios/ComentariosHilo'
import { ldJson, migasLD, noticiaLD } from '@/lib/datos-estructurados'
import { SHARE_ORIGIN, noticiaImagePath } from '@/lib/share-urls'
import { leerNoticia, otrasNoticias } from '@/lib/noticias-publicas'

/**
 * Una noticia. Dinámica y cacheada en la CDN como el listado. Las que no
 * existen (o todavía no salieron) quedan en 200 + noindex por el `loading.tsx`
 * raíz, igual que las fichas que TMDB no tiene.
 */

type Props = { params: Promise<{ slug: string }> }

/** Una sola lectura para la metadata y la página. */
const leer = cache(leerNoticia)

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const n = await leer((await params).slug)
  if (!n) return { title: 'Noticia no encontrada — Glynbox', robots: { index: false } }
  const url = `https://www.glynbox.com/noticias/${n.slug}`
  const images = [{ url: SHARE_ORIGIN + noticiaImagePath(n.slug, 'link', n.actualizadaEn), width: 1200, height: 630, alt: n.titulo }]
  return {
    title: `${n.titulo} — Glynbox`,
    description: n.bajada,
    authors: [{ name: 'Fer Lage', url: 'https://www.glynbox.com/usuario/Ferlageok' }],
    openGraph: {
      title: n.titulo, description: n.bajada, url, siteName: 'Glynbox', locale: 'es_AR', type: 'article',
      publishedTime: n.publicadaEn, modifiedTime: n.actualizadaEn, authors: ['Fer Lage'], tags: n.etiquetas.map(e => e.nombre), images,
    },
    twitter: { card: 'summary_large_image', title: n.titulo, description: n.bajada, images },
    alternates: { canonical: url },
  }
}

export default async function NoticiaPage({ params }: Props) {
  const n = await leer((await params).slug)
  if (!n) notFound()
  const otras = await otrasNoticias(n.id, 3)

  return (
    <div className="min-h-screen px-4 py-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson([
        noticiaLD(n), migasLD([{ nombre: 'Noticias', ruta: '/noticias' }, { nombre: n.titulo, ruta: `/noticias/${n.slug}` }]),
      ]) }} />
      <div className="mx-auto max-w-3xl">
        <Link href="/noticias" prefetch={false} className="mb-6 inline-flex items-center gap-1.5 text-sm text-[#A0A0B0] hover:text-white">
          <ArrowLeft size={14} /> Todas las noticias
        </Link>
        <ArticuloNoticia n={n} fecha={n.publicadaEn} acciones={(
          <div className="flex items-center gap-2">
            <MeGustaNoticia noticiaId={n.id} />
            <CompartirNoticia slug={n.slug} titulo={n.titulo} pregunta={n.pregunta} version={n.actualizadaEn} />
          </div>
        )} />
        <div className="mt-10">
          <ComentariosHilo tipo="noticia" destino={n.id} avisoId={n.slug} tituloDestino={n.titulo} />
        </div>
      </div>
      {otras.length > 0 && (
        <section aria-labelledby="mas-noticias" className="mx-auto mt-14 max-w-6xl">
          <h2 id="mas-noticias" className="mb-5 text-xl font-bold text-white">Más noticias</h2>
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {otras.map(o => <li key={o.id}><TarjetaNoticia n={o} nivel="h3" /></li>)}
          </ul>
        </section>
      )}
    </div>
  )
}
