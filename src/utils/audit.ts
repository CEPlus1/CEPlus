import {
  AuditAction,
  AuditLogEntry,
  AuditScope,
  Ingredient,
  Recipe,
} from '../types';
import { calculateRecipeCostByAge, formatEuro } from './calculations';

const MAX_AUDIT_ENTRIES = 500;

export const DEFAULT_STAFF_MEMBERS = [
  'Laura Méndez (Nutricionista)',
  'Carlos Ruiz (Jefe de Cocina)',
  'Marta Gómez (Dirección)',
];

export function createAuditEntry(params: {
  author: string;
  schoolId: string;
  schoolName: string;
  scope: AuditScope;
  action: AuditAction;
  entityName: string;
  summary: string;
  details?: string[];
  timestamp?: string;
}): AuditLogEntry {
  const cleanAuthor = params.author.trim() || DEFAULT_STAFF_MEMBERS[0];
  return {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: params.timestamp ?? new Date().toISOString(),
    author: cleanAuthor,
    schoolId: params.schoolId,
    schoolName: params.schoolName,
    scope: params.scope,
    action: params.action,
    entityName: params.entityName,
    summary: params.summary,
    details: params.details && params.details.length > 0 ? params.details : undefined,
  };
}

export function appendAuditLog(
  logs: AuditLogEntry[],
  entry: AuditLogEntry
): AuditLogEntry[] {
  return [entry, ...logs].slice(0, MAX_AUDIT_ENTRIES);
}

/**
 * Calcula un diff detallado entre la versión anterior y nueva de una ficha técnica (escandallo).
 */
export function buildRecipeAuditPayload(
  prev: Recipe | undefined,
  next: Recipe,
  ingredientsMap: Map<string, Ingredient>
): {
  action: AuditAction;
  summary: string;
  details: string[];
} {
  const nextCosts = calculateRecipeCostByAge(next, ingredientsMap);

  if (!prev) {
    return {
      action: 'create',
      summary: `Nueva ficha técnica creada (${next.course} · ${next.mainGroup} · ${next.technique})`,
      details: [
        `Ingredientes incluidos: ${next.ingredients.length}`,
        `Coste por ración: Infantil ${formatEuro(nextCosts.infantil)} · Prim. 1 ${formatEuro(nextCosts.primaria1)} · Prim. 2 ${formatEuro(nextCosts.primaria2)}`,
      ],
    };
  }

  const prevCosts = calculateRecipeCostByAge(prev, ingredientsMap);
  const details: string[] = [];

  if (prev.name !== next.name) {
    details.push(`Nombre: "${prev.name}" → "${next.name}"`);
  }
  if (prev.course !== next.course) {
    details.push(`Tipo de plato: ${prev.course} → ${next.course}`);
  }
  if (prev.mainGroup !== next.mainGroup) {
    details.push(`Grupo principal: ${prev.mainGroup} → ${next.mainGroup}`);
  }
  if (prev.technique !== next.technique) {
    details.push(`Técnica culinaria: ${prev.technique} → ${next.technique}`);
  }

  // Comparar ingredientes y gramajes por tramo
  const prevById = new Map(prev.ingredients.map((l) => [l.ingredientId, l]));
  const nextById = new Map(next.ingredients.map((l) => [l.ingredientId, l]));

  for (const [ingId, nextLine] of nextById.entries()) {
    const ingName = ingredientsMap.get(ingId)?.name ?? ingId;
    const prevLine = prevById.get(ingId);
    if (!prevLine) {
      details.push(
        `Añadido ${ingName}: ${nextLine.grams.infantil}/${nextLine.grams.primaria1}/${nextLine.grams.primaria2} g`
      );
    } else if (
      prevLine.grams.infantil !== nextLine.grams.infantil ||
      prevLine.grams.primaria1 !== nextLine.grams.primaria1 ||
      prevLine.grams.primaria2 !== nextLine.grams.primaria2
    ) {
      details.push(
        `Gramaje ${ingName}: ${prevLine.grams.infantil}/${prevLine.grams.primaria1}/${prevLine.grams.primaria2} g → ${nextLine.grams.infantil}/${nextLine.grams.primaria1}/${nextLine.grams.primaria2} g`
      );
    }
  }

  for (const [ingId] of prevById.entries()) {
    if (!nextById.has(ingId)) {
      const ingName = ingredientsMap.get(ingId)?.name ?? ingId;
      details.push(`Retirado ingrediente: ${ingName}`);
    }
  }

  if (prev.steps !== next.steps) {
    details.push('Pasos de elaboración actualizados');
  }
  if (prev.appccNotes !== next.appccNotes) {
    details.push('Notas APPCC / temperaturas críticas actualizadas');
  }

  if (Math.abs(prevCosts.primaria1 - nextCosts.primaria1) >= 0.005) {
    details.push(
      `Coste Prim. 1: ${formatEuro(prevCosts.primaria1)} → ${formatEuro(nextCosts.primaria1)}`
    );
  }

  const summary =
    details.length > 0
      ? `Ficha técnica modificada (${details.length} cambio${details.length === 1 ? '' : 's'} en escandallo)`
      : 'Ficha técnica guardada sin cambios estructurales';

  return {
    action: 'update',
    summary,
    details,
  };
}

export function formatAuditTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export function buildAuditCsv(entries: AuditLogEntry[]): string {
  const escape = (val: string) => {
    if (val.includes(';') || val.includes('"') || val.includes('\n')) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };
  const header = 'Fecha y hora;Colegio;Responsable;Módulo;Acción;Elemento;Resumen;Detalles';
  const rows = entries.map((e) =>
    [
      escape(formatAuditTimestamp(e.timestamp)),
      escape(e.schoolName || 'Sin centro'),
      escape(e.author),
      escape(
        e.scope === 'planner'
          ? 'Planificador de menús'
          : e.scope === 'recipes'
            ? 'Fichas técnicas'
            : e.scope === 'rules'
              ? 'Normativa y pliegos'
              : e.scope === 'employees'
                ? 'Personal y empleados'
                : e.scope === 'admin'
                  ? 'Administración global'
                  : 'Precios e ingredientes'
      ),
      escape(e.action),
      escape(e.entityName),
      escape(e.summary),
      escape((e.details ?? []).join(' | ')),
    ].join(';')
  );
  return '\uFEFF' + [header, ...rows].join('\n');
}
