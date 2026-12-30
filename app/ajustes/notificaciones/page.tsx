'use client'

import { useEffect, useState } from 'react'
import { useRouter } from '@/components/useRouter'
import Link from '@/components/Enlace'
import { ArrowLeft, Bell, BellOff, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { useIdioma, useTr } from '@/components/useIdioma'
import {
  isPushSupported, requestPushPermission,
  unsubscribePush, getCurrentPushEndpoint,
} from '@/lib/push-notifications'

interface NotifPrefs {
  likes:          boolean
  follows:        boolean
  comments:       boolean
  replies:        boolean
  mentions:       boolean
  level_up:       boolean
  actor_birthday: boolean
  new_release:    boolean
  famosos_proyectos: boolean
  disponibilidad:    boolean
  lecturas:          boolean
  noticias:          boolean
}

const DEFAULT_PREFS: NotifPrefs = {
  likes: true, follows: true, comments: true, replies: true,
  mentions: true, level_up: true, actor_birthday: true, new_release: true,
  famosos_proyectos: true, disponibilidad: true, lecturas: true, noticias: true,
}

/** Cada texto, en castellano, en portugués y en inglés. */
const TOGGLES: { key: keyof NotifPrefs; label: [string, string, string]; description: [string, string, string] }[] = [
  { key: 'likes',          label: ['Likes en mis reseñas', 'Curtidas nas minhas resenhas', "Likes on my reviews"],            description: ['Cuando alguien le da me gusta a una reseña tuya', 'Quando alguém curte uma resenha sua', "When someone likes one of your reviews"] },
  { key: 'follows',        label: ['Nuevos seguidores', 'Novos seguidores', "New followers"],               description: ['Cuando alguien empieza a seguirte', 'Quando alguém começa a seguir você', "When someone starts following you"] },
  { key: 'comments',       label: ['Comentarios en mis reseñas', 'Comentários nas minhas resenhas', "Comments on my reviews"],      description: ['Cuando alguien comenta en tus reseñas', 'Quando alguém comenta nas suas resenhas', "When someone comments on your reviews"] },
  { key: 'replies',        label: ['Respuestas a mis comentarios', 'Respostas aos meus comentários', "Replies to my comments"],    description: ['Cuando alguien responde uno de tus comentarios', 'Quando alguém responde a um comentário seu', "When someone replies to one of your comments"] },
  { key: 'mentions',       label: ['Menciones con @', 'Menções com @', "@ mentions"],                 description: ['Cuando alguien te menciona en una reseña o comentario', 'Quando alguém menciona você em uma resenha ou comentário', "When someone mentions you in a review or comment"] },
  { key: 'level_up',       label: ['Subida de nivel', 'Subida de nível', "Level ups"],                 description: ['Cuando acumulás suficientes puntos para subir de nivel', 'Quando você junta pontos suficientes para subir de nível', "When you earn enough points to level up"] },
  { key: 'actor_birthday', label: ['Cumpleaños de famosos que sigo', 'Aniversários de famosos que sigo', "Birthdays of people I follow"],  description: ['Cuando cumple años un actor o director que seguís', 'Quando um ator ou diretor que você segue faz aniversário', "When it's the birthday of an actor or director you follow"] },
  { key: 'new_release',    label: ['Estrenos de famosos que sigo', 'Estreias de famosos que sigo', "Releases from people I follow"],    description: ['Cuando se estrena una película o serie de alguien que seguís', 'Quando estreia um filme ou série de alguém que você segue', "When a movie or show by someone you follow comes out"] },
  { key: 'famosos_proyectos', label: ['Proyectos nuevos de famosos que sigo', 'Projetos novos de famosos que sigo', "New projects from people I follow"], description: ['Cuando se anuncia una película o serie de alguien que seguís', 'Quando é anunciado um filme ou série de alguém que você segue', "When a movie or show by someone you follow is announced"] },
  { key: 'disponibilidad',    label: ['Llega a tus plataformas', 'Chega às suas plataformas', "Now on your services"],          description: ['Cuando algo de tu "Ver después" o de alguien que seguís llega a una de tus plataformas', 'Quando algo do seu "Ver depois" ou de alguém que você segue chega a uma das suas plataformas', "When something from your Watchlist, or from someone you follow, lands on one of your services"] },
  { key: 'lecturas',          label: ['Lecturas y reseña destacada', 'Leituras e resenha em destaque', "Reads and featured review"],      description: ['Cuánta gente leyó tu reseña en la semana y cuando elegimos una tuya como destacada', 'Quanta gente leu sua resenha na semana e quando escolhemos uma sua como destaque', "How many people read your review this week, and when we pick one of yours as featured"] },
  // Sólo hay noticias en castellano: en los otros idiomas no se muestra.
  { key: 'noticias',          label: ['Noticias de cine y series', 'Notícias de cinema e séries', 'Movie and TV news'], description: ['En la app: una por día como máximo, y sólo las importantes', 'No app: no máximo uma por dia, e só as importantes', 'In the app: at most one a day, and only the important ones'] },
]

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 transition-colors duration-200 focus:outline-none ${
        on ? 'bg-[#FFFD02] border-[#FFFD02]' : 'bg-zinc-700 border-zinc-700'
      }`}
    >
      <span className={`inline-block h-4 w-4 rounded-full bg-black shadow transform transition-transform duration-200 mt-[2px] ${on ? 'translate-x-5' : 'translate-x-0.5'}`} />
    </button>
  )
}

export default function NotificacionesPage() {
  const router = useRouter()
  const supabase = createClient()
  const t = useTr()
  const idioma = useIdioma()

  const [loading,      setLoading]      = useState(true)
  const [userId,       setUserId]       = useState<string | null>(null)
  const [prefs,        setPrefs]        = useState<NotifPrefs>(DEFAULT_PREFS)
  const [toast,        setToast]        = useState<string | null>(null)
  const [saving,       setSaving]       = useState(false)

  // Push state
  const [pushSupported, setPushSupported] = useState(false)
  const [pushActive,    setPushActive]    = useState(false)
  const [pushBusy,      setPushBusy]     = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) { router.push('/auth'); return }
      setUserId(data.user.id)
      supabase
        .from('profiles')
        .select('notification_preferences')
        .eq('id', data.user.id)
        .maybeSingle()
        .then(({ data: p }) => {
          if (p?.notification_preferences) {
            setPrefs({ ...DEFAULT_PREFS, ...(p.notification_preferences as Partial<NotifPrefs>) })
          }
          setLoading(false)
        })
    })

    // Check push support + current subscription
    if (isPushSupported()) {
      setPushSupported(true)
      getCurrentPushEndpoint().then(ep => setPushActive(!!ep))
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleToggle(key: keyof NotifPrefs, value: boolean) {
    if (!userId || saving) return
    const next = { ...prefs, [key]: value }
    setPrefs(next)
    setSaving(true)
    const { error } = await supabase
      .from('profiles').update({ notification_preferences: next }).eq('id', userId)
    if (error) {
      setPrefs(prefs)
      setToast(t('Error al guardar. Intentá de nuevo.', 'Não conseguimos salvar. Tente de novo.', "Couldn't save. Please try again."))
    } else {
      setToast(t('Guardado', 'Salvo', 'Saved'))
    }
    setSaving(false)
    setTimeout(() => setToast(null), 2000)
  }

  async function handleActivatePush() {
    if (!userId || pushBusy) return
    setPushBusy(true)
    const ok = await requestPushPermission(userId)
    if (ok) {
      setPushActive(true)
      setToast(t('Notificaciones activadas', 'Notificações ativadas', 'Notifications turned on'))
    } else {
      setToast(t('No se pudo activar. Verificá los permisos del navegador.', 'Não conseguimos ativar. Confira as permissões do navegador.', "Couldn't turn them on. Check your browser permissions."))
    }
    setPushBusy(false)
    setTimeout(() => setToast(null), 3000)
  }

  async function handleDeactivatePush() {
    if (pushBusy) return
    setPushBusy(true)
    await unsubscribePush()
    setPushActive(false)
    setToast(t('Notificaciones desactivadas', 'Notificações desativadas', 'Notifications turned off'))
    setPushBusy(false)
    setTimeout(() => setToast(null), 2000)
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
      <div className="max-w-lg mx-auto px-4 py-8 space-y-6">

        <div className="flex items-center gap-3">
          <Link href="/ajustes" className="text-zinc-400 hover:text-white transition-colors">
            <ArrowLeft size={20} />
          </Link>
          <h1 className="text-2xl font-bold text-white">{t('Notificaciones', 'Notificações', 'Notifications')}</h1>
        </div>

        {/* ── Push banner ─────────────────────────────────── */}
        <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5">
          <p className="text-sm font-semibold text-white mb-1">{t('Notificaciones push', 'Notificações push', 'Push notifications')}</p>
          <p className="text-xs text-zinc-500 mb-4 leading-relaxed">
            {t('Recibí notificaciones en este dispositivo aunque no tengas la app abierta.', 'Receba notificações neste dispositivo mesmo sem o app aberto.', "Get notifications on this device even when the app isn't open.")}
          </p>

          {!pushSupported ? (
            <div className="flex items-center gap-2 text-xs text-zinc-500 bg-zinc-800/50 rounded-lg px-3 py-2.5">
              <BellOff size={14} />
              {t('Tu navegador no soporta notificaciones push.', 'Seu navegador não é compatível com notificações push.', "Your browser doesn't support push notifications.")}
            </div>
          ) : pushActive ? (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm text-green-400">
                <Bell size={15} />
                {t('Notificaciones activadas en este dispositivo', 'Notificações ativadas neste dispositivo', 'Notifications are on for this device')}
              </div>
              <button
                onClick={handleDeactivatePush}
                disabled={pushBusy}
                className="text-xs text-zinc-500 hover:text-white transition-colors shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {pushBusy ? <Loader2 size={13} className="animate-spin" /> : t('Desactivar', 'Desativar', 'Turn off')}
              </button>
            </div>
          ) : (
            <button
              onClick={handleActivatePush}
              disabled={pushBusy}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#FFFD02] hover:bg-[#E5EB00] text-black text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {pushBusy
                ? <><Loader2 size={14} className="animate-spin" /> {t('Activando...', 'Ativando...', 'Turning on...')}</>
                : <><Bell size={14} /> {t('Activar notificaciones en este dispositivo', 'Ativar notificações neste dispositivo', 'Turn on notifications on this device')}</>
              }
            </button>
          )}
        </div>

        {/* ── Preference toggles ───────────────────────────── */}
        <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl overflow-hidden divide-y divide-[#2A2A3A]/50">
          {TOGGLES.filter(x => x.key !== 'noticias' || idioma === 'es').map(({ key, label, description }) => (
            <div key={key} className="flex items-center gap-4 px-4 py-4">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white">{t(...label)}</p>
                <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">{t(...description)}</p>
              </div>
              <Toggle on={prefs[key]} onChange={v => handleToggle(key, v)} />
            </div>
          ))}
        </div>

        <p className="text-xs text-zinc-600 text-center">
          {t('Los cambios se guardan automáticamente.', 'As alterações são salvas automaticamente.', 'Changes are saved automatically.')}
        </p>
      </div>

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 bg-[#13131A] border border-[#FFFD02]/40 rounded-full shadow-2xl text-sm font-medium text-[#FFFD02] pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  )
}
