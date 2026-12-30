'use client'

import { useEffect, useState } from 'react'
import { useRouter } from '@/components/useRouter'
import Link from '@/components/Enlace'
import {
  User, Lock, Shield, Globe, Bell, Download, Upload,
  FileText, HelpCircle, LogOut, Trash2, ChevronRight, X, RotateCcw, Tv, Languages,
} from 'lucide-react'
import { createClient } from '@/lib/supabase'
import CountrySelector from '@/components/CountrySelector'
import { useIdioma, useTr } from '@/components/useIdioma'
import { rutaEn, type Idioma } from '@/lib/idioma'
import { recordarIdioma } from '@/lib/idioma-elegido'

function SectionHeader({ label }: { label: string }) {
  return (
    <p className="px-1 mb-1 text-[11px] font-semibold text-[#A0A0B0] uppercase tracking-widest">
      {label}
    </p>
  )
}

function ComingSoonBadge() {
  const t = useTr()
  return (
    <span className="text-[10px] font-medium bg-[#2A2A3A] text-[#A0A0B0] px-2 py-0.5 rounded-full shrink-0">
      {t('Próximamente', 'Em breve', 'Coming soon')}
    </span>
  )
}

const IDIOMAS: { id: Idioma; nombre: string; lang: string }[] = [
  { id: 'es', nombre: 'Español', lang: 'es' },
  { id: 'en', nombre: 'English', lang: 'en' },
  { id: 'pt', nombre: 'Português', lang: 'pt-BR' },
]

/**
 * Elegir el idioma del sitio. Como `components/CambiarIdioma.tsx`: guarda la
 * elección y carga esta página de nuevo en ese idioma (de ahí el `<a>`).
 */
