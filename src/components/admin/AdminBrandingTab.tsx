import {
  CheckCircle2,
  Megaphone,
  Palette,
  RotateCcw,
  Save,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import { ChangeEvent, useEffect, useState } from 'react';
import {
  DEFAULT_BRANDING_CONFIG,
  DEFAULT_FEATURE_FLAGS,
} from '../../services/globalConfigService';
import {
  AnnouncementTone,
  GlobalBrandingConfig,
  GlobalFeatureFlags,
} from '../../types';
import { CePlusLogo } from '../CePlusLogo';

interface AdminBrandingTabProps {
  branding: GlobalBrandingConfig;
  featureFlags: GlobalFeatureFlags;
  onSaveBrandingAndFlags: (
    nextBranding: GlobalBrandingConfig,
    nextFlags: GlobalFeatureFlags
  ) => void;
}

const COLOR_PRESETS = [
  {
    label: 'CEPlus Original',
    primary: '#064E3B',
    accent: '#0F2942',
  },
  {
    label: 'Bosque & Pizarra',
    primary: '#14532D',
    accent: '#1E293B',
  },
  {
    label: 'Atlántico Institucional',
    primary: '#0F766E',
    accent: '#172554',
  },
  {
    label: 'Olivo & Grafito',
    primary: '#3F6212',
    accent: '#1F2937',
  },
];

const FEATURE_FLAG_ITEMS: Array<{
  key: keyof GlobalFeatureFlags;
  title: string;
  description: string;
}> = [
  {
    key: 'deliveryNoteAI',
    title: 'Digitalización de Albaranes con IA',
    description:
      'Permite a los centros subir fotografías de albaranes para extraer líneas y actualizar precios automáticamente.',
  },
  {
    key: 'bulkRecipeImport',
    title: 'Importación Masiva de Platos con IA',
    description:
      'Habilita la generación automática de fichas técnicas, ingredientes, gramajes y alérgenos desde un listado.',
  },
  {
    key: 'normativePdfAI',
    title: 'Análisis de Normativa PDF con IA',
    description:
      'Activa el lector documental en el Motor Normativo para extraer reglas desde pliegos autonómicos o Ecocomedores.',
  },
  {
    key: 'openRegistration',
    title: 'Registro abierto de nuevos usuarios',
    description:
      'Si se desactiva, la pestaña «Crear cuenta» queda oculta en la pantalla de acceso y solo podrán entrar cuentas existentes.',
  },
];

export function AdminBrandingTab({
  branding,
  featureFlags,
  onSaveBrandingAndFlags,
}: AdminBrandingTabProps) {
  const [draftBranding, setDraftBranding] =
    useState<GlobalBrandingConfig>(branding);
  const [draftFlags, setDraftFlags] =
    useState<GlobalFeatureFlags>(featureFlags);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  useEffect(() => {
    setDraftBranding(branding);
    setDraftFlags(featureFlags);
  }, [branding, featureFlags]);

  const handleLogoFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setLogoError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setLogoError('Usa un archivo de imagen PNG, JPG o WebP.');
      return;
    }
    if (file.size > 1.5 * 1024 * 1024) {
      setLogoError('El logotipo global no debe superar 1,5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDraftBranding((prev) => ({
          ...prev,
          logoDataUrl: reader.result as string,
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    onSaveBrandingAndFlags(draftBranding, draftFlags);
    setSavedToast(
      'Configuración global guardada y aplicada en tiempo real a toda la plataforma.'
    );
    window.setTimeout(() => setSavedToast(null), 4000);
  };

  const handleRestoreDefaults = () => {
    setDraftBranding({ ...DEFAULT_BRANDING_CONFIG });
    setDraftFlags({ ...DEFAULT_FEATURE_FLAGS });
    setSavedToast(null);
  };

  return (
    <div className="space-y-5">
      {savedToast && (
        <div
          role="status"
          data-testid="admin-branding-saved-notice"
          className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-950"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{savedToast}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 items-start">
        {/* Columna izquierda: Identidad visual + Aviso global */}
        <div className="xl:col-span-7 space-y-5">
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-emerald-800" aria-hidden="true" />
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Identidad visual y marca de la plataforma
                </h2>
              </div>
              <button
                type="button"
                onClick={handleRestoreDefaults}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Valores CEPlus
              </button>
            </div>

            <div className="space-y-4 p-5">
              {/* Vista previa en vivo del logotipo */}
              <div className="flex flex-col gap-3 rounded-md border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-[11px] font-semibold text-slate-500 mb-2">
                    Vista previa en barra lateral
                  </div>
                  <CePlusLogo branding={draftBranding} />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Subir logotipo
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoFileChange}
                      className="sr-only"
                    />
                  </label>
                  {draftBranding.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraftBranding((prev) => ({
                          ...prev,
                          logoDataUrl: undefined,
                        }))
                      }
                      aria-label="Restaurar logotipo SVG original"
                      className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {logoError && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {logoError}
                </p>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="brand-platform-name"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Nombre de la plataforma
                  </label>
                  <input
                    id="brand-platform-name"
                    type="text"
                    maxLength={48}
                    value={draftBranding.platformName}
                    onChange={(e) =>
                      setDraftBranding((prev) => ({
                        ...prev,
                        platformName: e.target.value,
                      }))
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="brand-subtitle"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Subtítulo institucional
                  </label>
                  <input
                    id="brand-subtitle"
                    type="text"
                    maxLength={80}
                    value={draftBranding.subtitle}
                    onChange={(e) =>
                      setDraftBranding((prev) => ({
                        ...prev,
                        subtitle: e.target.value,
                      }))
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none"
                  />
                </div>
              </div>

              {/* Colores principales */}
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <div className="text-xs font-semibold text-slate-700">
                  Colores corporativos
                </div>
                <div className="flex flex-wrap gap-2">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setDraftBranding((prev) => ({
                          ...prev,
                          primaryColor: preset.primary,
                          accentColor: preset.accent,
                        }))
                      }
                      className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <span
                        className="h-3 w-3 rounded-xs border border-black/10"
                        style={{ backgroundColor: preset.primary }}
                      />
                      <span
                        className="h-3 w-3 rounded-xs border border-black/10"
                        style={{ backgroundColor: preset.accent }}
                      />
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="brand-primary-color"
                      className="mb-1 block text-xs font-medium text-slate-600"
                    >
                      Color principal (acciones y acento esmeralda)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="brand-primary-color"
                        type="color"
                        value={draftBranding.primaryColor}
                        onChange={(e) =>
                          setDraftBranding((prev) => ({
                            ...prev,
                            primaryColor: e.target.value.toUpperCase(),
                          }))
                        }
                        className="h-9 w-12 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                      />
                      <input
                        type="text"
                        aria-label="Código hexadecimal color principal"
                        value={draftBranding.primaryColor}
                        onChange={(e) =>
                          setDraftBranding((prev) => ({
                            ...prev,
                            primaryColor: e.target.value.toUpperCase(),
                          }))
                        }
                        className="w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-xs uppercase text-slate-900"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="brand-accent-color"
                      className="mb-1 block text-xs font-medium text-slate-600"
                    >
                      Color corporativo secundario (cabeceras y marca)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="brand-accent-color"
                        type="color"
                        value={draftBranding.accentColor}
                        onChange={(e) =>
                          setDraftBranding((prev) => ({
                            ...prev,
                            accentColor: e.target.value.toUpperCase(),
                          }))
                        }
                        className="h-9 w-12 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                      />
                      <input
                        type="text"
                        aria-label="Código hexadecimal color secundario"
                        value={draftBranding.accentColor}
                        onChange={(e) =>
                          setDraftBranding((prev) => ({
                            ...prev,
                            accentColor: e.target.value.toUpperCase(),
                          }))
                        }
                        className="w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-xs uppercase text-slate-900"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Aviso / Banner Global de Mantenimiento */}
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-emerald-800" aria-hidden="true" />
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Mensaje global de aviso o mantenimiento
                </h2>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  data-testid="admin-announcement-toggle"
                  checked={draftBranding.announcementEnabled}
                  onChange={(e) =>
                    setDraftBranding((prev) => ({
                      ...prev,
                      announcementEnabled: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-slate-300 accent-emerald-800"
                />
                Mostrar a todos los usuarios
              </label>
            </div>

            <div className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="announcement-tone"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Tipo de aviso
                  </label>
                  <select
                    id="announcement-tone"
                    value={draftBranding.announcementTone}
                    onChange={(e) =>
                      setDraftBranding((prev) => ({
                        ...prev,
                        announcementTone: e.target.value as AnnouncementTone,
                      }))
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-800 focus:outline-none"
                  >
                    <option value="info">Informativo</option>
                    <option value="warning">Aviso importante</option>
                    <option value="maintenance">Mantenimiento programado</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="announcement-message"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Texto del aviso global (visible al iniciar sesión)
                  </label>
                  <input
                    id="announcement-message"
                    type="text"
                    maxLength={320}
                    value={draftBranding.announcementMessage}
                    onChange={(e) =>
                      setDraftBranding((prev) => ({
                        ...prev,
                        announcementMessage: e.target.value,
                      }))
                    }
                    placeholder="Ej. Actualización de normativas autonómicas prevista el domingo de 02:00 a 03:00 h."
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-800 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Columna derecha: Feature Flags (Interruptores de funcionalidades) */}
        <div className="xl:col-span-5 space-y-5">
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3.5">
              <Sliders className="h-4 w-4 text-emerald-800" aria-hidden="true" />
              <h2 className="font-display text-sm font-bold text-slate-900">
                Interruptores de funcionalidades (Feature Flags)
              </h2>
            </div>

            <div className="divide-y divide-slate-100">
              {FEATURE_FLAG_ITEMS.map((item) => {
                const enabled = draftFlags[item.key];
                return (
                  <div
                    key={item.key}
                    className="flex items-start justify-between gap-4 px-5 py-4"
                  >
                    <div className="min-w-0">
                      <label
                        htmlFor={`flag-${item.key}`}
                        className="block cursor-pointer text-xs font-semibold text-slate-900"
                      >
                        {item.title}
                      </label>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500">
                        {item.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 pt-0.5">
                      <span
                        className={`text-[11px] font-semibold ${
                          enabled ? 'text-emerald-800' : 'text-slate-400'
                        }`}
                      >
                        {enabled ? 'Activa' : 'Oculta'}
                      </span>
                      <input
                        id={`flag-${item.key}`}
                        data-testid={`flag-toggle-${item.key}`}
                        type="checkbox"
                        checked={enabled}
                        onChange={(e) =>
                          setDraftFlags((prev) => ({
                            ...prev,
                            [item.key]: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-emerald-800"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-4 flex items-center justify-end">
              <button
                type="button"
                data-testid="admin-save-branding-btn"
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Guardar configuración global
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
