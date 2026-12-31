import { NextResponse, type NextRequest } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { requireAdminClient } from '@/lib/service-role'
import { APPS_GANANCIAS, hoyAdMob, ultimosMeses } from '@/lib/admob-meses'

/**
 * GET /api/admin/ganancias?app=glynbox|potion — lo ganado por mes con AdMob y
 * su mediación, Android y iPhone sumados, los últimos 12 meses con el actual.
 * Sin `app`, Glynbox. Gráficos del Resumen y de Potion Bottle.
 *
 * Lee `admob_mensual` (supabase-admob-mensual-2026-12-30.sql), que llena
 * `/api/cron/admob-stats` una vez por día. Acá no se toca AdMob.
 */

export const runtime = 'nodejs'

/** Mismo criterio que el resto de `/api/admin`. */
async function requireAdmin() {
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll() },
        setAll(cs) { cs.forEach(({ name, value, options }) => { try { cookieStore.set(name, value, options) } catch { /**/ } }) },
      },
    }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: profile } = await supabase
    .from('profiles')
    .select('username')
    .eq('id', user.id)
    .single()
  return profile?.username === 'Ferlageok' ? user : null
}

export interface GananciasPorMes {
  /** Siempre 12, del más viejo al actual. */
  meses: {
    /** `YYYY-MM-01`. */
    mes: string
    /** En USD. `null` si el cron todavía no copió ese mes. */
    ganancia: number | null
    /** El mes en curso. */
    parcial: boolean
  }[]
  /** Suma de los 12, en USD. `null` si no hay ninguno copiado. */
  total: number | null
}

export async function GET(req: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  const { admin, failure } = requireAdminClient('admin/ganancias')
  if (failure) return failure

  const app = req.nextUrl.searchParams.get('app') === 'potion' ? 'potion' : 'glynbox'
  const meses = ultimosMeses(hoyAdMob())
  const actual = meses[meses.length - 1]

  const { data, error } = await admin
    .from('admob_mensual')
    .select('mes, ganancia_micros')
    .in('app', APPS_GANANCIAS[app])
    .gte('mes', meses[0])
    .lte('mes', actual)

  if (error) {
    console.error('[admin/ganancias]', error.message)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const micros = new Map<string, number>()
  for (const f of data ?? []) micros.set(f.mes, (micros.get(f.mes) ?? 0) + Number(f.ganancia_micros))
  const respuesta: GananciasPorMes = {
    meses: meses.map(mes => {
      const m = micros.get(mes)
      return { mes, ganancia: m === undefined ? null : m / 1e6, parcial: mes === actual }
    }),
    total: micros.size > 0 ? [...micros.values()].reduce((a, b) => a + b, 0) / 1e6 : null,
  }
  return NextResponse.json(respuesta, { headers: { 'Cache-Control': 'no-store' } })
}
