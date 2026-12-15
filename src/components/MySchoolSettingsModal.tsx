import { Building2, ImageUp, Trash2, X } from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { School } from '../types';
import { processSchoolLogoFile } from '../utils/imageUtils';

interface MySchoolSettingsModalProps {
  open: boolean;
  school: School | null;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    name: string;
    code: string;
    city: string;
    logoDataUrl?: string;
    infantil: number;
    primaria1: number;
    primaria2: number;
    maxDailyBudget: number;
  }) => void;
}

export function MySchoolSettingsModal({
  open,
  school,
  onClose,
  onSave,
}: MySchoolSettingsModalProps) {
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [city, setCity] = useState('');
  const [logoDataUrl, setLogoDataUrl] = useState('');
  const [infantil, setInfantil] = useState('45');
  const [primaria1, setPrimaria1] = useState('75');
  const [primaria2, setPrimaria2] = useState('65');
  const [maxDailyBudget, setMaxDailyBudget] = useState('2.50');
  const [logoBusy, setLogoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(school?.name ?? '');
    setCode(school?.code ?? '');
    setCity(school?.city ?? '');
    setLogoDataUrl(school?.logoDataUrl ?? '');
    setInfantil(String(school?.diners.infantil ?? 45));
    setPrimaria1(String(school?.diners.primaria1 ?? 75));
    setPrimaria2(String(school?.diners.primaria2 ?? 65));
    setMaxDailyBudget(String(school?.maxDailyBudget ?? 2.5));
    setError(null);
  }, [open, school]);

  if (!open) return null;

  const handleLogoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setLogoBusy(true);
    try {
      const processed = await processSchoolLogoFile(file);
      setLogoDataUrl(processed);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar el logotipo del centro.'
      );
    } finally {
      setLogoBusy(false);
      if (logoInputRef.current) {
        logoInputRef.current.value = '';
      }
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Indica el nombre de tu centro escolar.');
      return;
    }

    const parsedInfantil = Math.max(0, Math.round(Number(infantil) || 0));
    const parsedPrimaria1 = Math.max(0, Math.round(Number(primaria1) || 0));
    const parsedPrimaria2 = Math.max(0, Math.round(Number(primaria2) || 0));
    const parsedBudget = Number(maxDailyBudget.replace(',', '.'));
    if (!Number.isFinite(parsedBudget) || parsedBudget <= 0) {
      setError('Indica un presupuesto diario por plaza válido mayor que 0.');
      return;
    }

    onSave({
      id: school?.id,
      name: trimmedName,
      code: code.trim() || 'S/C',
      city: city.trim() || 'Sin especificar',
      logoDataUrl: logoDataUrl || undefined,
      infantil: parsedInfantil,
      primaria1: parsedPrimaria1,
      primaria2: parsedPrimaria2,
      maxDailyBudget: Number(parsedBudget.toFixed(2)),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="my-school-settings-title"
      data-testid="my-school-settings-modal"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 text-emerald-900">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="my-school-settings-title"
                className="font-display text-base font-bold text-slate-900 truncate"
              >
                Ajustes de mi centro
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Personaliza el nombre, logotipo y parámetros de tu comedor escolar.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ajustes de mi centro"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {error}
            </div>
          )}

          {/* Logotipo del centro */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <label className="block text-xs font-semibold text-slate-700">
              Logotipo del centro
            </label>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Aparecerá en la cabecera de tus menús exportados (PDF y JPG) y fichas técnicas.
            </p>
            <div className="mt-3 flex items-center gap-3">
              {logoDataUrl ? (
                <img
                  src={logoDataUrl}
                  alt="Vista previa del logotipo del centro"
                  className="h-14 w-14 shrink-0 rounded-md border border-slate-200 bg-white object-contain p-1"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md border border-dashed border-slate-300 bg-white text-slate-400"
                >
                  <Building2 className="h-6 w-6" />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleLogoFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={logoBusy}
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <ImageUp className="h-3.5 w-3.5" aria-hidden="true" />
                  {logoBusy
                    ? 'Procesando...'
                    : logoDataUrl
                      ? 'Cambiar logotipo'
                      : 'Subir logotipo'}
                </button>
                {logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoDataUrl('')}
                    className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Quitar
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Nombre del centro */}
          <div>
            <label
              htmlFor="my-school-name-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Nombre del centro escolar
            </label>
            <input
              id="my-school-name-input"
              data-testid="my-school-name-input"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. CEIP Costa Verde"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
            />
          </div>

          {/* Código y Localidad */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="my-school-code-input"
                className="block text-xs font-semibold text-slate-700"
              >
                Código de centro
              </label>
              <input
                id="my-school-code-input"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Ej. 28014521"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
              />
            </div>
            <div>
              <label
                htmlFor="my-school-city-input"
                className="block text-xs font-semibold text-slate-700"
              >
                Localidad
              </label>
              <input
                id="my-school-city-input"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Ej. Sevilla"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
              />
            </div>
          </div>

          {/* Comensales por etapa */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="my-school-infantil-input"
                className="block text-xs font-semibold text-slate-700"
              >
                Infantil
              </label>
              <input
                id="my-school-infantil-input"
                type="number"
                min={0}
                value={infantil}
                onChange={(e) => setInfantil(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
              />
            </div>
            <div>
              <label
                htmlFor="my-school-p1-input"
                className="block text-xs font-semibold text-slate-700"
              >
                Primaria 1
              </label>
              <input
                id="my-school-p1-input"
                type="number"
                min={0}
                value={primaria1}
                onChange={(e) => setPrimaria1(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
              />
            </div>
            <div>
              <label
                htmlFor="my-school-p2-input"
                className="block text-xs font-semibold text-slate-700"
              >
                Primaria 2
              </label>
              <input
                id="my-school-p2-input"
                type="number"
                min={0}
                value={primaria2}
                onChange={(e) => setPrimaria2(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
              />
            </div>
          </div>

          {/* Techo presupuestario diario */}
          <div>
            <label
              htmlFor="my-school-budget-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Tope presupuestario diario por plaza (€)
            </label>
            <input
              id="my-school-budget-input"
              type="number"
              step="0.05"
              min="0.1"
              value={maxDailyBudget}
              onChange={(e) => setMaxDailyBudget(e.target.value)}
              className="mt-1 w-40 rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              data-testid="my-school-settings-save-btn"
              className="rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Guardar ajustes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
