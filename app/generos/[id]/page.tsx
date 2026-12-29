import ContenidoGenero, { metadataGenero, type Props } from './contenido'

/**
 * Una hora de cache, regenerando de fondo (ISR).
 *
 * El TTL no agrega desactualización sobre lo que la página ya mostraba: todas
 * las llamadas a TMDB pasan por `lib/tmdb.ts`, que fetchea con
 * `{ next: { revalidate: 3600 } }`. Lo único que cambia es que la página
 * deja de re-renderizarse entera en cada visita.
 *
 * Pasado el TTL, Next sirve la versión vieja al instante y regenera de fondo,
 * así que nadie espera por la regeneración.
 */
export const revalidate = 3600

/**
 * Devuelve `[]` a propósito, y sin esto no hay cache.
 *
 * Una ruta con parámetro que no declara `generateStaticParams` no entra al
 * pipeline estático de Next: se sirve dinámica siempre, con
 * `Cache-Control: no-store`, aunque tenga `revalidate`. Así estuvieron estas
 * páginas desde que existen — medido en producción, `x-vercel-cache: MISS` en
 * el 100% de las visitas.
 *
 * La lista va vacía porque el catálogo es prácticamente infinito y no tiene
 * sentido prerenderizarlo en el build. Con `dynamicParams` en `true` (el
 * default), cada id que no esté en la lista se genera en su primera visita y
 * queda cacheado. O sea: build corto, y cache igual.
 */
export async function generateStaticParams() {
  return []
}

export const generateMetadata = (props: Props) => metadataGenero(props, 'es')

export default function GeneroPage(props: Props) {
  return <ContenidoGenero {...props} idioma="es" />
}
