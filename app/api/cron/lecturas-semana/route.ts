import { NextResponse } from 'next/server'
import { requireAdminClient } from '@/lib/service-role'
import { avisarMasLeidas } from '@/lib/lecturas-semana'

/**
 * /api/cron/lecturas-semana — "Tu reseña de X la leyeron 120 personas esta
 * semana". Domingos a las 18 de Argentina (21 UTC, `vercel.json`). La lógica y
 * los topes están en `lib/lecturas-semana.ts`.
 */

export const runtime = 'nodejs'
export const maxDuration = 300

export async function GET(req: Request) {
  const secreto = process.env.CRON_SECRET
  if (!secreto || req.headers.get('authorization') !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const { admin, failure } = requireAdminClient('cron/lecturas-semana')
  if (failure) return failure
  try {
    const resultado = await avisarMasLeidas(admin)
    console.log('[lecturas-semana]', JSON.stringify(resultado))
    return NextResponse.json({ ok: true, ...resultado })
  } catch (err) {
    console.error('[lecturas-semana] falló:', (err as Error).message)
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 })
  }
}
