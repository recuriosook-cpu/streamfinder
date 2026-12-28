/**
 * Todas las filas de una consulta, de a 1.000.
 *
 * PostgREST (Supabase) devuelve como mucho 1.000 filas por pedido, y corta sin
 * error ni aviso: un `.limit(5000)` o un `.range(0, 9999)` también traen 1.000.
 * Por eso el panel contaba aperturas de menos y la push del día 1 no miraba a
 * toda la gente nueva (encontrado el 28/12/2026).
 *
 * La consulta usa `.range(desde, hasta)` y un `.order` que termine en columnas
 * que no se repitan: si dos filas empatan, entre una página y otra alguna se
 * puede perder o repetir. Tira si un pedido falla.
 */
export async function todasLasFilas<T>(
  consulta: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>
): Promise<T[]> {
  const out: T[] = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await consulta(desde, desde + 999)
    if (error) throw error
    const filas = (data ?? []) as T[]
    out.push(...filas)
    if (filas.length < 1000) return out
  }
}
