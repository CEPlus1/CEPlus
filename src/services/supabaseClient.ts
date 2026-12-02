import { createClient, SupabaseClient } from '@supabase/supabase-js';

const FALLBACK_SUPABASE_URL = 'https://wxrylgszghrcyazhpqwz.supabase.co';
const FALLBACK_SUPABASE_ANON_KEY = 'wxrylgszghrcyazhpqwz';

function readViteEnv(key: 'VITE_SUPABASE_URL' | 'VITE_SUPABASE_ANON_KEY'): string | undefined {
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    const value = metaEnv?.[key];
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
  } catch {
    return undefined;
  }
}

export const SUPABASE_URL = readViteEnv('VITE_SUPABASE_URL') ?? FALLBACK_SUPABASE_URL;
export const SUPABASE_ANON_KEY =
  readViteEnv('VITE_SUPABASE_ANON_KEY') ?? FALLBACK_SUPABASE_ANON_KEY;

/**
 * Indica si existe una configuración real de Supabase activa mediante variables de entorno.
 * En el entorno de vista previa local sin clave anon real, CEPlus opera en modo local (`localStorage`)
 * para evitar bloqueos de acceso o peticiones 401 innecesarias.
 */
export function isSupabaseConfigured(): boolean {
  const envUrl = readViteEnv('VITE_SUPABASE_URL');
  const envKey = readViteEnv('VITE_SUPABASE_ANON_KEY');
  if (!envUrl || !envKey) return false;
  if (envKey === FALLBACK_SUPABASE_ANON_KEY) return false;
  return envKey.length >= 24;
}

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
