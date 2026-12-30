import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import sharp from 'sharp'
import { requireAdmin } from '@/lib/admin-sesion'
import { requireAdminClient } from '@/lib/service-role'
import { BUCKET_NOTICIAS } from '@/lib/noticias'

/**
 * POST /api/admin/noticias/foto — sube una foto (el archivo es el cuerpo del
 * pedido) y devuelve `{ ruta, ancho, alto }`.
 *
 * El panel ya la manda achicada: Vercel corta los pedidos de más de 4,5 MB.
 * Acá pasa a WebP de hasta 1600 px, sin los datos de la cámara (ubicación
 * incluida). El nombre sale del contenido, así que se cachea un año.
 */

export const runtime = 'nodejs'

const ANCHO_MAX = 1600
const PESO_MAX = 4.5 * 1024 * 1024

export async function POST(req: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ message: 'No autorizado' }, { status: 401 })
  const { admin, failure } = requireAdminClient('admin/noticias/foto')
  if (failure) return failure

  const original = Buffer.from(await req.arrayBuffer())
  if (original.length === 0 || original.length > PESO_MAX) {
    return NextResponse.json({ message: 'La foto está vacía o pesa demasiado.' }, { status: 400 })
  }

  let foto: { data: Buffer; info: sharp.OutputInfo }
  try {
    foto = await sharp(original).rotate()
      .resize({ width: ANCHO_MAX, height: ANCHO_MAX * 2, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 }).toBuffer({ resolveWithObject: true })
  } catch {
    return NextResponse.json({ message: 'Ese archivo no es una foto que se pueda leer. Probá con JPG, PNG o WebP.' }, { status: 400 })
  }

  const ruta = `fotos/${createHash('sha256').update(foto.data).digest('hex').slice(0, 16)}.webp`
  const { error } = await admin.storage.from(BUCKET_NOTICIAS).upload(ruta, foto.data, {
    contentType: 'image/webp', cacheControl: String(365 * 24 * 60 * 60), upsert: true,
  })
  if (error) {
    console.error('[admin/noticias/foto]', error.message)
    return NextResponse.json({ message: `No se pudo subir: ${error.message}` }, { status: 500 })
  }
  return NextResponse.json({ ruta, ancho: foto.info.width, alto: foto.info.height })
}
