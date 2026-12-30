import { NextResponse } from 'next/server'
import { requireAdminClient } from '@/lib/service-role'
import { purgarNoticias } from '@/lib/noticias-purga'
import type { TipoEtiqueta } from '@/lib/noticias'

/**
 * /api/cron/noticias — lo que hay que hacer cuando una noticia sale: borrar de
 * la CDN el listado, las noticias, su sitemap y las fichas etiquetadas, y anotar `salida_en`.
 *
 * La llama pg_cron (`glynbox-noticias`, supabase-noticias-salida-2026-12-30.sql)
 * cada 5 minutos, sólo si salió alguna sin procesar.
 */

export const runtime = 'nodejs'
export const maxDuration = 60

function authorized(req: Request): boolean {
  const header = req.headers.get('authorization') ?? ''
  return [process.env.CRON_SECRET, process.env.DIA1_CRON_SECRET].some(secret => !!secret && header === `Bearer ${secret}`)
}

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { admin, failure } = requireAdminClient('cron/noticias')
  if (failure) return failure

  const ahora = new Date().toISOString()
  const { data, error } = await admin.from('noticias').select('id, slug, noticia_etiquetas(tipo, tmdb_id)')
    .eq('estado', 'publicada').lte('publicada_en', ahora).is('salida_en', null).limit(100)
  if (error) {
    console.error('[cron/noticias]', error.message)
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  }
  const filas = (data ?? []) as { id: string; slug: string; noticia_etiquetas: { tipo: TipoEtiqueta; tmdb_id: number }[] }[]
  const ids = filas.map(f => f.id)
  if (ids.length > 0) {
    // Primero la purga: si se corta en el medio, la próxima corrida la repite.
    purgarNoticias(filas.map(f => ({ slug: f.slug, etiquetas: f.noticia_etiquetas.map(e => ({ tipo: e.tipo, tmdbId: e.tmdb_id })) })))
    const { error: e } = await admin.from('noticias').update({ salida_en: ahora }).in('id', ids)
    if (e) {
      console.error('[cron/noticias]', e.message)
      return NextResponse.json({ ok: false, error: e.message }, { status: 500 })
    }
  }
  return NextResponse.json({ ok: true, salieron: ids.length })
}
