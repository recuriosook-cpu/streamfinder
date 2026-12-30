import type { NextConfig } from "next";
import withPWA from "@ducanh2912/next-pwa";
import createMDX from "@next/mdx";
import { PAGINAS_ESTRENOS } from "./lib/estrenos-paginas";
import { COOKIE_IDIOMA, SECCIONES, type Idioma } from "./lib/idioma";

/**
 * Las páginas con versión en portugués y en inglés, como `source`: la portada
 * y todas las secciones. `auth` va sola (`/auth/callback` no es una página) y
 * en `guias` quedan afuera las imágenes de `public/guias`.
 */
const rutasA = (pre: '/pt' | '/en') => [
  { source: '/', destination: pre },
  { source: `/:seccion(${SECCIONES.join('|')})`, destination: `${pre}/:seccion` },
  { source: '/guias/:slug([^/.]+)', destination: `${pre}/guias/:slug` },
  { source: `/:seccion(${SECCIONES.filter(s => s !== 'auth' && s !== 'guias').join('|')})/:resto+`, destination: `${pre}/:seccion/:resto+` },
]

/** Las que en inglés tienen otro nombre (las de `ES_A_EN` en lib/idioma.ts). Van antes que las generales. */
const CON_NOMBRE_EN = [
  { es: '/tv/:id(\\d+)/temporada/:n(\\d+)', en: '/en/tv/:id(\\d+)/season/:n(\\d+)' },
  { es: '/privacidad', en: '/en/privacy' },
  { es: '/terminos', en: '/en/terms' },
  { es: '/soporte', en: '/en/support' },
  { es: '/eliminar-cuenta', en: '/en/delete-account' },
]
/** Un `source` como `destination`: sin las expresiones de los parámetros. */
const comoDestino = (source: string) => source.replace(/(:\w+)\([^)]*\)/g, '$1')

/** Buscadores, rastreadores y vistas previas: nunca se redirigen, tienen que poder ver cada versión en su dirección. */
const ROBOT = '.*(?:[Bb][Oo][Tt]|[Cc]rawl|[Ss]pider|[Ss]lurp|Google-|-Google|GoogleOther|Google Favicon|Mediapartners|BingPreview|Yeti|ia_archiver|facebookexternalhit|meta-external|WhatsApp/|Lighthouse|[Hh]eadless).*'

/**
 * El idioma de la web, en este orden (nunca según el país ni la IP):
 *
 *   1. El elegido a mano o el guardado en la cuenta: la cookie de
 *      `lib/idioma-elegido.ts` (`pt` a mano, `pt.cuenta` el de la cuenta). Vale
 *      también para los links a una página en otro idioma.
 *   2. Sin cookie, el primer idioma del navegador (`Accept-Language`): portugués
 *      a `/pt`, inglés a `/en`, y cualquier otro en castellano. Sólo desde las
 *      direcciones sin idioma: quien abre un link a `/pt/...` o `/en/...` ve eso.
 *
 * Vercel lo resuelve antes de la CDN, sin ejecutar una función, y la copia de
 * la CDN no cambia.
 */
function redireccionesDeIdioma() {
  const robot = { type: 'header' as const, key: 'user-agent', value: ROBOT }
  const conCookie = (idioma: Idioma, source: string, destination: string) => ({
    source,
    destination: comoDestino(destination),
    has: [{ type: 'cookie' as const, key: COOKIE_IDIOMA, value: `${idioma}(?:\\.cuenta)?` }],
    missing: [robot],
    permanent: false,
  })
  const conNavegador = (source: string, destination: string, idioma: string) => ({
    source,
    destination: comoDestino(destination),
    has: [{ type: 'header' as const, key: 'accept-language', value: `${idioma}(?:[-,;].*)?` }],
    missing: [{ type: 'cookie' as const, key: COOKIE_IDIOMA }, robot],
    permanent: false,
  })
  return [
    // De castellano a portugués y a inglés.
    ...rutasA('/pt').flatMap(r => [conCookie('pt', r.source, r.destination), conNavegador(r.source, r.destination, '[Pp][Tt]')]),
    ...[...CON_NOMBRE_EN.map(r => ({ source: r.es, destination: r.en })), ...rutasA('/en')]
      .flatMap(r => [conCookie('en', r.source, r.destination), conNavegador(r.source, r.destination, '[Ee][Nn]')]),
    // Desde un link en otro idioma, sólo con uno elegido (o el de la cuenta).
    ...CON_NOMBRE_EN.flatMap(r => [
      conCookie('en', `/pt${r.es}`, r.en),
      conCookie('es', r.en, r.es),
      conCookie('pt', r.en, `/pt${r.es}`),
    ]),
    conCookie('es', '/:idioma(pt|en)', '/'),
    conCookie('es', '/:idioma(pt|en)/:resto+', '/:resto+'),
    conCookie('en', '/pt', '/en'),
    conCookie('en', '/pt/:resto+', '/en/:resto+'),
    conCookie('pt', '/en', '/pt'),
    conCookie('pt', '/en/:resto+', '/pt/:resto+'),
  ]
}

