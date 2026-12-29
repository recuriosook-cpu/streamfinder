import { NextResponse } from 'next/server'
import { getAllGuides } from '@/lib/guides'

/**
 * `/api/guides` en portugués, para el carrusel de guías de `/pt`. Una ruta
 * aparte y no `?lang=pt`: las dos se arman al compilar (`force-static`), sin
 * leer el disco ni ejecutar una función por visita, y así no hay querystring.
 */
export const dynamic = 'force-static'

export async function GET() {
  try {
    return NextResponse.json({ guides: getAllGuides('pt') })
  } catch {
    return NextResponse.json({ guides: [] })
  }
}
