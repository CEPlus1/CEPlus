import {
  AlertCircle,
  CheckCircle2,
  Code2,
  Eye,
  FileUp,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  HolidayEntry,
  Ingredient,
  Recipe,
  School,
  SchoolMenuTemplate,
} from '../types';
import {
  analyzeMenuBaseTemplate,
  GeminiServiceError,
} from '../services/geminiService';
import {
  buildWeekMenuFromDateMap,
  getMonthSchoolWeeks,
} from '../utils/calendarDates';
import {
  A4_LANDSCAPE_HEIGHT_PX,
  A4_LANDSCAPE_WIDTH_PX,
  DEFAULT_MENU_TEMPLATE_HTML,
  MENU_TEMPLATE_PLACEHOLDERS,
  renderWeeklyMenuHtml,
  sanitizeMenuTemplateHtml,
} from '../utils/menuTemplate';

interface SchoolMenuTemplateSectionProps {
  schoolName: string;
  schoolCode: string;
  schoolCity: string;
  schoolLogoDataUrl?: string;
  template?: SchoolMenuTemplate;
  sampleSchool?: School;
  recipes: Recipe[];
  ingredients: Ingredient[];
  onChangeTemplate: (next: SchoolMenuTemplate | undefined) => void;
}

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo HTML.'));
    reader.readAsText(file, 'utf-8');
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

