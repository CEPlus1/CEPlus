import { createClient, SupabaseClient } from '@supabase/supabase-js';

const PLACEHOLDER_SUPABASE_URL = 'https://placeholder.supabase.co';
const PLACEHOLDER_SUPABASE_ANON_KEY = 'placeholder-anon-key';

const EXAMPLE_URL_MARKERS = ['your-project-ref.supabase.co', 'placeholder.supabase.co'];
const EXAMPLE_KEY_MARKERS = [
  'your-supabase-anon-public-key',
  'placeholder-anon-key',
  'wxrylgszghrcyazhpqwz',
];

export interface ResolvedSupabaseEnv {
  url: string;
  anonKey: string;
  isConfigured: boolean;
}

let envOverrideForTests: { url?: string; anonKey?: string } | null = null;

/**
 * Permite inyectar variables simuladas en pruebas unitarias (`node:test`)
 * sin mutar `import.meta.env` ni `process.env`.
 */
export function setSupabaseEnvOverrideForTests(
  override: { url?: string; anonKey?: string } | null
): void {
  envOverrideForTests = override;
}

/**
 * Valida y normaliza `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` sin
 * sobrescribir nunca valores reales con cadenas vacías ni forzar modo local
 * cuando las variables de entorno están definidas.
 */
export function resolveSupabaseEnvConfig(raw: {
  url?: string;
  anonKey?: string;
}): ResolvedSupabaseEnv {
  const cleanUrl = typeof raw.url === 'string' ? raw.url.trim() : '';
  const cleanKey = typeof raw.anonKey === 'string' ? raw.anonKey.trim() : '';

  const hasRealUrl =
    cleanUrl.length > 0 &&
    /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(cleanUrl) &&
    !EXAMPLE_URL_MARKERS.some((marker) => cleanUrl.toLowerCase().includes(marker));

  const hasRealKey =
    cleanKey.length > 0 &&
    !EXAMPLE_KEY_MARKERS.includes(cleanKey.toLowerCase());

  const isConfigured = hasRealUrl && hasRealKey;

  return {
    url: hasRealUrl ? cleanUrl : PLACEHOLDER_SUPABASE_URL,
    anonKey: hasRealKey ? cleanKey : PLACEHOLDER_SUPABASE_ANON_KEY,
    isConfigured,
  };
}

/**
 * Lectura estática directa de `import.meta.env.VITE_SUPABASE_URL` para que Vite
 * reemplace la variable de forma fiable tanto en desarrollo como en `vite build`.
 */
function readStaticSupabaseUrl(): string | undefined {
  if (envOverrideForTests !== null) {
    return envOverrideForTests.url;
  }
  try {
    const viteVal = import.meta.env?.VITE_SUPABASE_URL;
    if (typeof viteVal === 'string' && viteVal.trim().length > 0) {
      return viteVal.trim();
    }
  } catch {
    // Entorno Node puro sin import.meta.env
  }
  if (typeof process !== 'undefined' && process.env?.VITE_SUPABASE_URL) {
    const nodeVal = process.env.VITE_SUPABASE_URL.trim();
    if (nodeVal.length > 0) return nodeVal;
  }
  return undefined;
}

/**
 * Lectura estática directa de `import.meta.env.VITE_SUPABASE_ANON_KEY` para que Vite
 * reemplace la variable de forma fiable tanto en desarrollo como en `vite build`.
 */
function readStaticSupabaseAnonKey(): string | undefined {
  if (envOverrideForTests !== null) {
    return envOverrideForTests.anonKey;
  }
  try {
    const viteVal = import.meta.env?.VITE_SUPABASE_ANON_KEY;
    if (typeof viteVal === 'string' && viteVal.trim().length > 0) {
      return viteVal.trim();
    }
  } catch {
    // Entorno Node puro sin import.meta.env
  }
  if (typeof process !== 'undefined' && process.env?.VITE_SUPABASE_ANON_KEY) {
    const nodeVal = process.env.VITE_SUPABASE_ANON_KEY.trim();
    if (nodeVal.length > 0) return nodeVal;
  }
  return undefined;
}

const initialResolved = resolveSupabaseEnvConfig({
  url: readStaticSupabaseUrl(),
  anonKey: readStaticSupabaseAnonKey(),
});

export const SUPABASE_URL = initialResolved.url;
export const SUPABASE_ANON_KEY = initialResolved.anonKey;

/**
 * Indica si existe una configuración real de Supabase activa mediante
 * `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
 * Nunca activa modo demo/local cuando ambas variables de entorno existen.
 */
export function isSupabaseConfigured(): boolean {
  const resolved = resolveSupabaseEnvConfig({
    url: readStaticSupabaseUrl(),
    anonKey: readStaticSupabaseAnonKey(),
  });
  return resolved.isConfigured;
}

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
