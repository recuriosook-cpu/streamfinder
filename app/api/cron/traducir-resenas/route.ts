import { NextResponse } from 'next/server'
import { requireAdminClient } from '@/lib/service-role'
import { traducirResenas } from '@/lib/traducir-resenas'
import { FaltaClaveDeepL } from '@/lib/deepl'

/**
 * /api/cron/traducir-resenas — las reseñas de @Ferlageok al inglés y al
 * portugués con DeepL (`lib/traducir-resenas.ts`), sin pasar el plan gratis.
 *
 * - POST `{ id }`: la llama el trigger `reviews_traducir` de la base cuando él
 *   publica o edita una reseña (supabase-resenas-en-ingles-2026-11.sql).
 * - GET: barrido de las que falten (`?limite=`, hasta 200), con pg_cron cada
 *   hora por si un aviso del trigger se perdió.
 *
 * Con el secreto de las tareas que llama Supabase (`DIA1_CRON_SECRET`, en el
 * vault como `glynbox_cron_secret`) o `CRON_SECRET`.
 */

export const runtime = 'nodejs'
export const maxDuration = 120

function authorized(req: Request): boolean {
  const header = req.headers.get('authorization') ?? ''
  return [process.env.DIA1_CRON_SECRET, process.env.CRON_SECRET].some(
    secret => !!secret && header === `Bearer ${secret}`
  )
}

async function correr(opciones: { id?: string; limite?: number }) {
  const { admin, failure } = requireAdminClient('cron/traducir-resenas')
  if (failure) return failure
  try {
    const r = await traducirResenas(admin, opciones)
    return NextResponse.json(r)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[cron/traducir-resenas]', message)
    const status = err instanceof FaltaClaveDeepL ? 503 : 500
    return NextResponse.json({ error: message }, { status })
  }
}

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const pedido = Number(new URL(req.url).searchParams.get('limite'))
  const limite = Number.isFinite(pedido) && pedido > 0 ? Math.min(pedido, 200) : 50
  return correr({ limite })
}

export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const cuerpo = (await req.json().catch(() => null)) as { id?: unknown } | null
  const id = typeof cuerpo?.id === 'string' && /^[0-9a-f-]{36}$/i.test(cuerpo.id) ? cuerpo.id : null
  if (!id) return NextResponse.json({ error: 'Falta id' }, { status: 400 })
  return correr({ id })
}
