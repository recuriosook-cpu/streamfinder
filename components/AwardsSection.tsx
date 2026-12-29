import type { ParsedAwards } from '@/lib/omdb'
import { Trophy, Star } from 'lucide-react'
import { tr, type Idioma } from '@/lib/idioma'

interface Props {
  awards: ParsedAwards
  idioma?: Idioma
}

/** Las dos etiquetas en castellano de `parseAwards` (`lib/omdb.ts`); las demás ya vienen en inglés. */
const NOMBRES_EN: Record<string, string> = { 'Otros premios': 'Other awards', 'Premios': 'Awards' }
const NOMBRES_PT: Record<string, string> = {
  'Otros premios': 'Outros prêmios', 'Premios': 'Prêmios', 'Golden Globe': 'Globo de Ouro', 'Venecia': 'Veneza', 'Berlín': 'Berlim',
}

function plural(n: number, singular: string, plural: string) {
  return `${n} ${n === 1 ? singular : plural}`
}

export default function AwardsSection({ awards, idioma = 'es' }: Props) {
  const { entries } = awards

  return (
    <div className="mt-8">
      <h2 className="text-xl font-bold mb-4">{tr(idioma, 'Premios', 'Prêmios', 'Awards')}</h2>

      <div className="flex flex-col gap-2">
        {entries.map(entry => {
          const hasWins = entry.wins > 0
          const hasNoms = entry.nominations > 0

          // Build the wins · nominations string
          const parts: string[] = []
          if (hasWins) parts.push(tr(idioma, plural(entry.wins, 'ganado', 'ganados'), plural(entry.wins, 'vitória', 'vitórias'), plural(entry.wins, 'win', 'wins')))
          if (hasNoms) parts.push(tr(idioma, plural(entry.nominations, 'nominación', 'nominaciones'), plural(entry.nominations, 'indicação', 'indicações'), plural(entry.nominations, 'nomination', 'nominations')))
          const summary = parts.join('  ·  ')

          return (
            <div
              key={entry.name}
              className={`flex items-center gap-4 px-4 py-3 rounded-xl border ${
                entry.isOscar
                  ? 'bg-yellow-500/10 border-yellow-500/25'
                  : hasWins
                  ? 'bg-[#1C1C27]/60 border-[#2A2A3A]/50'
                  : 'bg-[#1C1C27]/40 border-[#2A2A3A]/30'
              }`}
            >
              {/* Icon — gold trophy if won any, green star if nominated only */}
              <div className={`shrink-0 ${
                hasWins
                  ? entry.isOscar ? 'text-yellow-400' : 'text-yellow-500'
                  : 'text-emerald-500'
              }`}>
                {hasWins ? <Trophy size={18} /> : <Star size={18} />}
              </div>

              {/* Award name */}
              <p className={`flex-1 text-sm font-semibold leading-tight ${
                entry.isOscar ? 'text-yellow-200' : 'text-white'
              }`}>
                {tr(idioma, null, NOMBRES_PT, NOMBRES_EN)?.[entry.name] ?? entry.name}
              </p>

              {/* Wins · nominations — same line, right-aligned */}
              <p className={`text-sm shrink-0 ${
                entry.isOscar ? 'text-yellow-300' : hasWins ? 'text-zinc-200' : 'text-[#A0A0B0]'
              }`}>
                {summary}
              </p>
            </div>
          )
        })}
      </div>
    </div>
  )
}
