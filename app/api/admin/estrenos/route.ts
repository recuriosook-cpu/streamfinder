import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { requireAdminClient } from '@/lib/service-role'
import { precalculado, SIEMPRE_CACHE } from '@/lib/admin-precalculado'

/**
 * GET /api/admin/estrenos — visitas a `/estrenos` y cuántos tocaron "Bajar la
 * app", en 7 y 30 días. Bloque "Estrenos de la semana" de `/admin/metricas`.
 * Cuenta la base (`admin_estrenos`, supabase-estrenos-metricas-2026-12.sql) cada
 * hora y acá se lee lo guardado.
 */

export const runtime = 'nodejs'

async function esAdmin(): Promise<boolean> {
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
  if (!user) return false
  const { data: profile } = await supabase.from('profiles').select('username').eq('id', user.id).single()
  return profile?.username === 'Ferlageok'
}

export interface EstrenosVentana {
  visitas: number
  personas: number
  /** Visitas que entraron al sitio por esa página desde Google. */
  google: number
  toques: number
  /** Personas distintas que tocaron el botón. */
  tocaron: number
  paginas: { path: string; visitas: number; personas: number; tocaron: number }[]
}
export interface EstrenosMetricas { d7: EstrenosVentana; d30: EstrenosVentana; calculadoEn: string | null }

export async function GET() {
  if (!(await esAdmin())) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  const { admin, failure } = requireAdminClient('admin/estrenos')
  if (failure) return failure
  const [a, b] = await Promise.all([7, 30].map(p_dias =>
    precalculado(admin, `admin_estrenos:${p_dias}`, SIEMPRE_CACHE, () => admin.rpc('admin_estrenos', { p_dias }))))
  const error = a.error ?? b.error
  if (error) {
    console.error('[admin/estrenos]', error.message)
    return NextResponse.json({ message: error.message }, { status: 500 })
  }
  return NextResponse.json({
    d7: a.data as EstrenosVentana, d30: b.data as EstrenosVentana, calculadoEn: a.calculadoEn,
  } satisfies EstrenosMetricas)
}