function FilaIdioma() {
  const actual = useIdioma()
  const t = useTr()
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <span className="shrink-0 text-[#A0A0B0]"><Languages size={16} /></span>
      <span className="flex-1 text-sm font-medium text-zinc-300">{t('Idioma', 'Idioma', 'Language')}</span>
      <div className="flex rounded-lg bg-[#1C1C27] p-0.5">
        {IDIOMAS.map(({ id, nombre, lang }) => (
          <a
            key={id}
            href={rutaEn(id, '/ajustes') ?? '/ajustes'}
            hrefLang={lang}
            lang={lang}
            aria-current={id === actual ? 'true' : undefined}
            onClick={() => recordarIdioma(id)}
            onAuxClick={() => recordarIdioma(id)}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
              id === actual ? 'bg-[#FFFD02] text-black' : 'text-[#A0A0B0] hover:text-white'
            }`}
          >
            {nombre}
          </a>
        ))}
      </div>
    </div>
  )
}

function SettingsRow({
  icon,
  label,
  value,
  onClick,
  href,
  danger,
  comingSoon,
}: {
  icon: React.ReactNode
  label: string
  value?: string
  onClick?: () => void
  href?: string
  danger?: boolean
  comingSoon?: boolean
}) {
  if (comingSoon) {
    return (
      <div className="flex items-center gap-3 px-4 py-3.5 rounded-xl opacity-60 cursor-not-allowed text-zinc-300">
        <span className="shrink-0 text-[#A0A0B0]">{icon}</span>
        <span className="flex-1 text-sm font-medium">{label}</span>
        <ComingSoonBadge />
      </div>
    )
  }

  const inner = (
    <div
      className={`flex items-center gap-3 px-4 py-3.5 rounded-xl transition-colors cursor-pointer ${
        danger
          ? 'hover:bg-red-950/30 text-red-400 hover:text-red-300'
          : 'hover:bg-[#1C1C27] text-zinc-300 hover:text-white'
      }`}
    >
      <span className={`shrink-0 ${danger ? 'text-red-400' : 'text-[#A0A0B0]'}`}>{icon}</span>
      <span className="flex-1 text-sm font-medium">{label}</span>
      {value && <span className="text-xs text-[#A0A0B0] mr-1">{value}</span>}
      {!value && <ChevronRight size={14} className="text-[#A0A0B0] shrink-0" />}
    </div>
  )

  if (href) return <Link href={href}>{inner}</Link>
  return <button className="w-full text-left" onClick={onClick}>{inner}</button>
}

export default function AjustesPage() {
  const router = useRouter()
  const supabase = createClient()
  const t = useTr()
  /** Lo que hay que escribir para borrar la cuenta. */
  const palabraClave = t('ELIMINAR', 'EXCLUIR', 'DELETE')

  const [loading, setLoading] = useState(true)
  const [username, setUsername] = useState<string | null>(null)

  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteSuccess, setDeleteSuccess] = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) { router.push('/auth'); return }
      supabase.from('profiles').select('username').eq('id', data.user.id).maybeSingle()
        .then(({ data: p }) => { setUsername(p?.username ?? null); setLoading(false) })
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    router.push('/')
  }

  const handleDeleteAccount = async () => {
    setDeleteLoading(true)
    setDeleteError(null)
    try {
      const res = await fetch('/api/delete-account', { method: 'POST' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || `Error ${res.status}`)
      setDeleteSuccess(true)
      setTimeout(async () => {
        await supabase.auth.signOut()
        router.push('/')
      }, 2000)
    } catch (err) {
      // Lo que contesta el servidor está en castellano.
      const enCastellano = err instanceof Error ? err.message : 'Error desconocido'
      setDeleteError(t(enCastellano, 'Não conseguimos excluir a conta. Tente de novo ou escreva para o suporte.', "We couldn't delete your account. Please try again or contact support."))
      setDeleteLoading(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0A0A0F] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-[#FFFD02] border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#0A0A0F]">
      <div className="max-w-lg mx-auto px-4 py-8">

        {/* Header */}
        <h1 className="text-2xl font-bold text-white mb-8">{t('Ajustes', 'Ajustes', 'Settings')}</h1>

        <div className="space-y-6">

          {/* CUENTA */}
          <div>
            <SectionHeader label={t('Cuenta', 'Conta', 'Account')} />
            <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl overflow-hidden divide-y divide-[#2A2A3A]/50">
              <SettingsRow
                icon={<User size={16} />}
                label={t('Editar perfil', 'Editar perfil', 'Edit profile')}
                href={username ? `/usuario/${username}` : '/profile'}
              />
              <SettingsRow
                icon={<RotateCcw size={16} />}
                label={t('Repetir onboarding', 'Refazer a configuração inicial', 'Redo onboarding')}
                href="/onboarding?force=true"
              />
              <SettingsRow
                icon={<Lock size={16} />}
                label={t('Cambiar contraseña', 'Mudar senha', 'Change password')}
                href="/ajustes/contrasena"
              />
              <SettingsRow
                icon={<Shield size={16} />}
                label={t('Privacidad', 'Privacidade', 'Privacy')}
                comingSoon
              />
            </div>
          </div>

          {/* PREFERENCIAS */}
          <div>
            <SectionHeader label={t('Preferencias', 'Preferências', 'Preferences')} />
            <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl overflow-hidden divide-y divide-[#2A2A3A]/50">
              {/* País — inline CountrySelector */}
              <div className="flex items-center gap-3 px-4 py-3.5">
                <span className="shrink-0 text-[#A0A0B0]"><Globe size={16} /></span>
                <span className="flex-1 text-sm font-medium text-zinc-300">{t('País', 'País', 'Country')}</span>
                <CountrySelector variant="full" align="right" />
              </div>
              <FilaIdioma />
              <SettingsRow
                icon={<Tv size={16} />}
                label={t('Mis plataformas', 'Minhas plataformas', 'My services')}
                href="/ajustes/plataformas"
              />
              <SettingsRow
                icon={<Bell size={16} />}
                label={t('Notificaciones', 'Notificações', 'Notifications')}
                href="/ajustes/notificaciones"
              />
            </div>
          </div>

          {/* DATOS */}
          <div>
            <SectionHeader label={t('Datos', 'Dados', 'Data')} />
            <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl overflow-hidden divide-y divide-[#2A2A3A]/50">
              <SettingsRow
                icon={<Download size={16} />}
                label={t('Importar desde Letterboxd, Sofa Time o IMDb', 'Importar do Letterboxd, Sofa Time ou IMDb', 'Import from Letterboxd, Sofa Time or IMDb')}
                href="/importar"
              />
              <SettingsRow
                icon={<Upload size={16} />}
                label={t('Exportar mis datos', 'Exportar meus dados', 'Export my data')}
                href="/ajustes/exportar"
              />
            </div>
          </div>

          {/* INFORMACIÓN */}
          <div>
            <SectionHeader label={t('Información', 'Informações', 'About')} />
            <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl overflow-hidden divide-y divide-[#2A2A3A]/50">
              <SettingsRow icon={<FileText size={16} />} label={t('Política de privacidad', 'Política de privacidade', 'Privacy Policy')} href="/privacidad" />
              <SettingsRow icon={<FileText size={16} />} label={t('Términos y condiciones', 'Termos e condições', 'Terms of Service')} href="/terminos" />
              <SettingsRow icon={<HelpCircle size={16} />} label={t('Soporte', 'Suporte', 'Support')} href="/soporte" />
              <div className="flex items-center gap-3 px-4 py-3.5 text-zinc-500">
                <span className="shrink-0"><FileText size={16} /></span>
                <span className="flex-1 text-sm">{t('Versión', 'Versão', 'Version')}</span>
                <span className="text-xs text-[#A0A0B0]">Glynbox v1.0.0</span>
              </div>
            </div>
          </div>

          {/* ZONA DE PELIGRO */}
          <div>
            <SectionHeader label={t('Zona de peligro', 'Zona de perigo', 'Danger zone')} />
            <div className="bg-[#13131A] border border-red-900/40 rounded-2xl overflow-hidden divide-y divide-red-900/20">
              <SettingsRow
                icon={<LogOut size={16} />}
                label={t('Cerrar sesión', 'Sair', 'Sign out')}
                onClick={handleSignOut}
                danger
              />
              <SettingsRow
                icon={<Trash2 size={16} />}
                label={t('Eliminar cuenta', 'Excluir conta', 'Delete account')}
                onClick={() => { setShowDeleteModal(true); setDeleteConfirm(''); setDeleteError(null); setDeleteSuccess(false) }}
                danger
              />
            </div>
          </div>

        </div>
      </div>

      {/* Delete account modal */}
      {showDeleteModal && (
        <div
          className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget && !deleteLoading) setShowDeleteModal(false) }}
        >
          <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#2A2A3A]">
              <p className="text-sm font-semibold text-red-400">{t('¿Eliminar tu cuenta?', 'Excluir sua conta?', 'Delete your account?')}</p>
              {!deleteLoading && (
                <button onClick={() => setShowDeleteModal(false)} className="text-[#A0A0B0] hover:text-white transition-colors">
                  <X size={18} />
                </button>
              )}
            </div>

            <div className="px-5 py-5 space-y-4">
              {deleteSuccess ? (
                <div className="text-center py-4">
                  <p className="text-green-400 font-semibold text-sm">{t('Cuenta eliminada', 'Conta excluída', 'Account deleted')}</p>
                  <p className="text-[#A0A0B0] text-xs mt-1">{t('Redirigiendo...', 'Redirecionando...', 'Redirecting...')}</p>
                </div>
              ) : (
                <>
                  <p className="text-sm text-zinc-300 leading-relaxed">
                    {t(
                      <>
                        Esta acción <strong className="text-white">NO se puede deshacer</strong>. Se eliminarán permanentemente:
                        tu perfil, reseñas, comentarios, listas, películas vistas, watchlist, favoritos, calificaciones, seguidos,
                        seguidores y notificaciones.
                      </>,
                      <>
                        Esta ação <strong className="text-white">NÃO pode ser desfeita</strong>. Serão excluídos para sempre:
                        seu perfil, resenhas, comentários, listas, filmes vistos, Ver depois, favoritos, notas, quem você segue,
                        seguidores e notificações.
                      </>,
                      <> This <strong className="text-white">CANNOT be undone</strong>. The following will be permanently deleted: your profile, reviews, comments, lists, watched titles, watchlist, favorites, ratings, following, followers, and notifications. </>,
                    )}
                  </p>

                  <div>
                    <label className="text-xs text-[#A0A0B0] mb-1.5 block">
                      {t('Para confirmar, escribí', 'Para confirmar, digite', 'To confirm, type')} <strong className="text-white font-mono">{palabraClave}</strong>
                    </label>
                    <input
                      value={deleteConfirm}
                      onChange={e => setDeleteConfirm(e.target.value)}
                      placeholder={palabraClave}
                      disabled={deleteLoading}
                      className="w-full bg-[#1C1C27] border border-[#2A2A3A] text-white text-sm rounded-lg px-3 py-2.5 outline-none placeholder-zinc-600 focus:ring-1 focus:ring-red-500 font-mono disabled:opacity-50"
                    />
                  </div>

                  {deleteError && (
                    <p className="text-xs text-red-400 bg-red-950/30 border border-red-900/40 rounded-lg px-3 py-2">
                      {deleteError}
                    </p>
                  )}

                  <div className="flex gap-3 pt-1">
                    <button
                      onClick={() => setShowDeleteModal(false)}
                      disabled={deleteLoading}
                      className="flex-1 py-2.5 rounded-lg border border-[#2A2A3A] text-sm text-zinc-300 hover:text-white hover:border-zinc-500 transition-colors disabled:opacity-50"
                    >
                      {t('Cancelar', 'Cancelar', 'Cancel')}
                    </button>
                    <button
                      onClick={handleDeleteAccount}
                      disabled={deleteConfirm !== palabraClave || deleteLoading}
                      className="flex-1 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-sm text-white font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                    >
                      {deleteLoading ? (
                        <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> {t('Eliminando...', 'Excluindo...', 'Deleting...')}</>
                      ) : (
                        t('Eliminar definitivamente', 'Excluir definitivamente', 'Delete permanently')
                      )}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
