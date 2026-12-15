import {
  FileOutput,
  Pencil,
  Thermometer,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { ALLERGENS, AllergenId, Ingredient, Recipe } from '../types';
import { ALLERGEN_ICON_MAP, renderAllergenIconSvg } from '../utils/allergenIcons';
import {
  calculateNetRealPrice,
  calculateRecipeCostByAge,
  formatEuro,
  getRecipeAllergens,
} from '../utils/calculations';

const allergenDataUriCache = new Map<string, string>();

function getAllergenSvgDataUri(allergenId: AllergenId, size: number): string {
  const key = `${allergenId}:${size}`;
  const cached = allergenDataUriCache.get(key);
  if (cached) return cached;
  const svg = renderAllergenIconSvg(allergenId, size);
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  allergenDataUriCache.set(key, uri);
  return uri;
}

export function AllergenIconImg({
  allergenId,
  size = 18,
}: {
  allergenId: AllergenId;
  size?: number;
}) {
  const meta = ALLERGEN_ICON_MAP[allergenId];
  if (!meta) return null;
  return (
    <img
      src={getAllergenSvgDataUri(allergenId, size)}
      width={size}
      height={size}
      alt={meta.fullLabel}
      title={meta.fullLabel}
      className="inline-block shrink-0 select-none"
    />
  );
}

interface RecipeDetailModalProps {
  recipe: Recipe;
  ingredientsMap: Map<string, Ingredient>;
  isUsedInMenu: boolean;
  hasChildModalOpen?: boolean;
  onEdit: (recipe: Recipe) => void;
  onExport: (recipe: Recipe) => void;
  onDelete: (recipeId: string) => void;
  onClose: () => void;
}

export function RecipeDetailModal({
  recipe,
  ingredientsMap,
  isUsedInMenu,
  hasChildModalOpen = false,
  onEdit,
  onExport,
  onDelete,
  onClose,
}: RecipeDetailModalProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    setConfirmingDelete(false);
  }, [recipe.id]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !hasChildModalOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasChildModalOpen, onClose]);

  const costs = calculateRecipeCostByAge(recipe, ingredientsMap);
  const rawAllergens = getRecipeAllergens(recipe, ingredientsMap);
  const orderedAllergens = ALLERGENS.map((a) => a.id).filter((id) =>
    rawAllergens.includes(id)
  );

  return (
    <div
      data-testid="recipe-detail-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/55 p-4"
      role="dialog"
      aria-modal={!hasChildModalOpen}
      aria-hidden={hasChildModalOpen || undefined}
      aria-labelledby="recipe-detail-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Cabecera fija con acciones y botón de cierre */}
        <div className="flex flex-col gap-3 border-b border-slate-200 bg-white px-6 py-4 sm:flex-row sm:items-start sm:justify-between shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-slate-500">
              <span className="font-semibold text-emerald-900">
                {recipe.course}
              </span>
              <span aria-hidden="true">·</span>
              <span>Grupo principal: {recipe.mainGroup}</span>
              <span aria-hidden="true">·</span>
              <span>Técnica: {recipe.technique}</span>
            </div>
            <h2
              id="recipe-detail-modal-title"
              className="mt-1 font-display text-xl font-bold tracking-tight text-slate-900"
            >
              {recipe.name}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onExport(recipe)}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50/80 px-3 py-1.5 text-xs font-medium text-emerald-950 transition-colors hover:bg-emerald-100 whitespace-nowrap"
            >
              <FileOutput className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
              Exportar / Imprimir
            </button>

            <button
              type="button"
              onClick={() => onEdit(recipe)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Editar ficha
            </button>

            {confirmingDelete ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onDelete(recipe.id);
                    setConfirmingDelete(false);
                    onClose();
                  }}
                  className="rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="rounded-md px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-100 whitespace-nowrap"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                disabled={isUsedInMenu}
                title={
                  isUsedInMenu
                    ? 'Plato asignado actualmente en el calendario'
                    : `Eliminar '${recipe.name}'`
                }
                aria-label={`Eliminar '${recipe.name}'`}
                className="rounded-md border border-slate-200 p-1.5 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              data-testid="close-recipe-detail-btn"
              onClick={onClose}
              aria-label="Cerrar ficha técnica"
              className="ml-1 rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Cuerpo desplazable con el desglose completo */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {/* Coste por ración en 3 tramos */}
          <div className="grid grid-cols-3 divide-x divide-slate-200 bg-slate-50/70">
            <div className="px-6 py-4">
              <div className="text-xs text-slate-500">Infantil (3–5 años)</div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {formatEuro(costs.infantil)}
              </div>
            </div>
            <div className="px-6 py-4">
              <div className="text-xs text-slate-500">Primaria 1 (6–9 años)</div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-900">
                {formatEuro(costs.primaria1)}
              </div>
            </div>
            <div className="px-6 py-4">
              <div className="text-xs text-slate-500">Primaria 2 (10–12 años)</div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {formatEuro(costs.primaria2)}
              </div>
            </div>
          </div>

          {/* Alérgenos declarados */}
          <div className="px-6 py-4">
            <div className="text-xs font-semibold text-slate-600">
              Alérgenos calculados automáticamente
            </div>
            {orderedAllergens.length === 0 ? (
              <p className="mt-1.5 text-sm font-medium text-emerald-800">
                Libre de los 14 alérgenos de declaración obligatoria
              </p>
            ) : (
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                {orderedAllergens.map((allergenId) => {
                  const meta = ALLERGEN_ICON_MAP[allergenId];
                  return (
                    <span
                      key={allergenId}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800"
                    >
                      <AllergenIconImg allergenId={allergenId} size={18} />
                      <span>{meta?.fullLabel ?? allergenId}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {/* Tabla de escandallo */}
          <div className="px-6 py-5">
            <h3 className="mb-3 text-xs font-semibold text-slate-700">
              Escandallo de ingredientes (gramos netos por ración)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Ingrediente</th>
                    <th className="px-2 py-2 text-right font-semibold">Infantil</th>
                    <th className="px-2 py-2 text-right font-semibold">Prim. 1</th>
                    <th className="px-2 py-2 text-right font-semibold">Prim. 2</th>
                    <th className="py-2 pl-3 text-right font-semibold">Coste Prim. 1</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recipe.ingredients.map((line, idx) => {
                    const ing = ingredientsMap.get(line.ingredientId);
                    const netPrice = ing
                      ? calculateNetRealPrice(ing.pricePerUnit, ing.wastePercent)
                      : 0;
                    const lineCostP1 = (line.grams.primaria1 / 1000) * netPrice;
                    return (
                      <tr key={`${line.ingredientId}-${idx}`}>
                        <td className="py-2 pr-3 font-medium text-slate-800">
                          <span>{ing?.name ?? 'Ingrediente eliminado'}</span>
                          {ing?.isEstimatedPrice && (
                            <span className="ml-2 text-[11px] font-medium text-amber-800">
                              · Precio estimado
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-600">
                          {line.grams.infantil} g
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums font-medium text-slate-900">
                          {line.grams.primaria1} g
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-600">
                          {line.grams.primaria2} g
                        </td>
                        <td className="py-2 pl-3 text-right font-mono tabular-nums text-slate-700">
                          {formatEuro(lineCostP1)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pasos y Notas APPCC */}
          <div className="grid grid-cols-1 gap-6 px-6 py-5 md:grid-cols-2">
            <div>
              <h3 className="mb-2 text-xs font-semibold text-slate-700">
                Pasos de elaboración
              </h3>
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
                {recipe.steps || 'Sin pasos registrados.'}
              </p>
            </div>
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Thermometer
                  className="h-3.5 w-3.5 text-emerald-800"
                  aria-hidden="true"
                />
                Control APPCC y temperaturas críticas
              </h3>
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
                {recipe.appccNotes || 'Sin observaciones APPCC.'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
