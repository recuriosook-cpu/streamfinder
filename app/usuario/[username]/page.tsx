import type { Metadata } from 'next'
import { metadataPerfil, PaginaPerfil, type PropsPerfil } from './contenido'

export async function generateMetadata({ params }: PropsPerfil): Promise<Metadata> {
  return metadataPerfil((await params).username, 'es')
}

export default async function UserProfilePage({ params }: PropsPerfil) {
  return <PaginaPerfil username={(await params).username} idioma="es" />
}
