import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  LogOut,
  WifiOff,
  X,
  Bell,
} from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';
import { formatEgyptPhoneDisplay, normalizeArabicName } from '../lib/money';
import { useIdleLogout } from '../hooks/useIdleLogout';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import type { AppView, Role } from '../types/domain';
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
import { MembershipCardsView } from './MembershipCardsView';
import { UserGuideView } from './UserGuideView';
import { LanguageToggle } from './LanguageToggle';
import { PWAInstallButton } from './PWAInstallButton';
import { computeClinicAlerts, type ClinicAlertType } from '../lib/notifications';
import { todayYmd } from '../lib/seedData';
import {
  getTomorrowReminderStatus,
  TomorrowRemindersModal,
  WhatsAppIcon,
} from './TomorrowRemindersModal';

const ROSA_LOGO_SRC = '/rosa-logo.jpg';

type NavKey = AppView | 'stocktake';

interface NavEntry {
  key: NavKey;
  label: string;
  shortLabel?: string;
  group: string;
}

function getDefaultViewForRole(role: Role): NavKey {
  if (role === 'system_admin' || role === 'branch_manager') return 'dashboard';
  if (role === 'inventory') return 'inventory';
  return 'calendar'; // reception, doctor, specialist
}

function SidebarBrand() {
  const { t, lang } = useI18n();
  const [missing, setMissing] = useState(false);
  return (
    <div className="flex items-center gap-3 shrink-0">
      {!missing && (
        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-white ring-2 ring-[#B8CD34]">
          <img
            src={ROSA_LOGO_SRC}
            alt={t.meta.appName}
            referrerPolicy="no-referrer"
            onError={() => setMissing(true)}
            className="h-full w-full scale-[1.09] object-cover"
          />
        </div>
      )}
      <div className="leading-tight text-start">
        {lang === 'ar' ? (
          <>
            <div className="text-[17px] font-bold text-white">عيادات</div>
            <div className="text-[17px] font-bold text-white">روزا</div>
          </>
        ) : (
          <div className="text-base font-bold text-white">Rosa Clinics</div>
        )}
      </div>
    </div>
  );
}

function MobileBrandLogo() {
  const { t } = useI18n();
  const [missing, setMissing] = useState(false);
  return (
    <div className="flex items-center gap-2 shrink-0">
      {!missing && (
        <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-white ring-[1.5px] ring-[#0B3F3A]/20">
          <img
            src={ROSA_LOGO_SRC}
            alt={t.meta.appName}
            referrerPolicy="no-referrer"
            onError={() => setMissing(true)}
            className="h-full w-full scale-[1.09] object-cover"
          />
        </div>
      )}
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
    appointments,
    messageLogs,
    settings,
    toast,
    clearToast,
    logout,
    showToast,
  } = useItqan();
  const { t, lang, roleLabel } = useI18n();
  const isEn = lang === 'en';

  const [navKey, setNavKey] = useState<NavKey>(() =>
    session ? getDefaultViewForRole(session.role) : 'calendar'
  );
  const lastRoleRef = useRef<Role | null>(session?.role ?? null);
  useEffect(() => {
    if (session && lastRoleRef.current !== session.role) {
      lastRoleRef.current = session.role;
      setNavKey(getDefaultViewForRole(session.role));
    }
  }, [session]);

  const view: AppView = navKey === 'stocktake' ? 'inventory' : navKey;
  const inventoryInitialTab = navKey === 'stocktake' ? 'transfers' : 'items';
  const setView = (next: NavKey) => setNavKey(next);

  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [remindersModalOpen, setRemindersModalOpen] = useState(false);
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

  useEffect(() => {
    if (!moreOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen]);

  const roleMeta = session ? getRoleMeta(session.role) : null;

  const { remainingSeconds, resetActivity } = useIdleLogout({
    enabled: Boolean(session),
    timeoutMinutes: settings.idleTimeoutMin || 15,
    warningSeconds: 60,
    onLogout: () => {
      showToast(t.shell.idleLogoutToast, 'info');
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

    const matchedStaff =
      session?.role === 'system_admin' || session?.role === 'branch_manager'
        ? staff.filter((s) => normalizeArabicName(s.fullName).includes(norm)).slice(0, 3)
        : [];

    return { patients: matchedPatients, staff: matchedStaff };
  }, [globalSearch, activePatients, staff, roleMeta?.canAccessPatients, session?.role]);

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

  // Persistent non-dismissible tomorrow reminder obligation for Reception, Branch Manager & System Admin
  const shouldAlertTomorrowReminders =
    session?.role === 'reception' ||
    session?.role === 'branch_manager' ||
    session?.role === 'system_admin';

  const tomorrowReminderSummary = useMemo(() => {
    if (!shouldAlertTomorrowReminders) return { tomorrow: '', pendingCount: 0, totalCount: 0 };
    const branchIds =
      session?.role === 'system_admin'
        ? accessibleBranches.map((b) => b.id)
        : [activeBranchId];
    const status = getTomorrowReminderStatus({
      appointments,
      messageLogs,
      branchIds,
    });
    return {
      tomorrow: status.tomorrow,
      pendingCount: status.pendingCount,
      totalCount: status.rows.length,
    };
  }, [shouldAlertTomorrowReminders, session?.role, accessibleBranches, activeBranchId, appointments, messageLogs]);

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
    late: t.shell.alertLate,
    absent: t.shell.alertAbsent,
    shortage: t.shell.alertShortage,
  };

  // Strict role-based navigation matching the exact reference groups & permissions
  const { visibleNav, mobilePrimaryKeys } = useMemo((): {
    visibleNav: NavEntry[];
    mobilePrimaryKeys: NavKey[];
  } => {
    if (!session || !roleMeta) return { visibleNav: [], mobilePrimaryKeys: [] };
    const role = session.role;

    const G = {
      daily: isEn ? 'Daily Work' : 'العمل اليومي',
      accounts: isEn ? 'Accounts' : 'الحسابات',
      manage: isEn ? 'Management' : 'الإدارة',
      clinical: isEn ? 'Clinical Care' : 'العمل الطبي',
      tools: isEn ? 'More Tools' : 'أدوات أخرى',
      stock: isEn ? 'Inventory' : 'المخازن',
      help: isEn ? 'Help' : 'المساعدة',
    };

    const guideEntry: NavEntry = {
      key: 'guide',
      label: isEn ? 'User Guide' : 'دليل الاستخدام',
      group: G.help,
    };

    if (role === 'reception') {
      return {
        mobilePrimaryKeys: ['calendar', 'checkin', 'patients', 'cash'],
        visibleNav: [
          { key: 'calendar', label: isEn ? 'Appointments' : 'المواعيد', group: G.daily },
          { key: 'checkin', label: isEn ? 'Reception' : 'الاستقبال', group: G.daily },
          { key: 'patients', label: isEn ? 'Patients' : 'المرضى', group: G.daily },
          { key: 'waitlist', label: isEn ? 'Waitlist' : 'الانتظار', group: G.daily },
          { key: 'leads', label: isEn ? 'Leads' : 'العملاء المحتملون', group: G.daily },
          { key: 'cards', label: isEn ? 'Member Cards' : 'كروت العضوية', group: G.daily },
          { key: 'finance', label: isEn ? 'Invoices' : 'الفواتير', group: G.accounts },
          { key: 'cash', label: isEn ? 'Cash Drawer' : 'الخزنة', group: G.accounts },
          { key: 'packages', label: isEn ? 'Packages' : 'الباقات والعروض', group: G.accounts },
          { key: 'services', label: isEn ? 'Services' : 'الخدمات', group: G.accounts },
          guideEntry,
        ],
      };
    }

    if (role === 'doctor' || role === 'specialist') {
      const items: NavEntry[] = [
        { key: 'calendar', label: isEn ? 'My Schedule' : 'مواعيدي', group: G.clinical },
        { key: 'patients', label: isEn ? 'Patients' : 'المرضى', group: G.clinical },
        { key: 'packages', label: isEn ? 'Sessions' : 'الجلسات', group: G.clinical },
        { key: 'waitlist', label: isEn ? 'Waitlist' : 'الانتظار', group: G.tools },
        { key: 'services', label: isEn ? 'Services' : 'الخدمات', group: G.tools },
        { key: 'devices', label: isEn ? 'Devices' : 'الأجهزة', group: G.tools },
      ];
      if (role === 'doctor') {
        items.push({ key: 'inventory', label: isEn ? 'Inventory' : 'المخازن', group: G.tools });
      }
      items.push(guideEntry);
      return {
        mobilePrimaryKeys: ['calendar', 'patients', 'packages'],
        visibleNav: items,
      };
    }

    if (role === 'inventory') {
      return {
        mobilePrimaryKeys: ['inventory', 'stocktake'],
        visibleNav: [
          { key: 'inventory', label: isEn ? 'Inventory' : 'المخازن', group: G.stock },
          { key: 'stocktake', label: isEn ? 'Stock Count' : 'الجرد', group: G.stock },
          guideEntry,
        ],
      };
    }

    // system_admin & branch_manager (matches Screenshot 2 order & sections)
    const adminItems: NavEntry[] = [
      { key: 'dashboard', label: isEn ? 'Manager Hub' : 'لوحة المدير', shortLabel: isEn ? 'Manager' : 'المدير', group: G.manage },
      { key: 'reports', label: isEn ? 'Reports' : 'التقارير', group: G.manage },
      { key: 'staff', label: isEn ? 'Staff' : 'الموظفون', group: G.manage },
      { key: 'branches', label: isEn ? 'Branches' : 'الفروع', group: G.manage },
      { key: 'hr', label: isEn ? 'Attendance' : 'الحضور والعمولات', group: G.manage },
      { key: 'inventory', label: isEn ? 'Inventory' : 'المخازن', group: G.manage },
      { key: 'stocktake', label: isEn ? 'Stock Count' : 'الجرد', group: G.manage },
      { key: 'devices', label: isEn ? 'Devices' : 'الأجهزة', group: G.manage },
      { key: 'calendar', label: isEn ? 'Appointments' : 'المواعيد', group: G.daily },
      { key: 'checkin', label: isEn ? 'Reception' : 'الاستقبال', group: G.daily },
      { key: 'patients', label: isEn ? 'Patients' : 'المرضى', group: G.daily },
      { key: 'waitlist', label: isEn ? 'Waitlist' : 'الانتظار', group: G.daily },
      { key: 'leads', label: isEn ? 'Leads' : 'العملاء المحتملون', group: G.daily },
      { key: 'cards', label: isEn ? 'Member Cards' : 'كروت العضوية', group: G.daily },
      { key: 'finance', label: isEn ? 'Invoices' : 'الفواتير', group: G.accounts },
      { key: 'cash', label: isEn ? 'Cash Drawer' : 'الخزنة', group: G.accounts },
      { key: 'packages', label: isEn ? 'Packages' : 'الباقات والعروض', group: G.accounts },
      { key: 'services', label: isEn ? 'Services' : 'الخدمات', group: G.accounts },
    ];
    if (roleMeta.canViewAuditLog) {
      adminItems.push({ key: 'audit', label: isEn ? 'Audit Log' : 'سجل العمليات', group: G.manage });
    }
    if (roleMeta.canManageSettings) {
      adminItems.push({ key: 'settings', label: isEn ? 'Settings' : 'الإعدادات', group: G.manage });
    }
    adminItems.push(guideEntry);

    // Order desktop sidebar cleanly: العمل اليومي -> الحسابات -> الإدارة -> المساعدة
    const groupOrder = [G.daily, G.accounts, G.manage, G.help];
    const sorted = [...adminItems].sort((a, b) => groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group));

    return {
      mobilePrimaryKeys: ['dashboard', 'reports', 'calendar', 'staff'],
      visibleNav: sorted,
    };
  }, [session, roleMeta, isEn]);

  const groupedSidebar = useMemo(() => {
    const groups: { title: string; items: NavEntry[] }[] = [];
    for (const item of visibleNav) {
      let existing = groups.find((g) => g.title === item.group);
      if (!existing) {
        existing = { title: item.group, items: [] };
        groups.push(existing);
      }
      existing.items.push(item);
    }
    return groups;
  }, [visibleNav]);

  const mobileNav = useMemo(
    () =>
      mobilePrimaryKeys
        .map((k) => visibleNav.find((n) => n.key === k))
        .filter((n): n is NavEntry => Boolean(n)),
    [mobilePrimaryKeys, visibleNav]
  );

  const mobileMoreNav = useMemo(
    () => visibleNav.filter((n) => !mobilePrimaryKeys.includes(n.key)),
    [visibleNav, mobilePrimaryKeys]
  );

  const groupedMobileMore = useMemo(() => {
    const groups: { title: string; items: NavEntry[] }[] = [];
    for (const item of mobileMoreNav) {
      let existing = groups.find((g) => g.title === item.group);
      if (!existing) {
        existing = { title: item.group, items: [] };
        groups.push(existing);
      }
      existing.items.push(item);
    }
    return groups;
  }, [mobileMoreNav]);

  const isNavActive = (key: NavKey) =>
    navKey === key || (view === 'patient_detail' && key === 'patients');

  useEffect(() => {
    if (!session) return;
    const allowed = new Set<NavKey>([...visibleNav.map((n) => n.key), 'patient_detail']);
    if (!allowed.has(navKey)) {
      setNavKey(getDefaultViewForRole(session.role));
    }
  }, [session, visibleNav, navKey]);

  if (!session || !roleMeta) return null;

  const isMobileCalendar = view === 'calendar';

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F8F9F4] text-[#0B3F3A] lg:flex">
      {/* Desktop Deep Forest Green Sidebar (exact match to reference image 2) */}
      <aside className="rosa-no-print hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col lg:bg-[#0B3F3A] lg:text-white">
        <div className="px-5 pt-6 pb-5">
          <button
            type="button"
            onClick={() => setView(getDefaultViewForRole(session.role))}
            className="flex min-h-[44px] w-full items-center cursor-pointer"
            aria-label={t.common.backHome}
          >
            <SidebarBrand />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4" aria-label={t.shell.mainMenu}>
          {groupedSidebar.map((group) => (
            <div key={group.title}>
              <div className="mb-2 px-4 text-[11px] font-medium text-[#A6BCB6]">
                {group.title}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isNavActive(item.key);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setView(item.key)}
                      className={`rosa-leaf-btn flex min-h-[44px] w-full items-center px-4 text-[14px] transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#B8CD34] font-bold text-[#0B3F3A]'
                          : 'font-medium text-white/90 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="space-y-2.5 border-t border-white/12 px-4 py-4">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="truncate font-semibold text-white">{session.fullName}</div>
              <div className="mt-0.5 text-[#A6BCB6]">{roleLabel(session.role)}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="rosa-leaf-btn flex min-h-[44px] w-full items-center justify-center gap-2 border border-white/20 bg-white/5 px-3.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-white/12 cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>{t.common.logout}</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar — airy & quiet on desktop; ultra-minimal on mobile calendar */}
        <header
          className={`rosa-no-print sticky top-0 z-30 flex items-center gap-3 bg-[#F8F9F4]/95 px-4 backdrop-blur-sm lg:h-16 lg:px-8 ${
            isMobileCalendar ? 'hidden lg:flex' : 'h-14 border-b border-[#E6EBE3] lg:border-b-0'
          }`}
        >
          <div className="flex items-center gap-2.5 lg:hidden">
            <MobileBrandLogo />
            <span className="text-sm font-bold text-[#0B3F3A]">{t.meta.appName}</span>
          </div>

          {(roleMeta.canAccessPatients || session.role === 'system_admin' || session.role === 'branch_manager') && (
            <div ref={searchWrapRef} className="relative hidden max-w-sm flex-1 sm:block">
              <Search
                className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7E79]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={globalSearch}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder={t.shell.searchPlaceholder}
                className="rosa-leaf-btn min-h-[42px] w-full border border-[#DCE2D8] bg-white ps-10 pe-3 text-sm text-[#0B3F3A] placeholder:text-[#6E7E79] focus:border-[#0B3F3A] focus:outline-none"
              />
              {searchFocused && globalSearch.trim().length > 0 && (
                <div className="rosa-leaf-card absolute inset-x-0 top-full z-40 mt-1.5 overflow-hidden border border-[#DCE2D8] bg-white">
                  {searchResults.patients.length === 0 && searchResults.staff.length === 0 ? (
                    <div className="px-4 py-4 text-xs text-[#6E7E79]">{t.common.noResults}</div>
                  ) : (
                    <div className="divide-y divide-[#DCE2D8]">
                      {searchResults.patients.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onMouseDown={() => openPatient(p.id)}
                          className="flex min-h-[44px] w-full items-center justify-between px-4 py-2.5 text-start text-xs hover:bg-[#F8F9F4] cursor-pointer"
                        >
                          <div>
                            <div className="font-bold text-[#0B3F3A]">{p.fullName}</div>
                            <div className="text-[#4E615C] tabular-nums">
                              {p.fileNo} ·{' '}
                              <span dir="ltr">{formatEgyptPhoneDisplay(p.phone)}</span>
                            </div>
                          </div>
                          <span className="font-bold text-[#0B3F3A]">{t.common.open}</span>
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
                          className="flex min-h-[44px] w-full items-center justify-between px-4 py-2.5 text-start text-xs hover:bg-[#F8F9F4] cursor-pointer"
                        >
                          <div>
                            <div className="font-bold text-[#0B3F3A]">{s.fullName}</div>
                            <div className="text-[#6E7E79]">{roleLabel(s.role)}</div>
                          </div>
                          <span className="text-[#4E615C]">{t.shell.staffTag}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="ms-auto flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <LanguageToggle compact />
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label={t.shell.notifications}
                className="rosa-leaf-btn relative flex min-h-[42px] min-w-[42px] items-center justify-center border border-[#DCE2D8] bg-white text-[#0B3F3A] hover:border-[#0B3F3A] cursor-pointer"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadAlertsCount > 0 && (
                  <span className="absolute -top-1.5 -end-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#B8CD34] px-1 text-[10px] font-bold text-[#0B3F3A] tabular-nums">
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
                  <div className="rosa-leaf-card absolute end-0 top-full z-40 mt-2 w-[320px] max-w-[calc(100vw-2rem)] overflow-hidden border border-[#DCE2D8] bg-white">
                    <div className="flex items-center justify-between border-b border-[#DCE2D8] bg-[#F8F9F4] px-4 py-3">
                      <span className="text-xs font-bold text-[#0B3F3A]">
                        {t.shell.notificationsCount(clinicAlerts.length)}
                      </span>
                      {unreadAlertsCount > 0 && (
                        <button
                          type="button"
                          onClick={() => markAlertsRead(clinicAlerts.map((a) => a.id))}
                          className="text-xs font-semibold text-[#0B3F3A] hover:underline cursor-pointer"
                        >
                          {t.shell.markAllRead}
                        </button>
                      )}
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y divide-[#DCE2D8]">
                      {clinicAlerts.length === 0 ? (
                        <div className="px-4 py-8 text-center text-xs text-[#6E7E79]">
                          {t.shell.noAlerts}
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
                                if (visibleNav.some((n) => n.key === alert.targetView)) {
                                  setView(alert.targetView);
                                }
                              }}
                              className={`flex min-h-[44px] w-full flex-col items-start gap-0.5 px-4 py-3 text-start transition-colors hover:bg-[#F8F9F4] cursor-pointer ${
                                isUnread ? 'bg-[#F5F8E2]/45' : 'bg-white'
                              }`}
                            >
                              <div className="flex w-full items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[#0B3F3A]">
                                  {alert.title}
                                </span>
                                <span
                                  className={`shrink-0 text-[11px] font-semibold ${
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
              aria-label={t.shell.selectBranch}
              className="rosa-leaf-btn min-h-[42px] max-w-[140px] truncate border border-[#DCE2D8] bg-white px-3 text-xs font-semibold text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none sm:max-w-[190px] lg:text-sm"
            >
              {accessibleBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            {mobileMoreNav.length === 0 && (
              <button
                type="button"
                onClick={() => void logout()}
                aria-label={t.common.logout}
                className="rosa-leaf-btn flex min-h-[42px] min-w-[42px] items-center justify-center border border-[#DCE2D8] bg-white text-[#7D221A] hover:border-[#7D221A] lg:hidden cursor-pointer"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            <div className="hidden xl:block">
              <PWAInstallButton compact />
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main
          className={`mx-auto w-full max-w-6xl min-w-0 flex-1 overflow-x-hidden px-4 pb-24 lg:px-8 lg:pb-10 ${
            isMobileCalendar ? 'pt-5 lg:pt-2' : 'py-5 lg:pt-4'
          }`}
        >
          {/* Persistent Non-Dismissible Tomorrow Reminder Banner (ONLY clears when all reminders are sent) */}
          {shouldAlertTomorrowReminders && tomorrowReminderSummary.pendingCount > 0 && (
            <div
              role="alert"
              className="rosa-no-print rosa-leaf-card mb-5 flex flex-col gap-3 border-2 border-[#B8CD34] bg-[#0B3F3A] px-5 py-3.5 text-white sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3 min-w-0">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#B8CD34] text-[#0B3F3A]">
                  <WhatsAppIcon className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#B8CD34]">
                    {isEn
                      ? 'Action Required: Send Tomorrow Appointment Reminders'
                      : 'تنبيه إلزامي: لم يتم إرسال تذكيرات مواعيد الغد بعد'}
                  </div>
                  <p className="mt-0.5 text-xs text-[#DCE7E3] tabular-nums">
                    {isEn
                      ? `${tomorrowReminderSummary.pendingCount} of ${tomorrowReminderSummary.totalCount} patient(s) booked for ${tomorrowReminderSummary.tomorrow} still need a WhatsApp reminder. This alert disappears only after sending.`
                      : `يتبقى ${tomorrowReminderSummary.pendingCount} من أصل ${tomorrowReminderSummary.totalCount} مريض حاجز ليوم الغد (${tomorrowReminderSummary.tomorrow}) لم يُرسل لهم تذكير واتساب. لن يختفي هذا التنبيه إلا بعد إرسال جميع التذكيرات.`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRemindersModalOpen(true)}
                className="rosa-leaf-btn inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 bg-[#B8CD34] px-4 text-xs font-bold text-[#0B3F3A] hover:bg-[#c5d942] whitespace-nowrap cursor-pointer"
              >
                <WhatsAppIcon className="h-4 w-4 text-[#0B3F3A]" />
                <span>{isEn ? 'Send Reminders Now' : 'إرسال التذكيرات الآن'}</span>
              </button>
            </div>
          )}

          {view === 'dashboard' && <AdminDashboardView onOpenBranch={openBranchPages} />}
          {view === 'calendar' && <CalendarView onOpenPatient={openPatient} />}
          {view === 'checkin' && <ReceptionCheckInView onOpenPatient={openPatient} />}
          {view === 'services' && <ServicesView />}
          {view === 'packages' && <PackagesView onOpenPatient={openPatient} />}
          {view === 'leads' && <LeadsView onOpenPatient={openPatient} />}
          {view === 'waitlist' && <WaitlistView onOpenPatient={openPatient} />}
          {view === 'patients' && <PatientsView onOpenPatient={openPatient} />}
          {view === 'cards' && <MembershipCardsView />}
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
          {view === 'inventory' && (
            <InventoryView key={inventoryInitialTab} initialTab={inventoryInitialTab} />
          )}
          {view === 'devices' && <DevicesMaintenanceView />}
          {view === 'hr' && <HrCommissionsView />}
          {view === 'branches' && <BranchesView />}
          {view === 'staff' && <StaffView />}
          {view === 'audit' && <AuditLogView />}
          {view === 'settings' && <SettingsView />}
          {view === 'guide' && (
            <UserGuideView
              role={session.role}
              allowedViews={visibleNav.map((n) => n.key)}
              onNavigate={(target) => setView(target)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation — exact clean white text tabs + lime top indicator bar */}
      <nav
        className="rosa-no-print fixed inset-x-0 bottom-0 z-30 border-t border-[#E6EBE3] bg-white pb-safe lg:hidden"
        aria-label={t.shell.bottomNav}
      >
        <div className="flex h-[58px] items-stretch justify-around px-1">
          {mobileNav.map((item) => {
            const active = isNavActive(item.key);
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setView(item.key);
                }}
                className={`relative flex min-h-[44px] flex-1 items-center justify-center px-1 text-[13px] whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'font-bold text-[#0B3F3A]'
                    : 'font-medium text-[#526560] hover:text-[#0B3F3A]'
                }`}
              >
                {active && (
                  <span
                    className="absolute top-1.5 h-[4px] w-10 rounded-full bg-[#B8CD34]"
                    aria-hidden="true"
                  />
                )}
                <span className="truncate pt-1">{item.shortLabel || item.label}</span>
              </button>
            );
          })}
          {mobileMoreNav.length > 0 && (
            <button
              type="button"
              aria-expanded={moreOpen}
              aria-controls="mobile-more-drawer"
              onClick={() => setMoreOpen((v) => !v)}
              className={`relative flex min-h-[44px] flex-1 items-center justify-center px-1 text-[13px] whitespace-nowrap transition-colors cursor-pointer ${
                moreOpen || mobileMoreNav.some((m) => isNavActive(m.key))
                  ? 'font-bold text-[#0B3F3A]'
                  : 'font-medium text-[#526560] hover:text-[#0B3F3A]'
              }`}
            >
              {(moreOpen || mobileMoreNav.some((m) => isNavActive(m.key))) && (
                <span
                  className="absolute top-1.5 h-[4px] w-10 rounded-full bg-[#B8CD34]"
                  aria-hidden="true"
                />
              )}
              <span className="pt-1">{t.common.more}</span>
            </button>
          )}
        </div>
      </nav>

      {/* Mobile More Right-Side Slide-Over Drawer (opens on tap, closes on tap outside or Escape) */}
      {mobileMoreNav.length > 0 && (
        <div
          className={`fixed inset-0 z-50 lg:hidden transition-all duration-200 ${
            moreOpen ? 'visible pointer-events-auto opacity-100' : 'invisible pointer-events-none opacity-0'
          }`}
          aria-hidden={!moreOpen}
        >
          {/* Backdrop — tapping/clicking anywhere outside the drawer closes it */}
          <button
            type="button"
            tabIndex={moreOpen ? 0 : -1}
            aria-label={t.shell.closeMenu}
            onClick={() => setMoreOpen(false)}
            className="absolute inset-0 h-full w-full bg-[#0B3F3A]/45 cursor-pointer"
          />

          {/* Right-Edge Drawer Panel (always anchored on the right side of the page) */}
          <aside
            id="mobile-more-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={t.common.more}
            className={`absolute inset-y-0 right-0 flex h-full w-[min(320px,84vw)] flex-col border-l border-[#E2E7DC] bg-[#F8F9F4] shadow-lg transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              moreOpen ? 'translate-x-0' : 'translate-x-full'
            }`}
          >
            <div className="flex items-center justify-between border-b border-[#E2E7DC] bg-white px-4 py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <MobileBrandLogo />
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-[#0B3F3A]">
                    {session.fullName}
                  </div>
                  <div className="text-[11px] text-[#6E7E79]">{roleLabel(session.role)}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="rosa-leaf-btn flex h-11 w-11 shrink-0 items-center justify-center border border-[#E2E7DC] bg-[#F8F9F4] text-[#4E615C] hover:border-[#0B3F3A] hover:text-[#0B3F3A] cursor-pointer"
                aria-label={t.shell.closeMenu}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="border-b border-[#E2E7DC] bg-[#F8F9F4] px-4 py-3 flex items-center gap-2">
              <select
                value={activeBranchId}
                onChange={(e) => setActiveBranchId(e.target.value)}
                aria-label={t.shell.selectBranch}
                className="rosa-leaf-btn min-h-[44px] flex-1 border border-[#DCE2D8] bg-white px-3 text-xs font-semibold text-[#0B3F3A]"
              >
                {accessibleBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <LanguageToggle compact />
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
              {groupedMobileMore.map((group) => (
                <div key={group.title}>
                  <div className="mb-1.5 px-3 text-[11px] font-medium text-[#6E7E79]">
                    {group.title}
                  </div>
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const active = isNavActive(item.key);
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => {
                            setView(item.key);
                            setMoreOpen(false);
                          }}
                          className={`rosa-leaf-btn flex min-h-[44px] w-full items-center px-4 text-sm transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#B8CD34] font-bold text-[#0B3F3A]'
                              : 'font-medium text-[#0B3F3A] hover:bg-white'
                          }`}
                        >
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-[#E2E7DC] bg-white p-4 pb-safe">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  void logout();
                }}
                className="rosa-leaf-btn flex min-h-[44px] w-full items-center justify-center gap-2 border border-[#E5C9C6] bg-[#FCF4F3] px-4 text-sm font-semibold text-[#7D221A] hover:bg-[#f7e7e5] cursor-pointer"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>{t.common.logout}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Idle Timeout Warning Modal */}
      {remainingSeconds !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4">
          <div className="rosa-leaf-card w-full max-w-sm border border-[#DCE2D8] bg-[#F8F9F4] p-6 text-center">
            <h2 className="text-base font-bold text-[#0B3F3A]">{t.shell.idleTitle}</h2>
            <p className="mt-2 text-sm text-[#4E615C] tabular-nums">
              {t.shell.idleMessage(remainingSeconds)}
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={logout}
                className="rosa-leaf-btn min-h-[44px] flex-1 border border-[#DCE2D8] bg-white text-xs font-semibold text-[#0B3F3A] cursor-pointer"
              >
                {t.common.logoutNow}
              </button>
              <button
                type="button"
                onClick={resetActivity}
                className="rosa-leaf-btn min-h-[44px] flex-1 bg-[#0B3F3A] text-xs font-semibold text-white cursor-pointer"
              >
                {t.common.continueWork}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline Banner */}
      {!isOnline && (
        <div
          data-lang={lang}
          className="rosa-leaf-btn fixed start-4 bottom-20 z-40 flex items-center gap-2 bg-[#0B3F3A] px-4 py-2.5 text-xs font-semibold text-white lg:bottom-4"
        >
          <WifiOff className="h-4 w-4 text-[#B8CD34]" aria-hidden="true" />
          <span>{t.shell.offlineBanner}</span>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`rosa-leaf-btn fixed end-4 bottom-20 z-50 flex max-w-sm items-center gap-3 border px-4 py-3 text-xs font-semibold lg:bottom-5 ${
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
            className="-m-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#0B3F3A]/70 hover:text-[#0B3F3A] cursor-pointer"
            aria-label={t.common.closeAlert}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {/* Global Tomorrow WhatsApp Reminders Modal */}
      {remindersModalOpen && (
        <TomorrowRemindersModal
          open={remindersModalOpen}
          onClose={() => setRemindersModalOpen(false)}
        />
      )}
    </div>
  );
}
