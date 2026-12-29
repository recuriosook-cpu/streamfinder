import type { Idioma } from '@/lib/idioma'

/**
 * Niveles de usuario. Los puntos ya no se suman desde el cliente: los da la
 * base con triggers sobre cada acción (vista, reseña, follow, like), una sola
 * vez por acción, anotadas en `puntos_otorgados`. Ver
 * `supabase-puntos-etapa2-2026-09.sql`. Acá sólo queda cómo se muestran.
 */

export const LEVELS = [
  { level: 1, name: 'Espectador', emoji: '👁️',  min: 0,    max: 100  },
  { level: 2, name: 'Cinéfilo',   emoji: '🎬',  min: 100,  max: 300  },
  { level: 3, name: 'Crítico',    emoji: '⭐',  min: 300,  max: 700  },
  { level: 4, name: 'Experto',    emoji: '🎭',  min: 700,  max: 1500 },
  { level: 5, name: 'Maestro',    emoji: '🏆',  min: 1500, max: null },
] as const

const NOMBRES_EN: Record<string, string> = { Espectador: 'Viewer', Cinéfilo: 'Film Buff', Crítico: 'Critic', Experto: 'Expert', Maestro: 'Master', Nivel: 'Level' }
const NOMBRES_PT: Record<string, string> = { Experto: 'Especialista', Maestro: 'Mestre' }

/** El nombre de un nivel ("Experto", "Nivel 4: Experto") en el idioma de la página. */
export function nombreNivel(nombre: string, idioma: Idioma): string {
  if (idioma === 'en') return nombre.replace(/Nivel|Espectador|Cinéfilo|Crítico|Experto|Maestro/g, n => NOMBRES_EN[n])
  return idioma === 'pt' ? nombre.replace(/Experto|Maestro/, n => NOMBRES_PT[n]) : nombre
}

export function getLevelInfo(level: number, points: number) {
  const info = LEVELS[(level ?? 1) - 1] ?? LEVELS[0]
  const next = LEVELS[level] ?? null // null if max level
  const pct  = next
    ? Math.min(100, Math.round(((points - info.min) / (next.min - info.min)) * 100))
    : 100
  return { ...info, next, pct, points }
}
