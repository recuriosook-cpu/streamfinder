import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import BotonAppEstrenos from '@/components/BotonAppEstrenos'
import { diaLargo, rangoSemana, semanaDe, type SemanaEstrenos, type TituloEstreno } from '@/lib/estrenos'
import { PAGINAS_ESTRENOS, paginaDe, type PaginaEstrenos } from '@/lib/estrenos-paginas'
import { MIN_NOTAS_INDEXABLE } from '@/lib/ficha-indexable'
import { itunesPara } from '@/lib/tiendas'
import { getPosterUrl } from '@/lib/tmdb'

/**
 * `/estrenos/netflix/argentina`: lo que llegó a una plataforma en un país en
 * los últimos 7 días. Los datos salen de la foto diaria del catálogo (ver
 * `lib/catalogo.ts` y `lib/estrenos.ts`).
 *
 * ISR de una hora: son 46 páginas fijas, y si la base falla queda la última
 * buena. Las combinaciones que no existen dan 404 desde `next.config.ts`.
 *
 * `noindex` hasta tener la primera semana medida entera, y cada vez que la
 * semana tenga menos de 5 títulos (`esIndexableEstrenos`).
 */
export const revalidate = 3600

/** Vacía: se generan en la primera visita. Sin esto la ruta sería dinámica. */
export async function generateStaticParams() {
  return []
}

/** Prime Video suma cientos en una semana: se listan los más nuevos. */
const MAXIMO_EN_LISTA = 100

interface Props { params: Promise<{ plataforma: string; pais: string }> }

const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-AR')} ${n === 1 ? uno : varios}`

function tituloDe(p: PaginaEstrenos, s: SemanaEstrenos): string {
  return `Estrenos de ${p.plataforma.nombre} esta semana en ${p.pais.nombre} (semana del ${rangoSemana(s.desde, s.fin)})`
}

/** "9 películas y 5 series", sin nombrar la que no hay. */
function cuantos(titulos: TituloEstreno[]): string {
  const pelis = titulos.filter(t => t.tipo === 'movie').length
  const series = titulos.length - pelis
  return [pelis > 0 && plural(pelis, 'película', 'películas'), series > 0 && plural(series, 'serie', 'series')].filter(Boolean).join(' y ')
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { plataforma, pais } = await params
  const p = paginaDe(plataforma, pais)
  if (!p) notFound()
  const s = await semanaDe(p.plataforma.slug, p.pais.codigo)
  const titulo = tituloDe(p, s)
  const url = `https://www.glynbox.com${p.ruta}`
  const nombres = s.titulos.slice(0, 3).map(t => t.titulo).join(', ')
  const descripcion = s.titulos.length > 0
    ? `Llegaron ${cuantos(s.titulos)} a ${p.plataforma.nombre} en ${p.pais.nombre}: ${nombres}${s.titulos.length > 3 ? ' y más' : ''}. Se actualiza todos los días.`
    : `Las películas y series que llegan cada semana a ${p.plataforma.nombre} en ${p.pais.nombre}. Se actualiza todos los días.`
  return {
    title: { absolute: titulo },
    description: descripcion,
    alternates: { canonical: url },
    openGraph: {
      type: 'website', url, siteName: 'Glynbox', title: titulo, description: descripcion,
      ...(s.titulos[0] ? { images: [{ url: getPosterUrl(s.titulos[0].poster, 'w500') }] } : {}),
    },
    itunes: itunesPara(p.ruta),
    ...(s.indexable ? {} : { robots: { index: false, follow: true } }),
  }
}

function listaLD(p: PaginaEstrenos, s: SemanaEstrenos, lista: TituloEstreno[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: tituloDe(p, s),
    url: `https://www.glynbox.com${p.ruta}`,
    numberOfItems: lista.length,
    itemListElement: lista.map((t, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: `https://www.glynbox.com/${t.tipo}/${t.id}`,
      name: t.titulo,
    })),
  }
}

