import { useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Users,
  Building2,
  UserCog,
  ClipboardList,
  Settings,
  Search,
  LogOut,
  WifiOff,
  X,
  QrCode,
  UserPlus,
  Clock,
  MoreHorizontal,
  Package,
  Receipt,
  Wallet,
  BadgePercent,
  Boxes,
  Wrench,
} from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';
import { formatEgyptPhoneDisplay, normalizeArabicName } from '../lib/money';
import { useIdleLogout } from '../hooks/useIdleLogout';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import type { AppView } from '../types/domain';
import { CalendarView } from './CalendarView';
import { ReceptionCheckInView } from './ReceptionCheckInView';
import { PackagesView } from './PackagesView';
import { LeadsView } from './LeadsView';
import { WaitlistView } from './WaitlistView';
import { PatientsView } from './PatientsView';
import { PatientDetailView } from './PatientDetailView';
import { BranchesView } from './BranchesView';
import { StaffView } from './StaffView';
import { AuditLogView } from './AuditLogView';
import { SettingsView } from './SettingsView';
import { FinanceView } from './FinanceView';
import { CashExpensesView } from './CashExpensesView';
import { HrCommissionsView } from './HrCommissionsView';
import { InventoryView } from './InventoryView';
import { DevicesMaintenanceView } from './DevicesMaintenanceView';
import { PWAInstallButton } from './PWAInstallButton';

