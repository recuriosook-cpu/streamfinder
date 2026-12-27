import type { Metadata } from 'next'
import Link from 'next/link'
import BotonAppEstrenos from '@/components/BotonAppEstrenos'
import { indiceEstrenos } from '@/lib/estrenos'
import { PLATAFORMAS_ESTRENOS } from '@/lib/estrenos-paginas'
import { itunesPara } from '@/lib/tiendas'

/**
 * `/estrenos`: el índice de las páginas de estrenos de la semana. ISR de una
 * hora: son 47 páginas fijas, no el catálogo (ver la nota de
 * `app/movie/[id]/ficha.tsx` sobre el costo de ISR con ids infinitos).
 */
export const revalidate = 3600

const URL = 'https://www.glynbox.com/estrenos'
const TITULO = 'Estrenos de la semana en Netflix, Prime Video, Disney+ y más'
const DESCRIPCION = 'Qué películas y series llegaron esta semana a Netflix, Prime Video, Disney+, HBO Max, Apple TV y Paramount+ en cada país. Se actualiza todos los días.'

export async function generateMetadata(): Promise<Metadata> {
  // Mientras ninguna página tenga su primera semana completa, no hay nada que indexar.
  const alguna = (await indiceEstrenos()).some(p => p.indexable)
  return {
    title: { absolute: `${TITULO} | Glynbox` },
    description: DESCRIPCION,
    alternates: { canonical: URL },
    openGraph: { type: 'website', url: URL, siteName: 'Glynbox', title: TITULO, description: DESCRIPCION },
    itunes: itunesPara('/estrenos'),
    ...(alguna ? {} : { robots: { index: false, follow: true } }),
  }
}

export default async function EstrenosPage() {
  const paginas = await indiceEstrenos()
  return (
    <div className="min-h-screen bg-[#0A0A0F] text-white">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-bold sm:text-3xl">Estrenos de la semana por plataforma y país</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-300 sm:text-base">
          Las películas y series que se sumaron en los últimos 7 días al catálogo de cada plataforma. Elegí la tuya y tu
          país: miramos los catálogos completos todos los días.
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {PLATAFORMAS_ESTRENOS.map(pl => (
            <section key={pl.slug} aria-labelledby={pl.slug} className="rounded-2xl border border-[#2A2A3A] bg-[#13131A] p-5">
              <h2 id={pl.slug} className="flex items-center gap-2.5 text-lg font-bold">
                <span aria-hidden="true" className="h-5 w-1.5 rounded-full" style={{ backgroundColor: pl.color }} />
                {pl.nombre}
              </h2>
              <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1">
                {paginas.filter(p => p.pagina.plataforma.slug === pl.slug).map(({ pagina, titulos }) => (
                  <li key={pagina.ruta}>
                    <Link href={pagina.ruta} prefetch={false} className="flex items-center gap-2 py-1.5 text-sm text-zinc-300 hover:text-white">
                      <span aria-hidden="true">{pagina.pais.bandera}</span>
                      <span className="flex-1">{pagina.pais.nombre}</span>
                      {titulos > 0 && <span className="text-xs tabular-nums text-zinc-500">{titulos}<span className="sr-only"> títulos esta semana</span></span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="mt-8">
          <BotonAppEstrenos lugar="abajo" texto="Bajar la app" detalle="Con Glynbox te avisamos cuando algo de tu lista llega a tus plataformas. Gratis." />
        </div>
      </div>
    </div>
  )
}
