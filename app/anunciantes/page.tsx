'use client'

import { useState } from 'react'
import { useTr } from '@/components/useIdioma'

const STATS = [
  { value: '+12.000',  label: 'usuarios activos', labelPt: 'usuários ativos' },
  { value: '+5.000',   label: 'reseñas publicadas', labelPt: 'resenhas publicadas' },
  { value: '+300.000', label: 'títulos disponibles', labelPt: 'títulos disponíveis' },
]

const REASONS = [
  {
    icon: '🎯',
    title: 'Audiencia altamente segmentada',
    titlePt: 'Público altamente segmentado',
    desc: 'Amantes del cine y las series que consumen contenido de forma activa y toman decisiones de compra informadas.',
    descPt: 'Fãs de filmes e séries que consomem conteúdo de forma ativa e tomam decisões de compra bem informadas.',
  },
  {
    icon: '🌎',
    title: 'Presencia en toda Latinoamérica',
    titlePt: 'Presença em toda a América Latina',
    desc: 'Usuarios en Argentina, México, Colombia, Chile, Uruguay y toda la región hispanohablante.',
    descPt: 'Usuários na Argentina, México, Colômbia, Chile, Uruguai e em toda a região de língua espanhola.',
  },
  {
    icon: '📋',
    title: 'Formatos flexibles',
    titlePt: 'Formatos flexíveis',
    desc: 'Banner, contenido patrocinado, newsletter, menciones en redes sociales y más. Adaptamos el formato a tu marca.',
    descPt: 'Banner, conteúdo patrocinado, newsletter, menções nas redes sociais e mais. Adaptamos o formato à sua marca.',
  },
  {
    icon: '📊',
    title: 'Reportes detallados',
    titlePt: 'Relatórios detalhados',
    desc: 'Métricas claras de impresiones, clics y conversiones para que midas el retorno de tu inversión.',
    descPt: 'Métricas claras de impressões, cliques e conversões para você medir o retorno do seu investimento.',
  },
]

const INPUT_CLASS = 'w-full bg-[#1C1C27] border border-[#2A2A3A] focus:border-[#FFFD02] rounded-lg px-4 py-2.5 text-sm text-white placeholder-zinc-600 outline-none transition-colors'
const LABEL_CLASS = 'block text-xs font-medium text-[#A0A0B0] mb-1.5'

