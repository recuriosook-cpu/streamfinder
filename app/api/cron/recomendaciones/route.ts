import { NextResponse } from 'next/server'
import { requireAdminClient } from '@/lib/service-role'
import { seguirPendientes } from '@/lib/recomendaciones-envio'

/**
 * /api/cron/recomendaciones — sigue un envío de "Ferlage te recomienda ver"
 * que se cortó. La lógica está en `lib/recomendaciones-envio.ts`.
 *
 * La llama pg_cron (`glynbox-recomendaciones`, ver
 * supabase-recomendaciones-por-tandas-2026-12.sql) sólo si quedó uno abierto.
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
  const { admin, failure } = requireAdminClient('cron/recomendaciones')
  if (failure) return failure
  try {
    const resumen = await seguirPendientes(admin)
    if (resumen) console.log('[recomendaciones]', JSON.stringify(resumen))
    return NextResponse.json({ ok: true, resumen })
  } catch (err) {
    console.error('[recomendaciones] falló:', (err as Error).message)
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 })
  }
}
