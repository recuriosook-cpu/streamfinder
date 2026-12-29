import type { Metadata } from 'next'
import Link from '@/components/Enlace'
import { notFound } from 'next/navigation'
import BotonAppEstrenos from '@/components/BotonAppEstrenos'
import { countryName } from '@/lib/countries'
import { diaLargo, MAXIMO_EN_LISTA, rangoSemana, semanaDe, type SemanaEstrenos, type TituloEstreno } from '@/lib/estrenos'
import { PAGINAS_ESTRENOS, paginaDe, type PaginaEstrenos } from '@/lib/estrenos-paginas'
import { MIN_NOTAS_INDEXABLE } from '@/lib/ficha-indexable'
import { alternativasDe, localeDe, tr, localeOg, type Idioma } from '@/lib/idioma'
import { itunesPara } from '@/lib/tiendas'
import { getPosterUrl } from '@/lib/tmdb'

/** Los estrenos de una plataforma en un país, en castellano, en portugués o en inglés. */

export interface Props { params: Promise<{ plataforma: string; pais: string }> }

const plural = (n: number, uno: string, varios: string, idioma: Idioma) => `${n.toLocaleString(localeDe(idioma))} ${n === 1 ? uno : varios}`

/**
 * El país como va en una frase: "en México", "no México". Los países sueltos
 * van sin artículo en portugués, pero en una frase lo llevan casi todos.
 */
const EN_PAIS_PT: Record<string, string> = {
  AR: 'na Argentina', MX: 'no México', ES: 'na Espanha', CO: 'na Colômbia',
  CL: 'no Chile', PE: 'no Peru', UY: 'no Uruguai', US: 'nos Estados Unidos', BR: 'no Brasil',
}
function enPais(p: PaginaEstrenos, idioma: Idioma): string {
  const nombre = countryName(p.pais.codigo, idioma)
  if (idioma === 'en') return p.pais.codigo === 'US' ? 'in the United States' : `in ${nombre}`
  return idioma === 'pt' ? EN_PAIS_PT[p.pais.codigo] ?? `em ${nombre}` : `en ${nombre}`
}

/** "da Netflix", "do Prime Video": el artículo de cada plataforma en portugués. */
const FEMENINAS = new Set(['netflix', 'max', 'apple-tv'])
const conArticulo = (p: PaginaEstrenos, el: string, la: string) =>
  `${FEMENINAS.has(p.plataforma.slug) ? la : el} ${p.plataforma.nombre}`

function tituloDe(p: PaginaEstrenos, s: SemanaEstrenos, idioma: Idioma): string {
  const rango = rangoSemana(s.desde, s.fin, idioma)
  return tr(
    idioma,
    `Estrenos de ${p.plataforma.nombre} esta semana en ${p.pais.nombre} (semana del ${rango})`,
    `Estreias ${conArticulo(p, 'do', 'da')} nesta semana ${enPais(p, idioma)} (semana de ${rango})`,
    `New on ${p.plataforma.nombre} ${enPais(p, idioma)} This Week (${rango})`,
  )
}

/** "9 películas y 5 series", sin nombrar la que no hay. */
function cuantos(titulos: TituloEstreno[], idioma: Idioma): string {
  const pelis = titulos.filter(t => t.tipo === 'movie').length
  const series = titulos.length - pelis
  const t = (es: string, pt: string, en: string) => tr(idioma, es, pt, en)
  return [
    pelis > 0 && plural(pelis, t('película', 'filme', 'movie'), t('películas', 'filmes', 'movies'), idioma),
    series > 0 && plural(series, t('serie', 'série', 'show'), t('series', 'séries', 'shows'), idioma),
  ].filter(Boolean).join(t(' y ', ' e ', ' and '))
}

