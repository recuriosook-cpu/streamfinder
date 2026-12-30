// SERVER-ONLY

import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { FERLAGE_USUARIO } from '@/lib/ferlage'

/** El usuario si es el admin; si no, `null`. Mismo criterio que `app/admin/layout.tsx`. */
export async function requireAdmin() {
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll() },
        setAll(cs) { cs.forEach(({ name, value, options }) => { try { cookieStore.set(name, value, options) } catch { /**/ } }) },
      },
    }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: profile } = await supabase.from('profiles').select('username').eq('id', user.id).single()
  return profile?.username === FERLAGE_USUARIO ? user : null
}
