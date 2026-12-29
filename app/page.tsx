import ContenidoInicio, { metadataInicio, type Props } from './inicio'

/**
 * `/`: la portada pública para quien no tiene sesión, el inicio de siempre
 * para quien sí.
 *
 * Se decide en el servidor y sólo con la cookie de sesión de Supabase
 * (`sb-<proyecto>-auth-token`, a veces partida en `.0`, `.1`…): no se llama a
 * Supabase, así que no agrega espera. Si la cookie está pero venció, va a
 * `HomeClient`, que valida con `getUser()` y se muestra como antes para
 * alguien sin sesión. Sin cookie, el HTML ya sale con la portada escrita, que
 * es lo que leen los verificadores de Google y Googlebot (ver
 * `components/PortadaPublica.tsx`).
 *
 * `?explorar=1` abre el inicio de siempre sin sesión (tendencias, reseñas,
 * listas), desde el link "Explorar sin cuenta" de la portada.
 *
 * Leer cookies hace dinámica la ruta; los posters del mosaico salen del Data
 * Cache de 6 horas de `obtenerPostersPopulares`, y las reseñas y
 * recomendaciones del de `lib/portada-contenido.ts`.
 */

export const metadata = metadataInicio('es')

export default function Home(props: Props) {
  return <ContenidoInicio {...props} idioma="es" />
}