export async function metadataEstrenosPlataforma({ params }: Props, idioma: Idioma): Promise<Metadata> {
  const { plataforma, pais } = await params
  const p = paginaDe(plataforma, pais)
  if (!p) notFound()
  const s = await semanaDe(p.plataforma.slug, p.pais.codigo, idioma)
  const titulo = tituloDe(p, s, idioma)
  const url = `https://www.glynbox.com${tr(idioma, '', '/pt', '/en')}${p.ruta}`
  const nombres = s.titulos.slice(0, 3).map(t => t.titulo).join(', ')
  const descripcion = s.titulos.length > 0
    ? tr(
        idioma,
        `Llegaron ${cuantos(s.titulos, idioma)} a ${p.plataforma.nombre} en ${p.pais.nombre}: ${nombres}${s.titulos.length > 3 ? ' y más' : ''}. Se actualiza todos los días.`,
        `${s.titulos.length === 1 ? 'Chegou' : 'Chegaram'} ${cuantos(s.titulos, idioma)} ${conArticulo(p, 'ao', 'à')} ${enPais(p, idioma)}: ${nombres}${s.titulos.length > 3 ? ' e mais' : ''}. Atualizado todos os dias.`,
        `${cuantos(s.titulos, idioma)} ${s.titulos.length === 1 ? 'was' : 'were'} added to ${p.plataforma.nombre} ${enPais(p, idioma)}: ${nombres}${s.titulos.length > 3 ? ' and more' : ''}. Updated daily.`,
      )
    : tr(
        idioma,
        `Las películas y series que llegan cada semana a ${p.plataforma.nombre} en ${p.pais.nombre}. Se actualiza todos los días.`,
        `Os filmes e séries que chegam toda semana ${conArticulo(p, 'ao', 'à')} ${enPais(p, idioma)}. Atualizado todos os dias.`,
        `The movies and shows added to ${p.plataforma.nombre} ${enPais(p, idioma)} every week. Updated daily.`,
      )
  return {
    title: { absolute: titulo },
    description: descripcion,
    alternates: { canonical: url, languages: alternativasDe(p.ruta) },
    openGraph: {
      type: 'website', url, siteName: 'Glynbox', title: titulo, description: descripcion,
      ...localeOg(idioma),
      ...(s.titulos[0] ? { images: [{ url: getPosterUrl(s.titulos[0].poster, 'w500') }] } : {}),
    },
    itunes: itunesPara(p.ruta),
    ...(s.indexable ? {} : { robots: { index: false, follow: true } }),
  }
}

function listaLD(p: PaginaEstrenos, s: SemanaEstrenos, lista: TituloEstreno[], idioma: Idioma) {
  const base = `https://www.glynbox.com${tr(idioma, '', '/pt', '/en')}`
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: tituloDe(p, s, idioma),
    url: `${base}${p.ruta}`,
    numberOfItems: lista.length,
    itemListElement: lista.map((t, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: `${base}/${t.tipo}/${t.id}`,
      name: t.titulo,
    })),
  }
}

