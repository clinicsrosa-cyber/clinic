import type { Role } from '../types/domain';
import { getCurrentLanguage, TRANSLATIONS } from './i18n';

export interface RoleMeta {
  key: Role;
  label: string;
  description: string;
  requires2FA: boolean;
  canViewMedical: boolean;
  canEditMedical: boolean;
  canViewProfits: boolean;
  canManageBranches: boolean;
  canManageStaff: boolean;
  canManageSettings: boolean;
  canMergePatients: boolean;
  canAccessPatients: boolean;
  canBookAppointments: boolean;
  canSignConsents: boolean;
  canViewAuditLog: boolean;
  canAccessInventory: boolean;
  canPrescribeInjections: boolean;
  canManagePackageTemplates: boolean;
  canAccessFinance: boolean;
  canApproveFinance: boolean;
}

export const ROLES: Record<Role, RoleMeta> = {
  system_admin: {
    key: 'system_admin',
    label: 'مدير نظام',
    description: 'صلاحيات كاملة على الفروع والموظفين والإعدادات والملفات الطبية والأرباح وسجل العمليات.',
    requires2FA: true,
    canViewMedical: true,
    canEditMedical: true,
    canViewProfits: true,
    canManageBranches: true,
    canManageStaff: true,
    canManageSettings: true,
    canMergePatients: true,
    canAccessPatients: true,
    canBookAppointments: true,
    canSignConsents: true,
    canViewAuditLog: true,
    canAccessInventory: true,
    canPrescribeInjections: true,
    canManagePackageTemplates: true,
    canAccessFinance: true,
    canApproveFinance: true,
  },
  branch_manager: {
    key: 'branch_manager',
    label: 'مدير فرع',
    description: 'إدارة فرعه فقط، الاطلاع على موظفي الفرع، الأرباح والعمولات الخاصة بالفرع، وسجل العمليات.',
    requires2FA: true,
    canViewMedical: false,
    canEditMedical: false,
    canViewProfits: true,
    canManageBranches: false,
    canManageStaff: true,
    canManageSettings: false,
    canMergePatients: true,
    canAccessPatients: true,
    canBookAppointments: true,
    canSignConsents: true,
    canViewAuditLog: true,
    canAccessInventory: true,
    canPrescribeInjections: false,
    canManagePackageTemplates: true,
    canAccessFinance: true,
    canApproveFinance: true,
  },
  reception: {
    key: 'reception',
    label: 'استقبال',
    description: 'التقويم والحجز السريع، تسجيل المرضى ودمج المكرر وتوقيع الإقرارات دون التاريخ الطبي الحساس.',
    requires2FA: false,
    canViewMedical: false,
    canEditMedical: false,
    canViewProfits: false,
    canManageBranches: false,
    canManageStaff: false,
    canManageSettings: false,
    canMergePatients: true,
    canAccessPatients: true,
    canBookAppointments: true,
    canSignConsents: true,
    canViewAuditLog: false,
    canAccessInventory: false,
    canPrescribeInjections: false,
    canManagePackageTemplates: false,
    canAccessFinance: true,
    canApproveFinance: false,
  },
  doctor: {
    key: 'doctor',
    label: 'طبيب',
    description: 'الوصول الكامل للتاريخ الطبي، الأدوية الحالية، الموانع الطبية، الإقرارات وجدول المواعيد.',
    requires2FA: false,
    canViewMedical: true,
    canEditMedical: true,
    canViewProfits: false,
    canManageBranches: false,
    canManageStaff: false,
    canManageSettings: false,
    canMergePatients: false,
    canAccessPatients: true,
    canBookAppointments: true,
    canSignConsents: true,
    canViewAuditLog: false,
    canAccessInventory: false,
    canPrescribeInjections: true,
    canManagePackageTemplates: false,
    canAccessFinance: false,
    canApproveFinance: false,
  },
  specialist: {
    key: 'specialist',
    label: 'أخصائي',
    description: 'متابعة الجلسات، قراءة وتحديث الملف الطبي والموانع وتوقيع الإقرارات الخاصة بالخدمة.',
    requires2FA: false,
    canViewMedical: true,
    canEditMedical: true,
    canViewProfits: false,
    canManageBranches: false,
    canManageStaff: false,
    canManageSettings: false,
    canMergePatients: false,
    canAccessPatients: true,
    canBookAppointments: false,
    canSignConsents: true,
    canViewAuditLog: false,
    canAccessInventory: false,
    canPrescribeInjections: false,
    canManagePackageTemplates: false,
    canAccessFinance: false,
    canApproveFinance: false,
  },
  inventory: {
    key: 'inventory',
    label: 'مخزن',
    description: 'إدارة الأصناف والتشغيلات والموردين دون صلاحية الاطلاع على الملفات الطبية أو الأرباح.',
    requires2FA: false,
    canViewMedical: false,
    canEditMedical: false,
    canViewProfits: false,
    canManageBranches: false,
    canManageStaff: false,
    canManageSettings: false,
    canMergePatients: false,
    canAccessPatients: false,
    canBookAppointments: false,
    canSignConsents: false,
    canViewAuditLog: false,
    canAccessInventory: true,
    canPrescribeInjections: false,
    canManagePackageTemplates: false,
    canAccessFinance: false,
    canApproveFinance: false,
  },
};

export const ROLE_LIST: RoleMeta[] = Object.values(ROLES);

export function getRoleMeta(role: Role): RoleMeta {
  const base = ROLES[role] || ROLES.reception;
  const localized = TRANSLATIONS[getCurrentLanguage()].roles[base.key];
  return {
    ...base,
    label: localized.label,
    description: localized.description,
  };
}
