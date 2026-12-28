import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { requireAdminClient } from '@/lib/service-role'
import { precalculado, SIEMPRE_CACHE } from '@/lib/admin-precalculado'

/**
 * GET /api/admin/compartidos — bloque "Compartidos" de `/admin/metricas`:
 * toques en "Compartir", visitas desde links compartidos y registros, 30 días.
 * Lo calcula `admin_compartidos` (supabase-compartidos-app-2026-12-28.sql) a las
 * :18 de cada hora; acá se lee la última fila, con su hora.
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

export interface CompartidosDatos {
  /** El primer toque registrado; `null` si todavía no hay. */
  desde: string | null
  toques: number
  /** De esos, los de la app. */
  toquesApp: number
  /** De esos toques, en cuántos se sabe que eligió por dónde. */
  eligieron: number
  personas: number
  visitas: number
  visitasApp: number
  visitantes: number
  registros: number
  dias: { dia: string; toques: number; app: number; visitas: number; registros: number }[]
  tipos: { tipo: string; toques: number; app: number }[]
  redes: { red: string; toques: number; visitas: number; registros: number }[]
  /** Desde que se mide, no 30 días. `personas`: las que entraron sin sesión. */
  top: { username: string | null; avatar_url: string | null; registros: number; personas: number; visitas: number }[]
}
export interface CompartidosMetricas { datos: CompartidosDatos; calculadoEn: string | null }

export async function GET() {
  if (!(await esAdmin())) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  const { admin, failure } = requireAdminClient('admin/compartidos')
  if (failure) return failure
  const { data, error, calculadoEn } = await precalculado(admin, 'admin_compartidos', SIEMPRE_CACHE,
    () => admin.rpc('admin_compartidos'))
  if (error) {
    console.error('[admin/compartidos]', error.message)
    const falta = error.code === 'PGRST202'
    return NextResponse.json(
      { message: falta ? 'falta correr supabase-compartidos-2026-12-28.sql en Supabase' : error.message },
      { status: 500 },
    )
  }
  return NextResponse.json({ datos: data as CompartidosDatos, calculadoEn } satisfies CompartidosMetricas)
}