function Tarjeta({ t, idioma }: { t: TituloEstreno; idioma: Idioma }) {
  const conNota = t.promedio != null && t.notas >= MIN_NOTAS_INDEXABLE
  return (
    <li>
      <Link href={`/${t.tipo}/${t.id}`} prefetch={false} className="group block">
        <div className="aspect-[2/3] overflow-hidden rounded-xl bg-[#1C1C27] ring-1 ring-white/10">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={getPosterUrl(t.poster, 'w342')}
            alt={`${tr(idioma, 'Póster de', 'Pôster de', 'Poster for')} ${t.titulo}`}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform group-hover:scale-105"
          />
        </div>
        <h3 className="mt-2.5 line-clamp-2 text-sm font-semibold leading-snug text-white group-hover:text-[#FFFD02]">{t.titulo}</h3>
        <p className="mt-1 text-xs text-zinc-400">{t.tipo === 'movie' ? tr(idioma, 'Película', 'Filme', 'Movie') : tr(idioma, 'Serie', 'Série', 'Show')} · {t.fecha.slice(0, 4)}</p>
        <p className="mt-0.5 text-xs text-zinc-400">{tr(idioma, 'Llegó el', 'Chegou:', 'Added')} <time dateTime={t.dia}>{diaLargo(t.dia, idioma)}</time></p>
        {conNota && (
          <p className="mt-1 text-xs font-semibold text-[#FFFD02]">
            ★ {Number(t.promedio).toLocaleString(localeDe(idioma), { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
            <span className="font-normal text-zinc-500">{tr(idioma, ' en Glynbox', ' no Glynbox', ' on Glynbox')}</span>
          </p>
        )}
      </Link>
    </li>
  )
}

function Enlaces({ titulo, paginas, texto }: { titulo: string; paginas: PaginaEstrenos[]; texto: (p: PaginaEstrenos) => string }) {
  return (
    <nav aria-label={titulo}>
      <h2 className="text-base font-bold text-white">{titulo}</h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {paginas.map(p => (
          <li key={p.ruta}>
            <Link href={p.ruta} prefetch={false} className="block rounded-full border border-[#2A2A3A] bg-[#13131A] px-4 py-2 text-sm text-zinc-300 hover:border-[#FFFD02]/50 hover:text-white">
              {texto(p)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

export default async function ContenidoEstrenosPlataforma({ params, idioma }: Props & { idioma: Idioma }) {
  const t = (es: string, pt: string, en: string) => tr(idioma, es, pt, en)
  const { plataforma, pais } = await params
  const p = paginaDe(plataforma, pais)
  if (!p) notFound()
  const s = await semanaDe(p.plataforma.slug, p.pais.codigo, idioma)

  const lista = s.titulos.slice(0, MAXIMO_EN_LISTA)
  const esperada = s.titulos.reduce<TituloEstreno | null>((max, t) => (t.ver_despues > (max?.ver_despues ?? 0) ? t : max), null)
  const rango = rangoSemana(s.desde, s.fin, idioma)
  const { nombre } = p.plataforma

  return (
    <div className="min-h-screen bg-[#0A0A0F] text-white">
      {lista.length > 0 && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(listaLD(p, s, lista, idioma)).replace(/</g, '\\u003c') }} />
      )}
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <p className="text-sm text-zinc-400">
          <Link href="/estrenos" prefetch={false} className="hover:text-white">{t('Estrenos de la semana', 'Estreias da semana', 'New this week')}</Link>
          <span aria-hidden="true"> / </span>{nombre}<span aria-hidden="true"> / </span>{countryName(p.pais.codigo, idioma)}
        </p>
        <h1 className="mt-3 text-2xl font-bold leading-tight sm:text-3xl">
          {t(`Estrenos de ${nombre} esta semana en ${p.pais.nombre}`, `Estreias ${conArticulo(p, 'do', 'da')} nesta semana ${enPais(p, idioma)}`, `New on ${nombre} ${enPais(p, idioma)} this week`)}
          <span className="mt-1 block text-base font-medium text-zinc-400 sm:text-lg">{t('Semana del', 'Semana de', 'Week of')} {rango}</span>
        </h1>

        <p className="mt-4 max-w-3xl text-sm leading-relaxed text-zinc-300 sm:text-base">
          {lista.length > 0 ? (
            <>
              {t(
                `Entre el ${rango.replace(' al ', ' y el ')} ${s.titulos.length === 1 ? 'llegó' : 'llegaron'} a ${nombre} en ${p.pais.nombre}`,
                `De ${rango}, ${s.titulos.length === 1 ? 'chegou' : 'chegaram'} ${conArticulo(p, 'ao', 'à')} ${enPais(p, idioma)}`,
                `This week (${rango}), ${nombre} ${enPais(p, idioma)} added`,
              )}{' '}
              <strong className="text-white">{cuantos(s.titulos, idioma)}</strong>.
              {esperada && (
                <>
                  {' '}{esperada.tipo === 'movie' ? t('La película más esperada', 'O filme mais esperado', 'The most anticipated movie') : t('La serie más esperada', 'A série mais esperada', 'The most anticipated show')} {t('en Glynbox es', 'no Glynbox é', 'on Glynbox is')}{' '}
                  <Link href={`/${esperada.tipo}/${esperada.id}`} prefetch={false} className="font-semibold text-white underline decoration-[#FFFD02]/60 underline-offset-4">{esperada.titulo}</Link>
                  {t(
                    `, que ${plural(esperada.ver_despues, 'persona tiene', 'personas tienen', idioma)} en “Ver después”.`,
                    `, que ${plural(esperada.ver_despues, 'pessoa tem', 'pessoas têm', idioma)} em “Ver depois”.`,
                    `, which ${plural(esperada.ver_despues, 'person has', 'people have', idioma)} on their Watchlist.`,
                  )}
                </>
              )}
              {s.titulos.length > lista.length && <> {t(`Acá van los ${MAXIMO_EN_LISTA} más nuevos.`, `Aqui estão os ${MAXIMO_EN_LISTA} mais novos.`, `Here are the ${MAXIMO_EN_LISTA} newest.`)}</>}
            </>
          ) : (
            t(
              `Todavía no vimos títulos nuevos en ${nombre} en ${p.pais.nombre} esta semana.`,
              `Ainda não vimos títulos novos ${conArticulo(p, 'no', 'na')} ${enPais(p, idioma)} nesta semana.`,
              `We haven't seen any new titles on ${nombre} ${enPais(p, idioma)} yet this week.`,
            )
          )}
          {!s.completa && <> {t('Empezamos a seguir este catálogo hace pocos días: la primera semana todavía no está completa.', 'Começamos a acompanhar este catálogo há poucos dias: a primeira semana ainda não está completa.', "We started tracking this catalog just a few days ago, so the first week isn't complete yet.")}</>}
        </p>

        <div className="mt-6">
          <BotonAppEstrenos lugar="arriba" texto={t('Bajar la app', 'Baixar o app', 'Get the app')} detalle={t(`Guardá lo que querés ver y te avisamos cuando llegue a ${nombre}. Gratis, en iPhone y Android.`, `Salve o que você quer ver e avisamos quando chegar ${conArticulo(p, 'ao', 'à')}. Grátis, no iPhone e no Android.`, `Save what you want to watch and we'll let you know when it arrives on ${nombre}. Free on iPhone and Android.`)} />
        </div>

        {lista.length > 0 && (
          <section aria-labelledby="lista" className="mt-8">
            <h2 id="lista" className="mb-4 text-lg font-bold">{t(`Qué llegó a ${nombre}`, `O que chegou ${conArticulo(p, 'ao', 'à')}`, `What's new on ${nombre}`)}</h2>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {lista.map(t => <Tarjeta key={`${t.tipo}-${t.id}`} t={t} idioma={idioma} />)}
            </ul>
          </section>
        )}

        <div className="mt-10 space-y-8 border-t border-[#2A2A3A] pt-8">
          <Enlaces
            titulo={t(`Estrenos de otras plataformas en ${p.pais.nombre}`, `Estreias de outras plataformas ${enPais(p, idioma)}`, `New on other services ${enPais(p, idioma)}`)}
            paginas={PAGINAS_ESTRENOS.filter(x => x.pais.slug === p.pais.slug && x !== p)}
            texto={x => x.plataforma.nombre}
          />
          <Enlaces
            titulo={t(`Estrenos de ${nombre} en otros países`, `Estreias ${conArticulo(p, 'do', 'da')} em outros países`, `New on ${nombre} in other countries`)}
            paginas={PAGINAS_ESTRENOS.filter(x => x.plataforma.slug === p.plataforma.slug && x !== p)}
            texto={x => `${x.pais.bandera} ${countryName(x.pais.codigo, idioma)}`}
          />
        </div>

        <p className="mt-8 text-xs leading-relaxed text-zinc-500">
          {t(
            `Comparamos el catálogo de ${nombre} en ${p.pais.nombre} todos los días: el día de llegada es el primero en que lo vimos y puede tener un día de diferencia. Incluye títulos de otros años que se sumaron esta semana. Datos de disponibilidad de JustWatch, a través de TMDB.`,
            `Comparamos o catálogo ${conArticulo(p, 'do', 'da')} ${enPais(p, idioma)} todos os dias: o dia de chegada é o primeiro em que vimos o título e pode ter um dia de diferença. Inclui títulos de outros anos que entraram nesta semana. Dados de disponibilidade da JustWatch, via TMDB.`,
            `We compare the ${nombre} catalog ${enPais(p, idioma)} every day: the date added is the first day we saw the title and may be off by a day. Includes titles from other years that were added this week. Availability data from JustWatch, via TMDB.`,
          )}
        </p>
      </div>
    </div>
  )
}
