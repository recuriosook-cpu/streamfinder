import type { Idioma } from '@/lib/idioma'

/** Una nota para mostrar: "4.4", y "4,4" en portugués. Sin `cifras`, el número tal cual (4 → "4"). */
export function decimal(n: number, idioma: Idioma, cifras?: number): string {
  const s = cifras === undefined ? String(n) : n.toFixed(cifras)
  return idioma === 'pt' ? s.replace('.', ',') : s
}
