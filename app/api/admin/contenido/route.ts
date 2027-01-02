import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { requireAdminClient } from '@/lib/service-role'
import { precalculado, EN_VIVO, SIEMPRE_CACHE } from '@/lib/admin-precalculado'

/**
 * GET /api/admin/contenido?parte=semana|historico
 *
 * Reseñas, calificaciones, listas, "Ver después" y favoritos, en dos partes:
 *
 *   - `semana` (Resumen): los totales, la actividad de los últimos 7 días y
 *     los 5 títulos más calificados y agregados de la semana. En vivo con
 *     `admin_contenido_semana()`: lee sólo los 7 días, por índice.
 *   - `historico` (Métricas, la de por defecto): los 20 títulos y usuarios con
 *     más actividad desde siempre y la actividad por hora. Los top salen de
 *     `admin_contenido_historico()`, que pg_cron deja calculada cada hora
 *     (supabase-panel-rapido-2026-11.sql).
 *
 * Hasta el 29/11/2026 la ruta bajaba las tablas enteras y contaba en
 * JavaScript: `ratings` eran 213.539 filas en 214 pedidos seguidos, y tardaba
 * de 38 a 47 s. Las funciones SQL devuelven lo mismo (mismo título por fila de
 * menor id, mismos desempates). Va con la service role: cuenta también a quien
 * tiene el perfil o la actividad ocultos. Los días son de Argentina.
 */

export const runtime = 'nodejs'

// ── Auth ───────────────────────────────────────────────────────────────────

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

// ── Tipos ──────────────────────────────────────────────────────────────────

export interface TopMedia {
  media_id: number
  media_type: string
  title: string
  poster_path: string | null
  count: number
}

export interface UsuarioActivo {
  id: string
  username: string | null
  avatar_url: string | null
  resenas: number
  listas: number
  calificaciones: number
  verDespues: number
  favoritos: number
  total: number
}

/** `?parte=semana`, para Resumen. */
export interface ContenidoSemana {
  totales: { resenas: number; listas: number }
  /** Los últimos 7 días de Argentina, hoy incluido, del más viejo al de hoy. */
  porDia: { dia: string; resenas: number; calificaciones: number; listas: number }[]
  /** Los 5 más calificados y los 5 más agregados a "Ver después" en esos 7 días. */
  semana: { calificadas: TopMedia[]; agregadas: TopMedia[] }
  generadoEn: string
}

/** `?parte=historico` (o sin parte), para Métricas. */
export interface ContenidoHistorico {
  /** De siempre: los 20 con más gente que los agregó o calificó. */
  topVerDespues: TopMedia[]
  topCalificadas: TopMedia[]
  topUsuarios: UsuarioActivo[]
  /**
   * Eventos de personas (web y app) por hora de Argentina, últimos 30 días.
   * `null` si falta la función `admin_actividad_por_hora`
   * (supabase-metricas-2026-10.sql).
   */
  porHora: { hora: number; eventos: number; personas: number }[] | null
  /** Cuándo calculó pg_cron los top. `null` si se calcularon en vivo. */
  calculadoEn: string | null
  generadoEn: string
}

type Parte = 'semana' | 'historico'

// ── Caché de módulo (60s, igual que /api/admin/overview) ──────────────────

const cache = new Map<Parte, { data: ContenidoSemana | ContenidoHistorico; ts: number }>()
const TTL = 60_000

// ── Cálculo ────────────────────────────────────────────────────────────────

async function porHoraDe(admin: SupabaseClient): Promise<ContenidoHistorico['porHora']> {
  const { data, error } = await precalculado(admin, 'admin_actividad_por_hora:30', SIEMPRE_CACHE,
    () => admin.rpc('admin_actividad_por_hora', { p_dias: 30 }))
  if (error) {
    console.warn('[admin/contenido] admin_actividad_por_hora:', error.message)
    return null
  }
  return ((data ?? []) as { hora: number; eventos: number; personas: number }[]).map(f => ({
    hora: Number(f.hora), eventos: Number(f.eventos), personas: Number(f.personas),
  }))
}

async function buildSemana(admin: SupabaseClient): Promise<ContenidoSemana> {
  const { data, error } = await precalculado(admin, 'admin_contenido_semana', EN_VIVO,
    () => admin.rpc('admin_contenido_semana'))
  if (error) throw new Error(`admin_contenido_semana: ${error.message}`)
  const d = data as Omit<ContenidoSemana, 'generadoEn'>
  return { ...d, generadoEn: new Date().toISOString() }
}

async function buildHistorico(admin: SupabaseClient): Promise<ContenidoHistorico> {
  const [tops, porHora] = await Promise.all([
    precalculado(admin, 'admin_contenido_historico', SIEMPRE_CACHE,
      () => admin.rpc('admin_contenido_historico')),
    porHoraDe(admin),
  ])
  if (tops.error) throw new Error(`admin_contenido_historico: ${tops.error.message}`)
  const t = tops.data as Pick<ContenidoHistorico, 'topVerDespues' | 'topCalificadas' | 'topUsuarios'>
  return {
    topVerDespues: t.topVerDespues,
    topCalificadas: t.topCalificadas,
    topUsuarios: t.topUsuarios,
    porHora,
    calculadoEn: tops.calculadoEn,
    generadoEn: new Date().toISOString(),
  }
}

// ── Handler ────────────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const adminUser = await requireAdmin()
  if (!adminUser) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const parte: Parte = req.nextUrl.searchParams.get('parte') === 'semana' ? 'semana' : 'historico'

  const enCache = cache.get(parte)
  if (enCache && Date.now() - enCache.ts < TTL) {
    return NextResponse.json(enCache.data, { headers: { 'Cache-Control': 'private, max-age=60', 'X-Cache': 'HIT' } })
  }

  const { admin, failure } = requireAdminClient('admin/contenido')
  if (failure) return failure

  let data: ContenidoSemana | ContenidoHistorico
  try {
    data = parte === 'semana' ? await buildSemana(admin) : await buildHistorico(admin)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[admin/contenido]', message)
    return NextResponse.json({ error: 'contenido_failed', message }, { status: 500 })
  }

  cache.set(parte, { data, ts: Date.now() })
  return NextResponse.json(data, { headers: { 'Cache-Control': 'private, max-age=60', 'X-Cache': 'MISS' } })
}
