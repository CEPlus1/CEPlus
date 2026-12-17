import {
  Database,
  History,
  Megaphone,
  Palette,
  Shield,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import {
  AuthUser,
  GlobalAppConfig,
  GlobalBrandingConfig,
  GlobalFeatureFlags,
  ManagedUserRecord,
  MasterCatalogConfig,
  NovedadItem,
  UserRole,
} from '../types';
import { AdminBackupAuditTab } from './admin/AdminBackupAuditTab';
import { AdminBrandingTab } from './admin/AdminBrandingTab';
import { AdminCatalogTab } from './admin/AdminCatalogTab';
import { AdminNovedadesTab } from './admin/AdminNovedadesTab';
import { AdminUsersTab } from './admin/AdminUsersTab';

interface AdminPanelViewProps {
  authUser: AuthUser;
  globalConfig: GlobalAppConfig;
  novedades: NovedadItem[];
  onPublishNovedad: (payload: {
    titulo?: string;
    texto: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onDeleteNovedad: (id: string) => Promise<{ ok: boolean; error?: string }>;
  onRefreshNovedades: () => Promise<void>;
  onToggleUserActive: (userId: string) => void;
  onToggleUserRole: (userId: string) => void;
  onResetUserPassword: (
    user: ManagedUserRecord
  ) => Promise<{ ok: boolean; message: string }>;
  onDeleteUser: (userId: string) => void;
  onAddManagedUser: (payload: {
    fullName: string;
    email: string;
    role: UserRole;
    initialSchoolName?: string;
  }) => { ok: boolean; error?: string };
  onEnterSupportMode: (user: ManagedUserRecord, schoolId?: string) => void;
  onSaveBrandingAndFlags: (
    nextBranding: GlobalBrandingConfig,
    nextFlags: GlobalFeatureFlags
  ) => void;
  onUpdateMasterCatalog: (
    nextCatalog: MasterCatalogConfig,
    auditSummary: string
  ) => void;
  onImportGlobalConfig: (nextConfig: GlobalAppConfig) => void;
}

type AdminSectionId = 'users' | 'novedades' | 'branding' | 'catalog' | 'backup';

const ADMIN_TABS: Array<{
  id: AdminSectionId;
  label: string;
  icon: typeof Users;
}> = [
  { id: 'users', label: 'Usuarios y centros', icon: Users },
  { id: 'novedades', label: 'Novedades', icon: Megaphone },
  { id: 'branding', label: 'Branding y funciones', icon: Palette },
  { id: 'catalog', label: 'Catálogo maestro y normativas', icon: Database },
  { id: 'backup', label: 'Copias y auditoría global', icon: History },
];

export function AdminPanelView({
  authUser,
  globalConfig,
  novedades,
  onPublishNovedad,
  onDeleteNovedad,
  onRefreshNovedades,
  onToggleUserActive,
  onToggleUserRole,
  onResetUserPassword,
  onDeleteUser,
  onAddManagedUser,
  onEnterSupportMode,
  onSaveBrandingAndFlags,
  onUpdateMasterCatalog,
  onImportGlobalConfig,
}: AdminPanelViewProps) {
  const [activeTab, setActiveTab] = useState<AdminSectionId>('users');

  // Salvaguarda adicional en el componente: nunca renderizar contenido de administración si no es admin
  if (authUser.role !== 'admin') {
    return null;
  }

  return (
    <div data-testid="admin-panel-view" className="space-y-6">
      <div className="space-y-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F2942]">
            <Shield className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <span>Acceso exclusivo Superadministrador</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
            Panel de Administración
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Control integral de usuarios, novedades, soporte a centros escolares, branding corporativo, módulos activos, catálogo maestro y auditoría global.
          </p>
        </div>

        {/* Sub-navegación de las secciones de administración en una sola línea limpia */}
        <div className="overflow-x-auto border-b border-slate-200">
          <div
            role="tablist"
            aria-label="Secciones del Panel de Administración"
            className="inline-flex min-w-full items-center gap-1 pb-2.5"
          >
            {ADMIN_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  data-testid={`admin-tab-${tab.id}`}
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#0F2942] text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      active ? 'text-emerald-300' : 'text-emerald-800'
                    }`}
                    aria-hidden="true"
                  />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {activeTab === 'users' && (
        <AdminUsersTab
          users={globalConfig.users}
          currentAdminEmail={authUser.email}
          onToggleUserActive={onToggleUserActive}
          onToggleUserRole={onToggleUserRole}
          onResetUserPassword={onResetUserPassword}
          onDeleteUser={onDeleteUser}
          onAddManagedUser={onAddManagedUser}
          onEnterSupportMode={onEnterSupportMode}
        />
      )}

      {activeTab === 'novedades' && (
        <AdminNovedadesTab
          novedades={novedades}
          onPublishNovedad={onPublishNovedad}
          onDeleteNovedad={onDeleteNovedad}
          onRefreshNovedades={onRefreshNovedades}
        />
      )}

      {activeTab === 'branding' && (
        <AdminBrandingTab
          branding={globalConfig.branding}
          featureFlags={globalConfig.featureFlags}
          onSaveBrandingAndFlags={onSaveBrandingAndFlags}
        />
      )}

      {activeTab === 'catalog' && (
        <AdminCatalogTab
          masterCatalog={globalConfig.masterCatalog}
          onUpdateMasterCatalog={onUpdateMasterCatalog}
        />
      )}

      {activeTab === 'backup' && (
        <AdminBackupAuditTab
          globalConfig={globalConfig}
          onImportGlobalConfig={onImportGlobalConfig}
        />
      )}
    </div>
  );
}
