import type { Metadata } from 'next'
import { itunesPara } from '@/lib/tiendas'
import { createServerClient } from '@/lib/supabase-server'
import { recortar } from '@/lib/donde-ver'
import { MIN_ITEMS_LISTA } from '@/lib/ficha-indexable'
import { conIdioma, tr, localeOg, type Idioma } from '@/lib/idioma'

/**
 * Título y descripción propios de cada lista, armados en el servidor. Hasta
 * diciembre de 2026 todas salían con el título y la descripción de `/listas`
 * y el contenido se dibujaba en el navegador: para Google eran cientos de
 * páginas iguales ("duplicada sin canonical" en Search Console).
 *
 * Las privadas o inexistentes (la política de `lists` no las deja leer) y las
 * de menos de `MIN_ITEMS_LISTA` títulos van `noindex`; el sitemap tampoco las
 * ofrece (`lib/sitemap.ts`). En portugués, todas: el texto es de sus autores.
 */
export async function metadataLista(id: string, idioma: Idioma): Promise<Metadata> {
  const ruta = `/listas/${encodeURIComponent(id)}`
  const url = `https://www.glynbox.com${conIdioma(idioma, ruta)}`
  const fueraDelIndice: Metadata = { robots: { index: false, follow: true } }
  const base: Metadata = {
    alternates: { canonical: url },
    itunes: itunesPara(ruta),
    ...(idioma !== 'es' && fueraDelIndice),
  }

  // Un id que no es UUID hace fallar la consulta: es una lista que no existe.
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ...base, ...fueraDelIndice }
  try {
    const supabase = createServerClient()
    const [{ data: lista }, { data: items, count }] = await Promise.all([
      supabase.from('lists').select('title, description, user_id, is_public').eq('id', id).maybeSingle(),
      supabase.from('list_items').select('title', { count: 'exact' }).eq('list_id', id).order('position').limit(4),
    ])
    if (!lista?.is_public) return { ...base, ...fueraDelIndice }
    const { data: dueno } = await supabase.from('profiles').select('username').eq('id', lista.user_id).maybeSingle()
    const total = count ?? 0
    const de = dueno?.username ? ` ${tr(idioma, 'de', 'de', 'by')} @${dueno.username}` : ''
    const lista_ = tr(idioma, 'lista', 'lista', 'list')
    const title = `${lista.title}: ${lista_}${de} (${total} ${total === 1 ? tr(idioma, 'título', 'título', 'title') : tr(idioma, 'títulos', 'títulos', 'titles')}) | Glynbox`
    const nombres = (items ?? []).map(i => i.title).filter(Boolean).slice(0, 3)
    const muestra = nombres.length
      ? ` ${tr(idioma, 'Incluye', 'Inclui', 'Includes')} ${nombres.join(', ')}${total > nombres.length ? tr(idioma, ' y más', ' e mais', ' and more') : ''}.`
      : ''
    const cuantos = total === 1 ? tr(idioma, '1 título', '1 título', '1 title') : tr(idioma, `${total} películas y series`, `${total} filmes e séries`, `${total} movies and shows`)
    const description = recortar(
      `${lista.description?.trim() ? `${lista.description.trim()} ` : ''}${tr(idioma, 'Lista', 'Lista', 'List')}${de} ${tr(idioma, 'en Glynbox con', 'no Glynbox com', 'on Glynbox with')} ${cuantos}.${muestra}`, 160)
    return {
      ...base,
      ...(total < MIN_ITEMS_LISTA && fueraDelIndice),
      title,
      description,
      openGraph: { title, description, url, ...localeOg(idioma) },
      twitter: { card: 'summary', title, description },
    }
  } catch {
    return base
  }
}
