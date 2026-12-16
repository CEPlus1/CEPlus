import {
  AllergenId,
  ArchivedDeliveryNote,
  DeliveryNoteData,
  DeliveryNoteItem,
  DeliveryNoteSortOrder,
  DeliveryNoteSyncOverride,
  Ingredient,
  NutritionalGroup,
  ProductType,
} from '../types';
import { formatEuro } from './calculations';
import { normalizeMatchText, suggestIngredientMatch } from './deliveryNoteUtils';
import { inferProductType } from './recipeImportUtils';

const ARCHIVE_STORAGE_PREFIX = 'ceplus_delivery_notes_archive_v1';

export function getDeliveryNotesArchiveKey(ownerKey?: string | null): string {
  const cleanOwner = String(ownerKey ?? '')
    .trim()
    .toLowerCase();
  return cleanOwner
    ? `${ARCHIVE_STORAGE_PREFIX}::${cleanOwner}`
    : `${ARCHIVE_STORAGE_PREFIX}::local`;
}

/**
 * Calcula base imponible, importe de IVA e importe total de un albarán.
 * Si las líneas incluyen vatPercent > 0, se calcula el IVA sobre la base imponible.
 */
export function computeDeliveryNoteTotals(items: DeliveryNoteItem[]): {
  subtotalAmount: number;
  vatAmount: number;
  totalAmount: number;
} {
  let subtotal = 0;
  let vat = 0;

  for (const item of items) {
    const lineBase = Number.isFinite(item.totalAmount)
      ? Math.max(0, item.totalAmount)
      : Math.max(0, (item.quantity || 0) * (item.unitPrice || 0));
    const vatPct =
      typeof item.vatPercent === 'number' && Number.isFinite(item.vatPercent)
        ? Math.max(0, Math.min(100, item.vatPercent))
        : 0;

    subtotal += lineBase;
    vat += lineBase * (vatPct / 100);
  }

  const subtotalAmount = Number(subtotal.toFixed(2));
  const vatAmount = Number(vat.toFixed(2));
  const totalAmount = Number((subtotalAmount + vatAmount).toFixed(2));

  return { subtotalAmount, vatAmount, totalAmount };
}

/**
 * Ordena albaranes archivados por fecha o por importe total.
 * Por defecto ('date_desc') muestra primero los más recientes.
 */
export function sortDeliveryNotes(
  notes: ArchivedDeliveryNote[],
  sortBy: DeliveryNoteSortOrder = 'date_desc'
): ArchivedDeliveryNote[] {
  const copy = [...notes];

  const getDateScore = (note: ArchivedDeliveryNote): number => {
    const docTs = Date.parse(note.documentDate || '');
    if (Number.isFinite(docTs)) return docTs;
    const savedTs = Date.parse(note.savedAt || '');
    return Number.isFinite(savedTs) ? savedTs : 0;
  };

  const getSavedScore = (note: ArchivedDeliveryNote): number => {
    const savedTs = Date.parse(note.savedAt || '');
    return Number.isFinite(savedTs) ? savedTs : 0;
  };

  copy.sort((a, b) => {
    if (sortBy === 'date_desc') {
      const diff = getDateScore(b) - getDateScore(a);
      return diff !== 0 ? diff : getSavedScore(b) - getSavedScore(a);
    }
    if (sortBy === 'date_asc') {
      const diff = getDateScore(a) - getDateScore(b);
      return diff !== 0 ? diff : getSavedScore(a) - getSavedScore(b);
    }
    if (sortBy === 'amount_desc') {
      const diff = (b.totalAmount || 0) - (a.totalAmount || 0);
      return diff !== 0 ? diff : getDateScore(b) - getDateScore(a);
    }
    const diff = (a.totalAmount || 0) - (b.totalAmount || 0);
    return diff !== 0 ? diff : getDateScore(b) - getDateScore(a);
  });

  return copy;
}

