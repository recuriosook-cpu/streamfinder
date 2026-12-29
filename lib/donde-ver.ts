import { MIN_NOTAS_INDEXABLE } from '@/lib/ficha-indexable'
import { ALL_PLATFORMS, FAMILIAS_DE_PLATAFORMA, PLATAFORMAS_GRANDES, idCanonico, nombreBase } from '@/lib/providers'
import { COUNTRIES } from '@/lib/countries'
import { enumerarEn } from '@/lib/idioma'

/**
 * "Dónde ver" en texto: el título y la descripción de las fichas y el bloque
 * "Dónde ver en Argentina" con la tabla de Latinoamérica. Sale de lo mismo que
 * los logos de `StreamingSection` (`/watch/providers` de TMDB, que viene de
 * JustWatch), pero escrito, para que Google lo lea y responda "dónde ver X".
 *
 * El país de las fichas es Argentina, el mismo con que el servidor arma los
 * logos (`DEFAULT_COUNTRY`); el país que elige cada uno lo aplica el cliente.
 */

interface Proveedor { provider_id: number; provider_name: string; display_priority?: number; logo_path?: string | null }
export interface RegionTMDB { flatrate?: Proveedor[]; ads?: Proveedor[]; free?: Proveedor[]; rent?: Proveedor[]; buy?: Proveedor[]; link?: string }

export interface DisponibilidadPais {
  /** Suscripción. */
  suscripcion: string[]
  /** Gratis, con o sin publicidad. */
  gratis: string[]
  alquiler: string[]
  compra: string[]
}

const FAMILIA_POR_ID = new Map(FAMILIAS_DE_PLATAFORMA.flatMap(f => f.ids.map(id => [id, f.name] as const)))

/** El nombre para mostrar: "Netflix Standard with Ads" es Netflix, "HBO Max Amazon Channel" es HBO Max. */
function nombre(p: Proveedor): string {
  return FAMILIA_POR_ID.get(p.provider_id) ?? nombreBase(p.provider_name)
}

/**
 * Las grandes primero, como en el resto del sitio (`plataformas-pais.ts`): el
 * orden de TMDB pone a Claro video antes que HBO Max en Argentina, y el título
 * de la ficha nombra las primeras.
 */
const GRANDES = new Set(PLATAFORMAS_GRANDES.flatMap(f => f.ids))
const orden = (p: Proveedor) => (GRANDES.has(p.provider_id) ? 0 : 1000) + (p.display_priority ?? 999)

function nombres(lista: Proveedor[] | undefined, ya: Set<string> = new Set()): string[] {
  const salida: string[] = []
  for (const p of [...(lista ?? [])].sort((a, b) => orden(a) - orden(b))) {
    const n = nombre(p)
    if (ya.has(n)) continue
    ya.add(n)
    salida.push(n)
  }
  return salida
}

/**
 * Plataformas con logo, sin repetir y en el mismo orden y con los mismos
 * nombres que el texto ("Netflix Standard with Ads" es Netflix): cada familia
 * una vez, con el logo de la primera que aparece.
 */
export function plataformasConLogo(lista: Proveedor[]): { nombre: string; logo: string | null }[] {
  const vistos = new Set<string>()
  const salida: { nombre: string; logo: string | null }[] = []
  for (const p of [...lista].sort((a, b) => orden(a) - orden(b))) {
    const n = nombre(p)
    if (vistos.has(n)) continue
    vistos.add(n)
    salida.push({ nombre: n, logo: p.logo_path ?? null })
  }
  return salida
}

export function disponibilidad(region: RegionTMDB | undefined): DisponibilidadPais {
  // Lo que está en suscripción no se repite como gratis; lo que se alquila sí
  // puede estar también para comprar (es lo normal: Apple TV, Google Play).
  const ya = new Set<string>()
  const suscripcion = nombres(region?.flatrate, ya)
  const gratis = nombres([...(region?.ads ?? []), ...(region?.free ?? [])], ya)
  return { suscripcion, gratis, alquiler: nombres(region?.rent), compra: nombres(region?.buy) }
}

/**
 * Las plataformas de suscripción o gratis del país que tienen página en
 * Glynbox (`/platform/[slug]`), con el nombre con que las nombra la ficha.
 */
export function plataformasConPagina(region: RegionTMDB | undefined): { nombre: string; slug: string }[] {
  const salida: { nombre: string; slug: string }[] = []
  for (const p of [...(region?.flatrate ?? []), ...(region?.ads ?? []), ...(region?.free ?? [])].sort((a, b) => orden(a) - orden(b))) {
    const conf = ALL_PLATFORMS.find(x => x.id === idCanonico(p.provider_id))
    if (conf && !salida.some(s => s.slug === conf.slug)) salida.push({ nombre: nombre(p), slug: conf.slug })
  }
  return salida
}

