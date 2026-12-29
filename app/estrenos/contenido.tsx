import type { Metadata } from 'next'
import Link from '@/components/Enlace'
import BotonAppEstrenos from '@/components/BotonAppEstrenos'
import { countryName } from '@/lib/countries'
import { indiceEstrenos } from '@/lib/estrenos'
import { PLATAFORMAS_ESTRENOS } from '@/lib/estrenos-paginas'
import { alternativasDe, tr, localeOg, type Idioma } from '@/lib/idioma'
import { itunesPara } from '@/lib/tiendas'

/** El índice de estrenos en castellano (`/estrenos`) o en portugués (`/pt/estrenos`). */
export async function metadataEstrenos(idioma: Idioma): Promise<Metadata> {
  // Mientras ninguna página tenga su primera semana completa, no hay nada que indexar.
  const alguna = (await indiceEstrenos()).some(p => p.indexable)
  const url = `https://www.glynbox.com${tr(idioma, '', '/pt', '/en')}/estrenos`
  const titulo = tr(
    idioma,
    'Estrenos de la semana en Netflix, Prime Video, Disney+ y más',
    'Estreias da semana na Netflix, Prime Video, Disney+ e mais',
    'New This Week on Netflix, Prime Video, Disney+ and More',
  )
  const descripcion = tr(
    idioma,
    'Qué películas y series llegaron esta semana a Netflix, Prime Video, Disney+, HBO Max, Apple TV y Paramount+ en cada país. Se actualiza todos los días.',
    'Quais filmes e séries chegaram nesta semana à Netflix, Prime Video, Disney+, HBO Max, Apple TV e Paramount+ em cada país. Atualizado todos os dias.',
    'See which movies and shows arrived this week on Netflix, Prime Video, Disney+, HBO Max, Apple TV, and Paramount+ in each country. Updated daily.',
  )
  return {
    title: { absolute: `${titulo} | Glynbox` },
    description: descripcion,
    alternates: { canonical: url, languages: alternativasDe('/estrenos') },
    openGraph: { type: 'website', url, siteName: 'Glynbox', title: titulo, description: descripcion, ...localeOg(idioma) },
    itunes: itunesPara('/estrenos'),
    ...(alguna ? {} : { robots: { index: false, follow: true } }),
  }
}

export default async function ContenidoEstrenos({ idioma }: { idioma: Idioma }) {
  const t = (es: string, pt: string, en: string) => tr(idioma, es, pt, en)
  const paginas = await indiceEstrenos()
  return (
    <div className="min-h-screen bg-[#0A0A0F] text-white">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-bold sm:text-3xl">{t('Estrenos de la semana por plataforma y país', 'Estreias da semana por plataforma e país', 'New this week by streaming service and country')}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-300 sm:text-base">
          {t(
            'Las películas y series que se sumaron en los últimos 7 días al catálogo de cada plataforma. Elegí la tuya y tu país: miramos los catálogos completos todos los días.',
            'Os filmes e séries que entraram nos últimos 7 dias no catálogo de cada plataforma. Escolha a sua e o seu país: conferimos os catálogos completos todos os dias.',
            "The movies and shows added to each service's catalog in the last 7 days. Pick your service and your country: we check the full catalogs every day.",
          )}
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
                      <span className="flex-1">{countryName(pagina.pais.codigo, idioma)}</span>
                      {titulos > 0 && <span className="text-xs tabular-nums text-zinc-500">{titulos}<span className="sr-only">{t(' títulos esta semana', ' títulos nesta semana', ' titles this week')}</span></span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="mt-8">
          <BotonAppEstrenos lugar="abajo" texto={t('Bajar la app', 'Baixar o app', 'Get the app')} detalle={t('Con Glynbox te avisamos cuando algo de tu lista llega a tus plataformas. Gratis.', 'Com o Glynbox, avisamos você quando algo da sua lista chega às suas plataformas. Grátis.', 'Glynbox lets you know when something on your list arrives on your services. Free.')} />
        </div>
      </div>
    </div>
  )
}
