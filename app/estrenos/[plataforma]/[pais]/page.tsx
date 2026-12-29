import ContenidoEstrenosPlataforma, { metadataEstrenosPlataforma, type Props } from './contenido'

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

export const generateMetadata = (props: Props) => metadataEstrenosPlataforma(props, 'es')

export default function EstrenosPlataformaPage(props: Props) {
  return <ContenidoEstrenosPlataforma {...props} idioma="es" />
}