export function hayAlgo(d: DisponibilidadPais): boolean {
  return d.suscripcion.length + d.gratis.length + d.alquiler.length + d.compra.length > 0
}

/** "A", "A y B", "A, B y C". */
export function enumerar(xs: string[]): string {
  if (xs.length <= 1) return xs[0] ?? ''
  return `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`
}

/** Los países de Latinoamérica de `COUNTRIES` (sin el Caribe angloparlante), en ese orden. */
export const LATAM = COUNTRIES.slice(0, COUNTRIES.findIndex(c => c.code === 'AG'))

/**
 * El <title> de la ficha: "Dónde ver Origen (2010): HBO Max, Netflix | Glynbox".
 * Hasta tres plataformas de suscripción o gratis; si no hay, si se alquila.
 */
export function tituloDondeVer(titulo: string, anio: string | undefined, ar: DisponibilidadPais): string {
  const base = `Dónde ver ${titulo}${anio ? ` (${anio})` : ''}`
  const plataformas = [...ar.suscripcion, ...ar.gratis]
  let detalle = ''
  if (plataformas.length > 3) detalle = `${plataformas.slice(0, 3).join(', ')} y más`
  else if (plataformas.length > 0) detalle = plataformas.join(', ')
  else if (ar.alquiler.length || ar.compra.length) detalle = ar.alquiler.length ? 'alquiler y compra' : 'compra digital'
  return `${base}${detalle ? `: ${detalle}` : ''} | Glynbox`
}

/**
 * El título de una ficha indexable, con lo propio de Glynbox adelante: la nota
 * con las calificaciones reales y las reseñas. Las fichas `noindex` siguen con
 * `tituloDondeVer` (no compiten en Google). `null` si no hay nota ni reseñas
 * (una ficha que entra sólo por una recomendación de creador): va la de siempre.
 *
 *   "Interstellar (2014): reseñas y dónde ver — 4,4★ en Glynbox (409 calificaciones)"
 *   "Interstellar (2014): reviews & where to watch — 4.4★ on Glynbox (409 ratings)"
 *   "Interestelar (2014): onde assistir e resenhas — 4,4★ no Glynbox (409 avaliações)"
 */
export function tituloPropio(o: {
  titulo: string
  anio?: string
  nota?: { avg: number; count: number } | null
  /** Reseñas que la ficha muestra en ese idioma. */
  resenas: number
  idioma: 'es' | 'en' | 'pt'
  minNotas: number
}): string | null {
  const en = o.idioma === 'en'
  const cabeza = `${o.titulo}${o.anio ? ` (${o.anio})` : ''}`
  const conNota = o.nota && o.nota.count >= o.minNotas
  if (o.idioma === 'pt') {
    if (conNota) {
      const { avg, count } = o.nota!
      return `${cabeza}: onde assistir e ${o.resenas > 0 ? 'resenhas' : 'nota'} — ${avg.toFixed(1).replace('.', ',')}★ no Glynbox (${count.toLocaleString('pt-BR')} ${count === 1 ? 'avaliação' : 'avaliações'})`
    }
    return o.resenas > 0 ? `${cabeza}: onde assistir e ${o.resenas} resenha${o.resenas === 1 ? '' : 's'} | Glynbox` : null
  }
  if (conNota) {
    const n = o.nota!
    const que = o.resenas > 0
      ? (en ? 'reviews & where to watch' : 'reseñas y dónde ver')
      : (en ? 'where to watch & rating' : 'dónde ver y calificación')
    const cuenta = n.count.toLocaleString(en ? 'en-US' : 'es-AR')
    return en
      ? `${cabeza}: ${que} — ${n.avg.toFixed(1)}★ on Glynbox (${cuenta} rating${n.count === 1 ? '' : 's'})`
      : `${cabeza}: ${que} — ${n.avg.toFixed(1).replace('.', ',')}★ en Glynbox (${cuenta} calificaci${n.count === 1 ? 'ón' : 'ones'})`
  }
  if (o.resenas > 0) {
    return en
      ? `${cabeza}: ${o.resenas} review${o.resenas === 1 ? '' : 's'} & where to watch | Glynbox`
      : `${cabeza}: ${o.resenas} reseña${o.resenas === 1 ? '' : 's'} y dónde ver | Glynbox`
  }
  return null
}

