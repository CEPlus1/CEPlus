import { NovedadItem } from '../types';
import { sortNovedadesDesc } from '../utils/novedadesUtils';
import { isSupabaseConfigured, supabase } from './supabaseClient';

/**
 * ============================================================================
 * CEPlus — Servicio de Novedades (`public.novedades` en Supabase + respaldo local)
 * ============================================================================
 * - Carga novedades públicas ordenadas de la más reciente a la más antigua.
 * - Permite al Superadministrador publicar novedades con título opcional, texto
 *   y marca temporal exacta (`created_at`), así como eliminarlas.
 * - Mantiene caché/respaldo automático en `localStorage` cuando no hay conexión
 *   con Supabase o en modo vista previa local.
 */

export const LOCAL_NOVEDADES_STORAGE_KEY = 'ceplus_novedades_v1';
const NOVEDADES_TABLE = 'novedades';

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface RawNovedadRow {
  id?: string | number;
  titulo?: string | null;
  title?: string | null;
  texto?: string | null;
  contenido?: string | null;
  mensaje?: string | null;
  message?: string | null;
  content?: string | null;
  created_at?: string | null;
}

export interface SupabaseNovedadesClientLike {
  from: (table: string) => {
    select: (columns: string) => {
      order: (
        column: string,
        options?: { ascending?: boolean }
      ) => Promise<{
        data: RawNovedadRow[] | null;
        error: { code?: string; message: string } | null;
      }>;
    };
    insert: (values: Record<string, unknown>) => {
      select: (columns: string) => {
        single: () => Promise<{
          data: RawNovedadRow | null;
          error: { code?: string; message: string } | null;
        }>;
      };
    };
    delete: () => {
      eq: (
        column: string,
        value: string
      ) => Promise<{
        error: { code?: string; message: string } | null;
      }>;
    };
  };
}

let novedadesClientOverride: SupabaseNovedadesClientLike | null = null;

export function setSupabaseNovedadesClientForTests(
  client: SupabaseNovedadesClientLike | null
): void {
  novedadesClientOverride = client;
}

function getNovedadesDbClient(): SupabaseNovedadesClientLike {
  return (
    novedadesClientOverride ??
    (supabase as unknown as SupabaseNovedadesClientLike)
  );
}

function shouldUseRemoteNovedadesDb(): boolean {
  return novedadesClientOverride !== null || isSupabaseConfigured();
}

