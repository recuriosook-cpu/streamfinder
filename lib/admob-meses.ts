/** Las apps y los meses del gráfico de ganancias, compartidos por el cron y el panel. */

/** Los ID de AdMob de cada app: Android y iPhone. */
export const APPS_GANANCIAS = {
  // glynbox-mobile/app.json
  glynbox: ['ca-app-pub-7004694054304140~9655855476', 'ca-app-pub-7004694054304140~6199712229'],
  // botellas/app.json
  potion: ['ca-app-pub-7004694054304140~4405107800', 'ca-app-pub-7004694054304140~8640869277'],
} as const

export type AppGanancias = keyof typeof APPS_GANANCIAS

export const MESES_GANANCIAS = 12

/** Hoy (`YYYY-MM-DD`) en Los Ángeles, la única zona que usa la API de AdMob. */
export function hoyAdMob(ahora: Date = new Date()): string {
  return ahora.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
}

/** Los últimos 12 meses como `YYYY-MM-01`, del más viejo al de `hoy`. */
export function ultimosMeses(hoy: string): string[] {
  const [anio, mes] = hoy.split('-').map(Number)
  return Array.from({ length: MESES_GANANCIAS }, (_, i) =>
    new Date(Date.UTC(anio, mes - MESES_GANANCIAS + i, 1)).toISOString().slice(0, 10))
}