/** Corta en el último espacio antes de `max` y agrega "…". */
export function recortar(texto: string, max: number): string {
  const t = texto.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const corte = t.lastIndexOf(' ', max - 1)
  return `${t.slice(0, corte > max * 0.6 ? corte : max - 1).replace(/[\s,.;:]+$/, '')}…`
}

/** Una línea corta para la meta description: "En Argentina: HBO Max (suscripción); Apple TV (alquiler)." */
export function dondeVerCorto(ar: DisponibilidadPais): string {
  const partes: string[] = []
  if (ar.suscripcion.length) partes.push(`${enumerar(ar.suscripcion.slice(0, 3))} (suscripción)`)
  if (ar.gratis.length) partes.push(`${enumerar(ar.gratis.slice(0, 2))} (gratis)`)
  const tiendas = ar.alquiler.length ? ar.alquiler : ar.compra
  if (tiendas.length && partes.length < 2) partes.push(`${enumerar(tiendas.slice(0, 2))} (${ar.alquiler.length ? 'alquiler' : 'compra'})`)
  return partes.length ? `En Argentina: ${partes.join('; ')}.` : 'Por ahora no está en streaming en Argentina.'
}

/**
 * El <title> de la ficha en inglés, con la misma lógica que `tituloDondeVer`:
 * "Where to watch Inception (2010): HBO Max, Netflix | Glynbox". `us` es la
 * disponibilidad en Estados Unidos.
 */
export function tituloDondeVerEn(titulo: string, anio: string | undefined, us: DisponibilidadPais): string {
  const base = `Where to watch ${titulo}${anio ? ` (${anio})` : ''}`
  const plataformas = [...us.suscripcion, ...us.gratis]
  let detalle = ''
  if (plataformas.length > 3) detalle = `${plataformas.slice(0, 3).join(', ')} and more`
  else if (plataformas.length > 0) detalle = plataformas.join(', ')
  else if (us.alquiler.length || us.compra.length) detalle = us.alquiler.length ? 'rent or buy' : 'buy digitally'
  return `${base}${detalle ? `: ${detalle}` : ''} | Glynbox`
}

/** "A", "A and B", "A, B and C". */
export function enumerate(xs: string[]): string {
  if (xs.length <= 1) return xs[0] ?? ''
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`
}

/** `dondeVerCorto` en inglés, para Estados Unidos. */
export function dondeVerCortoEn(us: DisponibilidadPais): string {
  const partes: string[] = []
  if (us.suscripcion.length) partes.push(`${enumerate(us.suscripcion.slice(0, 3))} (subscription)`)
  if (us.gratis.length) partes.push(`${enumerate(us.gratis.slice(0, 2))} (free)`)
  const tiendas = us.alquiler.length ? us.alquiler : us.compra
  if (tiendas.length && partes.length < 2) partes.push(`${enumerate(tiendas.slice(0, 2))} (${us.alquiler.length ? 'rent' : 'buy'})`)
  return partes.length ? `In the US: ${partes.join('; ')}.` : 'Not streaming in the US right now.'
}

/** `descripcionDondeVer` en inglés: mismo orden y mismo largo máximo. */
export function descripcionDondeVerEn(o: {
  titulo: string
  anio?: string
  autor?: { rol: 'by' | 'created by'; nombre: string } | null
  us: DisponibilidadPais
  nota?: { avg: number; count: number } | null
  /** Reseñas que muestra la ficha en inglés. */
  resenas?: number
  sinopsis?: string | null
}): string {
  const MAX = 160
  const cabeza = `${o.titulo}${o.anio ? ` (${o.anio})` : ''}${o.autor ? `, ${o.autor.rol} ${o.autor.nombre}` : ''}.`
  // Lo propio de Glynbox va antes que las plataformas (ver `descripcionDondeVer`).
  const r = o.resenas ? `${o.resenas} review${o.resenas === 1 ? '' : 's'}` : ''
  const propio = o.nota && o.nota.count >= MIN_NOTAS_INDEXABLE
    ? ` Glynbox rating: ${o.nota.avg.toFixed(1)}/5 (${o.nota.count.toLocaleString('en-US')} ratings${r ? `, ${r}` : ''}).`
    : r ? ` ${r} on Glynbox.` : ''
  let texto = recortar(`${cabeza}${propio} ${dondeVerCortoEn(o.us)}`, MAX)
  const resto = MAX - texto.length - 1
  if (o.sinopsis && resto > 40) texto += ` ${recortar(o.sinopsis, resto)}`
  return texto
}

/**
 * Las frases del bloque "Where to watch X in the United States", como
 * `fraseArgentina`.
 */
export function fraseEstadosUnidos(titulo: string, us: DisponibilidadPais, tipo: 'movie' | 'tv'): string[] {
  const cosa = tipo === 'movie' ? 'the movie' : 'the show'
  const frases: string[] = []
  if (us.suscripcion.length) frases.push(`In the United States, you can stream ${titulo} with a subscription on ${enumerate(us.suscripcion)}.`)
  if (us.gratis.length) frases.push(`${frases.length ? "It's also" : `In the United States, ${titulo} is`} free on ${enumerate(us.gratis)}.`)
  const alquila = us.alquiler.length > 0, compra = us.compra.length > 0
  if (alquila || compra) {
    const mismas = alquila && compra && enumerate(us.alquiler) === enumerate(us.compra)
    const tiendas = mismas
      ? `rent or buy it on ${enumerate(us.alquiler)}`
      : [alquila && `rent it on ${enumerate(us.alquiler)}`, compra && `buy it on ${enumerate(us.compra)}`].filter(Boolean).join(' or ')
    frases.push(frases.length ? `You can also ${tiendas}.` : `In the United States, ${cosa} isn't included with any subscription, but you can ${tiendas}.`)
  }
  if (!frases.length) frases.push(`${titulo} isn't available on any streaming service in the United States right now.`)
  return frases
}

