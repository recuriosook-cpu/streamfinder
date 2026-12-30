import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from '@/components/Enlace'
import TarjetaNoticia from '@/components/noticias/TarjetaNoticia'
import { listarNoticias } from '@/lib/noticias-publicas'

/**
 * El listado de noticias. Sólo en castellano. Dinámica y cacheada 10 minutos
 * en la CDN (`next.config.ts`), sin ISR; se purga al publicar o editar.
 */

type Props = { searchParams: Promise<{ pagina?: string | string[] }> }

const TITULO = 'Noticias de cine y series — Glynbox'
const DESCRIPCION = 'Las últimas noticias de películas, series, actores y directores, contadas por Fer Lage. Leé, opiná y sumate al debate en Glynbox.'

async function paginaDe(props: Props): Promise<number | null> {
  const { pagina } = await props.searchParams
  if (pagina === undefined) return 1
  return typeof pagina === 'string' && /^[1-9]\d{0,3}$/.test(pagina) ? Number(pagina) : null
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const pagina = await paginaDe(props)
  if (!pagina) return { robots: { index: false } }
  const { noticias } = await listarNoticias(pagina)
  const url = `https://www.glynbox.com/noticias${pagina > 1 ? `?pagina=${pagina}` : ''}`
  const title = pagina > 1 ? `Noticias de cine y series, página ${pagina} — Glynbox` : TITULO
  return {
    title,
    description: DESCRIPCION,
    openGraph: {
      title, description: DESCRIPCION, url, siteName: 'Glynbox', locale: 'es_AR', type: 'website',
      images: [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Glynbox' }],
    },
    twitter: { card: 'summary_large_image', title, description: DESCRIPCION },
    alternates: { canonical: url },
    // Vacía no se ofrece a Google.
    ...(noticias.length === 0 && { robots: { index: false, follow: true } }),
  }
}

export default async function NoticiasPage(props: Props) {
  const pagina = await paginaDe(props)
  if (!pagina) notFound()
  const { noticias, haySiguiente } = await listarNoticias(pagina)
  if (pagina > 1 && noticias.length === 0) notFound()

  const boton = 'rounded-xl border border-[#2A2A3A] px-4 py-2.5 text-sm font-semibold text-white hover:border-[#FFFD02]/60'
  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 py-12">
      <header className="mb-10">
        <h1 className="mb-3 text-3xl font-black text-white sm:text-4xl">Noticias de cine y series</h1>
        <p className="max-w-2xl text-lg leading-relaxed text-[#A0A0B0]">Lo último de las películas, las series y su gente, para leer y debatir.</p>
      </header>
      {noticias.length === 0 ? (
        <p className="py-16 text-center text-[#A0A0B0]">Las primeras noticias salen muy pronto.</p>
      ) : (
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {noticias.map((n, i) => {
            const destacada = pagina === 1 && i === 0
            return <li key={n.id} className={destacada ? 'sm:col-span-2 lg:col-span-3' : ''}><TarjetaNoticia n={n} destacada={destacada} /></li>
          })}
        </ul>
      )}
      {(pagina > 1 || haySiguiente) && (
        <nav aria-label="Páginas" className="mt-10 flex justify-center gap-3">
          {pagina > 1 && <Link href={pagina === 2 ? '/noticias' : `/noticias?pagina=${pagina - 1}`} prefetch={false} className={boton}>← Más nuevas</Link>}
          {haySiguiente && <Link href={`/noticias?pagina=${pagina + 1}`} prefetch={false} className={boton}>Más viejas →</Link>}
        </nav>
      )}
    </div>
  )
}
