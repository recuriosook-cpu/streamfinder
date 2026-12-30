'use client'

import Link from '@/components/Enlace'
import { BadgesTiendas } from './BadgesTiendas'
import { ALL_PLATFORMS } from '@/lib/providers'
import { nombreGenero } from '@/app/generos/[id]/genre-constants'
import { useIdioma, useTr } from './useIdioma'
import { SelectorIdioma } from './CambiarIdioma'

function XIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.748l7.73-8.835L1.254 2.25H8.08l4.261 5.635L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z" />
    </svg>
  )
}

function InstagramIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

function TikTokIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
      <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.69a8.18 8.18 0 004.77 1.52V6.76a4.85 4.85 0 01-1-.07z" />
    </svg>
  )
}

/** Las más usadas en Argentina y Latinoamérica. */
const PLATAFORMAS_FOOTER = ALL_PLATFORMS.filter(p =>
  ['netflix', 'amazon-prime', 'disney-plus', 'max', 'paramount-plus', 'apple-tv-plus', 'mercado-play', 'crunchyroll'].includes(p.slug))
const GENEROS_FOOTER = [28, 35, 18, 27, 878, 16, 10749, 99]

const COL_TITLE = 'text-[13px] font-semibold uppercase tracking-wider mb-4'
const NAV_LINK  = 'text-[#A0A0B0] hover:text-white transition-colors text-sm leading-relaxed'

export default function Footer() {
  const idioma = useIdioma()
  const t = useTr()
  return (
    <footer className="bg-[#0A0A0F] border-t border-[#2A2A3A]">
      <div className="max-w-7xl mx-auto px-4 pt-12 pb-6">

        {/* Marca arriba a todo el ancho en celular; cinco columnas en compu. */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-10 mb-10">

          {/* Col 1 — Brand */}
          <div className="col-span-2 sm:col-span-4 lg:col-span-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="Glynbox" style={{ height: '32px', width: 'auto', objectFit: 'contain' }} className="mb-4" />
            <p className="text-[#A0A0B0] text-sm leading-relaxed mb-5">
              {t('La comunidad de cine y series más activa de habla hispana.', 'A comunidade de quem ama filmes e séries.', 'The community for people who love movies and TV.')}
            </p>
            <div className="flex items-center gap-3">
              {[
                { label: 'X (Twitter)', href: 'https://x.com/glynboxapp',                   icon: <XIcon /> },
                { label: 'Instagram',  href: 'https://www.instagram.com/glynbox.app', icon: <InstagramIcon /> },
                { label: 'TikTok',     href: 'https://www.tiktok.com/@glynboxapp',    icon: <TikTokIcon /> },
              ].map(s => (
                <a
                  key={s.href}
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={s.label}
                  className="text-[#A0A0B0] hover:text-[#FFFD02] transition-colors"
                >
                  {s.icon}
                </a>
              ))}
            </div>

            {/*
              Badges de las tiendas: App Store en iPhone y iPad, Google Play en
              Android, los dos en la computadora (ver `BadgesTiendas`). En
              todas las páginas, a diferencia de la barra inferior, que es solo
              de celular y de una sola vez.

              Quedan visualmente un poco metidos hacia adentro respecto del
              logo de arriba, y está bien así: es el espacio libre obligatorio
              de cada badge (el de Google lo trae adentro del PNG, el de Apple
              lo pone su padding). Corregir esa sangría con un margen negativo
              sería meter el layout dentro de ese espacio, que es justo lo que
              las condiciones de uso de los dos piden no hacer.
            */}
            <div className="mt-6">
              <BadgesTiendas alinear="inicio" />
            </div>
          </div>

          {/* Col 2 — Glynbox links */}
          <div>
            <p className={COL_TITLE} style={{ color: '#FFFD02' }}>Glynbox</p>
            <ul className="space-y-2.5">
              {[
                // Sólo en castellano: no tienen versión en los otros idiomas.
                ...(idioma === 'es' ? [{ label: 'Noticias', href: '/noticias' }] : []),
                { label: t('Guías', 'Guias', 'Guides'),           href: '/guias'       },
                { label: t('Listas', 'Listas', 'Lists'),          href: '/listas'      },
                { label: t('Comunidad', 'Comunidade', 'Community'),       href: '/comunidad'   },
                { label: t('Qué ver', 'O que ver', 'What to watch'),         href: '/que-ver'     },
                { label: t('Estrenos de la semana', 'Estreias da semana', 'New this week'), href: '/estrenos' },
                { label: t('Sobre Glynbox', 'Sobre o Glynbox', 'About Glynbox'),   href: '/sobre'       },
                { label: t('Anunciantes', 'Anunciantes', 'Advertise'),     href: '/anunciantes' },
              ].map(l => (
                <li key={l.href}>
                  <Link href={l.href} className={NAV_LINK}>{l.label}</Link>
                </li>
              ))}
            </ul>
          </div>

          {/*
            Plataformas y géneros: en todas las páginas, para que Google llegue
            desde cualquier lado a las páginas que reúnen fichas (antes sólo se
            llegaba a /platform desde el buscador, y a /generos desde las fichas).
          */}
          <div>
            <p className={COL_TITLE} style={{ color: '#FFFD02' }}>{t('Plataformas', 'Plataformas', 'Services')}</p>
            <ul className="space-y-2.5">
              {PLATAFORMAS_FOOTER.map(p => (
                <li key={p.slug}>
                  <Link prefetch={false} href={`/platform/${p.slug}`} className={NAV_LINK}>{p.name}</Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className={COL_TITLE} style={{ color: '#FFFD02' }}>{t('Géneros', 'Gêneros', 'Genres')}</p>
            <ul className="space-y-2.5">
              {GENEROS_FOOTER.map(id => (
                <li key={id}>
                  <Link prefetch={false} href={`/generos/${id}`} className={NAV_LINK}>{nombreGenero(id, idioma)}</Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 3 — Support links */}
          <div>
            <p className={COL_TITLE} style={{ color: '#FFFD02' }}>{t('Ayuda', 'Ajuda', 'Help')}</p>
            <ul className="space-y-2.5">
              {[
                { label: t('Soporte', 'Suporte', 'Support'),    href: '/soporte'                     },
                { label: t('Privacidad', 'Privacidade', 'Privacy'), href: '/privacidad'                  },
                { label: t('Términos', 'Termos', 'Terms'),   href: '/terminos'                    },
                { label: t('Contacto', 'Contato', 'Contact'),   href: '/contacto'                    },
              ].map(l => (
                <li key={l.href}>
                  <Link href={l.href} className={NAV_LINK}>{l.label}</Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Divider + copyright */}
        <div className="border-t border-[#2A2A3A] pt-6">
          <SelectorIdioma />
          <p className="text-center text-xs text-[#A0A0B0]">
            {t('© 2026 Glynbox. Todos los derechos reservados.', '© 2026 Glynbox. Todos os direitos reservados.', '© 2026 Glynbox. All rights reserved.')}
          </p>
        </div>
      </div>
    </footer>
  )
}
