import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { requireAdminClient } from '@/lib/service-role'

/**
 * GET /api/admin/premium — la prueba de demanda "Glynbox Premium —
 * Próximamente" de la app (12/2026). Bloque "Glynbox Premium (prueba de
 * demanda)" de `/admin/metricas`.
 *
 * Todo en personas distintas (`user_id`, o `anon_id` si no tenía sesión),
 * sin bots, desde `DESDE`: el día del update que lo sacó. Los eventos y sus
 * props están en `lib/analytics-events.ts` y en `src/lib/premium.ts` de
 * glynbox-mobile.
 *
 * Se lee la tabla directo, paginada: son cuatro eventos que salen sólo de una
 * tarjeta y una pantalla, muy pocas filas al lado de `page_view`. Si algún
 * día pesan, pasa a una función en la base como los otros bloques.
 *
 * Los desgloses de "Avisame" (región, país, aparato) toman el primer
 * `premium_notify_me` de cada persona: la app lo manda una sola vez por
 * usuario, pero si reinstala puede repetirlo, y así no se cuenta dos veces.
 */

export const runtime = 'nodejs'
export const maxDuration = 60

/** El update de la 1.0.27 con Premium: 14/12/2026, hora de Argentina. */
const DESDE = '2026-12-14T00:00:00-03:00'

const EVENTOS = ['premium_card_view', 'premium_screen_open', 'premium_notify_me', 'premium_dismiss'] as const
type Evento = (typeof EVENTOS)[number]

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
}

interface Fila {
  name: Evento
  user_id: string | null
  anon_id: string
  props: Record<string, unknown> | null
}

// ── GET ────────────────────────────────────────────────────────────────────

export async function GET() {
  const user = await requireAdmin()
  if (!user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  const { admin, failure } = requireAdminClient('admin/premium')
  if (failure) return failure

  const desde = new Date(DESDE).toISOString()
  const filas: Fila[] = []
  // Paginado: PostgREST corta en 1000 filas aunque se pida más.
  for (let pagina = 0; ; pagina++) {
    const { data, error } = await admin
      .from('analytics_events')
      .select('name, user_id, anon_id, props')
      .in('name', EVENTOS as unknown as string[])
      .eq('is_bot', false)
      .gte('created_at', desde)
      .order('id', { ascending: true })
      .range(pagina * 1000, pagina * 1000 + 999)
    if (error) {
      console.error('[admin/premium]', error.message)
      return NextResponse.json({ message: error.message }, { status: 500 })
    }
    filas.push(...((data ?? []) as Fila[]))
    if (!data || data.length < 1000) break
  }

  const personas: Record<Evento, Set<string>> = {
    premium_card_view: new Set(),
    premium_screen_open: new Set(),
    premium_notify_me: new Set(),
    premium_dismiss: new Set(),
  }
  // `premium_dismiss` trae `via`: "Ahora no" y atrás se cuentan por separado.
  const atras = new Set<string>()
  const porRegion = { latam: 0, resto: 0 }
  const porAparato = { ios: 0, android: 0, otro: 0 }
  const paises = new Map<string, number>()

  for (const f of filas) {
    const quien = f.user_id ?? f.anon_id
    if (f.name === 'premium_dismiss' && f.props?.via !== 'ahora_no') {
      atras.add(quien)
      continue
    }
    const set = personas[f.name]
    if (set.has(quien)) continue
    set.add(quien)

    if (f.name !== 'premium_notify_me') continue
    const p = f.props ?? {}
    if (p.region === 'latam') porRegion.latam++
    else porRegion.resto++
    const plataforma = String(p.plataforma ?? '')
    if (plataforma === 'ios') porAparato.ios++
    else if (plataforma === 'android') porAparato.android++
    else porAparato.otro++
    const pais = typeof p.pais === 'string' && p.pais ? p.pais : '—'
    paises.set(pais, (paises.get(pais) ?? 0) + 1)
  }

  const abrieron = personas.premium_screen_open.size
  const avisame = personas.premium_notify_me.size

  const respuesta: PremiumDemanda = {
    desde: DESDE,
    vieronTarjeta: personas.premium_card_view.size,
    abrieronPantalla: abrieron,
    avisame,
    ahoraNo: personas.premium_dismiss.size,
    atras: atras.size,
    pctAvisame: abrieron > 0 ? Math.round((avisame / abrieron) * 1000) / 10 : null,
    porRegion,
    porPais: [...paises.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([pais, n]) => ({ pais, personas: n })),
    porAparato,
  }
  return NextResponse.json(respuesta)
}
