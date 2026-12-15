import type { Metadata } from 'next'
import { itunesPara } from '@/lib/tiendas'
import { createServerClient } from '@/lib/supabase-server'
import { recortar } from '@/lib/donde-ver'
import { MIN_ITEMS_LISTA } from '@/lib/ficha-indexable'

/**
 * La página de la lista es un componente de cliente y no puede exportar
 * metadata; sin esto heredaría la de `/listas`: el aviso de Safari abriría el
 * índice en la app y la canonical le diría a Google que la lista es `/listas`.
 *
 * Título y descripción propios de cada lista, armados en el servidor. Hasta
 * diciembre de 2026 todas salían con el título y la descripción de `/listas`
 * y el contenido se dibujaba en el navegador: para Google eran cientos de
 * páginas iguales ("duplicada sin canonical" en Search Console).
 *
 * Las privadas o inexistentes (la política de `lists` no las deja leer) y las
 * de menos de `MIN_ITEMS_LISTA` títulos van `noindex`; el sitemap tampoco las
 * ofrece (`lib/sitemap.ts`).
 */
export async function generateMetadata(
  { params }: { params: Promise<{ id: string }> }
): Promise<Metadata> {
  const { id } = await params
  const ruta = `/listas/${encodeURIComponent(id)}`
  const url = `https://www.glynbox.com${ruta}`
  const base: Metadata = { alternates: { canonical: url }, itunes: itunesPara(ruta) }

  // Un id que no es UUID hace fallar la consulta: es una lista que no existe.
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ...base, robots: { index: false, follow: true } }
  try {
    const supabase = createServerClient()
    const [{ data: lista }, { data: items, count }] = await Promise.all([
      supabase.from('lists').select('title, description, user_id, is_public').eq('id', id).maybeSingle(),
      supabase.from('list_items').select('title', { count: 'exact' }).eq('list_id', id).order('position').limit(4),
    ])
    if (!lista?.is_public) return { ...base, robots: { index: false, follow: true } }
    const { data: dueno } = await supabase.from('profiles').select('username').eq('id', lista.user_id).maybeSingle()
    const total = count ?? 0
    const de = dueno?.username ? ` de @${dueno.username}` : ''
    const title = `${lista.title}: lista${de} (${total} ${total === 1 ? 'título' : 'títulos'}) | Glynbox`
    const nombres = (items ?? []).map(i => i.title).filter(Boolean).slice(0, 3)
    const muestra = nombres.length ? ` Incluye ${nombres.join(', ')}${total > nombres.length ? ' y más' : ''}.` : ''
    const description = recortar(
      `${lista.description?.trim() ? `${lista.description.trim()} ` : ''}Lista${de} en Glynbox con ${total === 1 ? '1 título' : `${total} películas y series`}.${muestra}`, 160)
    return {
      ...base,
      ...(total < MIN_ITEMS_LISTA && { robots: { index: false, follow: true } }),
      title,
      description,
      openGraph: { title, description, url },
      twitter: { card: 'summary', title, description },
    }
  } catch {
    return base
  }
}

export default function ListaLayout({ children }: { children: React.ReactNode }) {
  return children
}
