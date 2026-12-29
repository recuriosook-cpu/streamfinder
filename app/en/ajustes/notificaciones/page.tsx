import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Notifications — Glynbox',
  description: 'Choose which notifications you want to get from Glynbox.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/en/ajustes/notificaciones' },
}

export { default } from '@/app/ajustes/notificaciones/page'