export function filterDeliveryNotesBySchool(
  notes: ArchivedDeliveryNote[],
  schoolId: string
): ArchivedDeliveryNote[] {
  return notes.filter((n) => n.schoolId === schoolId);
}

/**
 * Carga la base de datos independiente de albaranes desde almacenamiento local.
 */
export function loadDeliveryNotesArchive(
  ownerKey?: string | null,
  storage?: Pick<Storage, 'getItem'> | null
): ArchivedDeliveryNote[] {
  const targetStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!targetStorage) return [];

  try {
    const raw = targetStorage.getItem(getDeliveryNotesArchiveKey(ownerKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is ArchivedDeliveryNote =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        typeof entry.id === 'string' &&
        typeof entry.schoolId === 'string' &&
        Array.isArray(entry.items)
    );
  } catch {
    return [];
  }
}

/**
 * Persiste la lista completa en la base de datos independiente de albaranes.
 * Si el almacenamiento alcanza el límite por imágenes grandes, conserva todos
 * los registros eliminando únicamente la miniatura de los más antiguos.
 */
export function persistDeliveryNotesArchive(
  notes: ArchivedDeliveryNote[],
  ownerKey?: string | null,
  storage?: Pick<Storage, 'setItem'> | null
): ArchivedDeliveryNote[] {
  const targetStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!targetStorage) return notes;

  const key = getDeliveryNotesArchiveKey(ownerKey);

  try {
    targetStorage.setItem(key, JSON.stringify(notes));
    return notes;
  } catch {
    // Fallback por límite de cuota: retirar imagen solo de los albaranes más antiguos
    const trimmed = notes.map((entry, idx) =>
      idx > 0 ? { ...entry, imageDataUrl: undefined } : entry
    );
    try {
      targetStorage.setItem(key, JSON.stringify(trimmed));
      return trimmed;
    } catch {
      const withoutImages = notes.map((entry) => ({
        ...entry,
        imageDataUrl: undefined,
      }));
      try {
        targetStorage.setItem(key, JSON.stringify(withoutImages));
        return withoutImages;
      } catch {
        return notes;
      }
    }
  }
}

export function inferNutritionalGroupFromProductType(
  productType: ProductType,
  productName: string
): NutritionalGroup {
  const norm = normalizeMatchText(productName);

  switch (productType) {
    case 'Carne':
      if (/\b(ternera|cerdo|cordero|buey|vaca|solomillo|lomo|chorizo|bacon|beicon|jamon)\b/.test(norm)) {
        return 'Carne roja';
      }
      return 'Carne blanca';
    case 'Pescado':
      if (/\b(salmon|atun|bonito|caballa|sardina|boqueron|trucha|pez espada|emperador)\b/.test(norm)) {
        return 'Pescado azul';
      }
      return 'Pescado blanco';
    case 'Verdura':
      return 'Verdura';
    case 'Fruta':
      return 'Fruta';
    case 'Legumbre':
      return 'Legumbre';
    case 'Cereal/Pasta':
      return 'Cereal/Patata';
    case 'Lácteo':
      return 'Lácteo';
    case 'Huevo':
      return 'Huevo';
    case 'Aceite/Condimento':
      return 'Grasa';
    case 'Especias':
    case 'Otros':
    default:
      return 'Verdura';
  }
}

