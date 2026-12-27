import { NextResponse } from 'next/server'
import { requireAdminClient } from '@/lib/service-role'
import { revisarDisponibilidad } from '@/lib/disponibilidad'

/**
 * /api/cron/disponibilidad — "llegó a tus plataformas": revisa una tanda de
 * títulos y deja lo que llegó para el aviso de las 9, que manda
 * `/api/cron/daily-notifications`. La lógica está en `lib/disponibilidad.ts`.
 *
 * La llama pg_cron una vez por hora (`glynbox-disponibilidad`, ver
 * supabase-estrenos-crons-2026-12.sql).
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
  const { admin, failure } = requireAdminClient('cron/disponibilidad')
  if (failure) return failure
  try {
    const resumen = await revisarDisponibilidad(admin)
    console.log('[disponibilidad]', JSON.stringify(resumen))
    return NextResponse.json({ ok: true, ...resumen })
  } catch (err) {
    console.error('[disponibilidad] falló:', (err as Error).message)
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 })
  }
}
