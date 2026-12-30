import { fichaParaApp, noDisponible, responder } from '@/lib/noticias-api'
import { leerNoticiasDeFicha } from '@/lib/noticias-publicas'

/** GET /api/noticias/ficha/{movie|tv|person}/{id de TMDB} — las de una ficha para la app, de la más nueva a la más vieja. */
export async function GET(_req: Request, { params }: { params: Promise<{ tipo: string; id: string }> }) {
  const { tipo, id } = await params
  if ((tipo !== 'movie' && tipo !== 'tv' && tipo !== 'person') || !/^[1-9]\d{0,8}$/.test(id)) return responder({ error: 'ficha inválida' }, 400)
  try {
    return responder({ noticias: (await leerNoticiasDeFicha(tipo, Number(id))).map(fichaParaApp) })
  } catch (e) {
    return noDisponible('ficha', e)
  }
}
