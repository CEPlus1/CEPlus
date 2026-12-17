import {
  ArrowRight,
  BookOpen,
  Building2,
  Database,
  FileUp,
  X,
} from 'lucide-react';
import { AuthUser } from '../types';

interface OnboardingWelcomeCardProps {
  user: AuthUser;
  hasSchool: boolean;
  schoolName?: string;
  platformName?: string;
  allowBulkRecipeImport?: boolean;
  allowNormativePdfAI?: boolean;
  onConfigureSchool: () => void;
  onImportDishesAI: () => void;
  onImportNormativePDF: () => void;
  onRequestLoadDemo: () => void;
  onClose?: () => void;
}

export function OnboardingWelcomeCard({
  user,
  hasSchool,
  schoolName,
  platformName = 'CEPlus',
  allowBulkRecipeImport = true,
  allowNormativePdfAI = true,
  onConfigureSchool,
  onImportDishesAI,
  onImportNormativePDF,
  onRequestLoadDemo,
  onClose,
}: OnboardingWelcomeCardProps) {
  const firstName = user.fullName.trim().split(/\s+/)[0] || user.fullName;

  return (
    <section
      data-testid="onboarding-welcome-card"
      className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-slate-100 pb-5">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-emerald-800">
            Bienvenido a tu espacio privado {platformName}
          </p>
          <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-slate-900">
            Hola, {firstName}. Empecemos a configurar tu comedor escolar
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            {hasSchool && schoolName ? (
              <>
                Hemos creado tu entorno vacío con el centro{' '}
                <strong className="font-semibold text-slate-900">
                  {schoolName}
                </strong>{' '}
                y la estructura básica del Motor Normativo. Completa los datos de tu centro o importa tu recetario para comenzar a planificar menús reales.
              </>
            ) : (
              <>
                Tu base de datos está completamente vacía y aislada para tu cuenta. Sigue estos tres pasos rápidos para poner en marcha tu primer centro escolar.
              </>
            )}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            data-testid="close-welcome-panel-btn"
            onClick={onClose}
            aria-label="Cerrar panel de inicio"
            className="inline-flex items-center gap-1.5 self-start rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Ocultar panel
          </button>
        )}
      </div>

      {/* 3 acciones rápidas de inicio */}
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <button
          type="button"
          onClick={onConfigureSchool}
          className="group flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/60 p-5 text-left transition-colors hover:border-emerald-700 hover:bg-emerald-50/40 focus-visible:outline-2 focus-visible:outline-emerald-800"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-[#0F2942] group-hover:border-emerald-700/40 group-hover:text-emerald-900">
                <Building2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="font-mono text-xs font-semibold text-slate-400">
                01
              </span>
            </div>
            <h3 className="mt-4 font-display text-base font-bold text-slate-900">
              1. Configurar mi colegio
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Define código de centro, localidad, logotipo personalizado, comensales por etapa y presupuesto diario por plaza.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 group-hover:translate-x-0.5 transition-transform">
            {hasSchool ? 'Completar datos del centro' : 'Crear mi primer colegio'}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          disabled={!allowBulkRecipeImport}
          onClick={onImportDishesAI}
          className="group flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/60 p-5 text-left transition-colors hover:border-emerald-700 hover:bg-emerald-50/40 focus-visible:outline-2 focus-visible:outline-emerald-800 disabled:cursor-not-allowed disabled:opacity-55"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-[#0F2942] group-hover:border-emerald-700/40 group-hover:text-emerald-900">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="font-mono text-xs font-semibold text-slate-400">
                02
              </span>
            </div>
            <h3 className="mt-4 font-display text-base font-bold text-slate-900">
              2. Importar lista de platos
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              {allowBulkRecipeImport
                ? 'Pega el listado habitual de tus primeros, segundos y postres para generar fichas técnicas, gramajes, ingredientes y alérgenos automáticamente.'
                : 'Función desactivada temporalmente por el administrador de la plataforma.'}
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 group-hover:translate-x-0.5 transition-transform">
            {allowBulkRecipeImport ? 'Abrir importador de platos' : 'No disponible'}
            {allowBulkRecipeImport && (
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={onImportNormativePDF}
          className="group flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/60 p-5 text-left transition-colors hover:border-emerald-700 hover:bg-emerald-50/40 focus-visible:outline-2 focus-visible:outline-emerald-800"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-[#0F2942] group-hover:border-emerald-700/40 group-hover:text-emerald-900">
                <FileUp className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="font-mono text-xs font-semibold text-slate-400">
                03
              </span>
            </div>
            <h3 className="mt-4 font-display text-base font-bold text-slate-900">
              {allowNormativePdfAI
                ? '3. Importar normativa desde PDF'
                : '3. Revisar Motor Normativo'}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              {allowNormativePdfAI
                ? 'Sube el pliego escolar, guía autonómica o programa Ecocomedores para ajustar frecuencias nutricionales y reglas APPCC.'
                : 'Revisa y personaliza manualmente las frecuencias nutricionales, techo presupuestario y reglas higiénico-sanitarias.'}
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 group-hover:translate-x-0.5 transition-transform">
            Ir al Motor Normativo
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>
      </div>

      {/* Opción discreta para cargar datos de demostración */}
      <div className="mt-6 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-slate-500">
          ¿Prefieres explorar primero {platformName} con un centro escolar, recetario y menús ya cumplimentados?
        </p>
        <button
          type="button"
          onClick={onRequestLoadDemo}
          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
        >
          <Database className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
          Cargar datos de demostración
        </button>
      </div>
    </section>
  );
}