function inferBasicAllergens(
  productName: string,
  productType: ProductType
): AllergenId[] {
  const norm = normalizeMatchText(productName);
  const allergens: AllergenId[] = [];

  if (productType === 'Pescado') {
    if (/\b(gamba|langostino|cangrejo|cigala|marisco)\b/.test(norm)) {
      allergens.push('crustaceos');
    } else if (/\b(calamar|sepia|pulpo|mejillon|almeja|chirla)\b/.test(norm)) {
      allergens.push('moluscos');
    } else {
      allergens.push('pescado');
    }
  } else if (productType === 'Lácteo') {
    allergens.push('lacteos');
  } else if (productType === 'Huevo') {
    allergens.push('huevos');
  } else if (
    productType === 'Cereal/Pasta' &&
    /\b(pasta|macarron|espagueti|fideo|tallarin|pan|harina|trigo|galleta|bizcocho|cuscus|semola)\b/.test(norm)
  ) {
    allergens.push('gluten');
  } else if (/\b(apio)\b/.test(norm)) {
    allergens.push('apio');
  } else if (/\b(mostaza)\b/.test(norm)) {
    allergens.push('mostaza');
  } else if (/\b(sesamo)\b/.test(norm)) {
    allergens.push('sesamo');
  } else if (/\b(soja)\b/.test(norm)) {
    allergens.push('soja');
  } else if (/\b(almendra|nuez|nueces|avellana|pistacho|anacardo)\b/.test(norm)) {
    allergens.push('frutos_cascara');
  } else if (/\b(cacahuete|cacahuetes)\b/.test(norm)) {
    allergens.push('cacahuetes');
  }

  return allergens;
}

export interface SyncDeliveryNoteIngredientsOutput {
  nextIngredients: Ingredient[];
  createdIngredients: Ingredient[];
  updatedIngredients: Ingredient[];
  auditDetails: string[];
}

/**
 * Sincroniza automáticamente todas las líneas válidas de un albarán con la base
 * de datos de Ingredientes:
 * - Si el ingrediente ya existe: actualiza su precio unitario y proveedor.
 * - Si es un ingrediente nuevo: lo crea automáticamente con su precio, proveedor y tipo de producto.
 */
export function syncDeliveryNoteItemsToIngredients(params: {
  items: DeliveryNoteItem[];
  supplierName: string;
  existingIngredients: Ingredient[];
  overrides?: DeliveryNoteSyncOverride[];
}): SyncDeliveryNoteIngredientsOutput {
  const cleanSupplier = params.supplierName.trim() || 'Proveedor de albarán';
  const overrideByItemId = new Map(
    (params.overrides ?? []).map((ov) => [ov.itemId, ov])
  );

  const pool: Ingredient[] = params.existingIngredients.map((ing) => ({ ...ing }));
  const createdIngredients: Ingredient[] = [];
  const updatedIds = new Set<string>();
  const updatedIngredientsMap = new Map<string, Ingredient>();
  const auditDetails: string[] = [];

  for (let idx = 0; idx < params.items.length; idx++) {
    const item = params.items[idx];
    const cleanName = String(item.productName ?? '').trim();
    if (!cleanName) continue;

    const override = overrideByItemId.get(item.id);
    if (override?.mode === 'skip') continue;

    const effectivePrice =
      override?.targetPrice !== undefined &&
      Number.isFinite(override.targetPrice) &&
      override.targetPrice >= 0
        ? Number(override.targetPrice.toFixed(2))
        : Number(Math.max(0, Number(item.unitPrice) || 0).toFixed(2));

    let matchedIdx = -1;

    if (override?.mode === 'update' && override.ingredientId) {
      matchedIdx = pool.findIndex((i) => i.id === override.ingredientId);
    } else if (override?.mode !== 'create') {
      const normName = normalizeMatchText(cleanName);
      matchedIdx = pool.findIndex((i) => normalizeMatchText(i.name) === normName);

      if (matchedIdx < 0) {
        const suggestion = suggestIngredientMatch(cleanName, pool);
        if (suggestion.ingredientId && suggestion.confidence >= 0.55) {
          matchedIdx = pool.findIndex((i) => i.id === suggestion.ingredientId);
        }
      }
    }

    if (matchedIdx >= 0) {
      const existing = pool[matchedIdx];
      const nextPrice =
        effectivePrice > 0 ? effectivePrice : existing.pricePerUnit;
      const nextSupplier = params.supplierName.trim()
        ? cleanSupplier
        : existing.supplier;

      const updated: Ingredient = {
        ...existing,
        pricePerUnit: nextPrice,
        supplier: nextSupplier,
        isEstimatedPrice: false,
      };
      pool[matchedIdx] = updated;

      const wasNewlyCreatedInSameNote = createdIngredients.some(
        (c) => c.id === updated.id
      );
      if (!wasNewlyCreatedInSameNote) {
        updatedIds.add(updated.id);
        updatedIngredientsMap.set(updated.id, updated);
        auditDetails.push(
          `Actualizado ${existing.name}: ${formatEuro(existing.pricePerUnit)}/${existing.unit} → ${formatEuro(nextPrice)}/${existing.unit} · Proveedor: ${nextSupplier}`
        );
      }
    } else {
      const productType = inferProductType(cleanName);
      const nutritionalGroup = inferNutritionalGroupFromProductType(
        productType,
        cleanName
      );
      const safeSlug = normalizeMatchText(cleanName)
        .replace(/\s+/g, '-')
        .slice(0, 24);
      const newIngredient: Ingredient = {
        id: `ing-alb-${Date.now()}-${idx}-${safeSlug || 'item'}`,
        name: cleanName,
        supplier: cleanSupplier,
        pricePerUnit: effectivePrice,
        unit: item.unit === 'L' ? 'L' : 'kg',
        wastePercent: 0,
        nutritionalGroup,
        productType,
        season: 'Todo el año',
        allergens: inferBasicAllergens(cleanName, productType),
        isLocal: false,
        isOrganic: false,
        isEstimatedPrice: false,
      };

      pool.push(newIngredient);
      createdIngredients.push(newIngredient);
      auditDetails.push(
        `Nuevo ingrediente ${newIngredient.name} (${productType}): ${formatEuro(newIngredient.pricePerUnit)}/${newIngredient.unit} · Proveedor: ${newIngredient.supplier}`
      );
    }
  }

  return {
    nextIngredients: pool,
    createdIngredients,
    updatedIngredients: Array.from(updatedIngredientsMap.values()).filter((i) =>
      updatedIds.has(i.id)
    ),
    auditDetails,
  };
}

