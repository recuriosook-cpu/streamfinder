import type { Metadata, Viewport } from 'next'
import './globals.css'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import { CountryProvider } from '@/context/CountryContext'
import AvisoPlataformasPais from '@/components/AvisoPlataformasPais'
import { ConditionalShell } from '@/components/ConditionalShell'
import { PingActive } from '@/components/PingActive'
import { AnalyticsBoot } from '@/components/AnalyticsBoot'
import { PageViewTracker } from '@/components/PageViewTracker'
import { AvisoAppGate } from '@/components/AvisoAppGate'
import { Toaster } from 'sonner'
import { SincronizarIdioma } from '@/components/SincronizarIdioma'
import { itunesPara } from '@/lib/tiendas'

export const viewport: Viewport = {
  themeColor: '#FFFD02',
}

export const metadata: Metadata = {
  metadataBase: new URL('https://www.glynbox.com'),
  // Versiones chicas de `favicon.jpg`, que es de 1000×1000 y pesa 64 KB para
  // mostrarse a 16–32 px: el favicon pasa a 1,2 KB y el de iOS a 2 KB.
  icons: {
    icon: { url: '/favicon-96.png', sizes: '96x96', type: 'image/png' },
    apple: { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
  },
  title: 'Glynbox — Descubrí qué ver hoy',
  description: 'Encontrá películas y series según tu estado de ánimo. Reseñas, recomendaciones personalizadas y comunidad de cinéfilos en Argentina y Latinoamérica.',
  keywords: 'películas, series, streaming, recomendaciones, reseñas, Netflix, Disney+, Amazon Prime, cine, Argentina',
  authors:   [{ name: 'Glynbox' }],
  creator:   'Glynbox',
  publisher: 'Glynbox',
  openGraph: {
    type:        'website',
    locale:      'es_AR',
    url:         'https://www.glynbox.com',
    siteName:    'Glynbox',
    title:       'Glynbox — Descubrí qué ver hoy',
    description: 'Encontrá películas y series según tu estado de ánimo. Reseñas y recomendaciones personalizadas.',
    images: [{ url: 'https://www.glynbox.com/logo.png', width: 1200, height: 630, alt: 'Glynbox' }],
  },
  twitter: {
    card:        'summary_large_image',
    site:        '@glynboxapp',
    creator:     '@glynboxapp',
    title:       'Glynbox — Descubrí qué ver hoy',
    description: 'Encontrá películas y series según tu estado de ánimo. Reseñas y recomendaciones personalizadas.',
    images:      ['https://www.glynbox.com/logo.png'],
  },
  robots: {
    index:     true,
    follow:    true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large' },
  },
  // Sin canonical acá: la heredaban todas las páginas que no definían la suya
  // (guías, reseñas, búsquedas, ids inexistentes) y le decían a Google que eran
  // la portada. Cada página pone la suya; la de la portada está en app/page.tsx.
  manifest: '/manifest.json',
  // El aviso nativo de Safari en iPhone ("Abrir" / "Obtener"), con el Apple ID
  // de la app en App Store Connect. Los demás navegadores ignoran la etiqueta.
  // Acá sin ruta: "Abrir" lleva al inicio. Las fichas lo piden con la suya.
  itunes: itunesPara(),
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <head>
        {/*
          Favicon, apple-touch-icon, manifest y theme-color los emite Next desde
          `metadata` y `viewport`. Repetirlos acá duplicaba las etiquetas y el
          navegador pedía el favicon dos veces.
        */}
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Glynbox" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;700&family=Manrope:wght@400;500;600&family=Inter:wght@400;500&display=swap"
          rel="stylesheet"
        />
        {/* La otra forma de verificación de AdSense, además del script: la lee aunque el script no corra. */}
        <meta name="google-adsense-account" content="ca-pub-7004694054304140" />
        <script
          async
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7004694054304140"
          crossOrigin="anonymous"
        />
        {/* Schema.org: WebSite + SearchAction */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            name: 'Glynbox',
            url: 'https://www.glynbox.com',
            potentialAction: {
              '@type': 'SearchAction',
              target: 'https://www.glynbox.com/search?q={search_term_string}',
              'query-input': 'required name=search_term_string',
            },
          }) }}
        />
        {/* Schema.org: SiteNavigationElement */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            itemListElement: [
              { '@type': 'SiteNavigationElement', position: 1, name: 'Guías',     description: 'Guías editoriales de cine y series curadas por expertos',         url: 'https://www.glynbox.com/guias'     },
              { '@type': 'SiteNavigationElement', position: 2, name: 'Listas',    description: 'Listas de películas y series creadas por la comunidad',            url: 'https://www.glynbox.com/listas'    },
              { '@type': 'SiteNavigationElement', position: 3, name: 'Comunidad', description: 'Reseñas, debates y actividad de cinéfilos',                        url: 'https://www.glynbox.com/comunidad' },
              { '@type': 'SiteNavigationElement', position: 4, name: 'Qué ver',   description: 'Descubrí qué ver hoy según tu estado de ánimo',                   url: 'https://www.glynbox.com/que-ver'   },
            ],
          }) }}
        />
      </head>
      <body className="min-h-screen bg-[#0A0A0F] text-white">
        <CountryProvider>
          <ConditionalShell><Navbar /></ConditionalShell>
          <main>{children}</main>
          <ConditionalShell><Footer /></ConditionalShell>
          <AvisoPlataformasPais />
          <PingActive />
          <SincronizarIdioma />
          <AnalyticsBoot />
          <PageViewTracker />
          {/* Aviso de pantalla completa para bajar la app, en el celular. Reemplazó a la barra inferior. */}
          <ConditionalShell><AvisoAppGate /></ConditionalShell>
          <Toaster theme="dark" position="top-right" richColors />
        </CountryProvider>
      </body>
    </html>
  )
}
