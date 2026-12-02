import {
  FileCode2,
  FileText,
  LayoutTemplate,
  Printer,
  X,
} from 'lucide-react';
import { useMemo } from 'react';
import { Ingredient, Recipe, School } from '../types';
import {
  buildWordDocumentHtml,
  renderTechnicalSheetHtml,
} from '../utils/technicalSheetTemplate';

interface RecipeTemplateExportModalProps {
  recipe: Recipe;
  school: School;
  ingredientsMap: Map<string, Ingredient>;
  defaultTemplateHtml?: string;
  onOpenTemplateConfigurator: () => void;
  onClose: () => void;
}

function slugifyFileName(raw: string): string {
  return (
    raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'ficha-tecnica'
  );
}

export function RecipeTemplateExportModal({
  recipe,
  school,
  ingredientsMap,
  defaultTemplateHtml,
  onOpenTemplateConfigurator,
  onClose,
}: RecipeTemplateExportModalProps) {
  const customTemplate = school.technicalSheetTemplate;

  const renderedHtml = useMemo(
    () =>
      renderTechnicalSheetHtml({
        templateHtml: customTemplate?.html ?? defaultTemplateHtml,
        recipe,
        ingredientsMap,
        school,
      }),
    [customTemplate?.html, defaultTemplateHtml, recipe, ingredientsMap, school]
  );

  const fileBase = `ficha-tecnica-${slugifyFileName(recipe.name)}`;

  const handlePrintPdf = () => {
    // Imprimir desde un iframe oculto aislado (sin window.open ni alterar la app principal)
    const printFrame = document.createElement('iframe');
    printFrame.setAttribute('aria-hidden', 'true');
    printFrame.style.position = 'fixed';
    printFrame.style.right = '0';
    printFrame.style.bottom = '0';
    printFrame.style.width = '0';
    printFrame.style.height = '0';
    printFrame.style.border = '0';
    printFrame.srcdoc = renderedHtml;

    const cleanup = () => {
      setTimeout(() => {
        if (printFrame.parentNode) {
          printFrame.parentNode.removeChild(printFrame);
        }
      }, 1000);
    };

    printFrame.onload = () => {
      try {
        printFrame.contentWindow?.focus();
        printFrame.contentWindow?.print();
      } finally {
        cleanup();
      }
    };

    document.body.appendChild(printFrame);
  };

  const handleDownloadWord = () => {
    const wordHtml = buildWordDocumentHtml(renderedHtml, `Ficha Técnica — ${recipe.name}`);
    const blob = new Blob([wordHtml], {
      type: 'application/msword;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${fileBase}.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadHtml = () => {
    const blob = new Blob([renderedHtml], {
      type: 'text/html;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${fileBase}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-template-title"
    >
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Cabecera */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <h2
              id="export-template-title"
              className="font-display text-lg font-bold text-slate-900 truncate"
            >
              Exportar ficha técnica — {recipe.name}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Plantilla activa:{' '}
              <strong className="text-emerald-900">
                {customTemplate ? customTemplate.name : 'Plantilla estándar CEPlus'}
              </strong>
              {' · '}
              {school.name}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTemplateConfigurator();
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <LayoutTemplate className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
              Configurar plantilla
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar exportación de ficha técnica"
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Vista previa aislada */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-4">
          <iframe
            data-testid="recipe-export-preview-iframe"
            title={`Vista previa exportable de ${recipe.name}`}
            sandbox=""
            srcDoc={renderedHtml}
            className="h-[62vh] min-h-[460px] w-full rounded border border-slate-300 bg-white shadow-xs"
          />
        </div>

        {/* Barra de acciones de exportación */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <span className="text-xs text-slate-500">
            Todos los datos, costes por edad, alérgenos y logotipo del centro se han rellenado automáticamente.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            >
              <FileCode2 className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              Descargar HTML
            </button>
            <button
              type="button"
              onClick={handleDownloadWord}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
              Descargar Word (.doc)
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Imprimir / Guardar PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
