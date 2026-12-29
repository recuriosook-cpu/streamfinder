import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { detectarDispositivo } from '@/lib/device'
import { alternativasDe, tr, localeOg, type Idioma } from '@/lib/idioma'
import { campanaDeSrc } from '@/lib/tiendas'
import { obtenerPostersPopulares } from './posters'
import DescargarClient from './DescargarClient'

/** La landing en castellano (`/descargar`) o en portugués (`/pt/descargar`). El porqué de todo está en `page.tsx`. */
export function metadataDescargar(idioma: Idioma): Metadata {
  const t = (es: string, pt: string, en: string) => tr(idioma, es, pt, en)
  const url = t('https://www.glynbox.com/descargar', 'https://www.glynbox.com/pt/descargar', 'https://www.glynbox.com/en/descargar')
  return {
    title: t('Descargá Glynbox — Encontrá dónde ver cualquier peli o serie', 'Baixe o Glynbox — Encontre onde assistir qualquer filme ou série', 'Get Glynbox — Find where to watch any movie or show'),
    description: t(
      'Encontrá dónde ver cualquier película o serie en tu país. Gratis. Descargá la app de Glynbox o entrá desde el navegador.',
      'Encontre onde assistir qualquer filme ou série no seu país. Grátis. Baixe o app do Glynbox ou entre pelo navegador.',
      'Find where to watch any movie or show in your country. Free. Get the Glynbox app or use it in your browser.',
    ),
    alternates: { canonical: url, languages: alternativasDe('/descargar') },
    openGraph: {
      type: 'website',
      url,
      siteName: 'Glynbox',
      ...localeOg(idioma),
      title: t('¿No sabés qué ver hoy?', 'Não sabe o que ver hoje?', 'Not sure what to watch today?'),
      description: t('Encontrá dónde ver cualquier peli o serie en tu país. Gratis.', 'Encontre onde assistir qualquer filme ou série no seu país. Grátis.', 'Find where to watch any movie or show in your country. Free.'),
      images: [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Glynbox' }],
    },
  }
}

export interface Props {
  searchParams: Promise<{ src?: string | string[] }>
}

export default async function ContenidoDescargar({ searchParams, idioma }: Props & { idioma: Idioma }) {
  // En paralelo: el veredicto del user-agent no depende de los posters ni al
  // revés, y encadenarlos sumaría la espera de TMDB a la de los headers.
  const [cabeceras, posters, query] = await Promise.all([
    headers(),
    obtenerPostersPopulares(idioma),
    searchParams,
  ])

  const dispositivo = detectarDispositivo(cabeceras.get('user-agent'))

  return (
    <>
      {/*
        Las imágenes del mosaico salen de otro dominio, así que sin esto el
        navegador recién abre la conexión —DNS, TCP y TLS— cuando encuentra el
        primer `<img>`. React 19 lo sube solo al `<head>`.
      */}
      <link rel="preconnect" href="https://image.tmdb.org" />
      <DescargarClient
        dispositivoInicial={dispositivo}
        posters={posters}
        campana={campanaDeSrc(query.src)}
      />
    </>
  )
}
