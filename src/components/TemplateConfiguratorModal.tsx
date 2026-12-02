import {
  AlertCircle,
  CheckCircle2,
  Code2,
  FileUp,
  LayoutTemplate,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { ChangeEvent, useMemo, useRef, useState } from 'react';
import { Ingredient, Recipe, School, TechnicalSheetTemplate } from '../types';
import { cleanBase64Payload } from '../utils/geminiJsonUtils';
import {
  DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML,
  TEMPLATE_PLACEHOLDERS,
  renderTechnicalSheetHtml,
  sanitizeTemplateHtml,
} from '../utils/technicalSheetTemplate';
import {
  GeminiServiceError,
  analyzeTemplateDocument,
} from '../services/geminiService';

interface TemplateConfiguratorModalProps {
  school: School;
  recipes: Recipe[];
  ingredients: Ingredient[];
  defaultTemplateHtml?: string;
  onSaveTemplate: (template: TechnicalSheetTemplate | undefined) => void;
  onClose: () => void;
}

const MAX_TEMPLATE_FILE_BYTES = 12 * 1024 * 1024;

export function TemplateConfiguratorModal({
  school,
  recipes,
  ingredients,
  defaultTemplateHtml,
  onSaveTemplate,
  onClose,
}: TemplateConfiguratorModalProps) {
  const existing = school.technicalSheetTemplate;
  const effectiveDefaultHtml =
    defaultTemplateHtml && defaultTemplateHtml.trim().length > 20
      ? defaultTemplateHtml
      : DEFAULT_TECHNICAL_SHEET_TEMPLATE_HTML;

  const [templateName, setTemplateName] = useState<string>(
    existing?.name ?? `Plantilla oficial · ${school.name}`
  );
  const [sourceFileName, setSourceFileName] = useState<string | undefined>(
    existing?.sourceFileName
  );
  const [layoutSummary, setLayoutSummary] = useState<string>(
    existing?.layoutSummary ??
      'Plantilla estándar de CEPlus con cabecera de colegio, escandallo por edades, costes, alérgenos y control APPCC.'
  );
  const [htmlCode, setHtmlCode] = useState<string>(
    existing?.html ?? effectiveDefaultHtml
  );
  const [isCustomModified, setIsCustomModified] = useState<boolean>(Boolean(existing));
  const [showCodeEditor, setShowCodeEditor] = useState<boolean>(false);

  const [previewRecipeId, setPreviewRecipeId] = useState<string>(
    recipes[0]?.id ?? ''
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [errorState, setErrorState] = useState<{
    message: string;
    technicalDetail?: string;
  } | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const codeTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const ingredientsMap = useMemo(
    () => new Map(ingredients.map((i) => [i.id, i])),
    [ingredients]
  );

  const previewRecipe: Recipe = useMemo(() => {
    const found = recipes.find((r) => r.id === previewRecipeId) ?? recipes[0];
    if (found) return found;
    return {
      id: 'preview-sample',
      name: 'Lentejas estofadas con verduras',
      course: 'Primero',
      mainGroup: 'Legumbre',
      technique: 'Guiso',
      ingredients: [],
      steps: '1. Rehogar la verdura en aceite de oliva.\n2. Añadir legumbre y cocer a fuego suave.',
      appccNotes: 'Cocción >= 75 °C en centro de producto. Mantenimiento en caliente >= 65 °C.',
    };
  }, [recipes, previewRecipeId]);

  const renderedPreviewHtml = useMemo(
    () =>
      renderTechnicalSheetHtml({
        templateHtml: htmlCode,
        recipe: previewRecipe,
        ingredientsMap,
        school,
      }),
    [htmlCode, previewRecipe, ingredientsMap, school]
  );

  const handleFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    setErrorState(null);
    setStatusNotice(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_TEMPLATE_FILE_BYTES) {
      setErrorState({
        message: 'El documento supera el tamaño máximo permitido de 12 MB.',
        technicalDetail: `Tamaño detectado: ${(file.size / (1024 * 1024)).toFixed(2)} MB.`,
      });
      e.target.value = '';
      return;
    }

    const lower = file.name.toLowerCase();
    const validExt =
      lower.endsWith('.pdf') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.png') ||
      lower.endsWith('.webp') ||
      lower.endsWith('.docx') ||
      lower.endsWith('.doc') ||
      lower.endsWith('.html') ||
      lower.endsWith('.htm');

    if (!validExt) {
      setErrorState({
        message:
          'Formato de archivo no admitido. Sube un PDF, imagen (JPG/PNG/WebP), Word (.docx/.doc) o HTML.',
        technicalDetail: `Archivo seleccionado: "${file.name}" (${file.type || 'sin MIME'}).`,
      });
      e.target.value = '';
      return;
    }

    setSelectedFile(file);
    e.target.value = '';
  };

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('No se pudo leer el archivo binario.'));
      reader.readAsDataURL(file);
    });

  const readFileAsText = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('No se pudo leer el contenido de texto del archivo.'));
      reader.readAsText(file, 'UTF-8');
    });

  const handleAnalyzeModel = async () => {
    if (!selectedFile) return;
    setAnalyzing(true);
    setErrorState(null);
    setStatusNotice(null);

    try {
      const lower = selectedFile.name.toLowerCase();
      const isTextLike = lower.endsWith('.html') || lower.endsWith('.htm');

      let requestParams: {
        fileName: string;
        schoolName: string;
        mimeType?: string;
        fileBase64?: string;
        textContent?: string;
      };
      if (isTextLike) {
        const textContent = await readFileAsText(selectedFile);
        requestParams = {
          fileName: selectedFile.name,
          mimeType: selectedFile.type || 'text/html',
          textContent,
          schoolName: school.name,
        };
      } else {
        const dataUrl = await readFileAsDataUrl(selectedFile);
        const cleaned = cleanBase64Payload(dataUrl);
        let resolvedMime = selectedFile.type || cleaned.detectedMimeType || '';
        if (!resolvedMime && lower.endsWith('.pdf')) resolvedMime = 'application/pdf';
        if (!resolvedMime && lower.endsWith('.docx')) {
          resolvedMime =
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        }
        requestParams = {
          fileName: selectedFile.name,
          mimeType: resolvedMime,
          fileBase64: cleaned.base64,
          schoolName: school.name,
        };
      }

      const payload = await analyzeTemplateDocument(requestParams);

      const generatedHtml = sanitizeTemplateHtml(payload.html);
      setHtmlCode(generatedHtml);
      setTemplateName(
        payload.templateName || `Plantilla · ${selectedFile.name}`
      );
      setLayoutSummary(
        payload.layoutSummary ||
          'Estructura y estilos extraídos automáticamente del documento modelo.'
      );
      setSourceFileName(selectedFile.name);
      setIsCustomModified(true);
      setStatusNotice(
        `Plantilla extraída correctamente de "${selectedFile.name}". Revisa la vista previa y pulsa "Guardar plantilla".`
      );
    } catch (err: unknown) {
      if (err instanceof GeminiServiceError) {
        setErrorState({
          message: err.userMessage,
          technicalDetail: err.technicalDetail,
        });
      } else {
        setErrorState({
          message: 'Error al procesar el archivo modelo con la IA.',
          technicalDetail: err instanceof Error ? err.message : String(err),
        });
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleInsertPlaceholder = (token: string) => {
    setShowCodeEditor(true);
    setIsCustomModified(true);
    const el = codeTextareaRef.current;
    if (el) {
      const start = el.selectionStart ?? htmlCode.length;
      const end = el.selectionEnd ?? htmlCode.length;
      const next = htmlCode.slice(0, start) + token + htmlCode.slice(end);
      setHtmlCode(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + token.length, start + token.length);
      });
    } else {
      setHtmlCode((prev) => `${prev}\n${token}`);
    }
  };

  const handleRestoreDefault = () => {
    setHtmlCode(effectiveDefaultHtml);
    setTemplateName(`Plantilla estándar · ${school.name}`);
    setSourceFileName(undefined);
    setLayoutSummary(
      'Plantilla estándar de CEPlus con cabecera de colegio, escandallo por edades, costes, alérgenos y control APPCC.'
    );
    setIsCustomModified(false);
    setSelectedFile(null);
    setErrorState(null);
    setStatusNotice(
      'Se ha restaurado la plantilla por defecto. Pulsa «Guardar» para aplicarla al colegio.'
    );
  };

  const handleSave = () => {
    if (!isCustomModified && htmlCode.trim() === effectiveDefaultHtml.trim()) {
      onSaveTemplate(undefined);
      onClose();
      return;
    }

    const sanitized = sanitizeTemplateHtml(htmlCode);
    onSaveTemplate({
      name: templateName.trim() || `Plantilla · ${school.name}`,
      sourceFileName,
      layoutSummary: layoutSummary.trim() || undefined,
      html: sanitized,
      updatedAt: new Date().toISOString(),
      isCustom: true,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-config-title"
    >
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
        {/* Cabecera */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <LayoutTemplate
              className="h-5 w-5 text-emerald-800 shrink-0"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <h2
                id="template-config-title"
                className="font-display text-lg font-bold text-slate-900 truncate"
              >
                Configurar Plantilla de Ficha Técnica
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Colegio activo: <strong className="text-slate-700">{school.name}</strong> · Guardado independiente por centro
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configurador de plantilla"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Cuerpo */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Bloque de subida de documento modelo oficial */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  Importar documento modelo oficial (PDF, imagen, Word .docx/.doc o HTML)
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  Sube tu ficha técnica oficial en blanco o de ejemplo. La IA replicará su tabla, bordes, colores y celdas insertando los marcadores dinámicos de CEPlus.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
                  <FileUp className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
                  {selectedFile ? 'Cambiar modelo' : 'Adjuntar modelo'}
                  <input
                    data-testid="template-file-input"
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.doc,.html,.htm"
                    onChange={handleFileSelected}
                    className="sr-only"
                  />
                </label>

                <button
                  type="button"
                  disabled={!selectedFile || analyzing}
                  onClick={handleAnalyzeModel}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      Analizando diseño…
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Analizar modelo con IA
                    </>
                  )}
                </button>
              </div>
            </div>

            {selectedFile && (
              <div className="mt-2.5 text-xs text-slate-600">
                Archivo seleccionado:{' '}
                <strong className="text-slate-900">{selectedFile.name}</strong> (
                {(selectedFile.size / 1024).toFixed(1)} KB)
              </div>
            )}

            {errorState && (
              <div
                role="alert"
                className="mt-3 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                  <div className="min-w-0">
                    <div className="font-semibold">{errorState.message}</div>
                    {errorState.technicalDetail && (
                      <div className="mt-1 font-mono text-[11px] text-red-700 break-words">
                        Detalle técnico: {errorState.technicalDetail}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {statusNotice && (
              <div className="mt-3 flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" />
                <span>{statusNotice}</span>
              </div>
            )}
          </div>

          {/* Configuración y vista previa */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Columna izquierda: Datos, marcadores y código HTML/CSS */}
            <div className="lg:col-span-5 space-y-4">
              <div>
                <label
                  htmlFor="template-name-input"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Nombre de la plantilla
                </label>
                <input
                  id="template-name-input"
                  type="text"
                  value={templateName}
                  onChange={(e) => {
                    setTemplateName(e.target.value);
                    setIsCustomModified(true);
                  }}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                />
                {sourceFileName && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Origen: {sourceFileName}
                  </p>
                )}
              </div>

              {layoutSummary && (
                <div className="rounded-md border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">Estructura: </span>
                  {layoutSummary}
                </div>
              )}

              {/* Marcadores dinámicos */}
              <div className="rounded-md border border-slate-200 bg-white p-3.5">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Marcadores dinámicos disponibles
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCodeEditor((v) => !v)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Code2 className="h-3 w-3" aria-hidden="true" />
                    {showCodeEditor ? 'Ocultar HTML/CSS' : 'Editar HTML/CSS'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {TEMPLATE_PLACEHOLDERS.map((ph) => (
                    <button
                      key={ph.token}
                      type="button"
                      title={ph.description}
                      onClick={() => handleInsertPlaceholder(ph.token)}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-700 hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-900"
                    >
                      {ph.token}
                    </button>
                  ))}
                </div>
              </div>

              {showCodeEditor && (
                <div>
                  <label
                    htmlFor="template-html-editor"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Código HTML / CSS de la plantilla (se higieniza automáticamente)
                  </label>
                  <textarea
                    ref={codeTextareaRef}
                    id="template-html-editor"
                    rows={14}
                    value={htmlCode}
                    onChange={(e) => {
                      setHtmlCode(e.target.value);
                      setIsCustomModified(true);
                    }}
                    spellCheck={false}
                    className="w-full rounded-md border border-slate-300 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-100 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Columna derecha: Vista previa en vivo con iframe aislado */}
            <div className="lg:col-span-7 flex flex-col rounded-lg border border-slate-200 bg-slate-100 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
                <span className="text-xs font-semibold text-slate-800">
                  Vista previa en vivo (rellenada con datos reales)
                </span>
                {recipes.length > 0 && (
                  <select
                    aria-label="Plato de prueba para vista previa"
                    value={previewRecipe.id}
                    onChange={(e) => setPreviewRecipeId(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800 focus:border-emerald-800 focus:outline-none max-w-[240px]"
                  >
                    {recipes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="p-3 bg-slate-100 flex-1 min-h-[460px]">
                <iframe
                  data-testid="template-live-preview-iframe"
                  title="Vista previa de la plantilla de ficha técnica"
                  sandbox=""
                  srcDoc={renderedPreviewHtml}
                  className="h-[480px] w-full rounded border border-slate-300 bg-white"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Pie del modal */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={handleRestoreDefault}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Restaurar plantilla por defecto
          </button>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Guardar plantilla para este colegio
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
