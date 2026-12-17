import { AppStateData, DayMenu, Recipe } from '../types';
import { appendAuditLog, createAuditEntry } from './audit';

export interface ClearRecipeMenuResult {
  nextMenusByDate: Record<string, DayMenu>;
  affectedDateKeys: string[];
  clearedSlotsCount: number;
}

/**
 * Limpia todas las referencias a un plato eliminado dentro de `menusByDate`,
 * dejando esos huecos vacíos (`null`) para que el Planificador y el Validador
 * Normativo disparen la alerta correspondiente de día incompleto / plato pendiente.
 */
export function removeRecipeFromMenusByDate(
  menusByDate: Record<string, DayMenu>,
  recipeId: string
): ClearRecipeMenuResult {
  let clearedSlotsCount = 0;
  const affectedDateKeys: string[] = [];
  const nextMenusByDate: Record<string, DayMenu> = {};

  for (const [dateKey, day] of Object.entries(menusByDate)) {
    if (!day) continue;
    let changed = false;
    let primeroId = day.primeroId;
    let segundoId = day.segundoId;
    let guarnicionId = day.guarnicionId ?? null;
    let postreId = day.postreId;

    if (primeroId === recipeId) {
      primeroId = null;
      clearedSlotsCount += 1;
      changed = true;
    }
    if (segundoId === recipeId) {
      segundoId = null;
      clearedSlotsCount += 1;
      changed = true;
    }
    if (guarnicionId === recipeId) {
      guarnicionId = null;
      clearedSlotsCount += 1;
      changed = true;
    }
    if (postreId === recipeId) {
      postreId = null;
      clearedSlotsCount += 1;
      changed = true;
    }

    if (changed) {
      affectedDateKeys.push(dateKey);
      nextMenusByDate[dateKey] = {
        primeroId,
        segundoId,
        ...(day.guarnicionId !== undefined || guarnicionId !== null
          ? { guarnicionId }
          : {}),
        postreId,
      };
    } else {
      nextMenusByDate[dateKey] = day;
    }
  }

  return {
    nextMenusByDate,
    affectedDateKeys: affectedDateKeys.sort(),
    clearedSlotsCount,
  };
}

export interface DeleteRecipeStateResult {
  nextState: AppStateData;
  deletedRecipe: Recipe | null;
  affectedDateKeys: string[];
  clearedSlotsCount: number;
}

/**
 * Elimina un plato del recetario (propio del centro o catálogo compartido)
 * aunque esté asignado en el Planificador de Menús, limpiando automáticamente
 * todos los huecos afectados y registrando la operación en el Audit Log.
 */
export function deleteRecipeFromAppState(
  prev: AppStateData,
  recipeId: string
): DeleteRecipeStateResult {
  const currentSchool =
    prev.schools.find((s) => s.id === prev.activeSchoolId) ?? prev.schools[0];
  const usesCustom = Boolean(currentSchool?.usesCustomCatalog);
  const effectiveRecipes =
    usesCustom && currentSchool?.customRecipes
      ? currentSchool.customRecipes
      : prev.sharedRecipes;

  const target = effectiveRecipes.find((r) => r.id === recipeId) ?? null;
  if (!target) {
    return {
      nextState: prev,
      deletedRecipe: null,
      affectedDateKeys: [],
      clearedSlotsCount: 0,
    };
  }

  const nextRecipes = effectiveRecipes.filter((r) => r.id !== recipeId);
  let totalClearedSlots = 0;
  const allAffectedDateKeys = new Set<string>();

  const nextSchools = prev.schools.map((s) => {
    const isActiveSchool = currentSchool ? s.id === currentSchool.id : false;
    // Si se borra del catálogo compartido, limpiar huecos en todos los colegios que usan base común.
    // Si se borra de un catálogo propio, limpiar solo en ese colegio.
    const shouldClearMenu = usesCustom ? isActiveSchool : !s.usesCustomCatalog;

    let nextMenusByDate = s.menusByDate;
    let clearedHere = 0;
    if (shouldClearMenu) {
      const cleaned = removeRecipeFromMenusByDate(s.menusByDate, recipeId);
      nextMenusByDate = cleaned.nextMenusByDate;
      clearedHere = cleaned.clearedSlotsCount;
      totalClearedSlots += clearedHere;
      for (const dk of cleaned.affectedDateKeys) {
        allAffectedDateKeys.add(dk);
      }
    }

    if (!isActiveSchool && clearedHere === 0) {
      return s;
    }

    let nextAuditLogs = s.auditLogs;
    if (isActiveSchool) {
      const menuNote =
        clearedHere > 0
          ? ` · ${clearedHere} hueco${clearedHere === 1 ? '' : 's'} vaciado${clearedHere === 1 ? '' : 's'} en el planificador`
          : '';
      const entry = createAuditEntry({
        author: prev.currentUser,
        schoolId: s.id,
        schoolName: s.name,
        scope: 'recipes',
        action: 'delete',
        entityName: target.name,
        summary: `Ficha técnica eliminada (${target.course} · ${target.mainGroup})${menuNote}`,
      });
      nextAuditLogs = appendAuditLog(s.auditLogs, entry);
    }

    return {
      ...s,
      menusByDate: nextMenusByDate,
      customRecipes:
        isActiveSchool && s.usesCustomCatalog ? nextRecipes : s.customRecipes,
      auditLogs: nextAuditLogs,
    };
  });

  return {
    nextState: {
      ...prev,
      sharedRecipes: usesCustom ? prev.sharedRecipes : nextRecipes,
      schools: nextSchools,
    },
    deletedRecipe: target,
    affectedDateKeys: Array.from(allAffectedDateKeys).sort(),
    clearedSlotsCount: totalClearedSlots,
  };
}
