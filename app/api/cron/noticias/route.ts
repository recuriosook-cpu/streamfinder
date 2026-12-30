import { NextResponse, after } from 'next/server'
import { requireAdminClient } from '@/lib/service-role'
import { purgarNoticias } from '@/lib/noticias-purga'
import { avisarNoticia } from '@/lib/noticias-aviso'
import { seguirRecomendacion } from '@/lib/recomendaciones-envio'
import type { TipoEtiqueta } from '@/lib/noticias'

/**
 * /api/cron/noticias — lo que hay que hacer cuando una noticia sale: borrar de
 * la CDN el listado, las noticias, su sitemap y las fichas etiquetadas, mandar el aviso si está marcada, y anotar `salida_en`.
 *
 * La llama pg_cron (`glynbox-noticias`, supabase-noticias-salida-2026-12-30.sql)
 * cada 5 minutos, sólo si salió alguna sin procesar. Por acá pasan también las
 * de "Publicar ahora": hay un solo camino para el aviso.
 */

export const runtime = 'nodejs'
// El aviso se manda después de contestar (`after`). Si se corta, lo sigue /api/cron/recomendaciones.
export const maxDuration = 300

/** Si preparar el aviso falla, se reintenta en la próxima corrida, hasta esto. */
const REINTENTOS_MS = 3 * 60 * 60 * 1000

function authorized(req: Request): boolean {
  const header = req.headers.get('authorization') ?? ''
  return [process.env.CRON_SECRET, process.env.DIA1_CRON_SECRET].some(secret => !!secret && header === `Bearer ${secret}`)
}

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { admin, failure } = requireAdminClient('cron/noticias')
  if (failure) return failure

  const ahora = new Date().toISOString()
  const { data, error } = await admin.from('noticias').select('id, slug, avisar, publicada_en, noticia_etiquetas(tipo, tmdb_id)')
    .eq('estado', 'publicada').lte('publicada_en', ahora).is('salida_en', null).limit(100)
  if (error) {
    console.error('[cron/noticias]', error.message)
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  }
  const filas = (data ?? []) as { id: string; slug: string; avisar: boolean; publicada_en: string; noticia_etiquetas: { tipo: TipoEtiqueta; tmdb_id: number }[] }[]
  const envios: number[] = []
  let ids = filas.map(f => f.id)
  if (ids.length > 0) {
    // Primero la purga: si se corta en el medio, la próxima corrida la repite.
    purgarNoticias(filas.map(f => ({ slug: f.slug, etiquetas: f.noticia_etiquetas.map(e => ({ tipo: e.tipo, tmdbId: e.tmdb_id })) })))
    for (const f of filas.filter(x => x.avisar)) {
      try {
        const envio = await avisarNoticia(admin, f.id)
        if (envio !== null) envios.push(envio)
      } catch (err) {
        console.error('[cron/noticias] aviso:', (err as Error).message)
        if (Date.now() - Date.parse(f.publicada_en) < REINTENTOS_MS) ids = ids.filter(id => id !== f.id)
      }
    }
    if (envios.length > 0) after(async () => {
      for (const envio of envios) {
        try {
          console.log('[noticias] aviso', JSON.stringify(await seguirRecomendacion(admin, envio)))
        } catch (err) {
          console.error('[cron/noticias] envío:', (err as Error).message)
        }
      }
    })
    const { error: e } = await admin.from('noticias').update({ salida_en: ahora }).in('id', ids)
    if (e) {
      console.error('[cron/noticias]', e.message)
      return NextResponse.json({ ok: false, error: e.message }, { status: 500 })
    }
  }
  return NextResponse.json({ ok: true, salieron: ids.length, avisos: envios.length })
}