export function AppShell() {
  const {
    session,
    activeBranchId,
    setActiveBranchId,
    accessibleBranches,
    activePatients,
    staff,
    settings,
    toast,
    clearToast,
    logout,
    showToast,
  } = useItqan();

  const [view, setView] = useState<AppView>('calendar');
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const isOnline = useOnlineStatus();

  const roleMeta = session ? getRoleMeta(session.role) : null;

  const { remainingSeconds, resetActivity } = useIdleLogout({
    enabled: Boolean(session),
    timeoutMinutes: settings.idleTimeoutMin || 15,
    warningSeconds: 60,
    onLogout: () => {
      showToast('تم تسجيل الخروج تلقائياً بسبب الخمول لحماية البيانات.', 'info');
      void logout();
    },
  });

  const openPatient = (patientId: string) => {
    setSelectedPatientId(patientId);
    setView('patient_detail');
    setGlobalSearch('');
    setSearchFocused(false);
  };

  const searchResults = useMemo(() => {
    const raw = globalSearch.trim();
    if (!raw) return { patients: [], staff: [] };
    const norm = normalizeArabicName(raw);
    const digits = raw.replace(/\D/g, '');

    const matchedPatients = roleMeta?.canAccessPatients
      ? activePatients
          .filter((p) => {
            const nameMatch = normalizeArabicName(p.fullName).includes(norm);
            const fileMatch = p.fileNo.toLowerCase().includes(raw.toLowerCase());
            const phoneMatch = digits ? p.phone.includes(digits) : false;
            return nameMatch || fileMatch || phoneMatch;
          })
          .slice(0, 5)
      : [];

    const matchedStaff = staff
      .filter((s) => normalizeArabicName(s.fullName).includes(norm))
      .slice(0, 3);

    return { patients: matchedPatients, staff: matchedStaff };
  }, [globalSearch, activePatients, staff, roleMeta?.canAccessPatients]);

  const navItems: { key: AppView; label: string; icon: typeof CalendarDays; visible: boolean }[] = [
    { key: 'calendar', label: 'التقويم', icon: CalendarDays, visible: true },
    { key: 'checkin', label: 'استقبال QR', icon: QrCode, visible: Boolean(roleMeta?.canAccessPatients) },
    { key: 'packages', label: 'الباقات', icon: Package, visible: Boolean(roleMeta?.canAccessPatients) },
    { key: 'patients', label: 'المرضى', icon: Users, visible: Boolean(roleMeta?.canAccessPatients) },
    { key: 'leads', label: 'العملاء', icon: UserPlus, visible: Boolean(roleMeta?.canAccessPatients) },
    { key: 'waitlist', label: 'الانتظار', icon: Clock, visible: Boolean(roleMeta?.canAccessPatients) },
    { key: 'finance', label: 'الفواتير', icon: Receipt, visible: Boolean(roleMeta?.canAccessFinance) },
    { key: 'cash', label: 'الخزنة', icon: Wallet, visible: Boolean(roleMeta?.canAccessFinance) },
    { key: 'inventory', label: 'المخازن', icon: Boxes, visible: Boolean(roleMeta?.canAccessInventory || session?.role === 'doctor') },
    { key: 'devices', label: 'الأجهزة والصيانة', icon: Wrench, visible: Boolean(roleMeta?.canAccessInventory || session?.role === 'doctor' || session?.role === 'specialist') },
    { key: 'hr', label: 'الدوام والعمولات', icon: BadgePercent, visible: true },
    { key: 'branches', label: 'الفروع', icon: Building2, visible: true },
    { key: 'staff', label: 'الموظفون', icon: UserCog, visible: true },
    { key: 'audit', label: 'سجل العمليات', icon: ClipboardList, visible: Boolean(roleMeta?.canViewAuditLog) },
    { key: 'settings', label: 'الإعدادات', icon: Settings, visible: true },
  ];

  const visibleNav = navItems.filter((n) => n.visible);
  const mobilePrimaryKeys: AppView[] = roleMeta?.canAccessPatients
    ? ['calendar', 'checkin', 'patients', 'leads']
    : ['calendar', 'branches', 'staff', 'settings'];
  const mobileNav = visibleNav.filter((n) => mobilePrimaryKeys.includes(n.key));
  const mobileMoreNav = visibleNav.filter((n) => !mobilePrimaryKeys.includes(n.key));

  if (!session || !roleMeta) return null;

  return (
    <div className="min-h-screen bg-[#FAFBFC] text-[#22304A] lg:flex">
      {/* Desktop Sidebar (right side in RTL) */}
      <aside className="hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col lg:border-l lg:border-[#E5EAF0] lg:bg-white">
        <div className="flex h-16 items-center gap-2.5 border-b border-[#EDF1F5] px-5">
          <svg className="h-7 w-7 shrink-0" viewBox="0 0 512 512" fill="none" aria-hidden="true">
            <rect width="512" height="512" rx="112" fill="#1F7A70" />
            <path
              d="M168 156C168 142.745 178.745 132 192 132H320C333.255 132 344 142.745 344 156V324C344 352.719 320.719 376 292 376H220C191.281 376 168 352.719 168 324V156Z"
              stroke="#FFFFFF"
              strokeWidth="26"
              strokeLinejoin="round"
            />
            <path d="M256 200V304" stroke="#FFFFFF" strokeWidth="28" strokeLinecap="round" />
            <path d="M204 252H308" stroke="#FFFFFF" strokeWidth="28" strokeLinecap="round" />
          </svg>
          <span className="text-lg font-bold tracking-tight text-[#22304A] whitespace-nowrap">
            إتقان
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="القائمة الرئيسية">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active =
              view === item.key || (view === 'patient_detail' && item.key === 'patients');
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setView(item.key)}
                className={`flex min-h-[42px] w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#EBF4F3] text-[#1F7A70]'
                    : 'text-[#5C6B82] hover:bg-[#F5F7FA] hover:text-[#22304A]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#EDF1F5] p-4 space-y-3">
          <div className="text-xs">
            <div className="font-semibold text-[#22304A] truncate">{session.fullName}</div>
            <div className="mt-0.5 text-[#5C6B82]">
              {roleMeta.label} · {session.environment === 'sandbox' ? 'تجريبية' : 'إنتاج'}
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="flex min-h-[38px] w-full items-center gap-2 rounded-lg border border-[#E5EAF0] px-3 text-xs font-medium text-[#5C6B82] hover:bg-[#F5F7FA] hover:text-[#22304A] transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Persistent Top Search & Branch Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-[#E5EAF0] bg-white/95 px-4 backdrop-blur-xs lg:h-16 lg:px-6">
          {/* Mobile brand mark */}
          <span className="text-base font-bold text-[#22304A] whitespace-nowrap shrink-0 lg:hidden">
            إتقان
          </span>

          {/* Persistent global search */}
          <div ref={searchWrapRef} className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8896AA]" />
            <input
              type="search"
              value={globalSearch}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="بحث عن مريض، رقم ملف، موبايل..."
              className="h-9 w-full rounded-lg border border-[#E5EAF0] bg-[#FAFBFC] pr-9 pl-3 text-xs text-[#22304A] placeholder:text-[#8896AA] focus:border-[#1F7A70] focus:bg-white focus:outline-none lg:h-10 lg:text-sm"
            />
            {searchFocused && globalSearch.trim().length > 0 && (
              <div className="absolute right-0 left-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-[#E5EAF0] bg-white shadow-lg">
                {searchResults.patients.length === 0 && searchResults.staff.length === 0 ? (
                  <div className="px-4 py-4 text-xs text-[#8896AA]">لا توجد نتائج مطابقة.</div>
                ) : (
                  <div className="divide-y divide-[#EDF1F5]">
                    {searchResults.patients.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onMouseDown={() => openPatient(p.id)}
                        className="flex w-full items-center justify-between px-4 py-2.5 text-start text-xs hover:bg-[#FAFBFC] cursor-pointer"
                      >
                        <div>
                          <div className="font-semibold text-[#22304A]">{p.fullName}</div>
                          <div className="text-[#5C6B82] tabular-nums">
                            {p.fileNo} ·{' '}
                            <span dir="ltr">{formatEgyptPhoneDisplay(p.phone)}</span>
                          </div>
                        </div>
                        <span className="text-[#1F7A70]">فتح</span>
                      </button>
                    ))}
                    {searchResults.staff.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onMouseDown={() => {
                          setView('staff');
                          setGlobalSearch('');
                        }}
                        className="flex w-full items-center justify-between px-4 py-2.5 text-start text-xs hover:bg-[#FAFBFC] cursor-pointer"
                      >
                        <div>
                          <div className="font-medium text-[#22304A]">{s.fullName}</div>
                          <div className="text-[#8896AA]">{getRoleMeta(s.role).label}</div>
                        </div>
                        <span className="text-[#5C6B82]">موظف</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mr-auto flex items-center gap-2 shrink-0">
            <select
              value={activeBranchId}
              onChange={(e) => setActiveBranchId(e.target.value)}
              aria-label="اختيار الفرع"
              className="h-9 max-w-[130px] truncate rounded-lg border border-[#E5EAF0] bg-white px-2.5 text-xs font-medium text-[#22304A] focus:border-[#1F7A70] focus:outline-none lg:h-10 lg:max-w-[180px]"
            >
              {accessibleBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <div className="hidden xl:block">
              <PWAInstallButton compact />
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 pb-24 lg:px-8 lg:py-7 lg:pb-10">
          {view === 'calendar' && <CalendarView onOpenPatient={openPatient} />}
          {view === 'checkin' && <ReceptionCheckInView onOpenPatient={openPatient} />}
          {view === 'packages' && <PackagesView onOpenPatient={openPatient} />}
          {view === 'leads' && <LeadsView onOpenPatient={openPatient} />}
          {view === 'waitlist' && <WaitlistView onOpenPatient={openPatient} />}
          {view === 'patients' && <PatientsView onOpenPatient={openPatient} />}
          {view === 'patient_detail' && selectedPatientId && (
            <PatientDetailView
              key={selectedPatientId}
              patientId={selectedPatientId}
              onBack={() => setView('patients')}
            />
          )}
          {view === 'finance' && <FinanceView onOpenPatient={openPatient} />}
          {view === 'cash' && <CashExpensesView />}
          {view === 'inventory' && <InventoryView />}
          {view === 'devices' && <DevicesMaintenanceView />}
          {view === 'hr' && <HrCommissionsView />}
          {view === 'branches' && <BranchesView />}
          {view === 'staff' && <StaffView />}
          {view === 'audit' && <AuditLogView />}
          {view === 'settings' && <SettingsView />}
        </main>
      </div>

      {/* Mobile Bottom Navigation (compact h-14, keeps sticky chrome <= 15% of viewport) */}
      <nav
        className="fixed right-0 bottom-0 left-0 z-30 flex h-14 items-center justify-around border-t border-[#E5EAF0] bg-white/95 pb-safe backdrop-blur-xs lg:hidden"
        aria-label="التنقل السفلي"
      >
        {mobileNav.map((item) => {
          const Icon = item.icon;
          const active =
            view === item.key || (view === 'patient_detail' && item.key === 'patients');
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setMoreOpen(false);
                setView(item.key);
              }}
              className={`flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 px-2 text-[10px] font-medium cursor-pointer ${
                active ? 'text-[#1F7A70]' : 'text-[#5C6B82]'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" />
              <span className="whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          className={`flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 px-2 text-[10px] font-medium cursor-pointer ${
            moreOpen || mobileMoreNav.some((m) => m.key === view) ? 'text-[#1F7A70]' : 'text-[#5C6B82]'
          }`}
        >
          <MoreHorizontal className="h-[18px] w-[18px]" />
          <span className="whitespace-nowrap">المزيد</span>
        </button>
      </nav>

      {/* Mobile More Sheet */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-[#22304A]/35 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl border-t border-[#E5EAF0] bg-white p-4 pb-20 space-y-1 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-xs font-semibold text-[#22304A]">أقسام أخرى</span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="p-1 text-[#8896AA] cursor-pointer"
                aria-label="إغلاق القائمة"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {mobileMoreNav.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setView(item.key);
                    setMoreOpen(false);
                  }}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-sm font-medium cursor-pointer ${
                    view === item.key ? 'bg-[#EBF4F3] text-[#1F7A70]' : 'text-[#22304A] hover:bg-[#FAFBFC]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                void logout();
              }}
              className="mt-2 flex min-h-[44px] w-full items-center gap-3 rounded-lg border-t border-[#EDF1F5] px-3 pt-2 text-sm font-medium text-[#B42318] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </div>
      )}

      {/* Idle Timeout Warning Modal */}
      {remainingSeconds !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#22304A]/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rounded-xl border border-[#E5EAF0] bg-white p-6 text-center shadow-xl">
            <h2 className="text-base font-semibold text-[#22304A]">تنبيه خمول الجلسة</h2>
            <p className="mt-2 text-sm text-[#5C6B82] tabular-nums">
              سيتم تسجيل الخروج تلقائياً لحماية البيانات خلال {remainingSeconds} ثانية.
            </p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={logout}
                className="flex-1 rounded-lg border border-[#E5EAF0] py-2.5 text-xs font-medium text-[#5C6B82] cursor-pointer"
              >
                خروج الآن
              </button>
              <button
                type="button"
                onClick={resetActivity}
                className="flex-1 rounded-lg bg-[#1F7A70] py-2.5 text-xs font-medium text-white cursor-pointer"
              >
                متابعة العمل
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline Banner */}
      {!isOnline && (
        <div className="fixed right-4 bottom-16 z-40 flex items-center gap-2 rounded-lg bg-[#8F492C] px-3.5 py-2 text-xs font-medium text-white shadow-md lg:bottom-4">
          <WifiOff className="h-3.5 w-3.5" />
          <span>وضع عدم الاتصال — يتم عرض البيانات المحفوظة محلياً.</span>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed left-4 bottom-16 z-50 flex max-w-sm items-center gap-3 rounded-lg border px-4 py-3 text-xs font-medium shadow-lg lg:bottom-5 ${
            toast.type === 'error'
              ? 'border-[#F2C9C5] bg-[#FDF3F2] text-[#912018]'
              : 'border-[#CFE5E1] bg-white text-[#22304A]'
          }`}
          role="status"
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={clearToast}
            className="text-[#8896AA] hover:text-[#22304A] cursor-pointer"
            aria-label="إغلاق التنبيه"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
