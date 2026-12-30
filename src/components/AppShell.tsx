import { useMemo, useRef, useState } from 'react';
import {
  LayoutGrid,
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
  Bell,
  FileBarChart2,
  Stethoscope,
} from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';
import { formatEgyptPhoneDisplay, normalizeArabicName } from '../lib/money';
import { useIdleLogout } from '../hooks/useIdleLogout';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import type { AppView } from '../types/domain';
import { AdminDashboardView } from './AdminDashboardView';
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
import { ServicesView } from './ServicesView';
import { ReportsView } from './ReportsView';
import { PWAInstallButton } from './PWAInstallButton';
import { computeClinicAlerts, type ClinicAlertType } from '../lib/notifications';
import { todayYmd } from '../lib/seedData';

const ROSA_LOGO_SRC = '/assets/aistudio/FB_IMG_1798659625364_967558bc.jpg';

function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const [missing, setMissing] = useState(false);
  const dim = size === 'sm' ? 'h-8 w-8' : 'h-10 w-10';
  return (
    <div className="flex items-center gap-2.5 shrink-0">
      {!missing && (
        <div className={`${dim} shrink-0 overflow-hidden rounded-full bg-white`}>
          <img
            src={ROSA_LOGO_SRC}
            alt="عيادات روزا"
            referrerPolicy="no-referrer"
            onError={() => setMissing(true)}
            className="h-full w-full scale-[1.09] object-cover"
          />
        </div>
      )}
      <span className="whitespace-nowrap text-base font-extrabold tracking-tight text-[#0B3F3A]">
        عيادات روزا
      </span>
    </div>
  );
}

