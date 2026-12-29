import Link from '@/components/Enlace'
import { tr, type Idioma } from '@/lib/idioma'

/**
 * Lo que se ve en una ficha de película o serie que no existe. La muestran los
 * `not-found.tsx` de `/movie/[id]` y `/tv/[id]`, así que sale con status 404.
 */
export default function FichaNoExiste({ tipo, idioma = 'es' }: { tipo: 'movie' | 'tv'; idioma?: Idioma }) {
  const peli = tipo === 'movie'
  if (idioma === 'en') return <FichaNoExisteEn peli={peli} />
  const t = (es: string, pt: string, en: string) => tr(idioma, es, pt, en)
  return (
    <div className="min-h-screen bg-[#0A0A0F] flex flex-col items-center justify-center gap-6 px-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="Glynbox" style={{ height: '48px' }} />
      <div style={{ fontSize: '80px' }}>{peli ? '🎬' : '📺'}</div>
      <h1 style={{ color: '#fff', fontSize: '24px', fontWeight: 700, textAlign: 'center' }}>
        {peli ? t('Esta película no existe', 'Este filme não existe', "This movie doesn't exist") : t('Esta serie no existe', 'Esta série não existe', "This show doesn't exist")}
      </h1>
      <p style={{ color: '#A0A0B0', textAlign: 'center', maxWidth: '400px' }}>
        {idioma === 'pt'
          ? <>Não encontramos informações sobre este título. O ID pode estar errado ou {peli ? 'o filme pode ter sido removido' : 'a série pode ter sido removida'} da nossa base de dados.</>
          : <>No encontramos información sobre este título. Puede que el ID sea incorrecto o que {peli ? 'la película' : 'la serie'} haya sido eliminada de nuestra base de datos.</>}
      </p>
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' }}>
        <Link href="/" style={{ background: '#FFFD02', color: '#000', padding: '12px 24px', borderRadius: '50px', fontWeight: 600, textDecoration: 'none' }}>
          {t('Volver al inicio', 'Voltar ao início', 'Back to home')}
        </Link>
        <Link href="/que-ver" style={{ border: '1px solid #2A2A3A', color: '#fff', padding: '12px 24px', borderRadius: '50px', textDecoration: 'none' }}>
          {t('Explorar títulos', 'Explorar títulos', 'Browse titles')}
        </Link>
      </div>
    </div>
  )
}

/** La versión en inglés, para `/en/movie/[id]` y `/en/tv/[id]`. */
function FichaNoExisteEn({ peli }: { peli: boolean }) {
  return (
    <div lang="en" className="min-h-screen bg-[#0A0A0F] flex flex-col items-center justify-center gap-6 px-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="Glynbox" style={{ height: '48px' }} />
      <div style={{ fontSize: '80px' }}>{peli ? '🎬' : '📺'}</div>
      <h1 style={{ color: '#fff', fontSize: '24px', fontWeight: 700, textAlign: 'center' }}>
        {peli ? "This movie doesn't exist" : "This show doesn't exist"}
      </h1>
      <p style={{ color: '#A0A0B0', textAlign: 'center', maxWidth: '400px' }}>
        We couldn&apos;t find this title. The ID may be wrong, or the {peli ? 'movie' : 'show'} may have been removed from our database.
      </p>
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' }}>
        <Link href="/" style={{ background: '#FFFD02', color: '#000', padding: '12px 24px', borderRadius: '50px', fontWeight: 600, textDecoration: 'none' }}>
          Back to home
        </Link>
        <Link href="/que-ver" style={{ border: '1px solid #2A2A3A', color: '#fff', padding: '12px 24px', borderRadius: '50px', textDecoration: 'none' }}>
          Browse titles
        </Link>
      </div>
    </div>
  )
}