const nextConfig: NextConfig = {
  pageExtensions: ['ts', 'tsx', 'js', 'jsx', 'md', 'mdx'],
  // Metadata siempre en el <head>, para todos. Por defecto Next la manda en
  // streaming (al final del <body>) a quien no esté en su lista de bots, y
  // Googlebot no está: le llegaban el <title> y la canonical dentro del body,
  // donde Google ignora la canonical. Además la CDN cachea la ficha sin mirar
  // el user agent, así que según quién la pidiera primero quedaba una versión
  // u otra. Con /.*/ todos reciben el mismo HTML. Cuesta poco: la página
  // espera los mismos datos de TMDB que la metadata.
  htmlLimitedBots: /.*/,
  // Las imágenes de compartir (lib/share-image.tsx) leen las fuentes y el logo
  // del disco en runtime. El rastreo de archivos suele encontrarlos solo; esto
  // lo asegura, porque si faltan cada imagen da 500.
  outputFileTracingIncludes: {
    '/api/share/**': ['./assets/share-fonts/**/*', './public/logo.png', './public/guias/**/*', './content/guides/**/*'],
    '/api/guias/**': ['./public/guias/**/*', './content/guides/**/*'],
    // El texto de las respuestas en guías lleva el título de la guía (`lib/notification-content.ts`).
    '/api/push/**': ['./content/guides/**/*'],
    '/api/notifications/**': ['./content/guides/**/*'],
    // La portada y las fichas son dinámicas y leen las guías del disco en
    // runtime (`lib/portada-contenido.ts`, `lib/guias-relacionadas.ts`).
    '/': ['./content/guides/**/*'],
    '/movie/**': ['./content/guides/**/*'],
    '/tv/**': ['./content/guides/**/*'],
    '/en': ['./content/guides/**/*'],
    '/en/**': ['./content/guides/**/*'],
    '/pt': ['./content/guides/**/*'],
    '/pt/**': ['./content/guides/**/*'],
  },
  async redirects() {
    return [
      // glynbox.com → www, salvo /.well-known/. Antes lo hacía el dominio en
      // Vercel, pero esa redirección corre antes que todo y no admite
      // excepciones: Android no sigue redirecciones al verificar los App Links,
      // así que los links a glynbox.com no abrían la app (Play Console lo
      // marcaba). Ver public/.well-known/README.md.
      {
        source: '/:path((?!\\.well-known/).*)',
        has: [{ type: 'host', value: 'glynbox.com' }],
        destination: 'https://www.glynbox.com/:path',
        permanent: true,
      },
      { source: '/siguiendo', destination: '/comunidad', permanent: true },
      { source: '/pt/siguiendo', destination: '/pt/comunidad', permanent: true },
      { source: '/en/siguiendo', destination: '/en/comunidad', permanent: true },
      // Ids de ficha con ceros adelante (`/movie/027205`) a la URL sin ceros.
      // Acá y no en la página: el `loading.tsx` raíz hace que la página empiece
      // a mandar el HTML (con 200) antes de poder redirigir, y la redirección
      // quedaba en el navegador. Ver `lib/ficha-id.ts`.
      { source: '/:tipo(movie|tv|actor|director)/:ceros(0+):id(\\d+)', destination: '/:tipo/:id', permanent: true },
      { source: '/tv/:ceros(0+):id(\\d+)/temporada/:n', destination: '/tv/:id/temporada/:n', permanent: true },
      { source: '/tv/:id(\\d+)/temporada/:ceros(0+):n(\\d+)', destination: '/tv/:id/temporada/:n', permanent: true },
      // Lo mismo en las fichas en inglés.
      { source: '/en/:tipo(movie|tv|actor|director)/:ceros(0+):id(\\d+)', destination: '/en/:tipo/:id', permanent: true },
      { source: '/en/tv/:ceros(0+):id(\\d+)/season/:n', destination: '/en/tv/:id/season/:n', permanent: true },
      { source: '/en/tv/:id(\\d+)/season/:ceros(0+):n(\\d+)', destination: '/en/tv/:id/season/:n', permanent: true },
      // Y en portugués.
      { source: '/pt/:tipo(movie|tv|actor|director)/:ceros(0+):id(\\d+)', destination: '/pt/:tipo/:id', permanent: true },
      { source: '/pt/tv/:ceros(0+):id(\\d+)/temporada/:n', destination: '/pt/tv/:id/temporada/:n', permanent: true },
      { source: '/pt/tv/:id(\\d+)/temporada/:ceros(0+):n(\\d+)', destination: '/pt/tv/:id/temporada/:n', permanent: true },
      ...redireccionesDeIdioma(),
    ]
  },
  async rewrites() {
    return [
      // public/ no sirve index.html al pedir la carpeta: la página de soporte de
      // Potion Bottle (la que figura en las tiendas) se pide sin el archivo.
      { source: '/potion-bottle', destination: '/potion-bottle/index.html' },
      // Estrenos: sólo las combinaciones de plataforma y país que existen.
      { source: `/estrenos/:pagina((?!(?:${PAGINAS_ESTRENOS.map(p => `${p.plataforma.slug}/${p.pais.slug}`).join('|')})$).+)`, destination: '/_ficha-inexistente' },
      // Fichas con un id que no es un número (`/movie/abc`, `/movie/27205-origen`):
      // a una ruta que no existe, para que salgan con 404 de verdad. Desde la
      // página no se puede, por lo mismo que las redirecciones de arriba.
      { source: '/:tipo(movie|tv|actor|director)/:id((?!\\d+$)[^/]+)', destination: '/_ficha-inexistente' },
      // `(?:/|$)` y no `$`: el `$` mira el final de toda la URL, no del tramo.
      { source: '/:tipo(movie|tv|actor|director)/:id((?!\\d+(?:/|$))[^/]+)/:resto*', destination: '/_ficha-inexistente' },
      { source: '/tv/:id(\\d+)/temporada/:n((?!\\d+$)[^/]+)', destination: '/_ficha-inexistente' },
      // Lo mismo en las fichas en inglés.
      { source: `/en/estrenos/:pagina((?!(?:${PAGINAS_ESTRENOS.map(p => `${p.plataforma.slug}/${p.pais.slug}`).join('|')})$).+)`, destination: '/_ficha-inexistente' },
      { source: '/en/:tipo(movie|tv|actor|director)/:id((?!\\d+$)[^/]+)', destination: '/_ficha-inexistente' },
      { source: '/en/:tipo(movie|tv|actor|director)/:id((?!\\d+(?:/|$))[^/]+)/:resto*', destination: '/_ficha-inexistente' },
      { source: '/en/tv/:id(\\d+)/season/:n((?!\\d+$)[^/]+)', destination: '/_ficha-inexistente' },
      // Y en portugués.
      { source: `/pt/estrenos/:pagina((?!(?:${PAGINAS_ESTRENOS.map(p => `${p.plataforma.slug}/${p.pais.slug}`).join('|')})$).+)`, destination: '/_ficha-inexistente' },
      { source: '/pt/:tipo(movie|tv|actor|director)/:id((?!\\d+$)[^/]+)', destination: '/_ficha-inexistente' },
      { source: '/pt/:tipo(movie|tv|actor|director)/:id((?!\\d+(?:/|$))[^/]+)/:resto*', destination: '/_ficha-inexistente' },
      { source: '/pt/tv/:id(\\d+)/temporada/:n((?!\\d+$)[^/]+)', destination: '/_ficha-inexistente' },
    ]
  },
  async headers() {
    return [
      {
        // Android exige `application/json` para verificar los App Links. Next
        // sirve el archivo desde public/ pero, al no tener extensión conocida
        // en algunos entornos, puede mandarlo como texto plano y la
        // verificación falla sin decir por qué.
        source: '/.well-known/assetlinks.json',
        headers: [{ key: 'Content-Type', value: 'application/json' }],
      },
      {
        // Lo mismo para iOS: el archivo no tiene extensión y Apple lo quiere
        // como JSON. Ver public/.well-known/README.md.
        source: '/.well-known/apple-app-site-association',
        headers: [{ key: 'Content-Type', value: 'application/json' }],
      },
      // Las fichas del catálogo se cachean 24 h en la CDN de Vercel y no con
      // ISR: las escrituras de ISR se cobran y los bots generan fichas nuevas
      // sin parar (ver el comentario de app/movie/[id]/ficha.tsx). Este header
      // sólo lo lee Vercel: no llega al navegador ni a otros CDN.
      // Las fichas en inglés (`/en/...`) y en portugués (`/pt/...`), igual.
      ...['/movie/:id(\\d+)', '/tv/:id(\\d+)', '/tv/:id(\\d+)/temporada/:n(\\d+)', '/actor/:id(\\d+)', '/director/:id(\\d+)',
        '/en/movie/:id(\\d+)', '/en/tv/:id(\\d+)', '/en/tv/:id(\\d+)/season/:n(\\d+)', '/en/actor/:id(\\d+)', '/en/director/:id(\\d+)',
        '/pt/movie/:id(\\d+)', '/pt/tv/:id(\\d+)', '/pt/tv/:id(\\d+)/temporada/:n(\\d+)', '/pt/actor/:id(\\d+)', '/pt/director/:id(\\d+)'].map(source => ({
        source,
        headers: [{ key: 'Vercel-CDN-Cache-Control', value: 'max-age=86400' }],
      })),
      // La ruleta: la lista del Top 250 cambia muy de vez en cuando. Una hora
      // en la CDN (sin ISR), lo mismo que guarda los ítems en el Data Cache.
      ...['/ruleta', '/pt/ruleta', '/en/ruleta'].map(source => ({ source, headers: [{ key: 'Vercel-CDN-Cache-Control', value: 'max-age=3600' }] })),
      // Lo mismo en las personas, sólo en castellano: para el carrusel de noticias
      // (`tagFichaConNoticias` en lib/noticias-publicas.ts).
      ...['/actor/:id(\\d+)', '/director/:id(\\d+)'].map(source => ({ source, headers: [{ key: 'Vercel-Cache-Tag', value: 'ficha-person-:id' }] })),
      // Noticias: 10 minutos en la CDN (sin ISR), con una etiqueta para borrarlas al
      // publicar, editar o borrar (`TAG_NOTICIAS` en lib/noticias-publicas.ts).
      ...['/noticias', '/noticias/:slug', '/sitemap-noticias.xml'].map(source => ({
        source,
        headers: [{ key: 'Vercel-CDN-Cache-Control', value: 'max-age=600' }, { key: 'Vercel-Cache-Tag', value: 'noticias' }],
      })),
      // El Wrapped: 10 minutos en la CDN (sin ISR). En diciembre los datos cambian
      // mientras la gente marca lo que ve. Ver app/wrapped/[usuario]/[anio]/wrapped.tsx.
      ...['/wrapped/:usuario/:anio(\\d{4})', '/en/wrapped/:usuario/:anio(\\d{4})', '/pt/wrapped/:usuario/:anio(\\d{4})'].map(source => ({
        source,
        headers: [{ key: 'Vercel-CDN-Cache-Control', value: 'max-age=600' }],
      })),
      // La etiqueta de la ficha de cada película y serie, para poder borrar su
      // copia de la CDN (`tagFicha` en lib/creator-recommendations.ts): el
      // panel de recomendaciones la purga al cargar o borrar una.
      // Las versiones en inglés y portugués llevan la misma etiqueta: se purgan juntas.
      ...(['movie', 'tv'] as const).flatMap(tipo => [`/${tipo}/:id(\\d+)`, `/en/${tipo}/:id(\\d+)`, `/pt/${tipo}/:id(\\d+)`].map(source => ({
        source,
        headers: [{ key: 'Vercel-Cache-Tag', value: `ficha-${tipo}-:id` }],
      }))),
    ]
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'image.tmdb.org',
        pathname: '/t/p/**',
      },
      {
        // Supabase Storage for user avatars
        protocol: 'https',
        hostname: '*.supabase.co',
      },
      {
        // Flag images
        protocol: 'https',
        hostname: 'flagcdn.com',
      },
    ],
  },
};

const withMDX = createMDX({ extension: /\.mdx?$/ })

export default withMDX(withPWA({
  dest: 'public',
  disable: process.env.NODE_ENV === 'development',
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: true,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  workboxOptions: {
    importScripts: ['/custom-sw.js'] as any,
    runtimeCaching: [
      {
        urlPattern: /^https:\/\/image\.tmdb\.org\/t\/p\/.*/i,
        handler: 'StaleWhileRevalidate',
        options: {
          cacheName: 'tmdb-images',
          expiration: {
            maxEntries: 200,
            maxAgeSeconds: 60 * 60 * 24 * 30,
          },
        },
      },
      {
        urlPattern: /^https:\/\/.+/,
        handler: 'NetworkFirst',
        options: {
          cacheName: 'pages-cache',
          networkTimeoutSeconds: 10,
          expiration: {
            maxEntries: 50,
            maxAgeSeconds: 60 * 60 * 24,
          },
        },
      },
    ],
  },
})(nextConfig))