export function AppShell() {
  const {
    session,
    activeBranchId,
    setActiveBranchId,
    accessibleBranches,
    activePatients,
    staff,
    attendance,
    stockItems,
    stockBatches,
    settings,
    toast,
    clearToast,
    logout,
    showToast,
  } = useItqan();

  const canSeeDashboard =
    session?.role === 'system_admin' || session?.role === 'branch_manager';

  const [view, setView] = useState<AppView>(canSeeDashboard ? 'dashboard' : 'calendar');
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [readAlertIds, setReadAlertIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('rosa_read_alerts_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const isOnline = useOnlineStatus();

  const roleMeta = session ? getRoleMeta(session.role) : null;

  const { remainingSeconds, resetActivity } = useIdleLogout({
    enabled: Boolean(session),
    timeoutMinutes: settings.idleTimeoutMin || 15,
    warningSeconds: 60,
    onLogout: () => {
      showToast('تم تسجيل الخروج تلقائياً لحماية البيانات.', 'info');
      void logout();
    },
  });

  const openPatient = (patientId: string) => {
    setSelectedPatientId(patientId);
    setView('patient_detail');
    setGlobalSearch('');
    setSearchFocused(false);
  };

  const openBranchPages = (branchId: string) => {
    setActiveBranchId(branchId);
    setView('calendar');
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

  const clinicAlerts = useMemo(
    () =>
      computeClinicAlerts({
        today: todayYmd(),
        branches: accessibleBranches,
        accessibleBranchIds: accessibleBranches.map((b) => b.id),
        attendance,
        stockItems,
        stockBatches,
        canSeeInventory: Boolean(roleMeta?.canAccessInventory || session?.role === 'doctor'),
      }),
    [accessibleBranches, attendance, stockItems, stockBatches, roleMeta?.canAccessInventory, session?.role]
  );

  const readSet = useMemo(() => new Set(readAlertIds), [readAlertIds]);
  const unreadAlertsCount = useMemo(
    () => clinicAlerts.filter((a) => !readSet.has(a.id)).length,
    [clinicAlerts, readSet]
  );

  const markAlertsRead = (ids: string[]) => {
    setReadAlertIds((prev) => {
      const merged = Array.from(new Set([...prev, ...ids])).slice(-250);
      try {
        localStorage.setItem('rosa_read_alerts_v1', JSON.stringify(merged));
      } catch {
        // ignore storage limits
      }
      return merged;
    });
  };

  const alertTypeLabel: Record<ClinicAlertType, string> = {
    late: 'تأخير',
    absent: 'غياب',
    shortage: 'نقص مخزون',
  };

  const navItems: { key: AppView; label: string; icon: typeof CalendarDays; visible: boolean }[] = [
    { key: 'dashboard', label: 'لوحة المدير', icon: LayoutGrid, visible: canSeeDashboard },
    { key: 'calendar', label: 'التقويم', icon: CalendarDays, visible: true },
    { key: 'checkin', label: 'الاستقبال', icon: QrCode, visible: Boolean(roleMeta?.canAccessPatients) },
    { key: 'services', label: 'الخدمات', icon: Stethoscope, visible: true },
    { key: 'packages', label: 'الباقات والعروض', icon: Package, visible: Boolean(roleMeta?.canAccessPatients) },
    { key: 'patients', label: 'المرضى', icon: Users, visible: Boolean(roleMeta?.canAccessPatients) },
    { key: 'leads', label: 'العملاء', icon: UserPlus, visible: Boolean(roleMeta?.canAccessPatients) },
    { key: 'waitlist', label: 'الانتظار', icon: Clock, visible: Boolean(roleMeta?.canAccessPatients) },
    { key: 'finance', label: 'الفواتير', icon: Receipt, visible: Boolean(roleMeta?.canAccessFinance) },
    { key: 'cash', label: 'الخزنة', icon: Wallet, visible: Boolean(roleMeta?.canAccessFinance) },
    { key: 'reports', label: 'التقارير', icon: FileBarChart2, visible: true },
    {
      key: 'inventory',
      label: 'المخازن',
      icon: Boxes,
      visible: Boolean(roleMeta?.canAccessInventory || session?.role === 'doctor'),
    },
    {
      key: 'devices',
      label: 'الأجهزة والصيانة',
      icon: Wrench,
      visible: Boolean(
        roleMeta?.canAccessInventory ||
          session?.role === 'doctor' ||
          session?.role === 'specialist'
      ),
    },
    { key: 'hr', label: 'الدوام والعمولات', icon: BadgePercent, visible: true },
    { key: 'branches', label: 'الفروع', icon: Building2, visible: true },
    { key: 'staff', label: 'الموظفون', icon: UserCog, visible: true },
    {
      key: 'audit',
      label: 'سجل العمليات',
      icon: ClipboardList,
      visible: Boolean(roleMeta?.canViewAuditLog),
    },
    { key: 'settings', label: 'الإعدادات', icon: Settings, visible: true },
  ];

  const visibleNav = navItems.filter((n) => n.visible);
  const mobilePrimaryKeys: AppView[] = canSeeDashboard
    ? ['dashboard', 'calendar', 'checkin', 'patients']
    : roleMeta?.canAccessPatients
      ? ['calendar', 'checkin', 'patients', 'leads']
      : ['calendar', 'branches', 'staff', 'settings'];
  const mobileNav = visibleNav.filter((n) => mobilePrimaryKeys.includes(n.key));
  const mobileMoreNav = visibleNav.filter((n) => !mobilePrimaryKeys.includes(n.key));

  if (!session || !roleMeta) return null;

  return (
    <div className="min-h-screen bg-[#FAFBF5] text-[#0B3F3A] lg:flex">
      {/* Desktop Sidebar (right side in RTL) */}
      <aside className="rosa-no-print hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-l lg:border-[#DCE2D8] lg:bg-white">
        <div className="flex h-20 items-center border-b border-[#DCE2D8] px-5">
          <button
            type="button"
            onClick={() => setView(canSeeDashboard ? 'dashboard' : 'calendar')}
            className="flex min-h-[44px] items-center cursor-pointer"
            aria-label="العودة للرئيسية"
          >
            <BrandMark />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="القائمة الرئيسية">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active =
              view === item.key || (view === 'patient_detail' && item.key === 'patients');
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setView(item.key)}
                className={`flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3.5 text-sm transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#B8CD34] font-extrabold text-[#0B3F3A]'
                    : 'font-bold text-[#4E615C] hover:bg-[#FAFBF5] hover:text-[#0B3F3A]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-[#DCE2D8] p-4">
          <div className="text-xs">
            <div className="truncate font-bold text-[#0B3F3A]">{session.fullName}</div>
            <div className="mt-0.5 text-[#6E7E79]">{roleMeta.label}</div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-[#DCE2D8] bg-white px-3.5 text-xs font-bold text-[#0B3F3A] transition-colors duration-150 hover:bg-[#FAFBF5] cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="rosa-no-print sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-[#DCE2D8] bg-[#FAFBF5] px-4 lg:h-20 lg:px-8">
          <div className="lg:hidden">
            <BrandMark size="sm" />
          </div>

          {/* Search */}
          <div ref={searchWrapRef} className="relative flex-1 max-w-md hidden sm:block">
            <Search
              className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7E79]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={globalSearch}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="بحث عن مريض أو رقم ملف..."
              className="min-h-[44px] w-full rounded-lg border border-[#DCE2D8] bg-white pr-10 pl-3 text-sm text-[#0B3F3A] placeholder:text-[#6E7E79] focus:border-[#0B3F3A] focus:outline-none"
            />
            {searchFocused && globalSearch.trim().length > 0 && (
              <div className="absolute right-0 left-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-[#DCE2D8] bg-white">
                {searchResults.patients.length === 0 && searchResults.staff.length === 0 ? (
                  <div className="px-4 py-4 text-xs text-[#6E7E79]">لا توجد نتائج مطابقة.</div>
                ) : (
                  <div className="divide-y divide-[#DCE2D8]">
                    {searchResults.patients.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onMouseDown={() => openPatient(p.id)}
                        className="flex min-h-[44px] w-full items-center justify-between px-4 py-2.5 text-start text-xs hover:bg-[#FAFBF5] cursor-pointer"
                      >
                        <div>
                          <div className="font-bold text-[#0B3F3A]">{p.fullName}</div>
                          <div className="text-[#4E615C] tabular-nums">
                            {p.fileNo} ·{' '}
                            <span dir="ltr">{formatEgyptPhoneDisplay(p.phone)}</span>
                          </div>
                        </div>
                        <span className="font-bold text-[#0B3F3A]">فتح</span>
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
                        className="flex min-h-[44px] w-full items-center justify-between px-4 py-2.5 text-start text-xs hover:bg-[#FAFBF5] cursor-pointer"
                      >
                        <div>
                          <div className="font-bold text-[#0B3F3A]">{s.fullName}</div>
                          <div className="text-[#6E7E79]">{getRoleMeta(s.role).label}</div>
                        </div>
                        <span className="text-[#4E615C]">موظف</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mr-auto flex items-center gap-2 shrink-0">
            {/* In-App Notifications (Late, Absent, Stock Shortages) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="الإشعارات والتنبيهات"
                className="relative flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#DCE2D8] bg-white text-[#0B3F3A] hover:border-[#0B3F3A] cursor-pointer"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadAlertsCount > 0 && (
                  <span className="absolute -top-1.5 -left-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#B8CD34] px-1 text-[10px] font-extrabold text-[#0B3F3A] tabular-nums">
                    {unreadAlertsCount > 99 ? '99+' : unreadAlertsCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    aria-hidden="true"
                    onClick={() => setNotifOpen(false)}
                  />
                  <div className="absolute left-0 top-full z-40 mt-2 w-[320px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[#DCE2D8] bg-white">
                    <div className="flex items-center justify-between border-b border-[#DCE2D8] bg-[#FAFBF5] px-4 py-3">
                      <span className="text-xs font-extrabold text-[#0B3F3A]">
                        الإشعارات ({clinicAlerts.length})
                      </span>
                      {unreadAlertsCount > 0 && (
                        <button
                          type="button"
                          onClick={() => markAlertsRead(clinicAlerts.map((a) => a.id))}
                          className="text-xs font-bold text-[#0B3F3A] hover:underline cursor-pointer"
                        >
                          تحديد الكل كمقروء
                        </button>
                      )}
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y divide-[#DCE2D8]">
                      {clinicAlerts.length === 0 ? (
                        <div className="px-4 py-8 text-center text-xs text-[#6E7E79]">
                          لا توجد تنبيهات للتأخير أو الغياب أو النواقص حالياً.
                        </div>
                      ) : (
                        clinicAlerts.slice(0, 25).map((alert) => {
                          const isUnread = !readSet.has(alert.id);
                          return (
                            <button
                              key={alert.id}
                              type="button"
                              onClick={() => {
                                markAlertsRead([alert.id]);
                                setNotifOpen(false);
                                setActiveBranchId(alert.branchId);
                                setView(alert.targetView);
                              }}
                              className={`flex w-full flex-col items-start gap-0.5 px-4 py-3 text-start transition-colors hover:bg-[#FAFBF5] cursor-pointer ${
                                isUnread ? 'bg-[#F5F8E2]/45' : 'bg-white'
                              }`}
                            >
                              <div className="flex w-full items-center justify-between gap-2">
                                <span className="text-xs font-extrabold text-[#0B3F3A]">
                                  {alert.title}
                                </span>
                                <span
                                  className={`shrink-0 text-[11px] font-bold ${
                                    alert.type === 'shortage' || alert.type === 'absent'
                                      ? 'text-[#7D221A]'
                                      : 'text-[#4E615C]'
                                  }`}
                                >
                                  {alertTypeLabel[alert.type]}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#4E615C] tabular-nums">
                                {alert.branchName} · {alert.detail}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <select
              value={activeBranchId}
              onChange={(e) => setActiveBranchId(e.target.value)}
              aria-label="اختيار الفرع"
              className="min-h-[44px] max-w-[140px] truncate rounded-lg border border-[#DCE2D8] bg-white px-3 text-xs font-bold text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none sm:max-w-[180px] lg:max-w-[200px] lg:text-sm"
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
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 lg:px-10 lg:py-9 lg:pb-12">
          {view === 'dashboard' && <AdminDashboardView onOpenBranch={openBranchPages} />}
          {view === 'calendar' && <CalendarView onOpenPatient={openPatient} />}
          {view === 'checkin' && <ReceptionCheckInView onOpenPatient={openPatient} />}
          {view === 'services' && <ServicesView />}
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
          {view === 'reports' && <ReportsView />}
          {view === 'inventory' && <InventoryView />}
          {view === 'devices' && <DevicesMaintenanceView />}
          {view === 'hr' && <HrCommissionsView />}
          {view === 'branches' && <BranchesView />}
          {view === 'staff' && <StaffView />}
          {view === 'audit' && <AuditLogView />}
          {view === 'settings' && <SettingsView />}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="rosa-no-print fixed right-0 bottom-0 left-0 z-30 flex h-16 items-center justify-around border-t border-[#DCE2D8] bg-white pb-safe lg:hidden"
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
              className={`flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-lg px-2.5 text-[11px] font-bold cursor-pointer ${
                active ? 'bg-[#B8CD34] text-[#0B3F3A]' : 'text-[#4E615C]'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              <span className="whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          className={`flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-lg px-2.5 text-[11px] font-bold cursor-pointer ${
            moreOpen || mobileMoreNav.some((m) => m.key === view)
              ? 'bg-[#B8CD34] text-[#0B3F3A]'
              : 'text-[#4E615C]'
          }`}
        >
          <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden="true" />
          <span className="whitespace-nowrap">المزيد</span>
        </button>
      </nav>

      {/* Mobile More Sheet */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-[#0B3F3A]/35 lg:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="max-h-[75vh] w-full overflow-y-auto rounded-t-xl border-t border-[#DCE2D8] bg-[#FAFBF5] p-4 pb-20 space-y-1"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-sm font-extrabold text-[#0B3F3A]">أقسام أخرى</span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-[#4E615C] hover:text-[#0B3F3A] cursor-pointer"
                aria-label="إغلاق القائمة"
              >
                <X className="h-4 w-4" aria-hidden="true" />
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
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3.5 text-sm font-bold cursor-pointer ${
                    view === item.key
                      ? 'bg-[#B8CD34] text-[#0B3F3A]'
                      : 'text-[#0B3F3A] hover:bg-white'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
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
              className="mt-2 flex min-h-[44px] w-full items-center gap-3 rounded-lg border-t border-[#DCE2D8] px-3.5 pt-2 text-sm font-bold text-[#7D221A] cursor-pointer"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </div>
      )}

      {/* Idle Timeout Warning Modal */}
      {remainingSeconds !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4">
          <div className="w-full max-w-sm rounded-xl border border-[#DCE2D8] bg-[#FAFBF5] p-6 text-center">
            <h2 className="text-base font-extrabold text-[#0B3F3A]">تنبيه خمول الجلسة</h2>
            <p className="mt-2 text-sm text-[#4E615C] tabular-nums">
              سيتم تسجيل الخروج تلقائياً لحماية البيانات خلال {remainingSeconds} ثانية.
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={logout}
                className="min-h-[44px] flex-1 rounded-lg border border-[#DCE2D8] bg-white text-xs font-bold text-[#0B3F3A] cursor-pointer"
              >
                خروج الآن
              </button>
              <button
                type="button"
                onClick={resetActivity}
                className="min-h-[44px] flex-1 rounded-lg bg-[#0B3F3A] text-xs font-bold text-white cursor-pointer"
              >
                متابعة العمل
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline Banner */}
      {!isOnline && (
        <div className="fixed right-4 bottom-20 z-40 flex items-center gap-2 rounded-lg bg-[#0B3F3A] px-4 py-2.5 text-xs font-bold text-white lg:bottom-4">
          <WifiOff className="h-4 w-4 text-[#B8CD34]" aria-hidden="true" />
          <span>وضع عدم الاتصال — يتم عرض البيانات المحفوظة مؤقتاً.</span>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed left-4 bottom-20 z-50 flex max-w-sm items-center gap-3 rounded-lg border px-4 py-3 text-xs font-bold lg:bottom-5 ${
            toast.type === 'error'
              ? 'border-[#DFB8B4] bg-[#FCF4F3] text-[#7D221A]'
              : 'border-[#B8CD34] bg-[#F5F8E2] text-[#0B3F3A]'
          }`}
          role="status"
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={clearToast}
            className="-m-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#0B3F3A]/70 hover:text-[#0B3F3A] cursor-pointer"
            aria-label="إغلاق التنبيه"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
