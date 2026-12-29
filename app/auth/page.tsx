'use client'

import { useState, useRef, useSyncExternalStore } from 'react'
import { useSearchParams } from 'next/navigation'
import { useRouter } from '@/components/useRouter'
import Link from '@/components/Enlace'
import { Eye, EyeOff } from 'lucide-react'
import type { AuthError } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase'
import { track, resetAnalyticsUser } from '@/lib/analytics'
import type { EventProps } from '@/lib/analytics-events'
import GoogleBotonOficial from '@/components/GoogleBotonOficial'
import { useIdioma, useTr } from '@/components/useIdioma'
import { tr, type Idioma } from '@/lib/idioma'
import { recordarVuelta } from '@/lib/idioma-elegido'
import { navegadorEmbebido, nombreDeApp, abrirEnChromeUrl, type NavegadorEmbebido } from '@/lib/navegador-embebido'

type MotivoFalla = 'ya_existe' | 'clave_debil' | 'email_invalido' | 'demasiados_intentos' | 'otro'

/**
 * Por qué falló el alta con email, en una etiqueta fija.
 *
 * Antes la pantalla mostraba `error.message` tal cual: en inglés ("User
 * already registered") y sin decir qué hacer.
 */
function motivoDe(error: AuthError): MotivoFalla {
  const code = error.code ?? ''
  const msg = error.message.toLowerCase()
  if (code === 'user_already_exists' || code === 'email_exists' || msg.includes('already registered')) return 'ya_existe'
  if (code === 'weak_password' || msg.includes('password')) return 'clave_debil'
  if (code === 'email_address_invalid' || code === 'validation_failed' || msg.includes('invalid')) return 'email_invalido'
  if (error.status === 429 || code.startsWith('over_')) return 'demasiados_intentos'
  return 'otro'
}

const MENSAJE_FALLA: Record<MotivoFalla, string> = {
  ya_existe: 'Ya hay una cuenta con ese email. Iniciá sesión con tu contraseña o con Google.',
  clave_debil: 'La contraseña tiene que tener al menos 6 caracteres.',
  email_invalido: 'Revisá el email: parece que tiene un error.',
  demasiados_intentos: 'Hubo demasiados intentos seguidos. Esperá un minuto y probá de nuevo.',
  otro: 'No pudimos crear la cuenta. Probá de nuevo en un rato.',
}

const MENSAJE_FALLA_PT: Record<MotivoFalla, string> = {
  ya_existe: 'Já existe uma conta com esse e-mail. Entre com sua senha ou com o Google.',
  clave_debil: 'A senha deve ter pelo menos 6 caracteres.',
  email_invalido: 'Confira o e-mail: parece que tem um erro.',
  demasiados_intentos: 'Foram muitas tentativas seguidas. Espere um minuto e tente de novo.',
  otro: 'Não conseguimos criar a conta. Tente de novo daqui a pouco.',
}

const MENSAJE_FALLA_EN: Record<MotivoFalla, string> = {
  ya_existe: "There's already an account with that email. Sign in with your password or with Google.",
  clave_debil: 'Your password must be at least 6 characters long.',
  email_invalido: 'Check your email address: it looks like it has a mistake.',
  demasiados_intentos: 'Too many attempts in a row. Wait a minute and try again.',
  otro: "We couldn't create your account. Try again in a little while.",
}

const mensajeFalla = (motivo: MotivoFalla, idioma: Idioma) => tr(idioma, MENSAJE_FALLA[motivo], MENSAJE_FALLA_PT[motivo], MENSAJE_FALLA_EN[motivo])

/**
 * Aviso para quien llega desde TikTok, Instagram o Facebook: Google no deja
 * entrar desde esos navegadores (ver `lib/navegador-embebido.ts`). En Android
 * ofrece abrir la página en Chrome; en iPhone explica el menú, que es la única
 * salida. El email funciona igual en cualquier navegador.
 */
