import { NextResponse } from 'next/server'
import { requireAdminClient } from '@/lib/service-role'
import { correrSemanal, esViernesEnArgentina } from '@/lib/resumen-semanal'

/**
 * /api/cron/resumen-semanal — "Tu resumen semanal", los viernes a las 18 de
 * Argentina. Toda la lógica está en `lib/resumen-semanal.ts`.
 *
 * Va de a tandas: cada llamada empieza la corrida de la semana o sigue la que
 * está en curso, desde donde quedó. La llaman el cron de Vercel (21 UTC, en
 * `vercel.json`, con `CRON_SECRET`) y pg_cron cada 5 minutos los viernes de
 * 21 a 23:55 UTC (`glynbox-semanal`, ver supabase-semanal-por-tandas-2026-11.sql,
 * con `DIA1_CRON_SECRET`, el mismo secreto de la del día 1). Una vez
 * terminada, las llamadas siguientes no hacen nada.
 *
 * Sólo corre un viernes de Argentina, aunque alguien con el secreto la llame
 * otro día.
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
  if (!authorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (!esViernesEnArgentina()) {
    return NextResponse.json({ ok: true, saltada: 'Hoy no es viernes en Argentina.' })
  }

  const { admin, failure } = requireAdminClient('cron/resumen-semanal')
  if (failure) return failure

  try {
    const resumen = await correrSemanal(admin)
    console.log('[semanal]', JSON.stringify(resumen))
    return NextResponse.json({ ok: true, ...resumen })
  } catch (err) {
    console.error('[semanal] falló:', (err as Error).message)
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 })
  }
}
