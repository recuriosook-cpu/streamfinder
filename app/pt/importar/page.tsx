import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Importar do Letterboxd, Sofa Time ou IMDb — Glynbox',
  description: 'Traga seus vistos, notas e lista para ver do Letterboxd, Sofa Time ou IMDb para o Glynbox.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/pt/importar' },
}

export { default } from '@/app/importar/page'
