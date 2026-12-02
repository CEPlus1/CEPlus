import {
  AlertCircle,
  BookmarkPlus,
  Building2,
  CheckCircle2,
  FileDown,
  ImageDown,
  Loader2,
  Mail,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  HolidayEntry,
  Ingredient,
  Recipe,
  School,
  WeekMenu,
} from '../types';
import {
  openMailtoLink,
  parseEmailRecipients,
  sendWeeklyMenuEmail,
} from '../services/emailService';
import {
  GeminiServiceError,
  generateSeasonalMenuIllustration,
} from '../services/geminiService';
import { CalendarWeekInfo } from '../utils/calendarDates';
import {
  exportWeeklyMenuToJpg,
  exportWeeklyMenuToPdf,
} from '../utils/menuExport';
import {
  A4_LANDSCAPE_HEIGHT_PX,
  A4_LANDSCAPE_WIDTH_PX,
  buildWeeklyMenuPlainTextSummary,
  formatSpanishWeekDateRange,
  renderWeeklyMenuHtml,
} from '../utils/menuTemplate';
import {
  MENU_SEASON_LABELS,
  MenuSeason,
  detectSeasonFromMonth,
  getPrimaryMonthOfWeek,
} from '../utils/menuVisuals';

interface WeeklyMenuExportModalProps {
  school: School;
  weekInfo: CalendarWeekInfo;
  weekMenu: WeekMenu;
  holidaysByDate: Record<string, HolidayEntry>;
  recipesMap: Map<string, Recipe>;
  ingredientsMap: Map<string, Ingredient>;
  onClose: () => void;
  onGoToSchoolsTemplate: () => void;
  onSaveSchoolRecipients: (emails: string[]) => void;
  onLogMenuExport: (params: {
    format: 'PDF' | 'JPG' | 'Correo electrónico';
    weekRangeLabel: string;
    details?: string[];
  }) => void;
}

