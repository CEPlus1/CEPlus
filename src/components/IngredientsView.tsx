import { Leaf, MapPin, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import {
  ALLERGENS,
  AllergenId,
  Ingredient,
  NUTRITIONAL_GROUPS,
  NutritionalGroup,
  PRODUCT_TYPES,
  ProductType,
  SEASONS,
  Season,
  UnitMeasure,
} from '../types';
import { calculateNetRealPrice, formatEuro, formatNumber } from '../utils/calculations';
import { inferProductType } from '../utils/recipeImportUtils';

interface IngredientsViewProps {
  ingredients: Ingredient[];
  usedIngredientIds: Set<string>;
  onSaveIngredient: (ingredient: Ingredient) => void;
  onDeleteIngredient: (id: string) => void;
  externalCreateTrigger?: number;
}

interface IngredientFormState {
  id: string;
  name: string;
  supplier: string;
  pricePerUnit: string;
  unit: UnitMeasure;
  wastePercent: string;
  nutritionalGroup: NutritionalGroup;
  productType: ProductType;
  season: Season;
  allergens: AllergenId[];
  isLocal: boolean;
  isOrganic: boolean;
}

function createEmptyForm(): IngredientFormState {
  return {
    id: '',
    name: '',
    supplier: '',
    pricePerUnit: '',
    unit: 'kg',
    wastePercent: '0',
    nutritionalGroup: 'Verdura',
    productType: 'Verdura',
    season: 'Todo el año',
    allergens: [],
    isLocal: false,
    isOrganic: false,
  };
}

export function IngredientsView({
  ingredients,
  usedIngredientIds,
  onSaveIngredient,
  onDeleteIngredient,
}: IngredientsViewProps) {
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>('Todos');
  const [supplierFilter, setSupplierFilter] = useState<string>('Todos');
  const [originFilter, setOriginFilter] = useState<'Todos' | 'local' | 'organic' | 'estimated'>('Todos');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState<IngredientFormState>(createEmptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const suppliers = useMemo(() => {
    const set = new Set(ingredients.map((i) => i.supplier).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [ingredients]);

  const originCounts = useMemo(
    () => ({
      local: ingredients.filter((i) => i.isLocal).length,
      organic: ingredients.filter((i) => i.isOrganic).length,
      estimated: ingredients.filter((i) => i.isEstimatedPrice).length,
    }),
    [ingredients]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ingredients
      .filter((item) => {
        if (groupFilter !== 'Todos' && item.nutritionalGroup !== groupFilter) {
          return false;
        }
        if (supplierFilter !== 'Todos' && item.supplier !== supplierFilter) {
          return false;
        }
        if (originFilter === 'local' && !item.isLocal) {
          return false;
        }
        if (originFilter === 'organic' && !item.isOrganic) {
          return false;
        }
        if (originFilter === 'estimated' && !item.isEstimatedPrice) {
          return false;
        }
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.supplier.toLowerCase().includes(q) ||
          item.nutritionalGroup.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [ingredients, search, groupFilter, supplierFilter, originFilter]);

  const openCreateModal = () => {
    setForm(createEmptyForm());
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (ing: Ingredient) => {
    setForm({
      id: ing.id,
      name: ing.name,
      supplier: ing.supplier,
      pricePerUnit: String(ing.pricePerUnit),
      unit: ing.unit,
      wastePercent: String(ing.wastePercent),
      nutritionalGroup: ing.nutritionalGroup,
      productType:
        ing.productType ?? inferProductType(ing.name, ing.nutritionalGroup),
      season: ing.season,
      allergens: [...ing.allergens],
      isLocal: Boolean(ing.isLocal),
      isOrganic: Boolean(ing.isOrganic),
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const toggleAllergen = (id: AllergenId) => {
    setForm((prev) => ({
      ...prev,
      allergens: prev.allergens.includes(id)
        ? prev.allergens.filter((a) => a !== id)
        : [...prev.allergens, id],
    }));
  };

  const livePriceNum = parseFloat(form.pricePerUnit.replace(',', '.'));
  const liveWasteNum = parseFloat(form.wastePercent.replace(',', '.'));
  const liveNetPrice =
    Number.isFinite(livePriceNum) && livePriceNum >= 0
      ? calculateNetRealPrice(
          livePriceNum,
          Number.isFinite(liveWasteNum) ? liveWasteNum : 0
        )
      : 0;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = form.name.trim();
    const trimmedSupplier = form.supplier.trim();
    const price = parseFloat(form.pricePerUnit.replace(',', '.'));
    const waste = parseFloat(form.wastePercent.replace(',', '.'));

    if (!trimmedName) {
      setFormError('Introduce el nombre del ingrediente.');
      return;
    }
    if (!trimmedSupplier) {
      setFormError('Introduce el proveedor del ingrediente.');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setFormError('El precio bruto debe ser mayor que 0 €.');
      return;
    }
    if (!Number.isFinite(waste) || waste < 0 || waste >= 95) {
      setFormError('El porcentaje de merma debe estar entre 0 % y 94 %.');
      return;
    }

    const saved: Ingredient = {
      id: form.id || `ing-${Date.now()}`,
      name: trimmedName,
      supplier: trimmedSupplier,
      pricePerUnit: Number(price.toFixed(2)),
      unit: form.unit,
      wastePercent: Number(waste.toFixed(1)),
      nutritionalGroup: form.nutritionalGroup,
      productType: form.productType,
      season: form.season,
      allergens: form.allergens,
      isLocal: form.isLocal,
      isOrganic: form.isOrganic,
      isEstimatedPrice: false,
    };

    onSaveIngredient(saved);
    setIsModalOpen(false);
  };

  const allergenLabelMap = useMemo(
    () => new Map(ALLERGENS.map((a) => [a.id, a])),
    []
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Ingredientes y proveedores
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Base de datos de materias primas, control de mermas, precio neto real y declaración de los 14 alérgenos obligatorios.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 rounded-md bg-emerald-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Nuevo ingrediente
        </button>
      </div>

      {/* Barra de filtros */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-4 md:grid-cols-12">
        <div className="md:col-span-4">
          <label htmlFor="ing-search" className="block text-xs font-medium text-slate-600 mb-1">
            Buscar ingrediente o proveedor
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="ing-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ej. merluza, lenteja, Huerta Mayorista..."
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
            />
          </div>
        </div>

        <div className="md:col-span-3">
          <label htmlFor="ing-group-filter" className="block text-xs font-medium text-slate-600 mb-1">
            Grupo nutricional
          </label>
          <select
            id="ing-group-filter"
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
          >
            <option value="Todos">Todos los grupos</option>
            {NUTRITIONAL_GROUPS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <label htmlFor="ing-supplier-filter" className="block text-xs font-medium text-slate-600 mb-1">
            Proveedor
          </label>
          <select
            id="ing-supplier-filter"
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
          >
            <option value="Todos">Todos los proveedores</option>
            {suppliers.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label htmlFor="ing-origin-filter" className="block text-xs font-medium text-slate-600 mb-1">
            Origen / Estado
          </label>
          <select
            id="ing-origin-filter"
            value={originFilter}
            onChange={(e) =>
              setOriginFilter(
                e.target.value as 'Todos' | 'local' | 'organic' | 'estimated'
              )
            }
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
          >
            <option value="Todos">Todos</option>
            <option value="local">Local / Km 0 ({originCounts.local})</option>
            <option value="organic">Ecológico ({originCounts.organic})</option>
            {originCounts.estimated > 0 && (
              <option value="estimated">
                Precio estimado ({originCounts.estimated})
              </option>
            )}
          </select>
        </div>
      </div>

      {/* Tabla principal de alta densidad */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Mostrando <strong className="font-mono tabular-nums text-slate-900">{filtered.length}</strong> de{' '}
              <span className="font-mono tabular-nums">{ingredients.length}</span> ingredientes
            </span>
            <span aria-hidden="true" className="text-slate-300">|</span>
            <span className="inline-flex items-center gap-1 font-medium text-emerald-900">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              {originCounts.local} Local (Km 0)
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-teal-800">
              <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
              {originCounts.organic} Ecológico
            </span>
            {originCounts.estimated > 0 && (
              <span className="font-medium text-amber-800">
                · {originCounts.estimated} con precio estimado (IA)
              </span>
            )}
          </div>
          <span>Precio neto real = Precio bruto / (1 - Merma)</span>
        </div>

        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              No se encontraron ingredientes con los filtros actuales.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Ajusta la búsqueda o registra una nueva materia prima en la base de datos.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Añadir ingrediente
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 pl-4 pr-3">Ingrediente</th>
                  <th className="px-3 py-3">Proveedor</th>
                  <th className="px-3 py-3">Grupo / Temporada</th>
                  <th className="px-3 py-3 text-right">Precio bruto</th>
                  <th className="px-3 py-3 text-right">Merma</th>
                  <th className="px-3 py-3 text-right">Precio neto real</th>
                  <th className="px-3 py-3">Alérgenos</th>
                  <th className="py-3 pl-3 pr-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((ing) => {
                  const netPrice = calculateNetRealPrice(
                    ing.pricePerUnit,
                    ing.wastePercent
                  );
                  const isUsed = usedIngredientIds.has(ing.id);
                  const isDeleting = deleteConfirmId === ing.id;

                  return (
                    <tr
                      key={ing.id}
                      className="transition-colors hover:bg-slate-50/80"
                    >
                      <td className="py-3 pl-4 pr-3 font-medium text-slate-900">
                        <div>{ing.name}</div>
                        {(ing.isLocal || ing.isOrganic || ing.isEstimatedPrice) && (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
                            {ing.isEstimatedPrice && (
                              <span
                                data-testid={`ing-estimated-tag-${ing.id}`}
                                className="inline-flex items-center rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-amber-900"
                              >
                                Precio estimado
                              </span>
                            )}
                            {ing.isLocal && (
                              <span
                                data-testid={`ing-local-tag-${ing.id}`}
                                className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-emerald-900"
                              >
                                <MapPin className="h-3 w-3" aria-hidden="true" />
                                Km 0
                              </span>
                            )}
                            {ing.isOrganic && (
                              <span
                                data-testid={`ing-organic-tag-${ing.id}`}
                                className="inline-flex items-center gap-1 rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 text-teal-900"
                              >
                                <Leaf className="h-3 w-3" aria-hidden="true" />
                                Ecológico
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-600">{ing.supplier}</td>
                      <td className="px-3 py-3 text-xs text-slate-600">
                        <span className="font-medium text-slate-800">
                          {ing.nutritionalGroup}
                        </span>
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span>{ing.season}</span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {formatEuro(ing.pricePerUnit)}/{ing.unit}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {formatNumber(ing.wastePercent, 0)} %
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums text-emerald-900 whitespace-nowrap">
                        {formatEuro(netPrice)}/{ing.unit}
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-600">
                        {ing.allergens.length === 0 ? (
                          <span className="text-slate-400">Ninguno</span>
                        ) : (
                          <span className="font-medium text-amber-800">
                            {ing.allergens
                              .map((a) => allergenLabelMap.get(a)?.label ?? a)
                              .join(', ')}
                          </span>
                        )}
                      </td>
                      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                        {isDeleting ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteIngredient(ing.id);
                                setDeleteConfirmId(null);
                              }}
                              className="rounded px-2 py-1 text-xs font-medium bg-red-600 text-white hover:bg-red-700"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(null)}
                              className="rounded px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(ing)}
                              aria-label={`Editar '${ing.name}'`}
                              className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-800"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(ing.id)}
                              disabled={isUsed}
                              title={
                                isUsed
                                  ? 'En uso en una o más fichas técnicas'
                                  : `Eliminar '${ing.name}'`
                              }
                              aria-label={`Eliminar '${ing.name}'`}
                              className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-emerald-800"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de creación / edición de ingrediente */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ing-modal-title"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2
                id="ing-modal-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                {form.id ? 'Editar ingrediente' : 'Nuevo ingrediente'}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Cerrar formulario de ingrediente"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 p-6">
              {formError && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800"
                >
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="ing-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Nombre del ingrediente *
                  </label>
                  <input
                    id="ing-name"
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Ej. Brócoli fresco"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ing-supplier"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Proveedor *
                  </label>
                  <input
                    id="ing-supplier"
                    type="text"
                    required
                    list="suppliers-datalist"
                    value={form.supplier}
                    onChange={(e) =>
                      setForm({ ...form, supplier: e.target.value })
                    }
                    placeholder="Ej. Huerta Mayorista del Sur"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                  <datalist id="suppliers-datalist">
                    {suppliers.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <div>
                  <label
                    htmlFor="ing-price"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Precio bruto (€) *
                  </label>
                  <input
                    id="ing-price"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.pricePerUnit}
                    onChange={(e) =>
                      setForm({ ...form, pricePerUnit: e.target.value })
                    }
                    placeholder="2.40"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ing-unit"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Unidad
                  </label>
                  <select
                    id="ing-unit"
                    value={form.unit}
                    onChange={(e) =>
                      setForm({ ...form, unit: e.target.value as UnitMeasure })
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  >
                    <option value="kg">Kilogramo (kg)</option>
                    <option value="L">Litro (L)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ing-waste"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Merma (%) *
                  </label>
                  <input
                    id="ing-waste"
                    type="number"
                    step="1"
                    min="0"
                    max="94"
                    required
                    value={form.wastePercent}
                    onChange={(e) =>
                      setForm({ ...form, wastePercent: e.target.value })
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>

                <div className="rounded-md border border-emerald-200 bg-emerald-50/70 px-3 py-2">
                  <span className="block text-xs font-medium text-emerald-900">
                    Precio neto real
                  </span>
                  <span
                    data-testid="live-net-price"
                    className="mt-1 block font-mono text-base font-semibold tabular-nums text-emerald-950"
                  >
                    {formatEuro(liveNetPrice)}/{form.unit}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="ing-product-type"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Tipo de producto
                  </label>
                  <select
                    id="ing-product-type"
                    value={form.productType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        productType: e.target.value as ProductType,
                      })
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  >
                    {PRODUCT_TYPES.map((pt) => (
                      <option key={pt} value={pt}>
                        {pt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ing-group"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Grupo nutricional
                  </label>
                  <select
                    id="ing-group"
                    value={form.nutritionalGroup}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        nutritionalGroup: e.target.value as NutritionalGroup,
                      })
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  >
                    {NUTRITIONAL_GROUPS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ing-season"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Temporada
                  </label>
                  <select
                    id="ing-season"
                    value={form.season}
                    onChange={(e) =>
                      setForm({ ...form, season: e.target.value as Season })
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  >
                    {SEASONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <fieldset>
                <legend className="text-xs font-semibold text-slate-700 mb-2">
                  Sostenibilidad y origen (Ecocomedores y compra responsable)
                </legend>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label
                    className={`flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 text-xs transition-colors ${
                      form.isLocal
                        ? 'border-emerald-400 bg-emerald-50/75 text-emerald-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      id="ing-is-local"
                      type="checkbox"
                      checked={form.isLocal}
                      onChange={(e) =>
                        setForm({ ...form, isLocal: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-800"
                    />
                    <div>
                      <div className="font-semibold flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
                        Producto Local / Proximidad (Km 0)
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Productor de cercanía o circuito corto de comercialización.
                      </div>
                    </div>
                  </label>

                  <label
                    className={`flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 text-xs transition-colors ${
                      form.isOrganic
                        ? 'border-teal-400 bg-teal-50/75 text-teal-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      id="ing-is-organic"
                      type="checkbox"
                      checked={form.isOrganic}
                      onChange={(e) =>
                        setForm({ ...form, isOrganic: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-800"
                    />
                    <div>
                      <div className="font-semibold flex items-center gap-1.5">
                        <Leaf className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                        Producto Ecológico
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Producción ecológica certificada para programas sostenibles.
                      </div>
                    </div>
                  </label>
                </div>
              </fieldset>

              <fieldset>
                <legend className="text-xs font-semibold text-slate-700 mb-2">
                  Alérgenos de declaración obligatoria (Reglamento UE 1169/2011)
                </legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {ALLERGENS.map((allergen) => {
                    const checked = form.allergens.includes(allergen.id);
                    return (
                      <label
                        key={allergen.id}
                        className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-xs transition-colors ${
                          checked
                            ? 'border-amber-300 bg-amber-50/70 text-amber-950 font-medium'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAllergen(allergen.id)}
                          className="h-3.5 w-3.5 rounded border-slate-300 accent-emerald-800"
                        />
                        <span className="truncate">{allergen.label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-emerald-900 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
                >
                  {form.id ? 'Guardar cambios' : 'Crear ingrediente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
