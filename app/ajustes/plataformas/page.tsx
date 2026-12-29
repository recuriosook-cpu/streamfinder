'use client'

import { useEffect, useState } from 'react'
import { useRouter } from '@/components/useRouter'
import Link from '@/components/Enlace'
import { ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { normalizeSavedPlatforms } from '@/lib/onboarding'
import PlatformPicker, { alternarPlataforma } from '@/components/PlatformPicker'
import CountrySelector from '@/components/CountrySelector'
import { useCountry } from '@/context/CountryContext'
import { usePlataformasPais } from '@/lib/use-plataformas-pais'
import { separarElegidas } from '@/lib/plataformas-pais'
import { nombresDePlataformas } from '@/lib/nombres-plataformas'
import { useIdioma, useTr } from '@/components/useIdioma'
import { enumerarEn } from '@/lib/idioma'
import { countryName, enPaisEn } from '@/lib/countries'

/**
 * "Mis plataformas": cambiar `profiles.favorite_platforms` después del
 * onboarding. Antes no había forma, y el final del onboarding mandaba a
 * "Ajustes" a elegirlas.
 *
 * Mismo formato que el onboarding: array de ids de TMDB como texto. Al cargar
 * pasa por `normalizeSavedPlatforms`, que convierte ids viejos (384 → 1899),
 * así que guardar acá también los deja al día.
 *
 * Se guarda en cada toque, como Notificaciones. Si falla, vuelve atrás.
 *
 * La grilla es la del país elegido. Lo elegido que en ese país no existe se avisa
 * y se saca del perfil con el próximo toque: hasta entonces, volver al país de
 * antes lo recupera sin hacer nada.
 */
export default function PlataformasPage() {
  const router = useRouter()
  const supabase = createClient()
  const { country } = useCountry()
  const idioma = useIdioma()
  const t = useTr()
  const pais = countryName(country, idioma)
  const { plataformas: lista, cargando, fiable } = usePlataformasPais(country)

  const [loading, setLoading] = useState(true)
  const [userId, setUserId] = useState<string | null>(null)
  const [platforms, setPlatforms] = useState<number[]>([])
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [nombresFaltantes, setNombresFaltantes] = useState<string[]>([])

  // Con la lista de respaldo no se puede saber qué falta: no se dice ni se saca nada.
  const { vigentes, faltantes } = fiable ? separarElegidas(platforms, lista) : { vigentes: platforms, faltantes: [] as number[] }
  const faltantesClave = faltantes.join(',')

  useEffect(() => {
    if (!faltantesClave) return
    let vivo = true
    void nombresDePlataformas(faltantesClave.split(',').map(Number)).then(n => { if (vivo) setNombresFaltantes(n) })
    return () => { vivo = false }
  }, [faltantesClave])

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) { router.push('/auth'); return }
      setUserId(data.user.id)
      supabase
        .from('profiles')
        .select('favorite_platforms')
        .eq('id', data.user.id)
        .maybeSingle()
        .then(({ data: p }) => {
          setPlatforms(normalizeSavedPlatforms(p?.favorite_platforms as string[] | null))
          setLoading(false)
        })
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleToggle(p: Parameters<typeof alternarPlataforma>[1]) {
    if (!userId || saving) return
    const previas = platforms
    const next = alternarPlataforma(vigentes, p)
    setPlatforms(next)
    setSaving(true)
    const { error } = await supabase
      .from('profiles').update({ favorite_platforms: next.map(String) }).eq('id', userId)
    if (error) {
      setPlatforms(previas)
      setToast(t('Error al guardar. Intentá de nuevo.', 'Não conseguimos salvar. Tente de novo.', "Couldn't save. Please try again."))
    } else {
      setToast(t('Guardado', 'Salvo', 'Saved'))
    }
    setSaving(false)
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
          <h1 className="text-2xl font-bold text-white">{t('Mis plataformas', 'Minhas plataformas', 'My services')}</h1>
        </div>

        <div className="bg-[#13131A] border border-[#2A2A3A] rounded-2xl p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <p className="text-sm font-semibold text-white">{t(`Plataformas en ${pais}`, `Plataformas: ${pais}`, `Services ${enPaisEn(country)}`)}</p>
            <CountrySelector variant="compact" align="right" />
          </div>
          {faltantes.length > 0 && (
            <p className="text-xs text-[#FFFD02] mb-4 leading-relaxed">
              {nombresFaltantes.length > 0 ? enumerarEn(nombresFaltantes, idioma) : t('Algunas de tus plataformas', 'Algumas das suas plataformas', 'Some of your services')}{' '}
              {t(
                `no ${faltantes.length === 1 ? 'está' : 'están'} en ${pais}. Elegí las que tengas acá.`,
                `não ${faltantes.length === 1 ? 'está disponível' : 'estão disponíveis'} neste país (${pais}). Escolha as que você tem aqui.`,
                `${faltantes.length === 1 ? "isn't" : "aren't"} available ${enPaisEn(country)}. Pick the ones you have here.`,
              )}
            </p>
          )}
          <p className="text-xs text-zinc-500 mb-5 leading-relaxed">
            {t(
              'Las que tenés. Con esto te decimos dónde ver cada título, te recomendamos lo que está en tus plataformas y te avisamos cuando algo de tu "Ver después" llega a una de ellas.',
              'As que você tem. Com isso mostramos onde assistir a cada título, recomendamos o que está nas suas plataformas e avisamos quando algo do seu "Ver depois" chega a uma delas.',
              "The ones you have. We use this to show you where to watch each title, recommend what's on your services, and let you know when something on your Watchlist arrives on one of them.",
            )}
          </p>
          <PlatformPicker plataformas={lista} cargando={cargando} selected={vigentes} onToggle={handleToggle} disabled={saving} />
        </div>

        <p className="text-xs text-zinc-600 text-center">
          {vigentes.length === 0
            ? t('No elegiste ninguna. Los cambios se guardan automáticamente.', 'Você não escolheu nenhuma. As alterações são salvas automaticamente.', "You haven't picked any. Changes are saved automatically.")
            : t(
              `${vigentes.length} ${vigentes.length === 1 ? 'elegida' : 'elegidas'}. Los cambios se guardan automáticamente.`,
              `${vigentes.length} ${vigentes.length === 1 ? 'escolhida' : 'escolhidas'}. As alterações são salvas automaticamente.`,
              `${vigentes.length} selected. Changes are saved automatically.`,
            )}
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
