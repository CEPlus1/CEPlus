import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  FileText,
  Loader2,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  NormativeDocumentAnalysis,
  NormativeDocumentRecord,
  NormativeHygieneGuideline,
  RegulatoryRule,
  RulePeriod,
  SourcingMetric,
} from '../types';
import { cleanBase64Payload } from '../utils/geminiJsonUtils';
import { prepareDeliveryNoteImage } from '../utils/imageUtils';
import {
  ReviewableNormativeRule,
  formatRuleTargetSummary,
  matchDraftRulesWithExisting,
} from '../utils/normativeAnalysis';
import {
  GeminiServiceError,
  analyzeNormativeDocument,
} from '../services/geminiService';

interface NormativeDocumentImporterProps {
  schoolName: string;
  existingRules: RegulatoryRule[];
  normativeDocuments: NormativeDocumentRecord[];
  onApplyNormativeDocument: (params: {
    fileName: string;
    programName: string;
    summary: string;
    reviewedRules: ReviewableNormativeRule[];
    guidelines: NormativeHygieneGuideline[];
  }) => void;
}

const MAX_PDF_BYTES = 12 * 1024 * 1024;
const MAX_TEXT_BYTES = 2 * 1024 * 1024;

interface ImportErrorState {
  message: string;
  technicalDetail?: string;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const { base64 } = cleanBase64Payload(result);
      if (!base64) {
        reject(new Error('No se pudo extraer contenido Base64 válido del archivo seleccionado.'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () =>
      reject(
        new Error(
          `Error de FileReader al leer "${file.name}": ${reader.error?.message ?? 'lectura interrumpida'}`
        )
      );
    reader.readAsDataURL(file);
  });
}

function formatDocDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

const KIND_LABELS: Record<RegulatoryRule['kind'], string> = {
  group_frequency: 'Frecuencia nutricional',
  fish_frequency: 'Frecuencia pescado',
  technique_frequency: 'Técnica culinaria',
  dessert_group_frequency: 'Postre / fruta',
  no_consecutive_group: 'Variedad diaria',
  max_average_cost: 'Techo de coste',
  sourcing_percentage: 'Sostenibilidad / Origen %',
  hygiene_guideline: 'Directriz APPCC / Higiene',
  daily_vegetables: 'Verduras diarias (2 aportes)',
  carb_base_frequency: 'Hidrato complejo (1.er plato)',
  processed_meat_limit: 'Límite ultraprocesados',
  no_same_day_duplicate: 'Sin duplicar en el día',
};

export function NormativeDocumentImporter({
  schoolName,
  existingRules,
  normativeDocuments,
  onApplyNormativeDocument,
}: NormativeDocumentImporterProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorState, setErrorState] = useState<ImportErrorState | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Estado de la Pantalla de Revisión antes de Aplicar
  const [analysisResult, setAnalysisResult] =
    useState<NormativeDocumentAnalysis | null>(null);
  const [programName, setProgramName] = useState('');
  const [reviewRules, setReviewRules] = useState<ReviewableNormativeRule[]>([]);
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);

  const selectedCount = useMemo(
    () => reviewRules.filter((r) => r.selected).length,
    [reviewRules]
  );
  const newCount = useMemo(
    () => reviewRules.filter((r) => r.selected && r.matchType === 'new').length,
    [reviewRules]
  );
  const updateCount = useMemo(
    () => reviewRules.filter((r) => r.selected && r.matchType === 'update').length,
    [reviewRules]
  );

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setErrorState(null);
    setSuccessBanner(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const lowerName = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    const isImage =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp)$/i.test(lowerName);
    const isText =
      file.type.startsWith('text/') || /\.(txt|md|csv)$/i.test(lowerName);

    if (!isPdf && !isImage && !isText) {
      setErrorState({
        message:
          'Formato no compatible. Adjunta un archivo PDF, imagen (JPG, PNG, WebP) o texto (TXT).',
        technicalDetail: `Archivo "${file.name}" con tipo MIME "${file.type || 'desconocido'}".`,
      });
      setSelectedFile(null);
      return;
    }

    if (isPdf && file.size > MAX_PDF_BYTES) {
      setErrorState({
        message: 'El archivo PDF supera el tamaño máximo permitido (12 MB).',
        technicalDetail: `Tamaño detectado: ${(file.size / (1024 * 1024)).toFixed(2)} MB (límite: 12 MB).`,
      });
      setSelectedFile(null);
      return;
    }

    if (isText && file.size > MAX_TEXT_BYTES) {
      setErrorState({
        message: 'El archivo de texto supera el tamaño máximo permitido (2 MB).',
        technicalDetail: `Tamaño detectado: ${(file.size / (1024 * 1024)).toFixed(2)} MB (límite: 2 MB).`,
      });
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
  };

  const handleAnalyzeDocument = async () => {
    if (!selectedFile) {
      setErrorState({
        message: 'Selecciona primero un documento normativo (PDF, imagen o TXT).',
      });
      return;
    }

    setIsAnalyzing(true);
    setErrorState(null);
    setSuccessBanner(null);

    try {
      const lowerName = selectedFile.name.toLowerCase();
      const isPdf =
        selectedFile.type === 'application/pdf' || lowerName.endsWith('.pdf');
      const isImage =
        selectedFile.type.startsWith('image/') ||
        /\.(png|jpe?g|webp)$/i.test(lowerName);

      let requestParams: {
        fileName: string;
        schoolName: string;
        mimeType?: string;
        fileBase64?: string;
        textContent?: string;
      } = {
        fileName: selectedFile.name,
        schoolName,
      };

      if (isPdf) {
        const fileBase64 = await readFileAsBase64(selectedFile);
        requestParams = {
          ...requestParams,
          mimeType: 'application/pdf',
          fileBase64,
        };
      } else if (isImage) {
        const prepared = await prepareDeliveryNoteImage(selectedFile);
        requestParams = {
          ...requestParams,
          mimeType: prepared.mimeType,
          fileBase64: prepared.base64,
        };
      } else {
        const textContent = await selectedFile.text();
        if (!textContent.trim()) {
          throw new Error('El archivo de texto está vacío.');
        }
        requestParams = {
          ...requestParams,
          mimeType: 'text/plain',
          textContent,
        };
      }

      const data = await analyzeNormativeDocument(requestParams);
      const matched = matchDraftRulesWithExisting(
        Array.isArray(data.rules) ? data.rules : [],
        existingRules
      );

      setAnalysisResult(data);
      setProgramName(data.programName || selectedFile.name);
      setReviewRules(matched);
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        const cleanMessage = err.userMessage
          .replace(/al servicio de IA/gi, 'al servicio de análisis')
          .replace(/El servicio de IA/gi, 'El servicio de análisis')
          .replace(/\s+con IA\b/gi, '')
          .replace(/\bpor IA\b/gi, 'de forma automática')
          .replace(/\bla IA\b/gi, 'el sistema');
        setErrorState({
          message: cleanMessage,
          technicalDetail: err.technicalDetail,
        });
      } else {
        const technical =
          err instanceof Error
            ? `${err.name}: ${err.message}`
            : String(err ?? 'Error desconocido de red o lectura');
        setErrorState({
          message: 'No se pudo completar el análisis del documento normativo.',
          technicalDetail: technical,
        });
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const updateReviewItem = (
    tempId: string,
    updater: (item: ReviewableNormativeRule) => ReviewableNormativeRule
  ) => {
    setReviewRules((prev) =>
      prev.map((item) => (item.tempId === tempId ? updater(item) : item))
    );
  };

  const handleApplyApproved = () => {
    if (!analysisResult || !selectedFile) return;
    if (selectedCount === 0 && analysisResult.hygieneGuidelines.length === 0) {
      setErrorState({
        message: 'Marca al menos una regla para aplicar al colegio activo.',
      });
      return;
    }

    const finalProgramName = programName.trim() || analysisResult.programName;
    onApplyNormativeDocument({
      fileName: selectedFile.name,
      programName: finalProgramName,
      summary: analysisResult.summary,
      reviewedRules: reviewRules,
      guidelines: analysisResult.hygieneGuidelines,
    });

    setSuccessBanner(
      `Normativa "${finalProgramName}" aplicada a ${schoolName}: ${newCount} nueva${newCount === 1 ? '' : 's'} y ${updateCount} actualizada${updateCount === 1 ? '' : 's'}.`
    );
    setAnalysisResult(null);
    setReviewRules([]);
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      {/* Tarjeta principal de subida y análisis documental */}
      <section
        aria-labelledby="normative-import-heading"
        className="rounded-lg border border-emerald-200/90 bg-white overflow-hidden"
      >
        <div className="border-b border-emerald-100 bg-emerald-50/60 px-5 py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-800 shrink-0" aria-hidden="true" />
                <h2
                  id="normative-import-heading"
                  className="font-display text-base font-bold text-slate-900"
                >
                  Importar / Actualizar Normativa desde Documento
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Adjunta un PDF, imagen (JPG/PNG) o archivo TXT de pliegos escolares, guías autonómicas, protocolos APPCC o programas como Ecocomedores para extraer y revisar sus reglas en{' '}
                <strong className="font-semibold text-emerald-950">{schoolName}</strong>.
              </p>
            </div>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {errorState && (
            <div
              role="alert"
              data-testid="normative-error-alert"
              className="flex items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-700 mt-0.5" aria-hidden="true" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-medium text-red-900">{errorState.message}</p>
                  {errorState.technicalDetail && (
                    <p
                      data-testid="normative-error-technical"
                      className="rounded border border-red-200/80 bg-white/80 px-2.5 py-1.5 font-mono text-[11px] leading-snug text-red-800 break-words"
                    >
                      Detalle técnico: {errorState.technicalDetail}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setErrorState(null)}
                className="text-red-700 hover:underline shrink-0 font-medium"
              >
                Cerrar
              </button>
            </div>
          )}

          {successBanner && (
            <div
              role="status"
              data-testid="normative-apply-success"
              className="flex items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-950"
            >
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                {successBanner}
              </span>
              <button
                type="button"
                onClick={() => setSuccessBanner(null)}
                className="text-emerald-800 hover:underline shrink-0"
              >
                Ocultar
              </button>
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <label
              htmlFor="normative-doc-input"
              className="flex flex-1 cursor-pointer items-center gap-3 rounded-md border border-dashed border-slate-300 bg-slate-50/70 px-4 py-3 transition-colors hover:border-emerald-700 hover:bg-emerald-50/30"
            >
              <Upload className="h-4 w-4 shrink-0 text-emerald-800" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {selectedFile
                    ? selectedFile.name
                    : 'Seleccionar documento normativo (PDF, JPG, PNG o TXT)'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {selectedFile
                    ? `${Math.max(1, Math.round(selectedFile.size / 1024))} KB · Listo para analizar`
                    : 'Detecta frecuencias nutricionales, % Km 0 / ecológico y directrices APPCC'}
                </div>
              </div>
              <input
                ref={fileInputRef}
                id="normative-doc-input"
                data-testid="normative-file-input"
                type="file"
                accept=".pdf,.txt,.md,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp,text/plain"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              data-testid="analyze-normative-btn"
              onClick={handleAnalyzeDocument}
              disabled={!selectedFile || isAnalyzing}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-emerald-900 px-4 py-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Analizando documento normativo...
                </>
              ) : (
                <>
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  Analizar documento normativo
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Historial de documentos normativos aplicados al colegio activo */}
      {normativeDocuments.length > 0 && (
        <section
          data-testid="normative-documents-history"
          className="rounded-lg border border-slate-200 bg-white overflow-hidden"
        >
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-emerald-800" aria-hidden="true" />
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-700">
                Historial de normativas aplicadas en {schoolName} ({normativeDocuments.length})
              </h3>
            </div>
          </div>

          <ul className="divide-y divide-slate-100">
            {normativeDocuments.map((doc) => {
              const isExpanded = expandedDocId === doc.id;
              return (
                <li key={doc.id} className="px-5 py-3.5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-display text-sm font-semibold text-slate-900">
                          {doc.programName}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-mono text-xs text-slate-500 truncate">
                          {doc.fileName}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">{doc.summary}</p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 text-xs text-slate-500">
                      <span className="font-mono tabular-nums">
                        +{doc.newRulesCount} nuevas · {doc.updatedRulesCount} act.
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-400">
                        {formatDocDate(doc.analyzedAt)}
                      </span>
                      {doc.guidelines.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedDocId(isExpanded ? null : doc.id)
                          }
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          APPCC ({doc.guidelines.length})
                          {isExpanded ? (
                            <ChevronUp className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3 w-3" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && doc.guidelines.length > 0 && (
                    <div className="mt-3 rounded-md border border-slate-200 bg-slate-50/80 p-3 space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                        Directrices higiénico-sanitarias y técnicas registradas
                      </div>
                      <ul className="space-y-1.5 text-xs text-slate-700">
                        {doc.guidelines.map((g, idx) => (
                          <li key={idx}>
                            <strong className="font-semibold text-slate-900">
                              [{g.category}] {g.title}:
                            </strong>{' '}
                            {g.detail}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Pantalla de Revisión antes de Aplicar (Modal) */}
      {analysisResult && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="normative-review-title"
          data-testid="normative-review-modal"
        >
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl">
            {/* Cabecera del modal */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                  <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Revisión de normativa detectada — {selectedFile?.name}</span>
                </div>
                <h2
                  id="normative-review-title"
                  className="mt-1 font-display text-lg font-bold text-slate-900"
                >
                  Revisa y ajusta las reglas antes de aplicar a {schoolName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAnalysisResult(null)}
                aria-label="Cerrar revisión de normativa"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Cuerpo desplazable */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Nombre del programa detectado + resumen */}
              <div className="grid grid-cols-1 gap-4 rounded-md border border-emerald-200/80 bg-emerald-50/40 p-4 md:grid-cols-12">
                <div className="md:col-span-5">
                  <label
                    htmlFor="review-program-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Documento / programa detectado
                  </label>
                  <input
                    id="review-program-name"
                    type="text"
                    value={programName}
                    onChange={(e) => setProgramName(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-emerald-800 focus:outline-none"
                  />
                </div>
                <div className="md:col-span-7">
                  <div className="text-xs font-semibold text-slate-700 mb-1">
                    Resumen ejecutivo extraído
                  </div>
                  <p className="text-xs leading-relaxed text-slate-700">
                    {analysisResult.summary}
                  </p>
                </div>
              </div>

              {/* Lista editable de reglas detectadas */}
              <div>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Reglas extraídas ({reviewRules.length})
                  </h3>
                  <div className="text-xs text-slate-500">
                    Seleccionadas:{' '}
                    <strong className="font-mono text-slate-900">{selectedCount}</strong>{' '}
                    ({newCount} nueva{newCount === 1 ? '' : 's'} · {updateCount} actualiza
                    {updateCount === 1 ? '' : 'n'} existente)
                  </div>
                </div>

                {reviewRules.length === 0 ? (
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-600">
                    No se detectaron reglas cuantificables en el documento, aunque puedes guardar las directrices higiénico-sanitarias detectadas.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
                    {reviewRules.map((item) => {
                      const d = item.draft;
                      const isUpdate = item.matchType === 'update';

                      return (
                        <div
                          key={item.tempId}
                          data-testid={`review-rule-${item.tempId}`}
                          data-match-type={item.matchType}
                          className={`p-4 transition-colors ${
                            item.selected ? 'bg-white' : 'bg-slate-50/75 opacity-60'
                          }`}
                        >
                          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <input
                                type="checkbox"
                                checked={item.selected}
                                onChange={(e) =>
                                  updateReviewItem(item.tempId, (prev) => ({
                                    ...prev,
                                    selected: e.target.checked,
                                  }))
                                }
                                aria-label={`Incluir regla ${d.name}`}
                                className="mt-1 h-4 w-4 rounded border-slate-300 accent-emerald-800 cursor-pointer shrink-0"
                              />
                              <div className="min-w-0 flex-1 space-y-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                                      isUpdate
                                        ? 'border-amber-300 bg-amber-50 text-amber-900'
                                        : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                    }`}
                                  >
                                    {isUpdate ? 'Actualiza existente' : 'Nueva'}
                                  </span>
                                  <span className="text-[11px] font-medium text-slate-500">
                                    {KIND_LABELS[d.kind]}
                                  </span>
                                  {isUpdate && item.matchedRuleName && (
                                    <span className="text-[11px] text-amber-800">
                                      Sustituye a: {item.matchedRuleName}
                                    </span>
                                  )}
                                </div>

                                <input
                                  type="text"
                                  value={d.name}
                                  onChange={(e) =>
                                    updateReviewItem(item.tempId, (prev) => ({
                                      ...prev,
                                      draft: { ...prev.draft, name: e.target.value },
                                    }))
                                  }
                                  aria-label="Nombre de la regla detectada"
                                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-emerald-800 focus:outline-none"
                                />

                                <p className="text-xs text-slate-600">
                                  {d.description}
                                </p>

                                {d.kind === 'hygiene_guideline' && (
                                  <div>
                                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                      Directriz técnica / APPCC
                                    </label>
                                    <input
                                      type="text"
                                      value={d.guidelineNotes ?? d.description}
                                      onChange={(e) =>
                                        updateReviewItem(item.tempId, (prev) => ({
                                          ...prev,
                                          draft: {
                                            ...prev.draft,
                                            guidelineNotes: e.target.value,
                                          },
                                        }))
                                      }
                                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800 focus:border-emerald-800 focus:outline-none"
                                    />
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Controles numéricos editables en revisión */}
                            <div className="flex flex-wrap items-end gap-2.5 pl-7 lg:pl-0 shrink-0">
                              <div>
                                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                  Ámbito
                                </label>
                                <select
                                  value={d.period}
                                  onChange={(e) =>
                                    updateReviewItem(item.tempId, (prev) => ({
                                      ...prev,
                                      draft: {
                                        ...prev.draft,
                                        period: e.target.value as RulePeriod,
                                      },
                                    }))
                                  }
                                  className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
                                >
                                  <option value="semanal">Semanal</option>
                                  <option value="mensual">Mensual</option>
                                </select>
                              </div>

                              {d.kind === 'sourcing_percentage' && (
                                <>
                                  <div>
                                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                      Origen
                                    </label>
                                    <select
                                      value={d.sourcingMetric ?? 'local'}
                                      onChange={(e) =>
                                        updateReviewItem(item.tempId, (prev) => ({
                                          ...prev,
                                          draft: {
                                            ...prev.draft,
                                            sourcingMetric: e.target.value as SourcingMetric,
                                          },
                                        }))
                                      }
                                      className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
                                    >
                                      <option value="local">Local / Km 0</option>
                                      <option value="organic">Ecológico</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                      Mínimo (%)
                                    </label>
                                    <input
                                      type="number"
                                      min="1"
                                      max="100"
                                      value={d.minPercent ?? 45}
                                      onChange={(e) =>
                                        updateReviewItem(item.tempId, (prev) => ({
                                          ...prev,
                                          draft: {
                                            ...prev.draft,
                                            minPercent: Math.min(
                                              100,
                                              Math.max(1, Number(e.target.value) || 1)
                                            ),
                                          },
                                        }))
                                      }
                                      className="w-20 rounded-md border border-slate-300 px-2 py-1.5 text-right font-mono text-xs tabular-nums"
                                    />
                                  </div>
                                </>
                              )}

                              {d.kind === 'max_average_cost' && (
                                <div>
                                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                    Coste máx. (€)
                                  </label>
                                  <input
                                    type="number"
                                    step="0.05"
                                    min="0.50"
                                    max="15"
                                    value={d.maxCostEuro ?? 2.5}
                                    onChange={(e) =>
                                      updateReviewItem(item.tempId, (prev) => ({
                                        ...prev,
                                        draft: {
                                          ...prev.draft,
                                          maxCostEuro: Math.max(
                                            0.5,
                                            Number(e.target.value) || 0.5
                                          ),
                                        },
                                      }))
                                    }
                                    className="w-24 rounded-md border border-slate-300 px-2 py-1.5 text-right font-mono text-xs tabular-nums"
                                  />
                                </div>
                              )}

                              {(d.kind === 'group_frequency' ||
                                d.kind === 'fish_frequency' ||
                                d.kind === 'technique_frequency' ||
                                d.kind === 'dessert_group_frequency') && (
                                <>
                                  <div>
                                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                      Mín.
                                    </label>
                                    <input
                                      type="number"
                                      min="0"
                                      max="20"
                                      placeholder="—"
                                      value={d.min ?? ''}
                                      onChange={(e) =>
                                        updateReviewItem(item.tempId, (prev) => ({
                                          ...prev,
                                          draft: {
                                            ...prev.draft,
                                            min:
                                              e.target.value === ''
                                                ? undefined
                                                : Math.max(0, Number(e.target.value) || 0),
                                          },
                                        }))
                                      }
                                      className="w-16 rounded-md border border-slate-300 px-2 py-1.5 text-right font-mono text-xs tabular-nums"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                      Máx.
                                    </label>
                                    <input
                                      type="number"
                                      min="0"
                                      max="20"
                                      placeholder="—"
                                      value={d.max ?? ''}
                                      onChange={(e) =>
                                        updateReviewItem(item.tempId, (prev) => ({
                                          ...prev,
                                          draft: {
                                            ...prev.draft,
                                            max:
                                              e.target.value === ''
                                                ? undefined
                                                : Math.max(0, Number(e.target.value) || 0),
                                          },
                                        }))
                                      }
                                      className="w-16 rounded-md border border-slate-300 px-2 py-1.5 text-right font-mono text-xs tabular-nums"
                                    />
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="mt-2 pl-7 text-[11px] font-mono text-slate-500">
                            Objetivo resultante: {formatRuleTargetSummary(d)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Directrices higiénico-sanitarias / APPCC extraídas */}
              {analysisResult.hygieneGuidelines.length > 0 && (
                <div className="rounded-md border border-slate-200 bg-slate-50/80 p-4 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-emerald-800 shrink-0" aria-hidden="true" />
                    <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-800">
                      Directrices higiénico-sanitarias y APPCC detectadas ({analysisResult.hygieneGuidelines.length})
                    </h3>
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-700">
                    {analysisResult.hygieneGuidelines.map((g, idx) => (
                      <li key={idx} className="leading-relaxed">
                        <strong className="font-semibold text-slate-900">
                          [{g.category}] {g.title}:
                        </strong>{' '}
                        {g.detail}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Pie de acciones */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
              <span className="text-xs text-slate-600">
                Las reglas se aplicarán exclusivamente a{' '}
                <strong className="font-semibold text-slate-900">{schoolName}</strong>{' '}
                y quedarán registradas en el Audit Log.
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setAnalysisResult(null)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  data-testid="apply-normative-rules-btn"
                  onClick={handleApplyApproved}
                  disabled={
                    selectedCount === 0 &&
                    analysisResult.hygieneGuidelines.length === 0
                  }
                  className="rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-45"
                >
                  Aplicar reglas al colegio activo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
