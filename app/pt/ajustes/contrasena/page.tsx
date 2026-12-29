import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Mudar senha — Glynbox',
  description: 'Mude a senha da sua conta do Glynbox.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/pt/ajustes/contrasena' },
}

export { default } from '@/app/ajustes/contrasena/page'
