import type { Metadata } from 'next'
import { alternativasDe } from '@/lib/idioma'

/**
 * Los metadatos de `/soporte`. Van acá y no en la página porque la página es
 * un componente de cliente (las preguntas se abren y se cierran), y esos no
 * pueden exportar `metadata`: sin esto la pestaña mostraba el título genérico
 * del sitio.
 */
export const metadata: Metadata = {
  title: 'Centro de ayuda — Glynbox',
  description: 'Respuestas a las preguntas frecuentes sobre Glynbox y cómo contactar al soporte.',
  alternates: {
    canonical: '/soporte',
    languages: alternativasDe('/soporte'),
  },
}

export default function SoporteLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
