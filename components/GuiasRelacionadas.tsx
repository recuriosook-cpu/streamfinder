import Link from '@/components/Enlace'
import GuiaTarjeta from '@/components/GuiaTarjeta'
import { guiasDeTitulo } from '@/lib/guias-relacionadas'
import { tr, type Idioma } from '@/lib/idioma'

/**
 * Las guías de Glynbox que incluyen el título y, si ninguna lo incluye, las
 * más recientes. Va en el HTML de la ficha (Server Component): es contenido
 * propio, escrito por Fer, y lleva a páginas del sitio, no de TMDB.
 */
export default function GuiasRelacionadas({ tipo, id, titulo, idioma = 'es' }: { tipo: 'movie' | 'tv'; id: number; titulo: string; idioma?: Idioma }) {
  const { relacionadas, otras } = guiasDeTitulo(tipo, id, idioma)
  const guias = relacionadas.length ? relacionadas : otras
  if (!guias.length) return null

  return (
    <section className="mt-10" aria-labelledby="guias-relacionadas">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 id="guias-relacionadas" className="text-xl font-bold">
            {relacionadas.length ? tr(idioma, `${titulo} en las guías de Glynbox`, `${titulo} nos guias do Glynbox`, `${titulo} in Glynbox guides`) : tr(idioma, 'Guías de Glynbox', 'Guias do Glynbox', 'Glynbox guides')}
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            {relacionadas.length
              ? tr(idioma, 'Dónde aparece, en qué orden verla y qué más ver después.', 'Onde aparece, em que ordem assistir e o que ver depois.', 'Where it appears, what order to watch it in, and what to watch next.')
              : tr(idioma, 'Recorridos escritos por Fer Lage para descubrir cine y series.', 'Roteiros escritos por Fer Lage para descobrir filmes e séries.', 'Guides written by Fer Lage to help you discover movies and shows.')}
          </p>
        </div>
        <Link href="/guias" prefetch={false} className="shrink-0 text-xs font-semibold text-[#FFFD02] hover:text-[#FFF84D]">
          {tr(idioma, 'Ver todas →', 'Ver todos →', 'See all →')}
        </Link>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {guias.map(g => <GuiaTarjeta key={g.slug} guia={g} idioma={idioma} />)}
      </div>
    </section>
  )
}
