import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Notificações — Glynbox',
  description: 'Escolha quais avisos você quer receber do Glynbox.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/pt/ajustes/notificaciones' },
}

export { default } from '@/app/ajustes/notificaciones/page'
