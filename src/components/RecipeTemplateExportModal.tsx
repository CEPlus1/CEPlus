import {
  AlertCircle,
  CheckCircle2,
  FileText,
  FileUp,
  LayoutTemplate,
  Loader2,
  Printer,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, useMemo, useRef, useState } from 'react';
import { Ingredient, Recipe, School, TechnicalSheetTemplate } from '../types';
import { importOfficialTechnicalSheetFile } from '../utils/officialTemplateImport';
import { buildTechnicalSheetDocxBlob } from '../utils/technicalSheetDocx';
import {
  getSchoolTotalDiners,
  renderTechnicalSheetHtml,
  resolveEffectiveTechnicalSheetHtml,
} from '../utils/technicalSheetTemplate';

interface RecipeTemplateExportModalProps {
  recipe: Recipe;
  school: School;
  ingredientsMap: Map<string, Ingredient>;
  defaultTemplateHtml?: string;
  onSaveTemplate: (template: TechnicalSheetTemplate | undefined) => void;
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
  onSaveTemplate,
  onClose,
}: RecipeTemplateExportModalProps) {
  const existingTemplate = school.technicalSheetTemplate;
  const hasImportedModel = Boolean(
    existingTemplate &&
      typeof existingTemplate.html === 'string' &&
      existingTemplate.html.trim().length > 20
  );

  const [isImportingModel, setIsImportingModel] = useState(false);
  const [importingFileName, setImportingFileName] = useState('');
  const [isGeneratingDocx, setIsGeneratingDocx] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveTemplate = useMemo(
    () =>
      resolveEffectiveTechnicalSheetHtml(
        school.technicalSheetTemplate,
        defaultTemplateHtml
      ),
    [school.technicalSheetTemplate, defaultTemplateHtml]
  );

  const totalDiners = useMemo(() => getSchoolTotalDiners(school), [school]);

  const renderedHtml = useMemo(
    () =>
      renderTechnicalSheetHtml({
        templateHtml: effectiveTemplate.html,
        recipe,
        ingredientsMap,
        school,
      }),
    [effectiveTemplate.html, recipe, ingredientsMap, school]
  );

  const fileBase = `ficha-tecnica-${slugifyFileName(recipe.name)}`;

  const handleSelectCeplusStandard = () => {
    setErrorMessage('');
    setStatusMessage('');
    if (existingTemplate) {
      onSaveTemplate({
        ...existingTemplate,
        useStandard: true,
        updatedAt: new Date().toISOString(),
      });
    } else {
      onSaveTemplate(undefined);
    }
  };

  const handleSelectImportedModel = () => {
    setErrorMessage('');
    setStatusMessage('');
    if (hasImportedModel && existingTemplate) {
      onSaveTemplate({
        ...existingTemplate,
        useStandard: false,
        updatedAt: new Date().toISOString(),
      });
      return;
    }
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMessage('');
    setStatusMessage('');
    setIsImportingModel(true);
    setImportingFileName(file.name);

    try {
      const imported = await importOfficialTechnicalSheetFile(file, school.name);
      onSaveTemplate(imported);
      setStatusMessage(
        `Modelo oficial «${file.name}» importado y activado en la vista previa.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No se pudo importar el modelo oficial seleccionado.'
      );
    } finally {
      setIsImportingModel(false);
      setImportingFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePrintPdf = () => {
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

  const handleDownloadWord = async () => {
    setErrorMessage('');
    setIsGeneratingDocx(true);
    try {
      const docxBlob = await buildTechnicalSheetDocxBlob({
        recipe,
        school,
        ingredientsMap,
      });
      const url = URL.createObjectURL(docxBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${fileBase}.docx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No se pudo generar el archivo Word (.docx).'
      );
    } finally {
      setIsGeneratingDocx(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-template-title"
      data-testid="recipe-export-modal"
    >
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0 flex-1">
            <h2
              id="export-template-title"
              className="font-display text-lg font-bold text-slate-900 truncate"
            >
              Exportar ficha técnica — {recipe.name}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 truncate">
              Formato activo:{' '}
              <strong className="text-emerald-900">
                {effectiveTemplate.activeTemplateName}
              </strong>
              {' · '}
              {school.name}
              {' · '}
              <span className="font-semibold text-slate-700">
                {totalDiners} raciones
              </span>
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <input
              ref={fileInputRef}
              data-testid="export-template-file-input"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.html,.htm"
              onChange={handleFileChange}
              disabled={isImportingModel}
              className="hidden"
            />

            {/* Botón directo 1: Ficha técnica de CEPlus */}
            <button
              type="button"
              data-testid="export-template-ceplus-btn"
              disabled={isImportingModel}
              onClick={handleSelectCeplusStandard}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                !effectiveTemplate.isUsingImportedModel
                  ? 'border-emerald-800 bg-emerald-900 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <LayoutTemplate className="h-3.5 w-3.5" aria-hidden="true" />
              Ficha técnica de CEPlus
            </button>

            {/* Botón directo 2: Ficha técnica importada */}
            <div className="inline-flex items-center">
              <button
                type="button"
                data-testid="export-template-imported-btn"
                disabled={isImportingModel}
                onClick={handleSelectImportedModel}
                className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  hasImportedModel ? 'rounded-l-md' : 'rounded-md'
                } ${
                  effectiveTemplate.isUsingImportedModel
                    ? 'border-emerald-800 bg-emerald-900 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {isImportingModel ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {isImportingModel
                  ? `Analizando${importingFileName ? ` «${importingFileName}»` : ''}...`
                  : 'Ficha técnica importada'}
              </button>
              {hasImportedModel && (
                <button
                  type="button"
                  data-testid="export-template-reupload-btn"
                  disabled={isImportingModel}
                  onClick={() => fileInputRef.current?.click()}
                  title="Subir otro modelo oficial (PDF o imagen)"
                  aria-label="Subir otro modelo oficial"
                  className="inline-flex items-center justify-center rounded-r-md border border-l-0 border-slate-300 bg-white px-2 py-1.5 text-slate-600 hover:bg-slate-50 hover:text-emerald-900"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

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

        {(statusMessage || errorMessage) && (
          <div className="border-b border-slate-200 bg-white px-6 py-2.5">
            {statusMessage && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-950"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                <span>{statusMessage}</span>
              </div>
            )}
            {errorMessage && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-900"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}
          </div>
        )}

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
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            data-testid="export-download-docx-btn"
            disabled={isGeneratingDocx || isImportingModel}
            onClick={handleDownloadWord}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap"
          >
            {isGeneratingDocx ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-800" aria-hidden="true" />
            ) : (
              <FileText className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
            )}
            {isGeneratingDocx ? 'Generando Word (.docx)...' : 'Descargar Word (.docx)'}
          </button>
          <button
            type="button"
            data-testid="export-print-pdf-btn"
            disabled={isImportingModel}
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Imprimir / Guardar PDF
          </button>
        </div>
      </div>
    </div>
  );
}