export default function AnunciantesPage() {
  const t = useTr()
  const [form, setForm] = useState({ nombre: '', empresa: '', email: '', mensaje: '' })

  const set = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm(prev => ({ ...prev, [field]: e.target.value }))

  const handleSubmit = () => {
    const subject = encodeURIComponent(`${t('Consulta de anunciante', 'Contato de anunciante')} — ${form.empresa || 'Glynbox'}`)
    const body    = encodeURIComponent(
      t(
        `Nombre: ${form.nombre}\nEmpresa: ${form.empresa}\nEmail: ${form.email}\n\nMensaje:\n${form.mensaje}`,
        `Nome: ${form.nombre}\nEmpresa: ${form.empresa}\nE-mail: ${form.email}\n\nMensagem:\n${form.mensaje}`,
      )
    )
    window.open(`mailto:ads@glynbox.com?subject=${subject}&body=${body}`, '_blank')
  }

  const heroSubject = encodeURIComponent(t('Consulta publicitaria — Glynbox', 'Contato publicitário — Glynbox'))
  const heroBody    = encodeURIComponent(t(
    'Hola, me interesa anunciarme en Glynbox.\n\nEmpresa:\nProducto/Servicio:\nPresupuesto estimado:\nMensaje:',
    'Olá, tenho interesse em anunciar no Glynbox.\n\nEmpresa:\nProduto/Serviço:\nOrçamento estimado:\nMensagem:',
  ))

  return (
    <div className="min-h-screen bg-[#0A0A0F] text-white">

      {/* Hero */}
      <section className="max-w-4xl mx-auto px-4 pt-20 pb-16 text-center">
        <span className="inline-block text-xs font-bold px-3 py-1 rounded-full mb-6"
          style={{ background: 'rgba(255,253,2,0.12)', color: '#FFFD02' }}>
          {t('Para marcas y empresas', 'Para marcas e empresas')}
        </span>
        <h1 className="text-4xl sm:text-5xl font-bold leading-tight mb-5">
          {t('Llegá a miles de cinéfilos', 'Alcance milhares de cinéfilos')}<br />{t('en Latinoamérica', 'na América Latina')}
        </h1>
        <p className="text-lg text-[#A0A0B0] max-w-2xl mx-auto mb-10">
          {t('Glynbox es la comunidad de cine y series más activa de habla hispana. Conectá tu marca con una audiencia apasionada y comprometida.', 'O Glynbox é a comunidade de filmes e séries mais ativa em língua espanhola, agora também em português. Conecte sua marca a um público apaixonado e engajado.')}
        </p>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4 max-w-xl mx-auto mb-10">
          {STATS.map(s => (
            <div key={s.label} className="bg-[#13131A] border border-[#2A2A3A] rounded-xl p-4">
              <p className="text-2xl sm:text-3xl font-bold text-[#FFFD02]">{s.value}</p>
              <p className="text-xs text-[#A0A0B0] mt-1">{t(s.label, s.labelPt)}</p>
            </div>
          ))}
        </div>

        <a
          href={`mailto:ads@glynbox.com?subject=${heroSubject}&body=${heroBody}`}
          className="inline-block px-8 py-3.5 rounded-full font-semibold text-black transition-all hover:scale-105"
          style={{ backgroundColor: '#FFFD02' }}
        >
          {t('Contactar al equipo de publicidad', 'Falar com a equipe de publicidade')}
        </a>
      </section>

      {/* Por qué anunciarte */}
      <section className="max-w-4xl mx-auto px-4 pb-16">
        <h2 className="text-2xl font-bold text-center mb-8">{t('¿Por qué anunciarte en Glynbox?', 'Por que anunciar no Glynbox?')}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {REASONS.map(r => (
            <div key={r.title} className="bg-[#13131A] border border-[#2A2A3A] rounded-xl p-6">
              <span className="text-3xl mb-3 block">{r.icon}</span>
              <h3 className="text-base font-bold text-white mb-2">{t(r.title, r.titlePt)}</h3>
              <p className="text-sm text-[#A0A0B0] leading-relaxed">{t(r.desc, r.descPt)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Formulario interactivo */}
      <section className="max-w-2xl mx-auto px-4 pb-20">
        <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-8">
          <h2 className="text-xl font-bold mb-2">{t('Escribinos', 'Fale com a gente')}</h2>
          <p className="text-sm text-[#A0A0B0] mb-6">
            {t('Completá el formulario o envianos un email directamente a', 'Preencha o formulário ou envie um e-mail diretamente para')}{' '}
            <a href="mailto:ads@glynbox.com" className="text-[#FFFD02] hover:underline">
              ads@glynbox.com
            </a>
          </p>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={LABEL_CLASS}>{t('Nombre', 'Nome')}</label>
                <input
                  value={form.nombre}
                  onChange={set('nombre')}
                  placeholder={t('Tu nombre', 'Seu nome')}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Empresa</label>
                <input
                  value={form.empresa}
                  onChange={set('empresa')}
                  placeholder={t('Tu empresa', 'Sua empresa')}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div>
              <label className={LABEL_CLASS}>{t('Email', 'E-mail')}</label>
              <input
                type="email"
                value={form.email}
                onChange={set('email')}
                placeholder={t('tu@empresa.com', 'voce@empresa.com')}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className={LABEL_CLASS}>{t('Mensaje', 'Mensagem')}</label>
              <textarea
                rows={4}
                value={form.mensaje}
                onChange={set('mensaje')}
                placeholder={t('Contanos sobre tu producto y qué tipo de campaña te interesa...', 'Conte sobre o seu produto e que tipo de campanha interessa a você...')}
                className={`${INPUT_CLASS} resize-none`}
              />
            </div>

            <button
              onClick={handleSubmit}
              className="flex items-center justify-center gap-2 w-full py-3 rounded-xl font-semibold text-black transition-all hover:opacity-90 active:scale-95"
              style={{ backgroundColor: '#FFFD02' }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                <polyline points="22,6 12,13 2,6"/>
              </svg>
              {t('Enviar consulta', 'Enviar mensagem')}
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
