import { cache } from 'react'
import { createServerClient } from './supabase-server'
import { GENRE_NAMES } from '@/app/generos/[id]/genre-constants'
import { GENEROS_EN } from './generos-en'
import type { Idioma } from './idioma'
import {
  armarTarjetas, textosWrapped, WRAPPED_MINIMO,
  type WrappedHistorias, type WrappedHoras, type WrappedPerfil, type WrappedRespuesta, type WrappedVista,
} from './wrapped'

export type WrappedCarga =
  | { estado: 'no-existe' }
  | { estado: 'sin-wrapped'; perfil: WrappedPerfil; total: number }
  | { estado: 'ok'; vista: WrappedVista }

/**
 * El Wrapped de `usuario` en `anio`, listo para dibujar. Va como visitante
 * (anon): `wrapped_anual` devuelve NULL si el usuario oculta su actividad o
 * está bloqueado, y eso acá es `no-existe`, igual que un @ que no existe.
 *
 * `cache` de React: la página y su metadata lo piden una sola vez.
 */
export const cargarWrapped = cache(async (usuario: string, anio: number, idioma: Idioma): Promise<WrappedCarga> => {
  const supabase = createServerClient()
  // Sólo columnas públicas: como visitante, `*` falla (permisos por columna en profiles).
  const { data: perfil } = await supabase
    .from('profiles')
    .select('id, username, display_name, avatar_url')
    .eq('username', usuario)
    .maybeSingle<WrappedPerfil>()
  if (!perfil?.username) return { estado: 'no-existe' }

  const { data, error } = await supabase.rpc('wrapped_anual', { p_user: perfil.id, p_anio: anio })
  if (error) throw new Error(`wrapped_anual: ${error.message}`)
  const datos = data as WrappedRespuesta | null
  if (!datos) return { estado: 'no-existe' }
  if (!datos.hay_wrapped) return { estado: 'sin-wrapped', perfil, total: datos.total }

  const t = textosWrapped(idioma)
  const genero = datos.genero_id != null
    ? (idioma === 'en' ? GENEROS_EN : GENRE_NAMES)[datos.genero_id] ?? null
    : null
  // Horas reales y la peor calificada, para la tarjeta y la imagen; y las
  // pantallas de las historias. Si falla, las horas de `wrapped_anual` y sin peor.
  const historias = await cargarHistorias(perfil.id, anio, datos.genero_id)
  const horas: WrappedHoras | null = historias
    ? { horas: historias.horas_total, estimado: historias.series_estimadas > 0 }
    : datos.horas > 0 ? { horas: datos.horas, estimado: false } : null
  const peor = historias?.peor ?? null
  // Con la peor al lado van 3 favoritas, sin repetirla (con pocas calificadas
  // podría estar entre las cuatro mejores).
  const favoritas = peor
    ? datos.favoritas.filter(f => !(f.media_type === peor.media_type && f.media_id === peor.media_id)).slice(0, 3)
    : datos.favoritas

  // El número grande son las películas; si sólo vio series, las series. Con
  // menos de WRAPPED_MINIMO vistas (tiene Wrapped por lo que calificó o
  // agregó a "Ver después"), lo que más hizo de eso.
  // `?? 0`: con la función de antes (sin estos campos) queda como era.
  const calificados = datos.calificados ?? 0
  const agregados = datos.agregados ?? 0
  let numero: number
  let numeroDice: string
  let numeroExtra: string | null = null
  if (datos.total >= WRAPPED_MINIMO || (calificados === 0 && agregados === 0)) {
    const soloSeries = datos.peliculas === 0
    numero = soloSeries ? datos.series : datos.peliculas
    numeroDice = soloSeries ? t.series(numero) : t.peliculas(numero)
    numeroExtra = !soloSeries && datos.series > 0 ? t.ySeries(datos.series) : null
  } else if (calificados >= agregados) {
    numero = calificados
    numeroDice = t.calificados(numero)
  } else {
    numero = agregados
    numeroDice = t.agregados(numero)
  }
  return {
    estado: 'ok',
    vista: {
      perfil,
      datos,
      numero,
      numeroDice,
      numeroExtra,
      tarjetas: armarTarjetas(datos, idioma, { genero, horas, historias }),
      genero,
      historias,
      peor,
      favoritas,
    },
  }
})

/**
 * Los datos de las pantallas nuevas (`wrapped_historias`). Aparte de
 * `cargarWrapped` porque sólo los usa la página: las imágenes para compartir
 * no los necesitan y así no tardan más. Si la función falla, `null`: la página
 * sigue con las pantallas que salen de `wrapped_anual`.
 *
 * `generoId` es el `genero_id` de `wrapped_anual`: los pósters del género son
 * de ése, aunque haya empate entre dos géneros.
 */
export const cargarHistorias = cache(async (userId: string, anio: number, generoId: number | null): Promise<WrappedHistorias | null> => {
  const supabase = createServerClient()
  const { data, error } = await supabase.rpc('wrapped_historias', { p_user: userId, p_anio: anio, p_genero: generoId })
  if (error) {
    console.error('[wrapped] wrapped_historias:', error.message)
    return null
  }
  return (data as WrappedHistorias | null) ?? null
})
