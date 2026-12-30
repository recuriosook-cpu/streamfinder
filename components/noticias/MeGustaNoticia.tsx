'use client'

import { useEffect, useRef, useState } from 'react'
import { Heart } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from '@/components/useRouter'
import { createClient } from '@/lib/supabase'

/**
 * El me gusta de la noticia. Se pide en el navegador: la página es la misma
 * para todos y está en la CDN. Sin sesión se ve el número, y tocarlo lleva a
 * ingresar.
 */
export default function MeGustaNoticia({ noticiaId }: { noticiaId: string }) {
  const [supabase] = useState(createClient)
  const router = useRouter()
  const [userId, setUserId] = useState<string | null>(null)
  const [cantidad, setCantidad] = useState(0)
  const [mio, setMio] = useState(false)
  const [listo, setListo] = useState(false)
  const ocupado = useRef(false)

  useEffect(() => {
    let vivo = true
    async function cargar() {
      const { data: { user } } = await supabase.auth.getUser()
      const [total, propio] = await Promise.all([
        supabase.from('noticia_likes').select('user_id', { count: 'exact', head: true }).eq('noticia_id', noticiaId),
        user ? supabase.from('noticia_likes').select('user_id').eq('noticia_id', noticiaId).eq('user_id', user.id).maybeSingle() : null,
      ])
      if (!vivo) return
      if (total.error) console.error('[noticias] me gusta:', total.error.message)
      setUserId(user?.id ?? null)
      setCantidad(total.count ?? 0)
      setMio(!!propio?.data)
      setListo(true)
    }
    void cargar()
    return () => { vivo = false }
  }, [supabase, noticiaId])

  async function alternar() {
    if (!userId) return router.push('/auth')
    if (ocupado.current) return
    ocupado.current = true
    const aplicar = (dar: boolean) => { setMio(dar); setCantidad(c => Math.max(0, c + (dar ? 1 : -1))) }
    aplicar(!mio)
    const { error } = mio
      ? await supabase.from('noticia_likes').delete().eq('noticia_id', noticiaId).eq('user_id', userId)
      : await supabase.from('noticia_likes').insert({ noticia_id: noticiaId, user_id: userId })
    if (error) {
      console.error('[noticias] me gusta:', error.message)
      aplicar(mio)
      toast.error('No se pudo guardar el me gusta.')
    }
    ocupado.current = false
  }

  return (
    <button type="button" onClick={() => void alternar()} disabled={!listo} aria-pressed={mio} aria-label={mio ? 'Sacar me gusta' : 'Me gusta'}
      className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
        mio ? 'border-red-400/50 text-red-400' : 'border-[#2A2A3A] text-zinc-300 hover:border-red-400/50 hover:text-red-400'}`}>
      <Heart size={16} fill={mio ? 'currentColor' : 'none'} />
      <span className="tabular-nums">{cantidad > 0 ? cantidad : 'Me gusta'}</span>
    </button>
  )
}
