import Link from '@/components/Enlace'
import { disponibilidad, fraseArgentina, fraseBrasil, fraseEstadosUnidos, hayAlgo, plataformasConPagina, type RegionTMDB } from '@/lib/donde-ver'
import { estadoEstreno, fraseEstrenoArgentina, fraseEstrenoBrasil, fraseEstrenoEstadosUnidos, hoyDeFicha, hoyEstadosUnidos, type EstrenoRef } from '@/lib/estreno-pais'
import { paisDeFicha, tr, type Idioma } from '@/lib/idioma'

/**
 * "Dónde ver [título] en Argentina", en texto. Componente de servidor: va
 * escrito en el HTML para que Google pueda responder "dónde ver X" con la
 * ficha. Los logos y el selector de país siguen en `StreamingSection`, arriba
 * de esto.
 *
 * Argentina es fija (es el país con que el servidor arma la ficha); quien está
 * en otro país lo encuentra en `DondeVerOtrosPaises`, debajo.
 */
export default function DondeVer({ titulo, tipo, results, estreno, idioma = 'es' }: {
  titulo: string
  tipo: 'movie' | 'tv'
  results: Record<string, RegionTMDB>
  /**
   * Sin plataformas en Argentina: "todavía no se estrenó" o "solo en cines",
   * con las mismas reglas que `StreamingSection` (`lib/estreno-pais.ts`).
   */
  estreno?: EstrenoRef
  /**
   * En inglés el bloque es "Where to watch X in the United States": Estados
   * Unidos y su fecha en lugar de Argentina. En portugués, Brasil.
   */
  idioma?: Idioma
}) {
  if (idioma === 'en') return <DondeVerEstadosUnidos titulo={titulo} tipo={tipo} results={results} estreno={estreno} />
  const pt = idioma === 'pt'
  const pais = paisDeFicha(idioma)
  const disponible = disponibilidad(results[pais])
  // Fecha de Argentina (o de Brasil): es la que corresponde a este bloque, y es
  // un componente de servidor (sin hidratación). La ficha se cachea un día en la CDN.
  const hoy = hoyDeFicha(idioma)
  const frase = (!hayAlgo(disponible) && estreno && (pt ? fraseEstrenoBrasil : fraseEstrenoArgentina)(estadoEstreno(estreno, pais, hoy), titulo, hoy))
    || (pt ? fraseBrasil : fraseArgentina)(titulo, disponible, tipo).join(' ')
  // Links a la página de cada plataforma: de la ficha a lo demás que hay ahí.
  const conPagina = plataformasConPagina(results[pais])

  return (
    <section className="mt-6 bg-[#13131A] border border-[#2A2A3A] rounded-xl p-5" aria-labelledby="donde-ver-titulo">
      <h2 id="donde-ver-titulo" className="text-lg font-bold mb-2">{pt ? <>Onde assistir {titulo} no Brasil</> : <>Dónde ver {titulo} en Argentina</>}</h2>
      <p className="text-sm text-zinc-300 leading-relaxed">{frase}</p>
      {conPagina.length > 0 && (
        <p className="text-sm text-[#A0A0B0] mt-2">
          {pt ? 'Veja mais em' : 'Más para ver en'}{' '}
          {conPagina.map((p, i) => (
            <span key={p.slug}>
              {i > 0 && (i === conPagina.length - 1 ? tr(idioma, ' y ', ' e ', ' and ') : ', ')}
              <Link prefetch={false} href={`/platform/${p.slug}`} className="text-white underline decoration-[#2A2A3A] underline-offset-2 hover:text-[#FFFD02]">{p.nombre}</Link>
            </span>
          ))}
          .
        </p>
      )}

      <p className="text-[11px] text-zinc-600 mt-4">{pt ? 'Disponibilidade segundo o JustWatch. Pode mudar de um dia para o outro.' : 'Disponibilidad según JustWatch. Puede cambiar de un día para otro.'}</p>
    </section>
  )
}

/** La versión en inglés de `DondeVer`, para Estados Unidos (fichas de `/en/`). */
function DondeVerEstadosUnidos({ titulo, tipo, results, estreno }: {
  titulo: string
  tipo: 'movie' | 'tv'
  results: Record<string, RegionTMDB>
  estreno?: EstrenoRef
}) {
  const us = disponibilidad(results.US)
  // Fecha de Estados Unidos: la de este bloque.
  const hoy = hoyEstadosUnidos()
  const frase = (!hayAlgo(us) && estreno && fraseEstrenoEstadosUnidos(estadoEstreno(estreno, 'US', hoy), titulo, hoy))
    || fraseEstadosUnidos(titulo, us, tipo).join(' ')

  return (
    <section className="mt-6 bg-[#13131A] border border-[#2A2A3A] rounded-xl p-5" aria-labelledby="donde-ver-titulo">
      <h2 id="donde-ver-titulo" className="text-lg font-bold mb-2">Where to watch {titulo} in the United States</h2>
      <p className="text-sm text-zinc-300 leading-relaxed">{frase}</p>
      <p className="text-[11px] text-zinc-600 mt-4">Availability from JustWatch. It may change from one day to the next.</p>
    </section>
  )
}
