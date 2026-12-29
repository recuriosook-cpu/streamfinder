'use client'

import { useEffect, useState } from 'react'
import { useRouter } from '@/components/useRouter'
import Link from '@/components/Enlace'
import { ArrowLeft, Lock, Eye, EyeOff } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { toast } from 'sonner'
import { useIdioma, useTr } from '@/components/useIdioma'
import { tr, type Idioma } from '@/lib/idioma'
import type { AuthError } from '@supabase/supabase-js'

function PasswordInput({
  label, value, onChange, placeholder,
}: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [show, setShow] = useState(false)
  return (
    <div>
      <label className="text-xs font-medium text-[#A0A0B0] uppercase tracking-wider block mb-1.5">
        {label}
      </label>
      <div className="relative">
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder ?? '••••••••'}
          className="w-full bg-[#1C1C27] border border-[#2A2A3A] text-white text-sm rounded-lg px-3 py-2.5 pr-10 outline-none placeholder-zinc-600 focus:ring-1 focus:ring-[#FFFD02]"
        />
        <button
          type="button"
          onClick={() => setShow(v => !v)}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 transition-colors"
        >
          {show ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
      </div>
    </div>
  )
}

function validate(newPass: string, confirm: string, idioma: Idioma): string | null {
  if (newPass.length < 8) return tr(idioma, 'La nueva contraseña debe tener al menos 8 caracteres.', 'A nova senha deve ter pelo menos 8 caracteres.', 'Your new password must be at least 8 characters long.')
  if (!/[A-Z]/.test(newPass)) return tr(idioma, 'Debe incluir al menos una mayúscula.', 'Deve incluir pelo menos uma letra maiúscula.', 'It must include at least one uppercase letter.')
  if (!/[0-9]/.test(newPass)) return tr(idioma, 'Debe incluir al menos un número.', 'Deve incluir pelo menos um número.', 'It must include at least one number.')
  if (newPass !== confirm) return tr(idioma, 'Las contraseñas no coinciden.', 'As senhas não coincidem.', "Passwords don't match.")
  return null
}

/** Lo que contesta Supabase viene en inglés: en portugués y en inglés va un texto propio para lo que puede pasar acá. */
function mensajeDe(error: AuthError, idioma: Idioma): string {
  if (idioma === 'es') return error.message
  if (error.code === 'same_password') return tr(idioma, '', 'A nova senha precisa ser diferente da atual.', 'Your new password must be different from your current one.')
  if (error.code === 'weak_password') return tr(idioma, '', 'Essa senha é muito fraca. Escolha outra.', 'That password is too weak. Choose another one.')
  if (error.status === 429 || error.code?.startsWith('over_')) return tr(idioma, '', 'Foram muitas tentativas seguidas. Espere um minuto e tente de novo.', 'Too many attempts in a row. Wait a minute and try again.')
  return tr(idioma, '', 'Não conseguimos mudar a senha. Tente de novo.', "We couldn't change your password. Please try again.")
}