/**
 * Construye el registro estructurado de albarán para guardar en la base de datos
 * independiente del histórico de albaranes.
 */
export function buildArchivedDeliveryNote(params: {
  schoolId: string;
  schoolName: string;
  note: DeliveryNoteData;
  imageDataUrl?: string | null;
  fileName?: string;
  createdIngredientsCount: number;
  updatedIngredientsCount: number;
}): ArchivedDeliveryNote {
  const validItems = params.note.items
    .filter((it) => String(it.productName ?? '').trim().length > 0)
    .map((it) => ({
      ...it,
      productName: it.productName.trim(),
      quantity: Number(Math.max(0, Number(it.quantity) || 0).toFixed(2)),
      unitPrice: Number(Math.max(0, Number(it.unitPrice) || 0).toFixed(2)),
      vatPercent:
        typeof it.vatPercent === 'number' && Number.isFinite(it.vatPercent)
          ? Number(Math.max(0, Math.min(100, it.vatPercent)).toFixed(2))
          : 0,
      totalAmount: Number(Math.max(0, Number(it.totalAmount) || 0).toFixed(2)),
    }));

  const totals = computeDeliveryNoteTotals(validItems);
  const nowIso = new Date().toISOString();

  return {
    id: `alb-arch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    schoolId: params.schoolId,
    schoolName: params.schoolName,
    savedAt: nowIso,
    documentDate:
      params.note.documentDate?.trim() || nowIso.slice(0, 10),
    supplierName:
      params.note.supplierName?.trim() || 'Proveedor sin especificar',
    documentNumber: params.note.documentNumber?.trim() || 'Sin número',
    notes: params.note.notes?.trim() || undefined,
    fileName: params.fileName?.trim() || undefined,
    imageDataUrl: params.imageDataUrl || undefined,
    items: validItems,
    subtotalAmount: totals.subtotalAmount,
    vatAmount: totals.vatAmount,
    totalAmount: totals.totalAmount,
    createdIngredientsCount: params.createdIngredientsCount,
    updatedIngredientsCount: params.updatedIngredientsCount,
  };
}
