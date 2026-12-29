import type { Metadata } from 'next'
import { metadataPerfil, PaginaPerfil, type PropsPerfil } from '@/app/usuario/[username]/contenido'

export async function generateMetadata({ params }: PropsPerfil): Promise<Metadata> {
  return metadataPerfil((await params).username, 'en')
}

export default async function UserProfilePageEn({ params }: PropsPerfil) {
  return <PaginaPerfil username={(await params).username} idioma="en" />
}
