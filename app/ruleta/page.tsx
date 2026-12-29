import ContenidoRuleta, { metadataRuleta } from './contenido'

/**
 * `/ruleta` — "La Ruleta de Glynbox": una ruleta de 250 gajos que elige una
 * película al azar de la lista oficial "250 Mejores películas de todos los
 * tiempos" (se regenera con `scripts/regenerar-250-peliculas.mjs`).
 *
 * Las películas se piden acá, en el servidor, para que la ruleta aparezca
 * completa en el primer HTML y funcione sin cuenta. La respuesta de Supabase
 * queda una hora en el Data Cache, y la página se cachea en la CDN con
 * `Vercel-CDN-Cache-Control` (next.config.ts), nunca con ISR: `connection()`
 * la saca del prerenderizado.
 *
 * Se dibuja sin navbar ni pie (`components/ConditionalShell.tsx`): es una
 * pantalla vertical pensada para el celular y para grabar videos.
 */

export const metadata = metadataRuleta('es')

export default function RuletaPage() {
  return <ContenidoRuleta idioma="es" />
}