/**
 * El <title> de la ficha en portugués, con la misma lógica que `tituloDondeVer`:
 * "Onde assistir A Origem (2010): HBO Max, Netflix | Glynbox". `br` es la
 * disponibilidad en Brasil.
 */
export function tituloDondeVerPt(titulo: string, anio: string | undefined, br: DisponibilidadPais): string {
  const base = `Onde assistir ${titulo}${anio ? ` (${anio})` : ''}`
  const plataformas = [...br.suscripcion, ...br.gratis]
  let detalle = ''
  if (plataformas.length > 3) detalle = `${plataformas.slice(0, 3).join(', ')} e mais`
  else if (plataformas.length > 0) detalle = plataformas.join(', ')
  else if (br.alquiler.length || br.compra.length) detalle = br.alquiler.length ? 'aluguel e compra' : 'compra digital'
  return `${base}${detalle ? `: ${detalle}` : ''} | Glynbox`
}

/** `dondeVerCorto` en portugués, para Brasil. */
export function dondeVerCortoPt(br: DisponibilidadPais): string {
  const lista = (xs: string[]) => enumerarEn(xs, 'pt')
  const partes: string[] = []
  if (br.suscripcion.length) partes.push(`${lista(br.suscripcion.slice(0, 3))} (assinatura)`)
  if (br.gratis.length) partes.push(`${lista(br.gratis.slice(0, 2))} (grátis)`)
  const tiendas = br.alquiler.length ? br.alquiler : br.compra
  if (tiendas.length && partes.length < 2) partes.push(`${lista(tiendas.slice(0, 2))} (${br.alquiler.length ? 'aluguel' : 'compra'})`)
  return partes.length ? `Onde assistir no Brasil: ${partes.join('; ')}.` : 'Por enquanto não está no streaming no Brasil.'
}

/** `descripcionDondeVer` en portugués: mismo orden y mismo largo máximo. */
export function descripcionDondeVerPt(o: {
  titulo: string
  anio?: string
  autor?: { rol: 'de' | 'criada por'; nombre: string } | null
  br: DisponibilidadPais
  nota?: { avg: number; count: number } | null
  /** Reseñas que cuentan en portugués. */
  resenas?: number
  sinopsis?: string | null
}): string {
  const MAX = 160
  const cabeza = `${o.titulo}${o.anio ? ` (${o.anio})` : ''}${o.autor ? `, ${o.autor.rol} ${o.autor.nombre}` : ''}.`
  const r = o.resenas ? `${o.resenas} resenha${o.resenas === 1 ? '' : 's'}` : ''
  const propio = o.nota && o.nota.count >= MIN_NOTAS_INDEXABLE
    ? ` Nota no Glynbox: ${o.nota.avg.toFixed(1).replace('.', ',')}/5 (${o.nota.count.toLocaleString('pt-BR')} avaliações${r ? `, ${r}` : ''}).`
    : r ? ` ${r} no Glynbox.` : ''
  let texto = recortar(`${cabeza}${propio} ${dondeVerCortoPt(o.br)}`, MAX)
  const resto = MAX - texto.length - 1
  if (o.sinopsis && resto > 40) texto += ` ${recortar(o.sinopsis, resto)}`
  return texto
}

