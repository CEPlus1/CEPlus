import {
  CheckCircle2,
  Clock,
  Megaphone,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import { FormEvent, useState } from 'react';
import { NovedadItem } from '../../types';
import {
  formatNovedadBannerStatus,
  formatNovedadDateTime,
  sortNovedadesDesc,
} from '../../utils/novedadesUtils';

interface AdminNovedadesTabProps {
  novedades: NovedadItem[];
  onPublishNovedad: (payload: {
    titulo?: string;
    texto: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onDeleteNovedad: (id: string) => Promise<{ ok: boolean; error?: string }>;
  onRefreshNovedades: () => Promise<void>;
}

export function AdminNovedadesTab({
  novedades,
  onPublishNovedad,
  onDeleteNovedad,
  onRefreshNovedades,
}: AdminNovedadesTabProps) {
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const sortedNovedades = sortNovedadesDesc(novedades);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cleanText = texto.trim();
    if (!cleanText) {
      setError('Escribe el texto de la novedad antes de publicarla.');
      return;
    }

    setPublishing(true);
    try {
      const res = await onPublishNovedad({
        titulo: titulo.trim() || undefined,
        texto: cleanText,
      });
      if (!res.ok) {
        setError(res.error || 'No se pudo publicar la novedad.');
        return;
      }
      setTitulo('');
      setTexto('');
      setNotice(
        'Novedad publicada. Aparecerá en la pantalla de inicio y durante 48 horas en el aviso superior de todos los usuarios.'
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleDelete = async (item: NovedadItem) => {
    setError(null);
    setNotice(null);
    setDeletingId(item.id);
    try {
      const res = await onDeleteNovedad(item.id);
      if (!res.ok) {
        setError(res.error || 'No se pudo eliminar la novedad.');
        return;
      }
      setNotice('Novedad eliminada correctamente.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      await onRefreshNovedades();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div data-testid="admin-novedades-tab" className="space-y-6">
      {/* Formulario de publicación */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800">
            <Megaphone className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base font-bold text-slate-900">
              Publicar nueva novedad
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Se guardará con su fecha y hora exacta en el historial de la pantalla de inicio y se mostrará automáticamente durante 48 horas en el aviso superior encima del logotipo para todos los usuarios.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="mt-4 flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900"
          >
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="admin-novedad-titulo"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Título breve{' '}
              <span className="font-normal text-slate-400">(opcional)</span>
            </label>
            <input
              id="admin-novedad-titulo"
              type="text"
              maxLength={120}
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ej. Actualización de gestión de guarniciones"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
            />
          </div>

          <div>
            <label
              htmlFor="admin-novedad-texto"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Texto de la novedad *
            </label>
            <textarea
              id="admin-novedad-texto"
              required
              rows={3}
              maxLength={600}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Escribe el comunicado o mejora que verán los centros..."
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
              <span>
                El banner temporal de 48 horas se oculta automáticamente al cumplirse el plazo.
              </span>
              <span className="font-mono tabular-nums">{texto.length}/600</span>
            </div>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={publishing}
              data-testid="publish-novedad-btn"
              className="inline-flex items-center gap-2 rounded-md bg-emerald-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-800 disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {publishing ? 'Publicando...' : 'Publicar novedad'}
            </button>
          </div>
        </form>
      </section>

      {/* Listado de novedades publicadas */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              Novedades publicadas ({sortedNovedades.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Ordenadas de la más reciente a la más antigua.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Actualizar
          </button>
        </div>

        {sortedNovedades.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              Todavía no hay novedades publicadas.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Publica una novedad arriba para mostrarla en la pantalla de inicio y en el banner temporal de 48 horas.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200">
            {sortedNovedades.map((item, idx) => {
              const bannerStatus = formatNovedadBannerStatus(item.created_at);
              const isCurrentBanner = idx === 0 && bannerStatus.active;
              const isDeleting = deletingId === item.id;
              const shortLabel = item.titulo || item.texto.slice(0, 36);

              return (
                <li
                  key={item.id}
                  data-testid="admin-novedad-row"
                  className="flex items-start justify-between gap-4 px-6 py-4"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      {item.titulo && (
                        <h3 className="text-sm font-semibold text-slate-900">
                          {item.titulo}
                        </h3>
                      )}
                      <time
                        dateTime={item.created_at}
                        className="font-mono text-[11px] tabular-nums text-slate-500"
                      >
                        {formatNovedadDateTime(item.created_at)}
                      </time>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                          isCurrentBanner
                            ? 'text-emerald-800'
                            : 'text-slate-500'
                        }`}
                      >
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {isCurrentBanner
                          ? bannerStatus.label
                          : idx > 0 && bannerStatus.active
                            ? 'Sustituida en banner por una novedad más reciente'
                            : bannerStatus.label}
                      </span>
                    </div>
                    <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                      {item.texto}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => void handleDelete(item)}
                    aria-label={`Eliminar novedad ${shortLabel}`}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isDeleting ? 'Eliminando...' : 'Eliminar'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
