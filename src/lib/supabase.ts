import { createClient } from '@supabase/supabase-js'

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string
export const sb = createClient(SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY as string, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'jgsom-learn-auth' },
})

export async function must<T>(p: PromiseLike<{ data: T; error: any }>): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error(error.message || String(error))
  return data
}

export async function signedUrl(path: string, download?: string) {
  const { data, error } = await sb.storage.from('lms').createSignedUrl(path, 300, download ? { download } : undefined)
  if (error) throw new Error(error.message)
  return data.signedUrl
}

export function safeName(name: string) {
  return name.normalize('NFKD').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '_').slice(-120) || 'file'
}