function AvisoNavegadorEmbebido({ navegador }: { navegador: NavegadorEmbebido }) {
  const t = useTr()
  const app = nombreDeApp(navegador)
  const chrome = useSyncExternalStore(
    sinSuscripcion,
    () => (/android/i.test(navigator.userAgent) ? abrirEnChromeUrl(window.location.href) : null),
    () => null,
  )
  return (
    <div className="bg-[#FFFD02]/10 border border-[#F5A623] text-[#FFF84D] text-sm px-4 py-3 rounded-xl mb-6 leading-relaxed">
      <p>
        {app
          ? t(`Estás en el navegador de ${app}. `, `Você está no navegador do ${app}. `, `You're in ${app}'s browser. `)
          : t('Estás en el navegador de una app. ', 'Você está no navegador de um app. ', "You're in an app's built-in browser. ")}
        {t(
          'Google no deja entrar desde acá: creá la cuenta con email, o abrí Glynbox en tu navegador.',
          'O Google não deixa entrar por aqui: crie a conta com e-mail ou abra o Glynbox no seu navegador.',
          "Google doesn't allow signing in from here: create your account with email, or open Glynbox in your browser.",
        )}
      </p>
      {chrome ? (
        <a
          href={chrome}
          className="inline-block mt-2 font-bold underline"
        >
          {t('Abrir en Chrome', 'Abrir no Chrome', 'Open in Chrome')}
        </a>
      ) : (
        <p className="mt-1 text-[#A0A0B0]">
          {t(
            <>Tocá ··· (arriba a la derecha) y elegí &quot;Abrir en el navegador&quot;.</>,
            <>Toque em ··· (no canto superior direito) e escolha &quot;Abrir no navegador&quot;.</>,
            <>Tap ··· (top right) and choose &quot;Open in browser&quot;.</>,
          )}
        </p>
      )}
    </div>
  )
}

const sinSuscripcion = () => () => {}

/** El navegador embebido, leído sólo en el cliente (en el servidor no hay user-agent). */
function useNavegadorEmbebido(): NavegadorEmbebido | null {
  return useSyncExternalStore(
    sinSuscripcion,
    () => navegadorEmbebido(navigator.userAgent),
    () => null,
  )
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  )
}

function AppleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" fill="#000"/>
    </svg>
  )
}

/**
 * "Continuar con Apple" queda apagado hasta que el provider Apple esté
 * configurado en Supabase (Services ID + clave). Se prende con
 * NEXT_PUBLIC_APPLE_LOGIN=1 en Vercel; antes el botón llevaría a un error.
 */
const APPLE_LOGIN_ENABLED = process.env.NEXT_PUBLIC_APPLE_LOGIN === '1'

function FacebookIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" fill="#1877F2"/>
    </svg>
  )
}