export function SchoolMenuTemplateSection({
  schoolName,
  schoolCode,
  schoolCity,
  schoolLogoDataUrl,
  template,
  sampleSchool,
  recipes,
  ingredients,
  onChangeTemplate,
}: SchoolMenuTemplateSectionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [showHtmlEditor, setShowHtmlEditor] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);

  const effectiveHtml = template?.html?.trim()
    ? template.html
    : DEFAULT_MENU_TEMPLATE_HTML;

  const previewHtml = useMemo(() => {
    const now = new Date();
    const weeks = getMonthSchoolWeeks(now.getFullYear(), now.getMonth());
    const targetWeek = weeks.find((w) => w.containsToday) ?? weeks[0];

    const previewSchool: School = sampleSchool
      ? {
          ...sampleSchool,
          name: schoolName.trim() || sampleSchool.name,
          code: schoolCode.trim() || sampleSchool.code,
          city: schoolCity.trim() || sampleSchool.city,
          logoDataUrl: schoolLogoDataUrl || sampleSchool.logoDataUrl,
        }
      : {
          id: 'preview-school',
          name: schoolName.trim() || 'Centro Escolar',
          code: schoolCode.trim() || '28000000',
          city: schoolCity.trim() || 'España',
          logoDataUrl: schoolLogoDataUrl || undefined,
          diners: { infantil: 45, primaria1: 75, primaria2: 65 },
          maxDailyBudget: 2.5,
          usesCustomCatalog: false,
          menusByDate: {},
          holidaysByDate: {},
          rules: [],
          auditLogs: [],
        };

    const sampleHolidays: Record<string, HolidayEntry> = {
      ...(previewSchool.holidaysByDate ?? {}),
    };
    const weekMenu = buildWeekMenuFromDateMap(
      targetWeek,
      previewSchool.menusByDate,
      0,
      sampleHolidays
    );

    // Si la semana está vacía en un colegio nuevo, mostramos platos de ejemplo para que la vista previa sea útil
    const hasAnyRealDish = Object.values(weekMenu.days).some(
      (d) => d.primeroId || d.segundoId || d.postreId
    );
    if (!hasAnyRealDish && recipes.length > 0) {
      const pList = recipes.filter((r) => r.course === 'Primero');
      const sList = recipes.filter((r) => r.course === 'Segundo');
      const dList = recipes.filter((r) => r.course === 'Postre');
      const dayKeys = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'] as const;
      dayKeys.forEach((dayKey, idx) => {
        if (idx === 2) {
          const wedKey = targetWeek.days[2]?.dateKey;
          if (wedKey) {
            sampleHolidays[wedKey] = {
              type: 'festivo',
              reason: 'Festivo local (ejemplo)',
            };
          }
          return;
        }
        weekMenu.days[dayKey] = {
          primeroId: pList[idx % Math.max(1, pList.length)]?.id ?? null,
          segundoId: sList[idx % Math.max(1, sList.length)]?.id ?? null,
          postreId: dList[idx % Math.max(1, dList.length)]?.id ?? null,
        };
      });
    }

    return renderWeeklyMenuHtml({
      templateHtml: effectiveHtml,
      school: previewSchool,
      weekInfo: targetWeek,
      weekMenu,
      holidaysByDate: sampleHolidays,
      recipesMap: new Map(recipes.map((r) => [r.id, r])),
      ingredientsMap: new Map(ingredients.map((i) => [i.id, i])),
    });
  }, [
    effectiveHtml,
    sampleSchool,
    schoolName,
    schoolCode,
    schoolCity,
    schoolLogoDataUrl,
    recipes,
    ingredients,
  ]);

  const handleFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    setError(null);
    setStatusNotice(null);

    if (file.size > MAX_UPLOAD_BYTES) {
      setError(
        'El archivo supera el límite de 12 MB. Comprime el PDF o la imagen e inténtalo de nuevo.'
      );
      return;
    }

    const lower = file.name.toLowerCase();
    const isHtml =
      file.type === 'text/html' || lower.endsWith('.html') || lower.endsWith('.htm');
    const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
    const isImage =
      file.type.startsWith('image/') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.png') ||
      lower.endsWith('.webp');

    if (!isHtml && !isPdf && !isImage) {
      setError('Formato no soportado. Adjunta un archivo PDF, imagen (JPG/PNG) o HTML.');
      return;
    }

    try {
      if (isHtml) {
        const rawText = await readFileAsText(file);
        const alreadyHasTokens =
          rawText.includes('{{nombre_colegio}}') ||
          rawText.includes('{{lunes_primero}}') ||
          rawText.includes('{{lunes_contenido}}');

        if (alreadyHasTokens) {
          const cleanHtml = sanitizeMenuTemplateHtml(rawText);
          onChangeTemplate({
            name: `Formato personalizado · ${file.name.replace(/\.[^.]+$/, '')}`,
            sourceFileName: file.name,
            layoutSummary: 'Plantilla HTML personalizada cargada directamente con marcadores CEPlus.',
            updatedAt: new Date().toISOString(),
            html: cleanHtml,
            isCustom: true,
          });
          setStatusNotice(
            `Plantilla HTML "${file.name}" cargada correctamente. Pulsa "Guardar cambios" para conservarla en este colegio.`
          );
          return;
        }

        // Si el HTML aún no tiene marcadores dinámicos, lo analiza con IA (con respaldo limpio si la IA no está disponible)
        setAnalyzing(true);
        try {
          const result = await analyzeMenuBaseTemplate({
            fileName: file.name,
            schoolName: schoolName.trim() || 'Centro Escolar',
            mimeType: 'text/html',
            textContent: rawText,
          });
          onChangeTemplate({
            name: result.templateName,
            sourceFileName: file.name,
            layoutSummary: result.layoutSummary,
            updatedAt: new Date().toISOString(),
            html: result.html,
            isCustom: true,
          });
          setStatusNotice(
            `Diseño replicado con IA desde "${file.name}" en A4 horizontal (5 columnas iguales).`
          );
        } catch (aiErr) {
          const cleanHtml = sanitizeMenuTemplateHtml(rawText);
          onChangeTemplate({
            name: `Formato HTML · ${file.name.replace(/\.[^.]+$/, '')}`,
            sourceFileName: file.name,
            layoutSummary:
              'Archivo HTML importado directamente (puedes ajustar marcadores en "Editar HTML").',
            updatedAt: new Date().toISOString(),
            html: cleanHtml,
            isCustom: true,
          });
          setStatusNotice(
            `Se cargó el HTML "${file.name}" directamente. (${aiErr instanceof Error ? aiErr.message : 'Puedes editar los marcadores manualmente.'})`
          );
        } finally {
          setAnalyzing(false);
        }
        return;
      }

      // PDF o Imagen (JPG/PNG/WebP): análisis multimodal con Gemini
      setAnalyzing(true);
      const dataUrl = await readFileAsDataUrl(file);
      const result = await analyzeMenuBaseTemplate({
        fileName: file.name,
        schoolName: schoolName.trim() || 'Centro Escolar',
        mimeType: file.type || (isPdf ? 'application/pdf' : 'image/jpeg'),
        fileBase64: dataUrl,
      });

      onChangeTemplate({
        name: result.templateName,
        sourceFileName: file.name,
        layoutSummary: result.layoutSummary,
        updatedAt: new Date().toISOString(),
        html: result.html,
        isCustom: true,
      });
      setStatusNotice(
        `Formato base replicado con IA desde "${file.name}" (A4 horizontal · 5 columnas iguales).`
      );
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        setError(err.userMessage);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudo analizar el modelo de menú adjunto.'
        );
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleManualHtmlChange = (nextHtml: string) => {
    onChangeTemplate({
      name: template?.name || `Formato menú · ${schoolName.trim() || 'Centro'}`,
      sourceFileName: template?.sourceFileName,
      layoutSummary:
        template?.layoutSummary || 'Plantilla HTML/CSS personalizada del centro.',
      updatedAt: new Date().toISOString(),
      html: nextHtml,
      isCustom: true,
    });
  };

  const handleInsertPlaceholder = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      handleManualHtmlChange(`${effectiveHtml}\n${token}`);
      return;
    }
    const start = el.selectionStart ?? effectiveHtml.length;
    const end = el.selectionEnd ?? effectiveHtml.length;
    const updated =
      effectiveHtml.slice(0, start) + token + effectiveHtml.slice(end);
    handleManualHtmlChange(updated);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleRestoreDefault = () => {
    onChangeTemplate(undefined);
    setError(null);
    setStatusNotice(
      'Se restaurará la plantilla limpia A4 horizontal por defecto al guardar.'
    );
  };

  return (
    <div
      data-testid="school-menu-template-section"
      className="rounded-md border border-slate-200 bg-slate-50/70 p-4 space-y-3"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold text-slate-900">
              Adjuntar menú (Formato base del centro)
            </h3>
            <span
              className={`text-[11px] font-semibold ${
                template?.isCustom ? 'text-emerald-800' : 'text-slate-500'
              }`}
            >
              · {template?.isCustom ? 'Formato propio activo' : 'Plantilla por defecto'}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-600">
            Sube el modelo actual del colegio (PDF, JPG, PNG o HTML). La IA replica su estética en una sola hoja A4 horizontal con 5 columnas iguales y soporte automático de días festivos.
          </p>
        </div>
      </div>

      {template?.isCustom && (
        <div className="rounded-md border border-emerald-200 bg-white px-3 py-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-emerald-950 truncate">
              {template.name}
            </span>
            {template.sourceFileName && (
              <span className="font-mono text-[11px] text-slate-500 shrink-0">
                {template.sourceFileName}
              </span>
            )}
          </div>
          {template.layoutSummary && (
            <p className="mt-0.5 text-[11px] text-slate-600">
              {template.layoutSummary}
            </p>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {statusNotice && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{statusNotice}</span>
        </div>
      )}

      <input
        ref={fileInputRef}
        id="school-menu-template-input"
        data-testid="school-menu-template-input"
        type="file"
        accept="application/pdf,image/jpeg,image/png,image/webp,text/html,.html,.htm"
        onChange={handleFileSelected}
        className="sr-only"
      />

      <div className="flex flex-wrap items-center gap-2">
        <label
          htmlFor="school-menu-template-input"
          className={`inline-flex items-center gap-1.5 rounded-md border border-emerald-800 bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap ${
            analyzing ? 'pointer-events-none opacity-60' : 'cursor-pointer'
          }`}
        >
          {analyzing ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Analizando diseño con IA...
            </>
          ) : (
            <>
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              {template?.isCustom
                ? 'Sustituir modelo (PDF / JPG / HTML)'
                : 'Adjuntar menú (PDF / JPG / HTML)'}
            </>
          )}
        </label>

        <button
          type="button"
          data-testid="preview-school-menu-template-btn"
          onClick={() => setShowPreviewModal(true)}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          Previsualizar A4
        </button>

        <button
          type="button"
          data-testid="toggle-menu-html-editor-btn"
          onClick={() => setShowHtmlEditor((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
        >
          <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
          {showHtmlEditor ? 'Ocultar HTML' : 'Editar HTML'}
        </button>

        {template?.isCustom && (
          <button
            type="button"
            data-testid="restore-default-menu-template-btn"
            onClick={handleRestoreDefault}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Restaurar por defecto
          </button>
        )}
      </div>

      {showHtmlEditor && (
        <div className="space-y-2 border-t border-slate-200 pt-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="school-menu-html-editor"
              className="text-[11px] font-semibold text-slate-700"
            >
              Plantilla HTML/CSS del menú (haz clic en un marcador para insertarlo)
            </label>
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <Sparkles className="h-3 w-3 text-emerald-700" aria-hidden="true" />
              A4 Horizontal · 5 columnas iguales
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {MENU_TEMPLATE_PLACEHOLDERS.map((p) => (
              <button
                key={p.token}
                type="button"
                title={p.description}
                onClick={() => handleInsertPlaceholder(p.token)}
                className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10.5px] text-slate-700 hover:border-emerald-700 hover:text-emerald-900"
              >
                {p.token}
              </button>
            ))}
          </div>

          <textarea
            ref={textareaRef}
            id="school-menu-html-editor"
            data-testid="school-menu-html-editor"
            rows={9}
            value={effectiveHtml}
            onChange={(e) => handleManualHtmlChange(e.target.value)}
            spellCheck={false}
            className="w-full rounded-md border border-slate-300 bg-white p-2.5 font-mono text-[11.5px] leading-relaxed text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
          />
        </div>
      )}

      {/* Modal de vista previa A4 horizontal en vivo */}
      {showPreviewModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="menu-template-preview-title"
        >
          <div className="flex max-h-[94vh] w-full max-w-5xl flex-col rounded-lg border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h4
                  id="menu-template-preview-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  Vista previa del formato base — A4 Horizontal (1 hoja)
                </h4>
                <p className="text-xs text-slate-500">
                  {template?.isCustom
                    ? template.name
                    : 'Plantilla limpia CEPlus por defecto'}{' '}
                  · 5 columnas de días de igual ancho
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                aria-label="Cerrar vista previa del formato de menú"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-auto bg-slate-100 p-5 flex justify-center">
              <div
                className="relative overflow-hidden rounded border border-slate-300 bg-white shadow-md"
                style={{
                  width: '100%',
                  maxWidth: '940px',
                  aspectRatio: `${A4_LANDSCAPE_WIDTH_PX} / ${A4_LANDSCAPE_HEIGHT_PX}`,
                }}
              >
                <iframe
                  title="Vista previa formato base de menú"
                  sandbox="allow-same-origin"
                  srcDoc={previewHtml}
                  style={{
                    width: `${A4_LANDSCAPE_WIDTH_PX}px`,
                    height: `${A4_LANDSCAPE_HEIGHT_PX}px`,
                    transform: 'scale(0.837)',
                    transformOrigin: 'top left',
                    border: 0,
                    pointerEvents: 'none',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