function getStorageHandle(storageOverride?: StorageLike): StorageLike | null {
  if (storageOverride) return storageOverride;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function normalizeRawNovedadRow(
  row: RawNovedadRow | null | undefined
): NovedadItem | null {
  if (!row || typeof row !== 'object') return null;
  const id = row.id !== undefined && row.id !== null ? String(row.id).trim() : '';
  const rawTexto =
    row.texto ?? row.contenido ?? row.mensaje ?? row.message ?? row.content ?? '';
  const texto = String(rawTexto).trim();
  if (!id || !texto) return null;

  const rawTitulo = row.titulo ?? row.title;
  const titulo =
    typeof rawTitulo === 'string' && rawTitulo.trim().length > 0
      ? rawTitulo.trim()
      : undefined;

  const createdAt =
    typeof row.created_at === 'string' && row.created_at.trim().length > 0
      ? row.created_at.trim()
      : new Date().toISOString();

  return {
    id,
    ...(titulo ? { titulo } : {}),
    texto,
    created_at: createdAt,
  };
}

export function loadLocalNovedades(storageOverride?: StorageLike): NovedadItem[] {
  const storage = getStorageHandle(storageOverride);
  if (!storage) return [];
  try {
    const raw = storage.getItem(LOCAL_NOVEDADES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const normalized = parsed
      .map((item) => normalizeRawNovedadRow(item as RawNovedadRow))
      .filter((item): item is NovedadItem => item !== null);
    return sortNovedadesDesc(normalized);
  } catch {
    return [];
  }
}

export function saveLocalNovedades(
  items: NovedadItem[],
  storageOverride?: StorageLike
): void {
  const storage = getStorageHandle(storageOverride);
  if (!storage) return;
  try {
    storage.setItem(
      LOCAL_NOVEDADES_STORAGE_KEY,
      JSON.stringify(sortNovedadesDesc(items))
    );
  } catch {
    // Silenciar error de cuota
  }
}

function createLocalNovedadId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `nov-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isMissingColumnError(
  error: { code?: string; message: string } | null,
  columnName: string
): boolean {
  if (!error) return false;
  const msg = String(error.message ?? '').toLowerCase();
  return (
    (error.code === '42703' ||
      error.code === 'PGRST204' ||
      msg.includes('column') ||
      msg.includes('schema cache')) &&
    msg.includes(columnName.toLowerCase())
  );
}

export interface LoadNovedadesResult {
  items: NovedadItem[];
  source: 'supabase' | 'local';
  error?: string;
}

export async function loadNovedades(
  storageOverride?: StorageLike
): Promise<LoadNovedadesResult> {
  if (!shouldUseRemoteNovedadesDb()) {
    return {
      items: loadLocalNovedades(storageOverride),
      source: 'local',
    };
  }

  try {
    const { data, error } = await getNovedadesDbClient()
      .from(NOVEDADES_TABLE)
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error(
        '[CEPlus Novedades] Error al cargar public.novedades:',
        error
      );
      return {
        items: loadLocalNovedades(storageOverride),
        source: 'local',
        error: error.message || 'No se pudieron cargar las novedades.',
      };
    }

    const items = sortNovedadesDesc(
      (Array.isArray(data) ? data : [])
        .map((row) => normalizeRawNovedadRow(row))
        .filter((item): item is NovedadItem => item !== null)
    );

    saveLocalNovedades(items, storageOverride);
    return {
      items,
      source: 'supabase',
    };
  } catch (err) {
    console.error(
      '[CEPlus Novedades] Excepción al consultar public.novedades:',
      err
    );
    return {
      items: loadLocalNovedades(storageOverride),
      source: 'local',
      error:
        err instanceof Error
          ? err.message
          : 'Error de red al consultar novedades.',
    };
  }
}

export interface PublishNovedadResult {
  ok: boolean;
  item?: NovedadItem;
  source?: 'supabase' | 'local';
  error?: string;
}

export async function publishNovedad(
  payload: { titulo?: string; texto: string; createdAt?: string },
  storageOverride?: StorageLike
): Promise<PublishNovedadResult> {
  const cleanTitle = String(payload.titulo ?? '').trim();
  const cleanText = String(payload.texto ?? '').trim();
  if (!cleanText) {
    return {
      ok: false,
      error: 'Escribe el texto de la novedad antes de publicarla.',
    };
  }

  const createdAt = payload.createdAt ?? new Date().toISOString();

  if (!shouldUseRemoteNovedadesDb()) {
    const localItem: NovedadItem = {
      id: createLocalNovedadId(),
      ...(cleanTitle ? { titulo: cleanTitle } : {}),
      texto: cleanText,
      created_at: createdAt,
    };
    const nextList = sortNovedadesDesc([
      localItem,
      ...loadLocalNovedades(storageOverride),
    ]);
    saveLocalNovedades(nextList, storageOverride);
    return {
      ok: true,
      item: localItem,
      source: 'local',
    };
  }

  try {
    const client = getNovedadesDbClient();
    const initialRow: Record<string, unknown> = {
      titulo: cleanTitle || null,
      texto: cleanText,
      created_at: createdAt,
    };

    let res = await client
      .from(NOVEDADES_TABLE)
      .insert(initialRow)
      .select('*')
      .single();

    // Compatibilidad si la tabla `public.novedades` no incluye la columna opcional `titulo`
    if (res.error && isMissingColumnError(res.error, 'titulo')) {
      const mergedTexto = cleanTitle ? `${cleanTitle}: ${cleanText}` : cleanText;
      res = await client
        .from(NOVEDADES_TABLE)
        .insert({
          texto: mergedTexto,
          created_at: createdAt,
        })
        .select('*')
        .single();
    }

    if (res.error) {
      console.error(
        '[CEPlus Novedades] Error al publicar en public.novedades:',
        res.error
      );
      return {
        ok: false,
        error:
          res.error.message || 'No se pudo publicar la novedad en Supabase.',
      };
    }

    const normalized =
      normalizeRawNovedadRow(res.data) ?? {
        id: createLocalNovedadId(),
        ...(cleanTitle ? { titulo: cleanTitle } : {}),
        texto: cleanText,
        created_at: createdAt,
      };

    const existing = loadLocalNovedades(storageOverride).filter(
      (entry) => entry.id !== normalized.id
    );
    saveLocalNovedades([normalized, ...existing], storageOverride);

    return {
      ok: true,
      item: normalized,
      source: 'supabase',
    };
  } catch (err) {
    console.error(
      '[CEPlus Novedades] Excepción al publicar en public.novedades:',
      err
    );
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Error de red al publicar la novedad.',
    };
  }
}

export interface DeleteNovedadResult {
  ok: boolean;
  source?: 'supabase' | 'local';
  error?: string;
}

export async function deleteNovedad(
  id: string,
  storageOverride?: StorageLike
): Promise<DeleteNovedadResult> {
  const cleanId = String(id ?? '').trim();
  if (!cleanId) {
    return { ok: false, error: 'Identificador de novedad no válido.' };
  }

  if (!shouldUseRemoteNovedadesDb()) {
    const nextList = loadLocalNovedades(storageOverride).filter(
      (item) => item.id !== cleanId
    );
    saveLocalNovedades(nextList, storageOverride);
    return { ok: true, source: 'local' };
  }

  try {
    const { error } = await getNovedadesDbClient()
      .from(NOVEDADES_TABLE)
      .delete()
      .eq('id', cleanId);

    if (error) {
      console.error(
        '[CEPlus Novedades] Error al eliminar de public.novedades:',
        error
      );
      return {
        ok: false,
        error: error.message || 'No se pudo eliminar la novedad de Supabase.',
      };
    }

    const nextList = loadLocalNovedades(storageOverride).filter(
      (item) => item.id !== cleanId
    );
    saveLocalNovedades(nextList, storageOverride);
    return { ok: true, source: 'supabase' };
  } catch (err) {
    console.error(
      '[CEPlus Novedades] Excepción al eliminar de public.novedades:',
      err
    );
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Error de red al eliminar la novedad.',
    };
  }
}
