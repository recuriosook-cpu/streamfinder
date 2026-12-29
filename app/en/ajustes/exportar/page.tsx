import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Export My Data — Glynbox',
  description: 'Download your Glynbox data as JSON, or as CSV for Letterboxd.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/en/ajustes/exportar' },
}

export { default } from '@/app/ajustes/exportar/page'
