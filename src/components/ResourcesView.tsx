import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  ExternalLink,
  Leaf,
  Scale,
} from 'lucide-react';
import { useState } from 'react';
import {
  DISH_DATABASE_PACKS,
  DishDatabasePack,
  ECOCOMEDORES_LINKS,
  OFFICIAL_NORMATIVE_LINKS,
} from '../data/resourcesData';
import { Recipe } from '../types';
import {
  DishPackImportResult,
  getPackImportStatus,
} from '../utils/recipePackImport';

interface ResourcesViewProps {
  schoolName: string;
  recipes: Recipe[];
  onImportDishPack: (pack: DishDatabasePack) => DishPackImportResult | null;
  onGoToRecipes?: () => void;
}

export function ResourcesView({
  schoolName,
  recipes,
  onImportDishPack,
  onGoToRecipes,
}: ResourcesViewProps) {
  const [expandedPacks, setExpandedPacks] = useState<Set<string>>(() => new Set());
  const [notification, setNotification] = useState<{
    tone: 'success' | 'info';
    message: string;
  } | null>(null);

  const togglePackPreview = (packId: string) => {
    setExpandedPacks((prev) => {
      const next = new Set(prev);
      if (next.has(packId)) {
        next.delete(packId);
      } else {
        next.add(packId);
      }
      return next;
    });
  };

  const handleImportPack = (pack: DishDatabasePack) => {
    const result = onImportDishPack(pack);
    if (!result) return;

    const addedCount = result.addedRecipes.length;
    const createdIngCount = result.createdIngredients.length;
    const skippedCount = result.skippedRecipeNames.length;

    if (addedCount === 0) {
      setNotification({
        tone: 'info',
        message: `Todos los platos de «${pack.title}» ya estaban presentes en tu recetario.`,
      });
      return;
    }

    const ingSuffix =
      createdIngCount > 0
        ? ` y ${createdIngCount} ingrediente${createdIngCount === 1 ? '' : 's'} nuevo${createdIngCount === 1 ? '' : 's'} con su tipo de producto`
        : '';
    const skipSuffix =
      skippedCount > 0
        ? ` (${skippedCount} ya existente${skippedCount === 1 ? '' : 's'} omitido${skippedCount === 1 ? '' : 's'})`
        : '';

    setNotification({
      tone: 'success',
      message: `Se han importado ${addedCount} plato${addedCount === 1 ? '' : 's'} nuevo${addedCount === 1 ? '' : 's'} a tu recetario${ingSuffix}${skipSuffix}.`,
    });
  };

  return (
    <div className="space-y-7">
      {/* Cabecera */}
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Recursos y Enlaces
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Normativa oficial de comedores escolares, portales de ecocomedores y bases de datos de platos listas para incorporar al recetario de{' '}
          <span className="font-medium text-slate-800">{schoolName}</span>.
        </p>
      </div>

      {/* Notificación limpia tras importar un pack */}
      {notification && (
        <div
          role="status"
          data-testid="resources-import-banner"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-medium ${
            notification.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
              : 'border-slate-200 bg-slate-50 text-slate-800'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <CheckCircle2
              className={`h-4 w-4 shrink-0 ${
                notification.tone === 'success'
                  ? 'text-emerald-700'
                  : 'text-slate-500'
              }`}
              aria-hidden="true"
            />
            <span>{notification.message}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {notification.tone === 'success' && onGoToRecipes && (
              <button
                type="button"
                data-testid="resources-go-to-recipes-btn"
                onClick={onGoToRecipes}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100/60"
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                Ir al recetario
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setNotification(null)}
              className="text-slate-600 hover:underline"
            >
              Ocultar
            </button>
          </div>
        </div>
      )}

      {/* Bloque 1: Normativa oficial de comedores escolares */}
      <section
        data-testid="resources-normative-section"
        className="space-y-3.5"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-emerald-800">
            <Scale className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              1. Normativa oficial de comedores escolares
            </h2>
            <p className="text-xs text-slate-500">
              Portales oficiales de referencia en España y la Unión Europea sobre nutrición escolar, alérgenos y seguridad alimentaria.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {OFFICIAL_NORMATIVE_LINKS.map((link) => (
            <a
              key={link.id}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={`resource-link-${link.id}`}
              className="group flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4 transition-colors hover:border-emerald-700 hover:bg-emerald-50/25"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                    {link.tag}
                  </span>
                  <ExternalLink
                    className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-emerald-800"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="mt-2.5 font-display text-sm font-bold text-slate-900 group-hover:text-emerald-950">
                  {link.title}
                </h3>
                <p className="mt-0.5 text-[11px] font-medium text-emerald-800">
                  {link.organization}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {link.description}
                </p>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] font-semibold text-emerald-800 group-hover:underline">
                Abrir portal oficial
              </div>
            </a>
          ))}
        </div>
      </section>

      {/* Bloque 2: Ecocomedores y alimentación sostenible */}
      <section data-testid="resources-eco-section" className="space-y-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800">
            <Leaf className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              2. Ecocomedores y alimentación sostenible
            </h2>
            <p className="text-xs text-slate-500">
              Programas de referencia en comedores ecológicos, compra pública responsable y calendarios de producto de temporada.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
          {ECOCOMEDORES_LINKS.map((link) => (
            <a
              key={link.id}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={`resource-link-${link.id}`}
              className="group flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4 transition-colors hover:border-emerald-700 hover:bg-emerald-50/25"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                    {link.tag}
                  </span>
                  <ExternalLink
                    className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-emerald-800"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="mt-2.5 font-display text-sm font-bold text-slate-900 group-hover:text-emerald-950">
                  {link.title}
                </h3>
                <p className="mt-0.5 text-[11px] font-medium text-teal-800">
                  {link.organization}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {link.description}
                </p>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] font-semibold text-emerald-800 group-hover:underline">
                Consultar recurso
              </div>
            </a>
          ))}
        </div>
      </section>

      {/* Bloque 3: Bases de datos de platos (Importación en 1 clic) */}
      <section data-testid="resources-packs-section" className="space-y-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-emerald-800">
            <Database className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              3. Bases de datos de platos (Importación en 1 clic)
            </h2>
            <p className="text-xs text-slate-500">
              Colecciones de platos preconfigurados con gramajes unificados, costes, alérgenos, pasos de elaboración, notas APPCC e ingredientes clasificados por tipo de producto.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white overflow-hidden">
          {DISH_DATABASE_PACKS.map((pack) => {
            const status = getPackImportStatus(pack, recipes);
            const isExpanded = expandedPacks.has(pack.id);
            const allImported = status.pendingCount === 0;

            return (
              <div
                key={pack.id}
                data-testid={`dish-pack-card-${pack.id}`}
                className="transition-colors"
              >
                <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-sm font-bold text-slate-900">
                        {pack.title}
                      </h3>
                      <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                        {pack.dishes.length} platos
                      </span>
                      <span className="rounded border border-emerald-200/80 bg-emerald-50/70 px-2 py-0.5 text-[11px] font-medium text-emerald-900">
                        {pack.category}
                      </span>
                      {status.alreadyPresentCount > 0 && !allImported && (
                        <span className="text-[11px] text-slate-500">
                          ({status.alreadyPresentCount} ya en tu recetario)
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {pack.subtitle}
                    </p>
                    <button
                      type="button"
                      data-testid={`toggle-pack-preview-${pack.id}`}
                      aria-expanded={isExpanded}
                      onClick={() => togglePackPreview(pack.id)}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {isExpanded
                        ? 'Ocultar platos incluidos'
                        : 'Ver platos incluidos'}
                    </button>
                  </div>

                  <div className="shrink-0">
                    {allImported ? (
                      <span
                        data-testid={`pack-imported-badge-${pack.id}`}
                        className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                        Ya en tu recetario
                      </span>
                    ) : (
                      <button
                        type="button"
                        data-testid={`import-pack-btn-${pack.id}`}
                        onClick={() => handleImportPack(pack)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        {status.alreadyPresentCount > 0
                          ? `Importar ${status.pendingCount} pendiente${status.pendingCount === 1 ? '' : 's'}`
                          : 'Importar en 1 clic'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Vista previa desplegable de platos incluidos */}
                {isExpanded && (
                  <div
                    data-testid={`pack-preview-list-${pack.id}`}
                    className="border-t border-slate-100 bg-slate-50/70 px-5 py-3.5"
                  >
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {pack.dishes.map((dish) => (
                        <div
                          key={dish.key}
                          className="flex items-start justify-between gap-2 rounded-md border border-slate-200/80 bg-white px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900">
                              {dish.name}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {dish.course} · {dish.technique} ·{' '}
                              {dish.ingredients.length} ingr.
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
