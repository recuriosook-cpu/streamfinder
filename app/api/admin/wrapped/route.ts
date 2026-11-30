import { NextResponse, type NextRequest } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { requireAdminClient } from '@/lib/service-role'
import { COLUMNAS_FILA, aperturas, revisarRecibos, type FilaEnvio } from '@/lib/push-envios'
import { anioAbierto, correrAvisoWrapped, type ResumenAvisoWrapped } from '@/lib/wrapped-aviso'

/**
 * /api/admin/wrapped — el aviso "Ya está tu resumen" en el panel.
 *
 *   GET    el historial de envíos (push_envios tipo 'wrapped')
 *   POST   { accion: 'simular' }  a cuántos les llega cada tanda, sin mandar nada
 *          { accion: 'enviar' }   manda la tanda 'resto' (menos de 5 vistas)
 *
 * La tanda de 5 o más vistas sale sola el 1/12 a las 19 (cron push-dia1);
 * la otra sólo sale con el botón del panel (lib/wrapped-aviso.ts).
 */

export const runtime = 'nodejs'
export const maxDuration = 300

const HISTORIAL = 20

/** Mismo criterio de admin que el resto de `/api/admin`. */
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

export interface EnvioWrapped {
  id: number
  cuerpo: string
  creadoEn: string
  destinatarios: number
  enviados: number | null
  fallidos: number | null
  abiertas: number
  recibosPendientes: boolean
}

export interface WrappedAvisoEstado {
  /** El año del último Wrapped abierto, o `null` antes del 1/12: sin eso no se puede mandar a mano. */
  anioAbierto: number | null
  historial: EnvioWrapped[]
}

export interface WrappedSimulacion {
  anio: number
  vistas: ResumenAvisoWrapped
  resto: ResumenAvisoWrapped
}

export type { ResumenAvisoWrapped }

export async function GET() {
  const user = await requireAdmin()
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const { admin, failure } = requireAdminClient('admin/wrapped')
  if (failure) return failure

  const { data, error } = await admin
    .from('push_envios')
    .select(COLUMNAS_FILA)
    .eq('tipo', 'wrapped')
    .order('creado_en', { ascending: false })
    .limit(HISTORIAL)
  if (error) return NextResponse.json({ message: error.message }, { status: 500 })

  const filas = (data ?? []) as unknown as FilaEnvio[]
  await revisarRecibos(admin, filas)
  const abiertas = await aperturas(admin, 'wrapped', filas)

  const estado: WrappedAvisoEstado = {
    anioAbierto: anioAbierto(),
    historial: filas.filter(f => !f.prueba).map(f => ({
      id: f.id,
      cuerpo: f.cuerpo,
      creadoEn: f.creado_en,
      destinatarios: f.destinatarios,
      enviados: f.enviados,
      fallidos: f.fallidos,
      abiertas: abiertas.get(f.id) ?? 0,
      recibosPendientes: !f.recibos_revisados_en && !!f.tickets,
    })),
  }
  return NextResponse.json(estado)
}

export async function POST(req: NextRequest) {
  const user = await requireAdmin()
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const { admin, failure } = requireAdminClient('admin/wrapped')
  if (failure) return failure

  const body = (await req.json().catch(() => ({}))) as { accion?: string }
  try {
    if (body.accion === 'simular') {
      // Antes del 1/12 se simula el de este año, para saber cuántos van a ser.
      const anio = anioAbierto() ?? new Date(Date.now() - 3 * 60 * 60 * 1000).getUTCFullYear()
      const [vistas, resto] = await Promise.all([
        correrAvisoWrapped(admin, { simular: true, anio, grupo: 'vistas' }),
        correrAvisoWrapped(admin, { simular: true, anio, grupo: 'resto' }),
      ])
      const sim: WrappedSimulacion = { anio, vistas, resto }
      return NextResponse.json(sim)
    }
    if (body.accion === 'enviar') {
      const resumen = await correrAvisoWrapped(admin, { grupo: 'resto' })
      console.log('[wrapped-aviso] a mano', JSON.stringify(resumen))
      return NextResponse.json(resumen)
    }
    return NextResponse.json({ message: 'Acción desconocida.' }, { status: 400 })
  } catch (err) {
    return NextResponse.json({ message: (err as Error).message }, { status: 500 })
  }
}
