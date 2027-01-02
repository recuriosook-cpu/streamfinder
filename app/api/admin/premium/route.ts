import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { requireAdminClient } from '@/lib/service-role'
import { precalculado, SIEMPRE_CACHE } from '@/lib/admin-precalculado'

/**
 * GET /api/admin/premium — la prueba de demanda "Glynbox Premium —
 * Próximamente" de la app (12/2026). Bloque "Glynbox Premium (prueba de
 * demanda)" de `/admin/metricas`.
 *
 * Todo en personas distintas (`user_id`, o `anon_id` si no tenía sesión),
 * sin bots, desde el 14/12/2026: el día del update que lo sacó. Los eventos y sus
 * props están en `lib/analytics-events.ts` y en `src/lib/premium.ts` de
 * glynbox-mobile.
 *
 * Lo calcula la base cada hora (`admin_premium`,
 * supabase-panel-sin-cortes-2027-01.sql) y acá se lee lo guardado. Hasta el
 * 2/1/2027 se bajaban los eventos en cada visita y a veces se cortaba por tiempo.
 *
 * Los desgloses de "Avisame" (región, país, aparato) toman el primer
 * `premium_notify_me` de cada persona: la app lo manda una sola vez por
 * usuario, pero si reinstala puede repetirlo, y así no se cuenta dos veces.
 */

export const runtime = 'nodejs'
export const maxDuration = 60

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

// ── Tipos ──────────────────────────────────────────────────────────────────

export interface PremiumDemanda {
  desde: string
  /** Personas distintas por evento. */
  vieronTarjeta: number
  abrieronPantalla: number
  avisame: number
  /** Tocaron "Ahora no". */
  ahoraNo: number
  /** Se fueron con atrás, sin "Avisame" ni "Ahora no". */
  atras: number
  /** % de "Avisame" sobre los que abrieron la pantalla. `null` sin aperturas. */
  pctAvisame: number | null
  porRegion: { latam: number; resto: number }
  /** Top 10 de países, de más a menos. */
  porPais: { pais: string; personas: number }[]
  porAparato: { ios: number; android: number; otro: number }
  /** Cuándo se calculó. `null` si fue en vivo. */
  calculadoEn: string | null
}

// ── GET ────────────────────────────────────────────────────────────────────

export async function GET() {
  const user = await requireAdmin()
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const { admin, failure } = requireAdminClient('admin/premium')
  if (failure) return failure

  const { data, error, calculadoEn } = await precalculado(admin, 'admin_premium', SIEMPRE_CACHE,
    () => admin.rpc('admin_premium'))
  if (error) {
    console.error('[admin/premium]', error.message)
    const falta = error.code === 'PGRST202'
    return NextResponse.json(
      { message: falta ? 'falta correr supabase-panel-sin-cortes-2027-01.sql en Supabase' : error.message },
      { status: 500 },
    )
  }

  const d = data as Omit<PremiumDemanda, 'pctAvisame' | 'calculadoEn'>
  return NextResponse.json({
    ...d,
    pctAvisame: d.abrieronPantalla > 0 ? Math.round((d.avisame / d.abrieronPantalla) * 1000) / 10 : null,
    calculadoEn,
  } satisfies PremiumDemanda)
}