export function WeeklyMenuExportModal({
  school,
  weekInfo,
  weekMenu,
  holidaysByDate,
  recipesMap,
  ingredientsMap,
  onClose,
  onGoToSchoolsTemplate,
  onSaveSchoolRecipients,
  onLogMenuExport,
}: WeeklyMenuExportModalProps) {
  const previewWrapRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(0.76);

  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingJpg, setExportingJpg] = useState(false);
  const [showEmailPanel, setShowEmailPanel] = useState(false);

  const weekRangeLabel = useMemo(
    () => formatSpanishWeekDateRange(weekInfo),
    [weekInfo]
  );

  const defaultSubject = `Menú semanal - ${school.name} - ${weekRangeLabel}`;
  const defaultBody = useMemo(
    () =>
      buildWeeklyMenuPlainTextSummary({
        school,
        weekInfo,
        weekMenu,
        holidaysByDate,
        recipesMap,
      }),
    [school, weekInfo, weekMenu, holidaysByDate, recipesMap]
  );

  const [recipientsInput, setRecipientsInput] = useState<string>(
    (school.savedRecipientEmails ?? []).join(', ')
  );
  const [emailSubject, setEmailSubject] = useState<string>(defaultSubject);
  const [emailBody, setEmailBody] = useState<string>(defaultBody);
  const [emailAttachmentFormat, setEmailAttachmentFormat] = useState<'pdf' | 'jpg'>('pdf');
  const [sendingEmail, setSendingEmail] = useState(false);

  const detectedSeason = useMemo(
    () => detectSeasonFromMonth(getPrimaryMonthOfWeek(weekInfo).month),
    [weekInfo]
  );

  const [selectedSeason, setSelectedSeason] = useState<MenuSeason>(detectedSeason);
  const [aiFoodBannerSvg, setAiFoodBannerSvg] = useState<string | null>(null);
  const [aiBannerTitle, setAiBannerTitle] = useState<string | null>(null);
  const [generatingIllustration, setGeneratingIllustration] = useState(false);

  const hasCustomTemplate = Boolean(school.menuTemplate?.isCustom);
  const customTemplateSupportsBanner = Boolean(
    school.menuTemplate?.html?.includes('{{ilustracion_alimentos}}')
  );
  const [useVisualDefaultLayout, setUseVisualDefaultLayout] = useState(false);

  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeTemplateHtml =
    hasCustomTemplate && !useVisualDefaultLayout
      ? school.menuTemplate?.html
      : undefined;

  const renderedHtml = useMemo(
    () =>
      renderWeeklyMenuHtml({
        templateHtml: activeTemplateHtml,
        school,
        weekInfo,
        weekMenu,
        holidaysByDate,
        recipesMap,
        ingredientsMap,
        seasonOverride: selectedSeason,
        customFoodBannerSvg: aiFoodBannerSvg,
      }),
    [
      activeTemplateHtml,
      school,
      weekInfo,
      weekMenu,
      holidaysByDate,
      recipesMap,
      ingredientsMap,
      selectedSeason,
      aiFoodBannerSvg,
    ]
  );

  const fileBaseName = `menu-${school.name}-${weekInfo.mondayKey}`;

  // Recalcular escala proporcional del lienzo A4 horizontal en tiempo real
  useEffect(() => {
    const updateScale = () => {
      const container = previewWrapRef.current;
      if (!container) return;
      const availableWidth = container.clientWidth;
      if (availableWidth > 0) {
        setPreviewScale(Math.min(1, availableWidth / A4_LANDSCAPE_WIDTH_PX));
      }
    };
    updateScale();
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(updateScale)
        : null;
    if (observer && previewWrapRef.current) {
      observer.observe(previewWrapRef.current);
    }
    window.addEventListener('resize', updateScale);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateScale);
    };
  }, [showEmailPanel]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleExportPdf = async () => {
    setFeedback(null);
    setExportingPdf(true);
    try {
      const asset = await exportWeeklyMenuToPdf({
        renderedHtml,
        fileBaseName,
        download: true,
      });
      onLogMenuExport({
        format: 'PDF',
        weekRangeLabel,
        details: [
          `Archivo generado: ${asset.fileName}`,
          `Plantilla aplicada: ${school.menuTemplate?.isCustom ? school.menuTemplate.name : 'Plantilla estándar A4 horizontal'}`,
        ],
      });
      setFeedback({
        tone: 'success',
        text: `PDF A4 horizontal descargado (${asset.fileName}) en una sola página.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo generar el PDF del menú semanal.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportJpg = async () => {
    setFeedback(null);
    setExportingJpg(true);
    try {
      const asset = await exportWeeklyMenuToJpg({
        renderedHtml,
        fileBaseName,
        download: true,
      });
      onLogMenuExport({
        format: 'JPG',
        weekRangeLabel,
        details: [
          `Imagen generada (escala 2x): ${asset.fileName}`,
          `Plantilla aplicada: ${school.menuTemplate?.isCustom ? school.menuTemplate.name : 'Plantilla estándar A4 horizontal'}`,
        ],
      });
      setFeedback({
        tone: 'success',
        text: `Imagen JPG de alta resolución descargada (${asset.fileName}), lista para WhatsApp o web del centro.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo generar la imagen JPG del menú semanal.',
      });
    } finally {
      setExportingJpg(false);
    }
  };

  const handleGenerateAiIllustration = async () => {
    setFeedback(null);
    setGeneratingIllustration(true);
    try {
      const dishesSample: string[] = [];
      for (const dayKey of Object.keys(weekMenu.days) as Array<keyof typeof weekMenu.days>) {
        const day = weekMenu.days[dayKey];
        for (const id of [day.primeroId, day.segundoId, day.postreId]) {
          if (!id) continue;
          const recipe = recipesMap.get(id);
          if (recipe && !dishesSample.includes(recipe.name)) {
            dishesSample.push(recipe.name);
          }
        }
      }

      const generated = await generateSeasonalMenuIllustration({
        season: selectedSeason,
        schoolName: school.name,
        dishesSample,
      });

      if (hasCustomTemplate && !customTemplateSupportsBanner) {
        setUseVisualDefaultLayout(true);
      }

      setAiFoodBannerSvg(generated.svgMarkup);
      setAiBannerTitle(generated.title);
      setFeedback({
        tone: 'success',
        text: `Ilustración vectorial generada con IA: "${generated.title}". Lista para exportar en PDF y JPG.`,
      });
    } catch (err) {
      const message =
        err instanceof GeminiServiceError
          ? err.userMessage
          : err instanceof Error
            ? err.message
            : 'No se pudo generar la ilustración con IA en este momento.';
      setFeedback({
        tone: 'error',
        text: message,
      });
    } finally {
      setGeneratingIllustration(false);
    }
  };

  const handleAddSavedRecipient = (email: string) => {
    const parsed = parseEmailRecipients(recipientsInput);
    if (!parsed.valid.includes(email)) {
      const next = [...parsed.valid, email];
      setRecipientsInput(next.join(', '));
    }
  };

  const handleRemoveSavedRecipient = (emailToRemove: string) => {
    const next = (school.savedRecipientEmails ?? []).filter(
      (e) => e !== emailToRemove
    );
    onSaveSchoolRecipients(next);
  };

  const handleSaveCurrentRecipients = () => {
    const parsed = parseEmailRecipients(recipientsInput);
    if (parsed.invalid.length > 0) {
      setFeedback({
        tone: 'error',
        text: `Corrige antes los correos no válidos: ${parsed.invalid.join(', ')}`,
      });
      return;
    }
    if (parsed.valid.length === 0) {
      setFeedback({
        tone: 'error',
        text: 'Introduce al menos un correo electrónico válido para guardarlo como habitual.',
      });
      return;
    }
    const merged = Array.from(
      new Set([...(school.savedRecipientEmails ?? []), ...parsed.valid])
    );
    onSaveSchoolRecipients(merged);
    setFeedback({
      tone: 'success',
      text: `Correos habituales del centro actualizados (${merged.length} guardados).`,
    });
  };

  const handleSendEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const parsed = parseEmailRecipients(recipientsInput);
    if (parsed.invalid.length > 0) {
      setFeedback({
        tone: 'error',
        text: `Revisa estas direcciones no válidas: ${parsed.invalid.join(', ')}`,
      });
      return;
    }
    if (parsed.valid.length === 0) {
      setFeedback({
        tone: 'error',
        text: 'Introduce al menos un destinatario válido (ej. direccion@colegio.es).',
      });
      return;
    }

    setSendingEmail(true);
    try {
      // Generamos el archivo elegido (PDF o JPG) sin descargar aún si va por API;
      // en modo local/mailto lo descargamos automáticamente para adjuntarlo.
      const asset =
        emailAttachmentFormat === 'pdf'
          ? await exportWeeklyMenuToPdf({
              renderedHtml,
              fileBaseName,
              download: false,
            })
          : await exportWeeklyMenuToJpg({
              renderedHtml,
              fileBaseName,
              download: false,
            });

      const result = await sendWeeklyMenuEmail({
        recipients: parsed.valid,
        subject: emailSubject,
        textBody: emailBody,
        attachment: {
          fileName: asset.fileName,
          mimeType: asset.mimeType,
          base64: asset.base64,
        },
      });

      if (result.mode === 'mailto') {
        // En modo vista previa local descargamos el archivo elegido y abrimos el cliente de correo
        const anchor = document.createElement('a');
        anchor.href = asset.dataUrl;
        anchor.download = asset.fileName;
        anchor.rel = 'noopener';
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);

        if (result.mailtoUrl) {
          openMailtoLink(result.mailtoUrl);
        }
      }

      onLogMenuExport({
        format: 'Correo electrónico',
        weekRangeLabel,
        details: [
          `Destinatarios (${parsed.valid.length}): ${parsed.valid.join(', ')}`,
          `Asunto: ${emailSubject}`,
          `Adjunto (${emailAttachmentFormat.toUpperCase()}): ${asset.fileName}`,
          `Canal: ${result.mode === 'api' ? 'Servidor /api/send-email' : 'Descarga local + cliente mailto'}`,
        ],
      });

      setFeedback({
        tone: 'success',
        text: result.message,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo preparar el envío por correo electrónico.',
      });
    } finally {
      setSendingEmail(false);
    }
  };

  const savedEmails = school.savedRecipientEmails ?? [];
  const seasonsOrder: MenuSeason[] = ['primavera', 'verano', 'otono', 'invierno'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="weekly-export-modal-title"
      data-testid="weekly-menu-export-modal"
    >
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col rounded-lg border border-slate-200 bg-white shadow-2xl">
        {/* Cabecera */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2
              id="weekly-export-modal-title"
              className="font-display text-lg font-bold text-slate-900"
            >
              Exportar / Enviar Menú — {weekRangeLabel}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span className="font-medium text-slate-700">{school.name}</span>
              <span aria-hidden="true">·</span>
              <span>
                {hasCustomTemplate
                  ? `Formato base: ${school.menuTemplate?.name}`
                  : 'Formato base: Plantilla limpia A4 horizontal'}
              </span>
              {!hasCustomTemplate && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    data-testid="quick-link-upload-school-template"
                    onClick={() => {
                      onClose();
                      onGoToSchoolsTemplate();
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline"
                  >
                    <Building2 className="h-3 w-3" aria-hidden="true" />
                    Subir formato propio en Colegios
                  </button>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de exportación de menú"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Barra de acciones principales: PDF, JPG y Correo */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="export-menu-pdf-btn"
              onClick={() => void handleExportPdf()}
              disabled={exportingPdf || exportingJpg || sendingEmail}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
            >
              {exportingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {exportingPdf ? 'Generando PDF...' : 'Exportar a PDF'}
            </button>

            <button
              type="button"
              data-testid="export-menu-jpg-btn"
              onClick={() => void handleExportJpg()}
              disabled={exportingPdf || exportingJpg || sendingEmail}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
            >
              {exportingJpg ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ImageDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {exportingJpg ? 'Generando JPG...' : 'Exportar a JPG'}
            </button>

            <button
              type="button"
              data-testid="toggle-menu-email-panel-btn"
              onClick={() => {
                setShowEmailPanel((v) => !v);
                setFeedback(null);
              }}
              aria-expanded={showEmailPanel}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                showEmailPanel
                  ? 'border-[#0F2942] bg-[#0F2942] text-white'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
              }`}
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              Enviar por Correo Electrónico
            </button>
          </div>

          <span className="font-mono text-[11px] tabular-nums text-slate-500">
            A4 Horizontal (297 × 210 mm) · 1 hoja · 5 columnas iguales
          </span>
        </div>

        {/* Barra visual de temporada e ilustración con IA */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200/80 bg-white px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Ilustración de temporada:
            </span>
            <div
              className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5"
              role="group"
              aria-label="Seleccionar temporada de ilustración"
            >
              {seasonsOrder.map((seasonKey) => {
                const isSelected = selectedSeason === seasonKey;
                return (
                  <button
                    key={seasonKey}
                    type="button"
                    data-testid={`season-btn-${seasonKey}`}
                    onClick={() => {
                      setSelectedSeason(seasonKey);
                      setAiFoodBannerSvg(null);
                      setAiBannerTitle(null);
                      if (hasCustomTemplate && !customTemplateSupportsBanner) {
                        setUseVisualDefaultLayout(true);
                      }
                    }}
                    className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      isSelected
                        ? 'bg-emerald-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {MENU_SEASON_LABELS[seasonKey]}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="generate-ai-food-banner-btn"
              onClick={() => void handleGenerateAiIllustration()}
              disabled={generatingIllustration || exportingPdf || exportingJpg}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-[11px] font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap"
            >
              {generatingIllustration ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              )}
              {generatingIllustration
                ? 'Generando ilustración...'
                : 'Generar ilustración con IA'}
            </button>

            {aiFoodBannerSvg && (
              <button
                type="button"
                data-testid="reset-ai-food-banner-btn"
                onClick={() => {
                  setAiFoodBannerSvg(null);
                  setAiBannerTitle(null);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Restaurar diseño base
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            {aiBannerTitle && (
              <span className="font-medium text-emerald-800">
                IA activa: {aiBannerTitle}
              </span>
            )}
            {hasCustomTemplate && (
              <button
                type="button"
                data-testid="toggle-visual-default-layout-btn"
                onClick={() => setUseVisualDefaultLayout((prev) => !prev)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                {useVisualDefaultLayout
                  ? 'Usar formato propio del centro'
                  : 'Ver diseño visual CEPlus'}
              </button>
            )}
          </div>
        </div>

        {/* Notificación de estado */}
        {feedback && (
          <div
            role={feedback.tone === 'error' ? 'alert' : 'status'}
            data-testid="export-feedback-banner"
            className={`mx-5 mt-3 flex items-start gap-2 rounded-md border px-3.5 py-2.5 text-xs ${
              feedback.tone === 'error'
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-950'
            }`}
          >
            {feedback.tone === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Cuerpo: Vista previa A4 en tiempo real + Panel opcional de Correo */}
        <div
          className={`flex-1 overflow-y-auto p-5 grid gap-5 ${
            showEmailPanel ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'
          }`}
        >
          {/* Vista previa A4 Horizontal */}
          <div
            className={`${
              showEmailPanel ? 'lg:col-span-7' : 'col-span-1'
            } flex flex-col`}
          >
            <div
              ref={previewWrapRef}
              className={`mx-auto w-full ${showEmailPanel ? 'max-w-[940px]' : 'max-w-[820px]'} overflow-hidden rounded-md border border-slate-300 bg-white shadow-sm`}
              style={{
                height: `${Math.round(A4_LANDSCAPE_HEIGHT_PX * previewScale)}px`,
              }}
            >
              <iframe
                data-testid="weekly-menu-preview-iframe"
                title={`Vista previa del menú semanal ${weekRangeLabel}`}
                sandbox="allow-same-origin"
                srcDoc={renderedHtml}
                style={{
                  width: `${A4_LANDSCAPE_WIDTH_PX}px`,
                  height: `${A4_LANDSCAPE_HEIGHT_PX}px`,
                  transform: `scale(${previewScale})`,
                  transformOrigin: 'top left',
                  border: 0,
                  display: 'block',
                }}
              />
            </div>
          </div>

          {/* Panel de Envío por Correo Electrónico */}
          {showEmailPanel && (
            <form
              onSubmit={handleSendEmailSubmit}
              data-testid="menu-email-form"
              className="lg:col-span-5 flex flex-col gap-3.5 rounded-lg border border-slate-200 bg-slate-50/80 p-4 h-fit"
            >
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Enviar menú por correo electrónico
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  En modo local descargará el archivo elegido y abrirá tu cliente de correo con destinatarios, asunto y resumen rellenos.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="menu-email-recipients"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Destinatarios (separados por comas) *
                  </label>
                  <button
                    type="button"
                    data-testid="save-school-recipients-btn"
                    onClick={handleSaveCurrentRecipients}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:underline"
                  >
                    <BookmarkPlus className="h-3 w-3" aria-hidden="true" />
                    Guardar habituales
                  </button>
                </div>
                <input
                  id="menu-email-recipients"
                  data-testid="menu-email-recipients"
                  type="text"
                  required
                  value={recipientsInput}
                  onChange={(e) => setRecipientsInput(e.target.value)}
                  placeholder="direccion@colegio.es, ampa@colegio.es"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                />

                {savedEmails.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">Habituales:</span>
                    {savedEmails.map((email) => (
                      <span
                        key={email}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700"
                      >
                        <button
                          type="button"
                          onClick={() => handleAddSavedRecipient(email)}
                          className="hover:text-emerald-800"
                        >
                          {email}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveSavedRecipient(email)}
                          aria-label={`Quitar correo habitual ${email}`}
                          className="text-slate-400 hover:text-red-600"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1">
                  Archivo a adjuntar / descargar
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEmailAttachmentFormat('pdf')}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                      emailAttachmentFormat === 'pdf'
                        ? 'border-emerald-800 bg-emerald-950/6 text-emerald-950 font-semibold'
                        : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    PDF (A4 horizontal)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmailAttachmentFormat('jpg')}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                      emailAttachmentFormat === 'jpg'
                        ? 'border-emerald-800 bg-emerald-950/6 text-emerald-950 font-semibold'
                        : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    JPG (Alta resolución)
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="menu-email-subject"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Asunto *
                </label>
                <input
                  id="menu-email-subject"
                  data-testid="menu-email-subject"
                  type="text"
                  required
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                />
              </div>

              <div>
                <label
                  htmlFor="menu-email-body"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Mensaje
                </label>
                <textarea
                  id="menu-email-body"
                  data-testid="menu-email-body"
                  rows={7}
                  value={emailBody}
                  onChange={(e) => setEmailBody(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                />
              </div>

              <button
                type="submit"
                data-testid="submit-menu-email-btn"
                disabled={sendingEmail || exportingPdf || exportingJpg}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#0F2942] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#163a5c] disabled:opacity-50"
              >
                {sendingEmail ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {sendingEmail ? 'Preparando envío...' : 'Enviar por correo'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
