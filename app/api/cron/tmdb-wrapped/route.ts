import { NextResponse } from 'next/server'
import { requireAdminClient } from '@/lib/service-role'
import { aniosAActualizar, completarTmdbWrapped } from '@/lib/tmdb-wrapped'

/**
 * GET /api/cron/tmdb-wrapped — cada hora.
 *
 * Completa los datos de TMDB del Wrapped (reparto, director y duración) de lo
 * que se vio desde la corrida anterior. Toda la lógica está en
 * `lib/tmdb-wrapped.ts`; la primera carga se hizo con
 * `scripts/completar-tmdb-wrapped.ts`.
 *
 * Como `/api/cron/push-dia1`, no está en `vercel.json` (el plan sólo deja
 * crons diarios): la llama pg_cron desde Supabase con `DIA1_CRON_SECRET`
 * (ver el final de supabase-tmdb-wrapped-2026-12.sql). Hay tope por corrida
 * para entrar holgado en los 300 s: si quedan más, siguen a la hora siguiente.
 */

export const runtime = 'nodejs'
export const maxDuration = 300

const MAX_TITULOS = 1500
const MAX_TEMPORADAS = 300

function authorized(req: Request): boolean {
  const header = req.headers.get('authorization') ?? ''
  return [process.env.DIA1_CRON_SECRET, process.env.CRON_SECRET].some(
    secret => !!secret && header === `Bearer ${secret}`
  )
}

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { admin, failure } = requireAdminClient('cron/tmdb-wrapped')
  if (failure) return failure

  try {
    const resumen = []
    for (const anio of aniosAActualizar()) {
      const r = await completarTmdbWrapped(admin, { anio, maxTitulos: MAX_TITULOS, maxTemporadas: MAX_TEMPORADAS })
      resumen.push({ anio, ...r })
    }
    console.log('[cron/tmdb-wrapped]', JSON.stringify(resumen))
    return NextResponse.json(resumen)
  } catch (err) {
    console.error('[cron/tmdb-wrapped]', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 })
  }
}
