import { NextResponse } from 'next/server'
import { requireAdminClient } from '@/lib/service-role'
import { fotografiarCatalogos } from '@/lib/catalogo'

/**
 * /api/cron/catalogo — la foto diaria del catálogo de las páginas de
 * `/estrenos`, de a una tanda. Toda la lógica está en `lib/catalogo.ts`.
 *
 * La llama pg_cron una vez por hora (`glynbox-catalogo`, ver
 * supabase-estrenos-crons-2026-12.sql). Terminado el día, no hace nada.
 */

export const runtime = 'nodejs'
export const maxDuration = 300

function authorized(req: Request): boolean {
  const header = req.headers.get('authorization') ?? ''
  return [process.env.CRON_SECRET, process.env.DIA1_CRON_SECRET].some(
    secret => !!secret && header === `Bearer ${secret}`
  )
}

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { admin, failure } = requireAdminClient('cron/catalogo')
  if (failure) return failure
  try {
    const resumen = await fotografiarCatalogos(admin)
    console.log('[catalogo]', JSON.stringify(resumen))
    return NextResponse.json({ ok: resumen.errores.length === 0, ...resumen })
  } catch (err) {
    console.error('[catalogo] falló:', (err as Error).message)
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 })
  }
}
