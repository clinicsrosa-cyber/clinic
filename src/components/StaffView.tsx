import { useMemo, useState } from 'react';
import { Plus, X, ShieldCheck } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta, ROLE_LIST } from '../lib/rbac';
import { staffInputSchema } from '../lib/validation';
import type { Role, StaffUser } from '../types/domain';

export function StaffView() {
  const { session, staff, branches, activeBranchId, saveStaff } = useItqan();
  const canManage = session ? getRoleMeta(session.role).canManageStaff : false;
  const isSysAdmin = session?.role === 'system_admin';

  const [roleFilter, setRoleFilter] = useState<'all' | Role>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffUser | null>(null);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    role: 'reception' as Role,
    branchId: activeBranchId,
    specialty: '',
    licenseNo: '',
    uid: '',
    twoFactorEnabled: false,
    isActive: true,
  });

  const filteredStaff = useMemo(() => {
    return staff.filter((member) => {
      if (!isSysAdmin && member.branchId !== activeBranchId && !member.branchIds.includes(activeBranchId)) {
        return false;
      }
      if (roleFilter !== 'all' && member.role !== roleFilter) return false;
      return true;
    });
  }, [staff, isSysAdmin, activeBranchId, roleFilter]);

  const branchName = (id: string) => branches.find((b) => b.id === id)?.name || id;

  const openCreate = () => {
    setEditing(null);
    setForm({
      fullName: '',
      email: '',
      phone: '',
      role: 'specialist',
      branchId: activeBranchId,
      specialty: '',
      licenseNo: '',
      uid: '',
      twoFactorEnabled: false,
      isActive: true,
    });
    setError('');
    setModalOpen(true);
  };

  const openEdit = (member: StaffUser) => {
    setEditing(member);
    setForm({
      fullName: member.fullName,
      email: member.email,
      phone: member.phone,
      role: member.role,
      branchId: member.branchId,
      specialty: member.specialty,
      licenseNo: member.licenseNo,
      uid: member.uid || '',
      twoFactorEnabled: member.twoFactorEnabled,
      isActive: member.isActive,
    });
    setError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = staffInputSchema.safeParse({
      ...form,
      branchIds: [form.branchId],
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'راجع بيانات الموظف.');
      return;
    }
    const mustHave2FA = parsed.data.role === 'system_admin' || parsed.data.role === 'branch_manager';
    await saveStaff(
      {
        fullName: parsed.data.fullName,
        email: parsed.data.email,
        phone: parsed.data.phone,
        role: parsed.data.role,
        branchId: parsed.data.branchId,
        branchIds: editing?.branchIds?.length ? editing.branchIds : [parsed.data.branchId],
        specialty: parsed.data.specialty,
        licenseNo: parsed.data.licenseNo,
        ...(parsed.data.uid ? { uid: parsed.data.uid } : {}),
        twoFactorEnabled: mustHave2FA ? true : parsed.data.twoFactorEnabled,
        isActive: parsed.data.isActive,
      },
      editing?.id
    );
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#22304A]">الموظفون والصلاحيات</h1>
          <p className="mt-1 text-xs text-[#5C6B82]">
            {filteredStaff.length} موظف · الأدوار تُتحقق من الخادم ولا يمكن تعديلها من واجهة الموظف.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#1F7A70] px-4 py-2 text-xs font-medium text-white hover:bg-[#186259] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة موظف</span>
          </button>
        )}
      </div>

      {/* Role Filter */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F1F4F8] p-1 w-fit max-w-full overflow-x-auto">
        <button
          type="button"
          onClick={() => setRoleFilter('all')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
            roleFilter === 'all' ? 'bg-white text-[#22304A] shadow-xs' : 'text-[#5C6B82]'
          }`}
        >
          الكل
        </button>
        {ROLE_LIST.map((r) => (
          <button
            key={r.key}
            type="button"
            onClick={() => setRoleFilter(r.key)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
              roleFilter === r.key ? 'bg-white text-[#22304A] shadow-xs' : 'text-[#5C6B82]'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-[#E5EAF0] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E5EAF0] bg-[#FAFBFC] text-right text-xs font-medium text-[#5C6B82]">
                <th className="px-4 py-3">الموظف</th>
                <th className="px-4 py-3">الدور</th>
                <th className="px-4 py-3">الفرع الأساسي</th>
                <th className="px-4 py-3">الهاتف</th>
                <th className="px-4 py-3">الأمان</th>
                <th className="px-4 py-3">الحالة</th>
                {canManage && <th className="px-4 py-3" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1F5]">
              {filteredStaff.map((member) => {
                const roleMeta = getRoleMeta(member.role);
                return (
                  <tr key={member.id} className="hover:bg-[#FAFBFC]/80 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#22304A]">{member.fullName}</div>
                      <div className="text-xs text-[#5C6B82]">
                        {member.specialty || member.email}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[#22304A] whitespace-nowrap">
                      {roleMeta.label}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5C6B82]">
                      {branchName(member.branchId)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5C6B82] tabular-nums" dir="ltr">
                      {member.phone || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5C6B82]">
                      {member.twoFactorEnabled ? (
                        <span className="inline-flex items-center gap-1 text-[#1F7A70] font-medium">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>2FA مفعّل</span>
                        </span>
                      ) : (
                        <span>دخول موحد</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className={member.isActive ? 'text-[#1F7A70]' : 'text-[#8896AA]'}>
                        {member.isActive ? 'نشط' : 'موقوف'}
                      </span>
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-left">
                        <button
                          type="button"
                          onClick={() => openEdit(member)}
                          className="text-xs font-medium text-[#1F7A70] hover:underline cursor-pointer"
                        >
                          تعديل
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {filteredStaff.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-[#8896AA]">
                    لا يوجد موظفون مطابقون لهذا التصفية.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#22304A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rounded-xl border border-[#E5EAF0] bg-white p-6 shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E5EAF0] pb-3.5">
              <h2 className="text-base font-semibold text-[#22304A]">
                {editing ? 'تعديل حساب موظف' : 'إضافة موظف جديد'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5C6B82] hover:bg-[#F3F6F9] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#22304A]">الاسم الكامل</label>
                  <input
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">البريد الإلكتروني</label>
                  <input
                    type="email"
                    dir="ltr"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">الهاتف</label>
                  <input
                    dir="ltr"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="010..."
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm tabular-nums focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">الدور الوظيفي</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
                  >
                    {ROLE_LIST.map((r) => (
                      <option key={r.key} value={r.key}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">الفرع</label>
                  <select
                    value={form.branchId}
                    onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">التخصص</label>
                  <input
                    value={form.specialty}
                    onChange={(e) => setForm({ ...form, specialty: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">رقم الترخيص الطبي (إن وجد)</label>
                  <input
                    dir="ltr"
                    value={form.licenseNo}
                    onChange={(e) => setForm({ ...form, licenseNo: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm tabular-nums focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
                {!editing && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#22304A]">
                      معرف حساب Firebase UID (اختياري — لربط حساب Google الفعلي)
                    </label>
                    <input
                      dir="ltr"
                      value={form.uid}
                      onChange={(e) => setForm({ ...form, uid: e.target.value })}
                      placeholder="اتركه فارغاً للتوليد التلقائي"
                      className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm font-mono focus:border-[#1F7A70] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-1 text-xs text-[#22304A]">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.twoFactorEnabled || form.role === 'system_admin' || form.role === 'branch_manager'}
                    disabled={form.role === 'system_admin' || form.role === 'branch_manager'}
                    onChange={(e) => setForm({ ...form, twoFactorEnabled: e.target.checked })}
                    className="h-4 w-4 accent-[#1F7A70]"
                  />
                  <span>تفعيل التحقق بخطوتين (إلزامي لمدير النظام ومدير الفرع)</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                    className="h-4 w-4 accent-[#1F7A70]"
                  />
                  <span>الحساب نشط</span>
                </label>
              </div>

              {error && <p className="text-xs font-medium text-[#B42318]">{error}</p>}

              <div className="flex justify-end gap-2 border-t border-[#E5EAF0] pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-[#E5EAF0] px-4 py-2 text-sm text-[#5C6B82] hover:bg-[#F3F6F9] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#1F7A70] px-5 py-2 text-sm font-medium text-white hover:bg-[#186259] cursor-pointer"
                >
                  حفظ البيانات
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
