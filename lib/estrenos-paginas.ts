/**
 * Las plataformas y los países de `/estrenos/[plataforma]/[pais]`. Sin nada de
 * servidor: lo usan las páginas, el sitemap, `next.config.ts` (el 404 de las
 * combinaciones que no existen) y la foto diaria del catálogo.
 */

export interface PlataformaEstrenos {
  slug: string
  nombre: string
  /** Los ids de TMDB que son esta plataforma, los mismos de `FAMILIAS_DE_PLATAFORMA`. */
  ids: number[]
  color: string
}

export interface PaisEstrenos {
  slug: string
  codigo: string
  nombre: string
  bandera: string
}

export const PLATAFORMAS_ESTRENOS: PlataformaEstrenos[] = [
  { slug: 'netflix', nombre: 'Netflix', ids: [8, 1796, 175], color: '#E50914' },
  { slug: 'prime-video', nombre: 'Prime Video', ids: [119, 9, 2100, 613], color: '#00A8E1' },
  { slug: 'disney-plus', nombre: 'Disney+', ids: [337, 122], color: '#1B4FD6' },
  { slug: 'max', nombre: 'HBO Max', ids: [1899, 384, 1825, 2284], color: '#7B2BFF' },
  { slug: 'apple-tv', nombre: 'Apple TV', ids: [350, 2243], color: '#8E8E93' },
  { slug: 'paramount-plus', nombre: 'Paramount+', ids: [531, 2303, 2304, 2616, 582, 1853, 633], color: '#0064FF' },
]

export const PAISES_ESTRENOS: PaisEstrenos[] = [
  { slug: 'argentina', codigo: 'AR', nombre: 'Argentina', bandera: '🇦🇷' },
  { slug: 'mexico', codigo: 'MX', nombre: 'México', bandera: '🇲🇽' },
  { slug: 'espana', codigo: 'ES', nombre: 'España', bandera: '🇪🇸' },
  { slug: 'colombia', codigo: 'CO', nombre: 'Colombia', bandera: '🇨🇴' },
  { slug: 'chile', codigo: 'CL', nombre: 'Chile', bandera: '🇨🇱' },
  { slug: 'peru', codigo: 'PE', nombre: 'Perú', bandera: '🇵🇪' },
  { slug: 'uruguay', codigo: 'UY', nombre: 'Uruguay', bandera: '🇺🇾' },
  { slug: 'estados-unidos', codigo: 'US', nombre: 'Estados Unidos', bandera: '🇺🇸' },
]

/** Sin catálogo en TMDB (medido el 27/12/2026): cero títulos. No tienen página. */
const SIN_CATALOGO = new Set(['apple-tv/uruguay', 'paramount-plus/espana'])

export interface PaginaEstrenos { plataforma: PlataformaEstrenos; pais: PaisEstrenos; ruta: string }

export const PAGINAS_ESTRENOS: PaginaEstrenos[] = PLATAFORMAS_ESTRENOS.flatMap(plataforma =>
  PAISES_ESTRENOS
    .filter(pais => !SIN_CATALOGO.has(`${plataforma.slug}/${pais.slug}`))
    .map(pais => ({ plataforma, pais, ruta: `/estrenos/${plataforma.slug}/${pais.slug}` })))

export function paginaDe(plataforma: string, pais: string): PaginaEstrenos | undefined {
  return PAGINAS_ESTRENOS.find(p => p.plataforma.slug === plataforma && p.pais.slug === pais)
}
