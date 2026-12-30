import type { NextRequest } from 'next/server'
import { fichaParaApp, noDisponible, responder } from '@/lib/noticias-api'
import { conNoticias, listarNoticias } from '@/lib/noticias-publicas'

/**
 * GET /api/noticias?pagina=1 — las noticias para la app, de la más nueva a la
 * más vieja: `{ noticias, haySiguiente, fichas }`.
 *
 * `fichas` ("movie:603", "person:6384") va sólo en la primera página: con eso
 * la app sabe en qué fichas pedir `/api/noticias/ficha/…`, y en el resto (casi
 * todas) no pide nada. `null` si no se pudo leer.
 */
export async function GET(req: NextRequest) {
  const pagina = Number(req.nextUrl.searchParams.get('pagina') ?? 1)
  if (!Number.isInteger(pagina) || pagina < 1 || pagina > 1000) return responder({ error: 'pagina inválida' }, 400)
  try {
    const [{ noticias, haySiguiente }, fichas] = await Promise.all([
      listarNoticias(pagina),
      pagina === 1 ? conNoticias().catch(() => null) : null,
    ])
    return responder({
      noticias: noticias.map(n => ({ ...fichaParaApp(n), bajada: n.bajada })), haySiguiente,
      ...(pagina === 1 ? { fichas: fichas && [...fichas] } : {}),
    })
  } catch (e) {
    return noDisponible('lista', e)
  }
}