/** Las frases del bloque "Onde assistir X no Brasil", como `fraseArgentina`. */
export function fraseBrasil(titulo: string, br: DisponibilidadPais, tipo: 'movie' | 'tv'): string[] {
  const lista = (xs: string[]) => enumerarEn(xs, 'pt')
  const frases: string[] = []
  if (br.suscripcion.length) frases.push(`No Brasil, dá para assistir a ${titulo} por assinatura em ${lista(br.suscripcion)}.`)
  if (br.gratis.length) frases.push(`${frases.length ? 'Também está' : `No Brasil, ${titulo} está`} grátis em ${lista(br.gratis)}.`)
  const alquila = br.alquiler.length > 0, compra = br.compra.length > 0
  if (alquila || compra) {
    const mismas = alquila && compra && lista(br.alquiler) === lista(br.compra)
    const tiendas = mismas
      ? `alugar ou comprar em ${lista(br.alquiler)}`
      : [alquila && `alugar em ${lista(br.alquiler)}`, compra && `comprar em ${lista(br.compra)}`].filter(Boolean).join(' ou ')
    frases.push(frases.length
      ? `Também dá para ${tiendas}.`
      : `No Brasil, ${tipo === 'movie' ? 'o filme não está incluído' : 'a série não está incluída'} em nenhuma assinatura, mas dá para ${tiendas}.`)
  }
  if (!frases.length) frases.push(`Por enquanto, ${titulo} não está em nenhuma plataforma de streaming no Brasil.`)
  return frases
}

/**
 * La meta description: quién la hizo, dónde verla en Argentina, la nota de
 * Glynbox si hay y el comienzo de la sinopsis, hasta 160 caracteres.
 */
export function descripcionDondeVer(o: {
  titulo: string
  anio?: string
  autor?: { rol: 'de' | 'creada por'; nombre: string } | null
  ar: DisponibilidadPais
  nota?: { avg: number; count: number } | null
  /** Reseñas con texto en Glynbox. */
  resenas?: number
  sinopsis?: string | null
}): string {
  const MAX = 160
  const cabeza = `${o.titulo}${o.anio ? ` (${o.anio})` : ''}${o.autor ? `, ${o.autor.rol} ${o.autor.nombre}` : ''}.`
  // Lo propio de Glynbox (la nota con calificaciones reales y las reseñas) va
  // antes que las plataformas: es lo que distingue la ficha de las de otros
  // sitios. Antes iba después y casi nunca entraba en los 160 caracteres.
  const r = o.resenas ? `${o.resenas} reseña${o.resenas === 1 ? '' : 's'}` : ''
  const propio = o.nota && o.nota.count >= MIN_NOTAS_INDEXABLE
    ? ` Nota en Glynbox: ${o.nota.avg.toFixed(1).replace('.', ',')}/5 (${o.nota.count.toLocaleString('es-AR')} calificaciones${r ? `, ${r}` : ''}).`
    : r ? ` ${r} en Glynbox.` : ''
  let texto = recortar(`${cabeza}${propio} ${dondeVerCorto(o.ar)}`, MAX)
  const resto = MAX - texto.length - 1
  if (o.sinopsis && resto > 40) texto += ` ${recortar(o.sinopsis, resto)}`
  return texto
}

/**
 * Las frases del bloque "Dónde ver en Argentina". `tipo` decide "la película"
 * o "la serie" donde nombrarla por el título queda forzado.
 */
export function fraseArgentina(titulo: string, ar: DisponibilidadPais, tipo: 'movie' | 'tv'): string[] {
  const cosa = tipo === 'movie' ? 'la película' : 'la serie'
  const frases: string[] = []
  if (ar.suscripcion.length) frases.push(`En Argentina, ${titulo} se puede ver con suscripción en ${enumerar(ar.suscripcion)}.`)
  if (ar.gratis.length) frases.push(`${frases.length ? 'También está' : `En Argentina, ${titulo} está`} gratis en ${enumerar(ar.gratis)}.`)
  const alquila = ar.alquiler.length > 0, compra = ar.compra.length > 0
  if (alquila || compra) {
    const mismas = alquila && compra && enumerar(ar.alquiler) === enumerar(ar.compra)
    const tiendas = mismas
      ? `alquilar o comprar en ${enumerar(ar.alquiler)}`
      : [alquila && `alquilar en ${enumerar(ar.alquiler)}`, compra && `comprar en ${enumerar(ar.compra)}`].filter(Boolean).join(' o ')
    frases.push(frases.length ? `Además se puede ${tiendas}.` : `En Argentina, ${cosa} no está incluida en ninguna suscripción, pero se puede ${tiendas}.`)
  }
  if (!frases.length) frases.push(`Por ahora ${titulo} no está en ninguna plataforma de streaming en Argentina.`)
  return frases
}
