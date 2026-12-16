import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileDown,
  FileText,
  FileUp,
  LayoutTemplate,
  Loader2,
  Pencil,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AllergenId,
  Ingredient,
  Recipe,
  School,
  TechnicalSheetTemplate,
} from '../types';
import { ALLERGEN_ICON_MAP, renderAllergenIconSvg } from '../utils/allergenIcons';
import { importOfficialTechnicalSheetFile } from '../utils/officialTemplateImport';
import { buildTechnicalSheetDocxBlob } from '../utils/technicalSheetDocx';
import { exportTechnicalSheetToPdf } from '../utils/technicalSheetPdf';
import {
  getSchoolTotalDiners,
  renderTechnicalSheetHtml,
  resolveEffectiveTechnicalSheetHtml,
} from '../utils/technicalSheetTemplate';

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

interface RecipeDetailModalProps {
  recipe: Recipe;
  school: School;
  ingredientsMap: Map<string, Ingredient>;
  defaultTemplateHtml?: string;
  isUsedInMenu: boolean;
  hasChildModalOpen?: boolean;
  onEdit: (recipe: Recipe) => void;
  onSaveTemplate: (template: TechnicalSheetTemplate | undefined) => void;
  onDelete: (recipeId: string) => void;
  onClose: () => void;
}

export function RecipeDetailModal({
  recipe,
  school,
  ingredientsMap,
  defaultTemplateHtml,
  isUsedInMenu,
  hasChildModalOpen = false,
  onEdit,
  onSaveTemplate,
  onDelete,
  onClose,
}: RecipeDetailModalProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isImportingModel, setIsImportingModel] = useState(false);
  const [importingFileName, setImportingFileName] = useState('');
  const [isGeneratingDocx, setIsGeneratingDocx] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setConfirmingDelete(false);
    setStatusMessage('');
    setErrorMessage('');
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

  const existingTemplate = school.technicalSheetTemplate;
  const hasImportedModel = Boolean(
    existingTemplate &&
      typeof existingTemplate.html === 'string' &&
      existingTemplate.html.trim().length > 20
  );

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

  const handleDownloadPdf = async () => {
    setErrorMessage('');
    setIsGeneratingPdf(true);
    try {
      await exportTechnicalSheetToPdf({
        renderedHtml,
        fileBaseName: fileBase,
        download: true,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No se pudo generar el archivo PDF.'
      );
    } finally {
      setIsGeneratingPdf(false);
    }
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
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Cabecera fija con título, selector de plantilla, edición, borrado y cierre */}
        <div className="border-b border-slate-200 bg-white px-6 py-4 shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-slate-500">
                <span className="font-semibold text-emerald-900">
                  {recipe.course}
                </span>
                <span aria-hidden="true">·</span>
                <span>{recipe.mainGroup}</span>
                <span aria-hidden="true">·</span>
                <span>{recipe.technique}</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-slate-700">
                  {totalDiners} raciones
                </span>
              </div>
              <h2
                id="recipe-detail-modal-title"
                className="mt-0.5 font-display text-lg font-bold tracking-tight text-slate-900 truncate"
              >
                {recipe.name}
              </h2>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                data-testid="recipe-modal-edit-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(recipe);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Editar ficha
              </button>

              <button
                type="button"
                data-testid="recipe-modal-delete-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmingDelete((prev) => !prev);
                }}
                title={`Eliminar '${recipe.name}'`}
                aria-label={`Eliminar '${recipe.name}'`}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Eliminar
              </button>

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

          {/* Barra superior de selección directa de plantilla dentro del modal */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                data-testid="recipe-modal-template-file-input"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,.html,.htm"
                onChange={handleFileChange}
                disabled={isImportingModel}
                className="hidden"
              />

              <button
                type="button"
                data-testid="recipe-modal-template-ceplus-btn"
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

              <div className="inline-flex items-center">
                <button
                  type="button"
                  data-testid="recipe-modal-template-imported-btn"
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
                    data-testid="recipe-modal-template-reupload-btn"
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
            </div>

            <span className="text-xs text-slate-500">
              Vista previa:{' '}
              <strong className="text-emerald-900">
                {effectiveTemplate.activeTemplateName}
              </strong>
            </span>
          </div>
        </div>

        {/* Confirmación integrada en la interfaz para eliminar (sin window.confirm) */}
        {confirmingDelete && (
          <div
            data-testid="recipe-modal-delete-confirm"
            role="alertdialog"
            aria-label="Confirmar eliminación de plato"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-6 py-3 shrink-0"
          >
            <div className="flex items-start gap-2 text-xs text-red-950 min-w-0 flex-1">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">
                  ¿Eliminar «{recipe.name}» del recetario?
                </p>
                {isUsedInMenu && (
                  <p className="mt-0.5 text-red-800">
                    Este plato está asignado en el menú. Si lo eliminas, esos huecos quedarán vacíos y se mostrará una alerta de plato pendiente.
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="recipe-modal-delete-cancel-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmingDelete(false);
                }}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Cancelar
              </button>
              <button
                type="button"
                data-testid="recipe-modal-delete-confirm-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(recipe.id);
                  setConfirmingDelete(false);
                  onClose();
                }}
                className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
              >
                Sí, eliminar
              </button>
            </div>
          </div>
        )}

        {(statusMessage || errorMessage) && (
          <div className="border-b border-slate-200 bg-white px-6 py-2.5 shrink-0">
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

        {/* Vista previa directa lista para impresión */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-4">
          <iframe
            data-testid="recipe-detail-preview-iframe"
            title={`Vista previa para impresión de ${recipe.name}`}
            sandbox=""
            srcDoc={renderedHtml}
            className="h-[60vh] min-h-[460px] w-full rounded border border-slate-300 bg-white shadow-xs"
          />
        </div>

        {/* Pie con acciones directas de exportación a Word y PDF */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5 shrink-0">
          <button
            type="button"
            data-testid="recipe-detail-download-docx-btn"
            disabled={isGeneratingDocx || isGeneratingPdf || isImportingModel}
            onClick={handleDownloadWord}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap"
          >
            {isGeneratingDocx ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-800" aria-hidden="true" />
            ) : (
              <FileText className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
            )}
            {isGeneratingDocx ? 'Generando Word...' : 'Descargar Word'}
          </button>
          <button
            type="button"
            data-testid="recipe-detail-download-pdf-btn"
            disabled={isGeneratingPdf || isGeneratingDocx || isImportingModel}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
          >
            {isGeneratingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {isGeneratingPdf ? 'Generando PDF...' : 'Descargar PDF'}
          </button>
        </div>
      </div>
    </div>
  );
}