function Tarjeta({ t }: { t: TituloEstreno }) {
  const conNota = t.promedio != null && t.notas >= MIN_NOTAS_INDEXABLE
  return (
    <li>
      <Link href={`/${t.tipo}/${t.id}`} prefetch={false} className="group block">
        <div className="aspect-[2/3] overflow-hidden rounded-xl bg-[#1C1C27] ring-1 ring-white/10">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={getPosterUrl(t.poster, 'w342')}
            alt={`Póster de ${t.titulo}`}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform group-hover:scale-105"
          />
        </div>
        <h3 className="mt-2.5 line-clamp-2 text-sm font-semibold leading-snug text-white group-hover:text-[#FFFD02]">{t.titulo}</h3>
        <p className="mt-1 text-xs text-zinc-400">{t.tipo === 'movie' ? 'Película' : 'Serie'} · {t.fecha.slice(0, 4)}</p>
        <p className="mt-0.5 text-xs text-zinc-400">Llegó el <time dateTime={t.dia}>{diaLargo(t.dia)}</time></p>
        {conNota && (
          <p className="mt-1 text-xs font-semibold text-[#FFFD02]">
            ★ {Number(t.promedio).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
            <span className="font-normal text-zinc-500"> en Glynbox</span>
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

export default async function EstrenosPlataformaPage({ params }: Props) {
  const { plataforma, pais } = await params
  const p = paginaDe(plataforma, pais)
  if (!p) notFound()
  const s = await semanaDe(p.plataforma.slug, p.pais.codigo)

  const lista = s.titulos.slice(0, MAXIMO_EN_LISTA)
  const esperada = s.titulos.reduce<TituloEstreno | null>((max, t) => (t.ver_despues > (max?.ver_despues ?? 0) ? t : max), null)
  const rango = rangoSemana(s.desde, s.fin)
  const { nombre } = p.plataforma

  return (
    <div className="min-h-screen bg-[#0A0A0F] text-white">
      {lista.length > 0 && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(listaLD(p, s, lista)).replace(/</g, '\\u003c') }} />
      )}
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <p className="text-sm text-zinc-400">
          <Link href="/estrenos" prefetch={false} className="hover:text-white">Estrenos de la semana</Link>
          <span aria-hidden="true"> / </span>{nombre}<span aria-hidden="true"> / </span>{p.pais.nombre}
        </p>
        <h1 className="mt-3 text-2xl font-bold leading-tight sm:text-3xl">
          Estrenos de {nombre} esta semana en {p.pais.nombre}
          <span className="mt-1 block text-base font-medium text-zinc-400 sm:text-lg">Semana del {rango}</span>
        </h1>

        <p className="mt-4 max-w-3xl text-sm leading-relaxed text-zinc-300 sm:text-base">
          {lista.length > 0 ? (
            <>
              Entre el {rangoSemana(s.desde, s.fin).replace(' al ', ' y el ')} {s.titulos.length === 1 ? 'llegó' : 'llegaron'} a {nombre} en {p.pais.nombre}{' '}
              <strong className="text-white">{cuantos(s.titulos)}</strong>.
              {esperada && (
                <>
                  {' '}{esperada.tipo === 'movie' ? 'La película' : 'La serie'} más esperada en Glynbox es{' '}
                  <Link href={`/${esperada.tipo}/${esperada.id}`} prefetch={false} className="font-semibold text-white underline decoration-[#FFFD02]/60 underline-offset-4">{esperada.titulo}</Link>
                  , que {plural(esperada.ver_despues, 'persona tiene', 'personas tienen')}{' '}en &ldquo;Ver después&rdquo;.
                </>
              )}
              {s.titulos.length > lista.length && <> Acá van los {MAXIMO_EN_LISTA} más nuevos.</>}
            </>
          ) : (
            <>Todavía no vimos títulos nuevos en {nombre} en {p.pais.nombre} esta semana.</>
          )}
          {!s.completa && <> Empezamos a seguir este catálogo hace pocos días: la primera semana todavía no está completa.</>}
        </p>

        <div className="mt-6">
          <BotonAppEstrenos lugar="arriba" texto="Bajar la app" detalle={`Guardá lo que querés ver y te avisamos cuando llegue a ${nombre}. Gratis, en iPhone y Android.`} />
        </div>

        {lista.length > 0 && (
          <section aria-labelledby="lista" className="mt-8">
            <h2 id="lista" className="mb-4 text-lg font-bold">Qué llegó a {nombre}</h2>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {lista.map(t => <Tarjeta key={`${t.tipo}-${t.id}`} t={t} />)}
            </ul>
          </section>
        )}

        <div className="mt-10 space-y-8 border-t border-[#2A2A3A] pt-8">
          <Enlaces
            titulo={`Estrenos de otras plataformas en ${p.pais.nombre}`}
            paginas={PAGINAS_ESTRENOS.filter(x => x.pais.slug === p.pais.slug && x !== p)}
            texto={x => x.plataforma.nombre}
          />
          <Enlaces
            titulo={`Estrenos de ${nombre} en otros países`}
            paginas={PAGINAS_ESTRENOS.filter(x => x.plataforma.slug === p.plataforma.slug && x !== p)}
            texto={x => `${x.pais.bandera} ${x.pais.nombre}`}
          />
        </div>

        <p className="mt-8 text-xs leading-relaxed text-zinc-500">
          Comparamos el catálogo de {nombre} en {p.pais.nombre} todos los días: el día de llegada es el primero en que lo
          vimos y puede tener un día de diferencia. Incluye títulos de otros años que se sumaron esta semana. Datos de
          disponibilidad de JustWatch, a través de TMDB.
        </p>
      </div>
    </div>
  )
}
