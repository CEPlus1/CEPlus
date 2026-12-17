import { NovedadItem } from '../types';

export const NOVEDAD_BANNER_DURATION_HOURS = 48;
export const NOVEDAD_BANNER_DURATION_MS =
  NOVEDAD_BANNER_DURATION_HOURS * 60 * 60 * 1000;

export const DISMISSED_NOVEDADES_STORAGE_KEY =
  'ceplus_dismissed_novedad_ids_v1';

const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000; // 5 min tolerance for server/client clock skew

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function getStorage(storageOverride?: StorageLike): StorageLike | null {
  if (storageOverride) return storageOverride;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

/**
 * Ordena las novedades de la más reciente a la más antigua según `created_at`.
 */
export function sortNovedadesDesc(items: NovedadItem[]): NovedadItem[] {
  return [...items].sort((a, b) => {
    const timeA = Date.parse(a.created_at);
    const timeB = Date.parse(b.created_at);
    const validA = Number.isFinite(timeA) ? timeA : 0;
    const validB = Number.isFinite(timeB) ? timeB : 0;
    if (validB !== validA) return validB - validA;
    return b.id.localeCompare(a.id);
  });
}

/**
 * Comprueba si una novedad está dentro de la ventana exacta de 48 horas
 * desde su fecha de publicación (`created_at`).
 * Pasadas las 48 horas exactas (`elapsed >= 48h`), devuelve `false`.
 */
export function isNovedadWithinBannerWindow(
  item: Pick<NovedadItem, 'created_at'>,
  nowMs: number = Date.now()
): boolean {
  const publishedMs = Date.parse(item.created_at);
  if (!Number.isFinite(publishedMs)) return false;
  const elapsedMs = nowMs - publishedMs;
  if (elapsedMs < -MAX_CLOCK_SKEW_MS) return false;
  return elapsedMs < NOVEDAD_BANNER_DURATION_MS;
}

/**
 * Calcula los milisegundos restantes antes de que expire el banner de 48 horas.
 */
export function getRemainingBannerMs(
  item: Pick<NovedadItem, 'created_at'>,
  nowMs: number = Date.now()
): number {
  const publishedMs = Date.parse(item.created_at);
  if (!Number.isFinite(publishedMs)) return 0;
  const remaining = publishedMs + NOVEDAD_BANNER_DURATION_MS - nowMs;
  return remaining > 0 ? remaining : 0;
}

/**
 * Devuelve la novedad que debe mostrarse en el banner superior encima del logotipo:
 * - Toma la novedad más reciente.
 * - Solo se muestra si han pasado menos de 48 horas exactas desde `created_at`.
 * - No se muestra si el usuario ya la cerró manualmente (su `id` figura en `dismissedIds`).
 * - Si el Superadministrador publica una novedad más reciente (con nuevo `id`),
 *   volverá a mostrarse automáticamente.
 */
export function getActiveBannerNovedad(
  items: NovedadItem[],
  dismissedIds: string[],
  nowMs: number = Date.now()
): NovedadItem | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  const sorted = sortNovedadesDesc(items);
  const latest = sorted[0];
  if (!latest || !latest.texto.trim()) return null;
  if (!isNovedadWithinBannerWindow(latest, nowMs)) return null;
  if (dismissedIds.includes(latest.id)) return null;
  return latest;
}

/**
 * Formatea la fecha de una novedad para el listado público de la pantalla de inicio.
 */
export function formatNovedadDate(isoDate: string): string {
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return '';
  return new Date(ts).toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Formatea la fecha y hora exacta para el panel de gestión del Superadministrador.
 */
export function formatNovedadDateTime(isoDate: string): string {
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return '';
  return new Date(ts).toLocaleString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Devuelve una etiqueta descriptiva del estado temporal (48 h) para el panel de Superadministrador.
 */
export function formatNovedadBannerStatus(
  isoDate: string,
  nowMs: number = Date.now()
): { active: boolean; label: string } {
  const remainingMs = getRemainingBannerMs({ created_at: isoDate }, nowMs);
  if (remainingMs <= 0) {
    return {
      active: false,
      label: 'Solo visible en pantalla de inicio (>48 h)',
    };
  }
  const totalMinutes = Math.ceil(remainingMs / (60 * 1000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 1) {
    return {
      active: true,
      label: `Visible en banner (${hours} h ${minutes > 0 ? `${minutes} min ` : ''}restantes)`,
    };
  }
  return {
    active: true,
    label: `Visible en banner (${Math.max(1, minutes)} min restantes)`,
  };
}

/**
 * Lee los IDs de novedades descartadas manualmente por el usuario en `localStorage`.
 */
export function loadDismissedNovedadIds(
  storageOverride?: StorageLike
): string[] {
  const storage = getStorage(storageOverride);
  if (!storage) return [];
  try {
    const raw = storage.getItem(DISMISSED_NOVEDADES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      .slice(-100);
  } catch {
    return [];
  }
}

/**
 * Guarda el `id` de una novedad cerrada manualmente en `localStorage` y devuelve la lista actualizada.
 */
export function dismissNovedadId(
  id: string,
  storageOverride?: StorageLike
): string[] {
  const cleanId = String(id ?? '').trim();
  const current = loadDismissedNovedadIds(storageOverride);
  if (!cleanId) return current;
  if (current.includes(cleanId)) return current;
  const next = [...current, cleanId].slice(-100);
  const storage = getStorage(storageOverride);
  if (storage) {
    try {
      storage.setItem(DISMISSED_NOVEDADES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Silenciar error de cuota
    }
  }
  return next;
}