export default function CambiarContrasenaPage() {
  const router = useRouter()
  const supabase = createClient()
  const idioma = useIdioma()
  const t = useTr()

  const [loading, setLoading]     = useState(true)
  const [isOAuth, setIsOAuth]     = useState(false)
  const [email, setEmail]         = useState('')
  const [current, setCurrent]     = useState('')
  const [newPass, setNewPass]     = useState('')
  const [confirm, setConfirm]     = useState('')
  const [error, setError]         = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // For OAuth users who want to set a password for the first time
  const [oauthNewPass,  setOauthNewPass]  = useState('')
  const [oauthConfirm, setOauthConfirm] = useState('')
  const [oauthError,   setOauthError]   = useState<string | null>(null)
  const [oauthBusy,    setOauthBusy]    = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) { router.push('/auth'); return }
      const provider = (data.user.app_metadata?.provider as string | undefined) ?? 'email'
      setIsOAuth(provider !== 'email')
      setEmail(data.user.email ?? '')
      setLoading(false)
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const validationError = validate(newPass, confirm, idioma)
    if (validationError) { setError(validationError); return }
    setError(null)
    setSubmitting(true)

    // Re-authenticate with current password
    const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password: current })
    if (signInErr) {
      setError(t('Contraseña actual incorrecta.', 'Senha atual incorreta.', 'Your current password is incorrect.'))
      setSubmitting(false)
      return
    }

    // Update password
    const { error: updateErr } = await supabase.auth.updateUser({ password: newPass })
    if (updateErr) {
      setError(mensajeDe(updateErr, idioma))
      setSubmitting(false)
      return
    }

    toast.success(t('¡Contraseña actualizada!', 'Senha atualizada!', 'Password updated!'))
    router.push('/ajustes')
  }

  async function handleOAuthSetPassword(e: React.FormEvent) {
    e.preventDefault()
    const validationError = validate(oauthNewPass, oauthConfirm, idioma)
    if (validationError) { setOauthError(validationError); return }
    setOauthError(null)
    setOauthBusy(true)
    const { error: updateErr } = await supabase.auth.updateUser({ password: oauthNewPass })
    if (updateErr) {
      setOauthError(mensajeDe(updateErr, idioma))
      setOauthBusy(false)
      return
    }
    toast.success(t('¡Contraseña configurada!', 'Senha configurada!', 'Password set!'))
    router.push('/ajustes')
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

        <div className="flex items-center gap-3 mb-8">
          <Link href="/ajustes" className="text-zinc-400 hover:text-white transition-colors">
            <ArrowLeft size={20} />
          </Link>
          <h1 className="text-2xl font-bold text-white">{t('Cambiar contraseña', 'Mudar senha', 'Change password')}</h1>
        </div>

        {isOAuth ? (
          <div className="space-y-6">
            <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5">
              <div className="flex items-start gap-3 mb-4">
                <Lock size={18} className="text-[#A0A0B0] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-white">{t('Iniciaste sesión con Google / Facebook', 'Você entrou com Google / Facebook', 'You signed in with Google / Facebook')}</p>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    {t(
                      'Tu cuenta no tiene contraseña porque la creaste con un proveedor externo. Si querés configurar una contraseña adicional para poder iniciar sesión también con email, podés hacerlo acá.',
                      'Sua conta não tem senha porque você a criou com um provedor externo. Se quiser configurar uma senha para poder entrar também com e-mail, dá para fazer isso aqui.',
                      "Your account doesn't have a password because you created it through another service. If you'd also like to sign in with your email, you can set a password here.",
                    )}
                  </p>
                </div>
              </div>

              <form onSubmit={handleOAuthSetPassword} className="space-y-4">
                  <PasswordInput label={t('Nueva contraseña', 'Nova senha', 'New password')} value={oauthNewPass} onChange={setOauthNewPass} />
                  <PasswordInput label={t('Confirmar contraseña', 'Confirmar senha', 'Confirm password')} value={oauthConfirm} onChange={setOauthConfirm} />

                  {oauthError && (
                    <p className="text-xs text-red-400 bg-red-950/30 border border-red-900/40 rounded-lg px-3 py-2">
                      {oauthError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={oauthBusy || !oauthNewPass || !oauthConfirm}
                    className="w-full py-2.5 rounded-lg bg-[#FFFD02] hover:bg-[#E5EB00] text-black text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {oauthBusy ? t('Configurando...', 'Configurando...', 'Setting up...') : t('Configurar contraseña', 'Configurar senha', 'Set password')}
                  </button>
                </form>
            </div>
          </div>
        ) : (
          <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5">
              <form onSubmit={handleSubmit} className="space-y-4">
                <PasswordInput label={t('Contraseña actual', 'Senha atual', 'Current password')} value={current} onChange={setCurrent} />
                <PasswordInput label={t('Nueva contraseña', 'Nova senha', 'New password')} value={newPass} onChange={setNewPass} />
                <PasswordInput label={t('Confirmar nueva contraseña', 'Confirmar nova senha', 'Confirm new password')} value={confirm} onChange={setConfirm} />

                <ul className="text-[11px] text-zinc-600 space-y-0.5 pt-1">
                  <li className={newPass.length >= 8 ? 'text-green-500' : ''}>{t('• Mínimo 8 caracteres', '• Mínimo de 8 caracteres', '• At least 8 characters')}</li>
                  <li className={/[A-Z]/.test(newPass) ? 'text-green-500' : ''}>{t('• Al menos una mayúscula', '• Pelo menos uma letra maiúscula', '• At least one uppercase letter')}</li>
                  <li className={/[0-9]/.test(newPass) ? 'text-green-500' : ''}>{t('• Al menos un número', '• Pelo menos um número', '• At least one number')}</li>
                  <li className={newPass && newPass === confirm ? 'text-green-500' : ''}>{t('• Las contraseñas coinciden', '• As senhas coincidem', '• Passwords match')}</li>
                </ul>

                {error && (
                  <p className="text-xs text-red-400 bg-red-950/30 border border-red-900/40 rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || !current || !newPass || !confirm}
                  className="w-full py-2.5 rounded-lg bg-[#FFFD02] hover:bg-[#E5EB00] text-black text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {submitting ? t('Cambiando...', 'Mudando...', 'Changing...') : t('Cambiar contraseña', 'Mudar senha', 'Change password')}
                </button>
              </form>
          </div>
        )}
      </div>
    </div>
  )
}
