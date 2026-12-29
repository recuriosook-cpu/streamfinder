import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Change Password — Glynbox',
  description: 'Change the password for your Glynbox account.',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.glynbox.com/en/ajustes/contrasena' },
}

export { default } from '@/app/ajustes/contrasena/page'
