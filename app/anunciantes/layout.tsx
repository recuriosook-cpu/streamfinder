import type { Metadata } from 'next'
import { alternativasDe } from '@/lib/idioma'

/**
 * La página es un componente de cliente: la metadata va acá. Sin esto salía con
 * el título del sitio y sin canonical (el layout raíz no pone una a propósito).
 */
export const metadata: Metadata = {
  title: 'Publicitá en Glynbox — Anunciantes',
  description: 'Llegá a quienes eligen qué ver en Latinoamérica: banners, contenido patrocinado y menciones en Glynbox, la comunidad de películas y series.',
  alternates: { canonical: 'https://www.glynbox.com/anunciantes', languages: alternativasDe('/anunciantes') },
}

export default function AnunciantesLayout({ children }: { children: React.ReactNode }) {
  return children
}