export default function AuthPage() {
  const searchParams = useSearchParams()
  const mode_param = searchParams.get('mode')
  const [mode, setMode] = useState<'login' | 'register'>(mode_param === 'register' ? 'register' : 'login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [loading, setLoading] = useState(false)
  const [socialLoading, setSocialLoading] = useState<'google' | 'facebook' | 'apple' | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const router = useRouter()
  const idioma = useIdioma()
  const t = useTr()
  const supabase = useRef(createClient()).current
  const embebido = useNavegadorEmbebido()
  /** Va en los eventos del registro, para separar TikTok e Instagram en el panel. */
  const deNavegador: EventProps = embebido ? { navegador: embebido } : {}

  // signup_started sale al tocar "Crear cuenta" o un botón de Google, Apple o
  // Facebook, como en la app. Antes el de email salía con sólo abrir la
  // pestaña "Crear cuenta", y el panel contaba como "empezó" a cualquiera que
  // la miró.

  const handleOAuth = async (provider: 'google' | 'apple' | 'facebook') => {
    setSocialLoading(provider)
    setError('')
    track('signup_started', { metodo: provider, ...deNavegador })
    // El callback lee la cookie para volver a `/pt`.
    recordarVuelta(idioma)
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    })
    if (error) {
      track('signup_fallido', { metodo: provider, motivo: 'oauth', ...deNavegador })
      setError(t('No pudimos conectar. Probá de nuevo o creá la cuenta con email.', 'Não conseguimos conectar. Tente de novo ou crie a conta com e-mail.', "We couldn't connect. Try again or create your account with email."))
      setSocialLoading(null)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    setMessage('')

    if (mode === 'login') {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        // Sólo `invalid_credentials` es la clave mal. Antes cualquier falla
        // (Supabase caído, timeout, 5xx) decía "incorrectos" y parecía que la
        // cuenta tenía un problema.
        if (error.code === 'invalid_credentials') setError(t('Email o contraseña incorrectos', 'E-mail ou senha incorretos', 'Incorrect email or password'))
        else if (error.status === 429 || error.code?.startsWith('over_')) setError(mensajeFalla('demasiados_intentos', idioma))
        else setError(t('No pudimos conectar para iniciar sesión. Probá de nuevo en unos minutos.', 'Não conseguimos conectar para entrar. Tente de novo em alguns minutos.', "We couldn't connect to sign you in. Please try again in a few minutes."))
      } else {
        // Los eventos de esta carga quedaron cacheados sin usuario.
        resetAnalyticsUser()
        const { data: profile } = await supabase
          .from('profiles')
          .select('username, onboarding_completed, onboarding_skipped')
          .eq('id', data.user.id)
          .maybeSingle()
        if (profile?.onboarding_completed !== true && profile?.onboarding_skipped !== true) {
          router.replace('/onboarding')
        } else {
          router.replace(profile?.username ? `/usuario/${profile.username}` : '/')
        }
      }
    } else {
      track('signup_started', { metodo: 'email', ...deNavegador })
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        // Los mails de Supabase (supabase-mails/) salen en este idioma.
        ...(idioma !== 'es' && { options: { data: { idioma } } }),
      })
      if (error) {
        const motivo = motivoDe(error)
        track('signup_fallido', { metodo: 'email', motivo, ...deNavegador })
        setError(mensajeFalla(motivo, idioma))
      } else if (data.session) {
        // La confirmación por email está apagada en Supabase: la cuenta queda
        // activa y con sesión en el acto. Antes la pantalla decía "Revisá tu
        // email para confirmar tu cuenta" y se quedaba ahí; el email no
        // llegaba nunca, y sólo seguía quien se iba solo a otra página.
        resetAnalyticsUser()
        router.replace('/onboarding')
        return
      } else {
        // Por si algún día se prende la confirmación.
        setMessage(t('¡Listo! Revisá tu email para confirmar tu cuenta.', 'Pronto! Confira seu e-mail para confirmar sua conta.', 'Done! Check your email to confirm your account.'))
      }
    }
    setLoading(false)
  }

  const inputClass =
    'w-full bg-[#0A0A0F] border border-[#2A2A3A] rounded-xl px-4 py-3 text-white text-sm outline-none transition-colors placeholder-[#A0A0B0] hover:border-zinc-600 focus:border-[#FFFD02]'

  return (
    <div className="min-h-screen bg-[#0A0A0F] flex items-center justify-center px-4 py-12 relative overflow-hidden">

      {/* Atmospheric glow */}
      <div className="absolute inset-0 pointer-events-none select-none">
        <div
          className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] rounded-full opacity-[0.045]"
          style={{ background: 'radial-gradient(circle, #FFFD02 0%, transparent 65%)' }}
        />
      </div>

      {/* Card */}
      <div className="relative w-full max-w-[440px] bg-[#13131A] rounded-[20px] p-10 border border-[#2A2A3A] shadow-2xl">

        {/* Logo */}
        <div className="flex justify-center mb-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Glynbox" style={{ height: '36px', width: 'auto', objectFit: 'contain' }} />
        </div>

        {/* Heading */}
        <div className="text-center mb-7">
          <h1 className="text-2xl font-bold text-white mb-1.5">
            {mode === 'login' ? t('Bienvenido de vuelta', 'Que bom te ver de novo', 'Welcome back') : t('Creá tu cuenta gratis', 'Crie sua conta grátis', 'Create your free account')}
          </h1>
          <p className="text-[#A0A0B0] text-sm">
            {mode === 'login' ? t('Ingresá tus datos para continuar', 'Digite seus dados para continuar', 'Enter your details to continue') : t('Empezá a descubrir y compartir', 'Comece a descobrir e compartilhar', 'Start discovering and sharing')}
          </p>
        </div>

        {embebido && <AvisoNavegadorEmbebido navegador={embebido} />}

        {/* Tabs */}
        <div className="flex bg-[#0A0A0F] rounded-xl p-1 mb-7 border border-[#2A2A3A]">
          <button
            onClick={() => { setMode('login'); setError(''); setMessage('') }}
            className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-colors ${
              mode === 'login' ? 'bg-[#FFFD02] text-black' : 'text-[#A0A0B0] hover:text-white'
            }`}
          >
            {t('Iniciar sesión', 'Entrar', 'Sign in')}
          </button>
          <button
            onClick={() => { setMode('register'); setError(''); setMessage('') }}
            className={`flex-1 py-2.5 text-sm font-bold rounded-lg transition-colors ${
              mode === 'register' ? 'bg-[#FFFD02] text-black' : 'text-[#A0A0B0] hover:text-white'
            }`}
          >
            {t('Crear cuenta', 'Criar conta', 'Create account')}
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 mb-5">
          <div>
            <label className="text-white text-xs font-medium block mb-1.5">{t('Email', 'E-mail', 'Email')}</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              placeholder={t('tu@email.com', 'voce@email.com', 'you@email.com')}
              className={inputClass}
            />
          </div>
          <div>
            <label className="text-white text-xs font-medium block mb-1.5">{t('Contraseña', 'Senha', 'Password')}</label>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                minLength={6}
                placeholder={t('Mínimo 6 caracteres', 'Mínimo de 6 caracteres', 'At least 6 characters')}
                className={`${inputClass} pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowPass(!showPass)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#A0A0B0] hover:text-white transition-colors"
              >
                {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {error && (
            <div className="bg-red-900/40 border border-red-800 text-red-300 text-sm px-4 py-3 rounded-xl">
              {error}
            </div>
          )}
          {message && (
            <div className="bg-[#FFFD02]/10 border border-[#F5A623] text-[#FFF84D] text-sm px-4 py-3 rounded-xl">
              {message}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#FFFD02] hover:bg-[#E5EB00] disabled:opacity-40 disabled:cursor-not-allowed text-black font-bold py-3.5 rounded-full transition-colors text-sm mt-1"
          >
            {loading ? t('Cargando...', 'Carregando...', 'Loading...') : mode === 'login' ? t('Iniciar sesión', 'Entrar', 'Sign in') : t('Crear cuenta', 'Criar conta', 'Create account')}
          </button>
        </form>

        {/* Separator */}
        <div className="flex items-center gap-3 mb-5">
          <div className="flex-1 h-px bg-[#2A2A3A]" />
          <span className="text-xs text-[#A0A0B0] whitespace-nowrap">{t('o continuá con', 'ou continue com', 'or continue with')}</span>
          <div className="flex-1 h-px bg-[#2A2A3A]" />
        </div>

        {/* OAuth buttons */}
        <div className="flex flex-col gap-3">
          {APPLE_LOGIN_ENABLED && (
            <button
              type="button"
              onClick={() => void handleOAuth('apple')}
              disabled={!!socialLoading}
              className="w-full flex items-center justify-center gap-3 bg-white hover:bg-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed text-black font-semibold py-3 rounded-xl transition-colors text-sm"
            >
              {socialLoading === 'apple'
                ? <span className="w-4 h-4 border-2 border-zinc-400 border-t-black rounded-full animate-spin" />
                : <AppleIcon />
              }
              {t('Continuar con Apple', 'Continuar com a Apple', 'Continue with Apple')}
            </button>
          )}
          {/* El oficial de Google: muestra "Glynbox" y no la dirección de Supabase. */}
          <div className={socialLoading && socialLoading !== 'google' ? 'opacity-40 pointer-events-none' : ''}>
            <GoogleBotonOficial
              supabase={supabase}
              modo={mode}
              onInicio={() => {
                setSocialLoading('google')
                setError('')
                track('signup_started', { metodo: 'google', ...deNavegador })
              }}
              onError={(motivo) => {
                track('signup_fallido', { metodo: 'google', motivo: `id_token_${motivo}`, ...deNavegador })
                setError(t('No pudimos conectar. Probá de nuevo o creá la cuenta con email.', 'Não conseguimos conectar. Tente de novo ou crie a conta com e-mail.', "We couldn't connect. Try again or create your account with email."))
                setSocialLoading(null)
              }}
              fallback={
                <button
                  type="button"
                  onClick={() => void handleOAuth('google')}
                  disabled={!!socialLoading}
                  className="w-full flex items-center justify-center gap-3 bg-white hover:bg-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-900 font-semibold py-3 rounded-xl transition-colors text-sm"
                >
                  {socialLoading === 'google'
                    ? <span className="w-4 h-4 border-2 border-zinc-400 border-t-zinc-900 rounded-full animate-spin" />
                    : <GoogleIcon />
                  }
                  {t('Continuar con Google', 'Continuar com o Google', 'Continue with Google')}
                </button>
              }
            />
          </div>
          <button
            type="button"
            onClick={() => void handleOAuth('facebook')}
            disabled={!!socialLoading}
            className="w-full flex items-center justify-center gap-3 bg-[#1877F2] hover:bg-[#166fe5] disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-xl transition-colors text-sm"
          >
            {socialLoading === 'facebook'
              ? <span className="w-4 h-4 border-2 border-blue-300 border-t-white rounded-full animate-spin" />
              : <FacebookIcon />
            }
            {t('Continuar con Facebook', 'Continuar com o Facebook', 'Continue with Facebook')}
          </button>
        </div>

        {/* Legal — only on register */}
        {mode === 'register' && (
          <p className="text-[11px] text-[#A0A0B0] text-center mt-6 leading-relaxed">
            {t('Al registrarte aceptás nuestros', 'Ao criar a conta, você aceita nossos', 'By signing up, you agree to our')}{' '}
            <Link href="/terminos" className="underline hover:text-white transition-colors">
              {t('Términos', 'Termos', 'Terms')}
            </Link>
            {' '}{t('y la', 'e a', 'and')}{' '}
            <Link href="/privacidad" className="underline hover:text-white transition-colors">
              {t('Política de privacidad', 'Política de privacidade', 'Privacy Policy')}
            </Link>
          </p>
        )}
      </div>
    </div>
  )
}
