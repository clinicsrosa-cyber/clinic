import { useMemo, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Loader2, Plus, X } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta, ROLE_LIST } from '../lib/rbac';
import { createStaffAccountSchema, staffInputSchema } from '../lib/validation';
import type { Role, StaffUser } from '../types/domain';

export function StaffView() {
  const {
    session,
    staff,
    branches,
    activeBranchId,
    saveStaff,
    createStaffAccount,
    toggleStaffActive,
  } = useItqan();
  const { t, roleLabel } = useI18n();
  const canManage = session ? getRoleMeta(session.role).canManageStaff : false;
  const isSysAdmin = session?.role === 'system_admin';
  const isBranchManager = session?.role === 'branch_manager';

  const [roleFilter, setRoleFilter] = useState<'all' | Role>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffUser | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [showTempPassword, setShowTempPassword] = useState(false);

  const allowedCreateRoles = useMemo(() => {
    // system_admin accounts require a verified real email/Google account.
    // branch_manager can only create staff roles inside their own branch (no system_admin or branch_manager).
    return ROLE_LIST.filter((r) => {
      if (r.key === 'system_admin') return false;
      if (isBranchManager && r.key === 'branch_manager') return false;
      return true;
    });
  }, [isBranchManager]);

  const availableBranches = useMemo(() => {
    if (isSysAdmin) return branches;
    return branches.filter(
      (b) => b.id === session?.branchId || session?.branchIds?.includes(b.id)
    );
  }, [branches, isSysAdmin, session?.branchId, session?.branchIds]);

  const defaultBranchId = availableBranches[0]?.id || activeBranchId;

  const [createForm, setCreateForm] = useState({
    fullName: '',
    username: '',
    tempPassword: '',
    phone: '',
    role: 'reception' as Role,
    branchId: defaultBranchId,
    specialty: '',
    licenseNo: '',
  });

  const [editForm, setEditForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    role: 'reception' as Role,
    branchId: defaultBranchId,
    specialty: '',
    licenseNo: '',
    twoFactorEnabled: false,
    isActive: true,
  });

  const filteredStaff = useMemo(() => {
    return staff.filter((member) => {
      if (
        !isSysAdmin &&
        member.branchId !== activeBranchId &&
        !member.branchIds.includes(activeBranchId)
      ) {
        return false;
      }
      if (roleFilter !== 'all' && member.role !== roleFilter) return false;
      return true;
    });
  }, [staff, isSysAdmin, activeBranchId, roleFilter]);

  const branchName = (id: string) => branches.find((b) => b.id === id)?.name || id;

  const canModifyMember = (member: StaffUser) => {
    if (!canManage || !session) return false;
    if (member.id === session.uid) return false;
    if (isSysAdmin) return true;
    if (isBranchManager) {
      if (member.role === 'system_admin' || member.role === 'branch_manager') return false;
      return member.branchId === session.branchId || session.branchIds.includes(member.branchId);
    }
    return false;
  };

  const openCreate = () => {
    setEditing(null);
    setCreateForm({
      fullName: '',
      username: '',
      tempPassword: '',
      phone: '',
      role: 'reception',
      branchId: defaultBranchId,
      specialty: '',
      licenseNo: '',
    });
    setShowTempPassword(false);
    setError('');
    setModalOpen(true);
  };

  const openEdit = (member: StaffUser) => {
    setEditing(member);
    setEditForm({
      fullName: member.fullName,
      email: member.email,
      phone: member.phone,
      role: member.role,
      branchId: member.branchId,
      specialty: member.specialty,
      licenseNo: member.licenseNo,
      twoFactorEnabled: member.twoFactorEnabled,
      isActive: member.isActive,
    });
    setError('');
    setModalOpen(true);
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = createStaffAccountSchema.safeParse(createForm);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || t.staff.errReview);
      return;
    }

    setSubmitting(true);
    try {
      const result = await createStaffAccount({
        fullName: parsed.data.fullName,
        username: parsed.data.username,
        tempPassword: parsed.data.tempPassword,
        role: parsed.data.role,
        branchId: parsed.data.branchId,
        phone: parsed.data.phone,
        specialty: parsed.data.specialty,
        licenseNo: parsed.data.licenseNo,
      });
      if (!result.ok) {
        setError(result.errorMessage || t.staff.errCreate);
        return;
      }
      setCreateForm((prev) => ({ ...prev, tempPassword: '' }));
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setError('');

    const parsed = staffInputSchema.safeParse({
      ...editForm,
      branchIds: [editForm.branchId],
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || t.staff.errReview);
      return;
    }

    setSubmitting(true);
    try {
      await saveStaff(
        {
          fullName: parsed.data.fullName,
          email: editing.username ? editing.email : parsed.data.email,
          ...(editing.username ? { username: editing.username } : {}),
          phone: parsed.data.phone,
          role: parsed.data.role,
          branchId: isBranchManager ? editing.branchId : parsed.data.branchId,
          branchIds: isBranchManager ? [editing.branchId] : [parsed.data.branchId],
          specialty: parsed.data.specialty,
          licenseNo: parsed.data.licenseNo,
          ...(editing.uid ? { uid: editing.uid } : {}),
          ...(typeof editing.mustChangePassword === 'boolean'
            ? { mustChangePassword: editing.mustChangePassword }
            : {}),
          ...(editing.passwordChangedAt ? { passwordChangedAt: editing.passwordChangedAt } : {}),
          twoFactorEnabled: editing.username ? false : parsed.data.twoFactorEnabled,
          isActive: parsed.data.isActive,
        },
        editing.id
      );
      setModalOpen(false);
    } catch {
      setError(t.staff.errEdit);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (member: StaffUser) => {
    setTogglingId(member.id);
    try {
      await toggleStaffActive(member.id, !member.isActive);
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0B3F3A]">{t.staff.title}</h1>
          <p className="mt-1 text-sm text-[#4E615C]">
            {t.staff.subtitle(filteredStaff.length, isBranchManager)}
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rosa-leaf-btn bg-[#0B3F3A] px-5 text-sm font-bold text-white transition-colors hover:bg-[#082F2B] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4 text-[#B8CD34]" aria-hidden="true" />
            <span>{t.staff.createBtn}</span>
          </button>
        )}
      </div>

      {/* Role Filter */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[#E2E7DC] pb-2">
        <button
          type="button"
          onClick={() => setRoleFilter('all')}
          className={`min-h-[44px] border-b-2 px-3.5 text-sm font-bold whitespace-nowrap transition-colors cursor-pointer ${
            roleFilter === 'all'
              ? 'border-[#B8CD34] text-[#0B3F3A]'
              : 'border-transparent text-[#6E7E79] hover:text-[#0B3F3A]'
          }`}
        >
          {t.common.all}
        </button>
        {ROLE_LIST.map((r) => (
          <button
            key={r.key}
            type="button"
            onClick={() => setRoleFilter(r.key)}
            className={`min-h-[44px] border-b-2 px-3.5 text-sm font-bold whitespace-nowrap transition-colors cursor-pointer ${
              roleFilter === r.key
                ? 'border-[#B8CD34] text-[#0B3F3A]'
                : 'border-transparent text-[#6E7E79] hover:text-[#0B3F3A]'
            }`}
          >
            {roleLabel(r.key)}
          </button>
        ))}
      </div>

      {/* Staff Table */}
      <div className="overflow-hidden rosa-leaf-card border border-[#E2E7DC] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E2E7DC] bg-[#F8F9F4] text-start text-xs font-bold text-[#4E615C]">
                <th className="px-4 py-3.5 text-start">{t.staff.colEmployee}</th>
                <th className="px-4 py-3.5 text-start">{t.staff.colUsername}</th>
                <th className="px-4 py-3.5 text-start">{t.staff.colRole}</th>
                <th className="px-4 py-3.5 text-start">{t.staff.colBranch}</th>
                <th className="px-4 py-3.5 text-start">{t.staff.colStatus}</th>
                {canManage && <th className="px-4 py-3.5 text-end">{t.staff.colActions}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E7DC]">
              {filteredStaff.map((member) => {
                const editable = canModifyMember(member);
                const isSelf = session?.uid === member.id;
                return (
                  <tr key={member.id} className="hover:bg-[#F8F9F4] transition-colors">
                    <td className="px-4 py-3.5">
                      <div className="font-bold text-[#0B3F3A]">
                        {member.fullName}
                        {isSelf && (
                          <span className="ms-2 text-xs font-normal text-[#4E615C]">({t.common.you})</span>
                        )}
                      </div>
                      {member.specialty && (
                        <div className="mt-0.5 text-xs text-[#4E615C]">{member.specialty}</div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#0B3F3A]" dir="ltr">
                      <div className="text-start font-mono">
                        {member.username ? member.username : member.email}
                      </div>
                      {member.mustChangePassword && member.isActive && (
                        <div className="mt-0.5 text-start font-sans text-[11px] font-bold text-[#6B5A00]">
                          {t.staff.pendingPasswordChange}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-bold text-[#0B3F3A] whitespace-nowrap">
                      {roleLabel(member.role)}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#4E615C]">
                      {branchName(member.branchId)}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-bold">
                      <span className={member.isActive ? 'text-[#0B3F3A]' : 'text-[#7D221A]'}>
                        {member.isActive ? t.common.active : t.common.inactive}
                      </span>
                    </td>
                    {canManage && (
                      <td className="px-4 py-3.5 text-end">
                        {editable ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEdit(member)}
                              className="min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-xs font-bold text-[#0B3F3A] hover:border-[#0B3F3A] cursor-pointer"
                            >
                              {t.common.edit}
                            </button>
                            <button
                              type="button"
                              disabled={togglingId === member.id}
                              onClick={() => void handleToggleActive(member)}
                              className={`min-h-[44px] rosa-leaf-sm border px-3 text-xs font-bold cursor-pointer disabled:opacity-60 ${
                                member.isActive
                                  ? 'border-[#DFB8B4] bg-[#FCF4F3] text-[#7D221A] hover:border-[#7D221A]'
                                  : 'border-[#B8CD34] bg-[#B8CD34] text-[#0B3F3A] hover:opacity-90'
                              }`}
                            >
                              {togglingId === member.id
                                ? '...'
                                : member.isActive
                                  ? t.staff.deactivate
                                  : t.staff.activate}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-[#6E7E79]">{t.common.protected}</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
              {filteredStaff.length === 0 && (
                <tr>
                  <td colSpan={canManage ? 6 : 5} className="px-4 py-10 text-center text-sm text-[#4E615C]">
                    {t.staff.empty}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Staff Account Modal */}
      {modalOpen && !editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4">
          <div className="w-full max-w-lg rosa-leaf-card border border-[#E2E7DC] bg-white p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3.5">
              <h2 className="text-lg font-bold text-[#0B3F3A]">{t.staff.createModalTitle}</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-11 w-11 items-center justify-center rosa-leaf-sm text-[#4E615C] hover:bg-[#F8F9F4] cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.staff.fullName}</label>
                  <input
                    required
                    value={createForm.fullName}
                    onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })}
                    placeholder={t.staff.fullNamePlaceholder}
                    className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-[#F8F9F4] px-3.5 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.staff.username}</label>
                  <input
                    required
                    dir="ltr"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={createForm.username}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        username: e.target.value.toLowerCase().replace(/\s+/g, ''),
                      })
                    }
                    placeholder="sara_agami"
                    className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-[#F8F9F4] px-3.5 text-start font-mono text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:bg-white focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-[#4E615C]">
                    {t.staff.usernameHint}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.staff.tempPassword}</label>
                  <div className="relative mt-1.5">
                    <input
                      required
                      type={showTempPassword ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="new-password"
                      value={createForm.tempPassword}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, tempPassword: e.target.value })
                      }
                      placeholder={t.staff.tempPasswordPlaceholder}
                      className="min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-[#F8F9F4] ps-3.5 pe-11 text-start text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTempPassword((p) => !p)}
                      className="absolute end-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rosa-leaf-sm text-[#4E615C] hover:text-[#0B3F3A] cursor-pointer"
                      aria-label={showTempPassword ? t.forcePassword.hidePassword : t.forcePassword.showPassword}
                    >
                      {showTempPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-[#4E615C]">
                    {t.staff.tempPasswordHint}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.staff.role}</label>
                  <select
                    value={createForm.role}
                    onChange={(e) => setCreateForm({ ...createForm, role: e.target.value as Role })}
                    className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-[#F8F9F4] px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:bg-white focus:outline-none"
                  >
                    {allowedCreateRoles.map((r) => (
                      <option key={r.key} value={r.key}>
                        {roleLabel(r.key)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.staff.branch}</label>
                  <select
                    value={createForm.branchId}
                    disabled={isBranchManager}
                    onChange={(e) => setCreateForm({ ...createForm, branchId: e.target.value })}
                    className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-[#F8F9F4] px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:bg-white focus:outline-none disabled:opacity-70"
                  >
                    {availableBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.staff.phoneOptional}</label>
                  <input
                    dir="ltr"
                    value={createForm.phone}
                    onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                    placeholder="01000000000"
                    className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-[#F8F9F4] px-3.5 text-start text-sm tabular-nums text-[#0B3F3A] focus:border-[#0B3F3A] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.staff.specialtyOptional}</label>
                  <input
                    value={createForm.specialty}
                    onChange={(e) => setCreateForm({ ...createForm, specialty: e.target.value })}
                    className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-[#F8F9F4] px-3.5 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {error && (
                <p role="alert" className="rosa-leaf-sm border border-[#DFB8B4] bg-[#FCF4F3] px-3.5 py-2.5 text-xs font-bold text-[#7D221A]">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 border-t border-[#E2E7DC] pt-4">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] bg-white px-4 text-sm font-bold text-[#4E615C] hover:border-[#0B3F3A] cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[44px] items-center gap-2 rosa-leaf-btn bg-[#0B3F3A] px-5 text-sm font-bold text-white hover:bg-[#082F2B] disabled:opacity-65 cursor-pointer"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin text-[#B8CD34]" aria-hidden="true" />}
                  <span>{submitting ? t.staff.creating : t.staff.createAccountSubmit}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Existing Staff Modal */}
      {modalOpen && editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4">
          <div className="w-full max-w-lg rosa-leaf-card border border-[#E2E7DC] bg-white p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3.5">
              <h2 className="text-lg font-bold text-[#0B3F3A]">{t.staff.editModalTitle}</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-11 w-11 items-center justify-center rosa-leaf-sm text-[#4E615C] hover:bg-[#F8F9F4] cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.staff.fullName}</label>
                  <input
                    value={editForm.fullName}
                    onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                    className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-[#F8F9F4] px-3.5 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">
                    {editing.username ? t.staff.username : t.common.email}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    disabled
                    value={editing.username ? editing.username : editForm.email}
                    className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] px-3.5 text-start font-mono text-sm text-[#4E615C] opacity-80"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.common.phone}</label>
                  <input
                    dir="ltr"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-[#F8F9F4] px-3.5 text-start text-sm tabular-nums text-[#0B3F3A] focus:border-[#0B3F3A] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.staff.role}</label>
                  <select
                    value={editForm.role}
                    onChange={(e) => setEditForm({ ...editForm, role: e.target.value as Role })}
                    className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-[#F8F9F4] px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:bg-white focus:outline-none"
                  >
                    {(isSysAdmin && !editing.username ? ROLE_LIST : allowedCreateRoles).map((r) => (
                      <option key={r.key} value={r.key}>
                        {roleLabel(r.key)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.staff.branch}</label>
                  <select
                    value={editForm.branchId}
                    disabled={isBranchManager}
                    onChange={(e) => setEditForm({ ...editForm, branchId: e.target.value })}
                    className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-[#F8F9F4] px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:bg-white focus:outline-none disabled:opacity-70"
                  >
                    {availableBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.staff.specialty}</label>
                  <input
                    value={editForm.specialty}
                    onChange={(e) => setEditForm({ ...editForm, specialty: e.target.value })}
                    className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-[#F8F9F4] px-3.5 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex min-h-[44px] items-center gap-2.5 text-sm font-bold text-[#0B3F3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editForm.isActive}
                  onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })}
                  className="h-4 w-4 accent-[#0B3F3A]"
                />
                <span>{t.staff.activeCheckbox}</span>
              </label>

              {error && (
                <p role="alert" className="rosa-leaf-sm border border-[#DFB8B4] bg-[#FCF4F3] px-3.5 py-2.5 text-xs font-bold text-[#7D221A]">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 border-t border-[#E2E7DC] pt-4">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] bg-white px-4 text-sm font-bold text-[#4E615C] hover:border-[#0B3F3A] cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[44px] items-center gap-2 rosa-leaf-btn bg-[#0B3F3A] px-5 text-sm font-bold text-white hover:bg-[#082F2B] disabled:opacity-65 cursor-pointer"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin text-[#B8CD34]" aria-hidden="true" />}
                  <span>{t.common.saveChanges}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
