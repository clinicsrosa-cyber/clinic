import { useState } from 'react';
import { Plus, X, MapPin, Phone, Clock, Building2 } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';
import { branchInputSchema } from '../lib/validation';
import type { Branch } from '../types/domain';

export function BranchesView() {
  const { session, branches, patients, staff, saveBranch } = useItqan();
  const { t, lang } = useI18n();
  const isEn = lang === 'en';
  const canManage = session ? getRoleMeta(session.role).canManageBranches : false;

  const [editing, setEditing] = useState<Branch | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    code: '',
    city: isEn ? 'Alexandria' : 'القاهرة',
    address: '',
    phone: '',
    whatsappPhones: '',
    hours: isEn ? '10:00 AM – 10:00 PM' : '10:00 ص – 10:00 م',
    roomsCount: 4,
    isActive: true,
  });
  const [error, setError] = useState('');

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      code: '',
      city: isEn ? 'Alexandria' : 'القاهرة',
      address: '',
      phone: '',
      whatsappPhones: '',
      hours: isEn ? '10:00 AM – 10:00 PM' : '10:00 ص – 10:00 م',
      roomsCount: 4,
      isActive: true,
    });
    setError('');
    setModalOpen(true);
  };

  const openEdit = (branch: Branch) => {
    setEditing(branch);
    setForm({
      name: branch.name,
      code: branch.code,
      city: branch.city,
      address: branch.address,
      phone: branch.phone,
      whatsappPhones: branch.whatsappPhones || '',
      hours: branch.hours,
      roomsCount: branch.roomsCount,
      isActive: branch.isActive,
    });
    setError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = branchInputSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || (isEn ? 'Please review branch details.' : 'راجع بيانات الفرع.'));
      return;
    }
    await saveBranch(parsed.data, editing?.id);
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0B3F3A]">{t.branches.title}</h1>
          <p className="mt-1 text-xs text-[#4E615C]">
            {t.branches.subtitle(branches.length)}
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#082F2B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4 text-[#B8CD34]" aria-hidden="true" />
            <span>{t.branches.addBtn}</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {branches.map((branch) => {
          const branchPatients = patients.filter(
            (p) => p.branchId === branch.id && p.status === 'active'
          ).length;
          const branchStaff = staff.filter(
            (s) => s.branchId === branch.id || s.branchIds.includes(branch.id)
          ).length;

          return (
            <article
              key={branch.id}
              className="flex flex-col justify-between rosa-leaf-card border border-[#E2E7DC] bg-white p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold text-[#4E615C] tabular-nums">
                      {branch.code} · {branch.city}
                    </p>
                    <h2 className="mt-1 text-base font-bold text-[#0B3F3A]">{branch.name}</h2>
                  </div>
                  <span
                    className={`text-xs font-bold ${
                      branch.isActive ? 'text-[#0B3F3A]' : 'text-[#7D221A]'
                    }`}
                  >
                    {branch.isActive ? t.common.active : t.common.inactive}
                  </span>
                </div>

                <div className="mt-4 space-y-2 text-xs text-[#4E615C]">
                  {branch.address && (
                    <div className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6E7E79]" aria-hidden="true" />
                      <span>{branch.address}</span>
                    </div>
                  )}
                  <div className="flex items-start gap-2">
                    <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6E7E79]" aria-hidden="true" />
                    <div className="flex flex-col gap-0.5 tabular-nums" dir="ltr">
                      <span>{branch.phone}</span>
                      {(branch.whatsappPhones || '')
                        .split(/[\n,،]+/)
                        .map((s) => s.trim())
                        .filter((s) => s && s !== branch.phone.trim())
                        .map((num, idx) => (
                          <span key={idx} className="text-[#4E615C]">
                            {num}
                          </span>
                        ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-[#6E7E79]" aria-hidden="true" />
                    <span>{branch.hours}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-[#6E7E79]" aria-hidden="true" />
                    <span className="tabular-nums">
                      {isEn ? `${branch.roomsCount} treatment rooms` : `${branch.roomsCount} غرف علاجية`}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[#E2E7DC] pt-3.5 text-xs">
                <span className="text-[#4E615C] tabular-nums">
                  {isEn
                    ? `${branchPatients} patients · ${branchStaff} staff`
                    : `${branchPatients} مريض · ${branchStaff} موظف`}
                </span>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => openEdit(branch)}
                    className="min-h-[36px] px-2 font-bold text-[#0B3F3A] hover:underline cursor-pointer"
                  >
                    {t.common.edit}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4">
          <div className="w-full max-w-lg rosa-leaf-card border border-[#E2E7DC] bg-white p-6">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3.5">
              <h2 className="text-base font-bold text-[#0B3F3A]">
                {editing ? t.branches.editModalTitle : t.branches.addModalTitle}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label={t.common.close}
                className="flex h-11 w-11 items-center justify-center rosa-leaf-sm text-[#4E615C] hover:bg-[#F8F9F4] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.branches.branchName}</label>
                  <input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={isEn ? 'Smouha Branch' : 'فرع مدينة نصر'}
                    className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.common.code}</label>
                  <input
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                    placeholder="NSR-04"
                    dir="ltr"
                    className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.common.city}</label>
                  <input
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.common.phone}</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="01022448804"
                    dir="ltr"
                    className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0B3F3A]">{t.common.address}</label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0B3F3A]">
                  {isEn
                    ? 'Additional Booking & WhatsApp Numbers (one per line)'
                    : 'أرقام الحجز وواتساب إضافية (كل رقم في سطر — تظهر في الكارت)'}
                </label>
                <textarea
                  rows={2}
                  dir="ltr"
                  value={form.whatsappPhones}
                  onChange={(e) => setForm({ ...form, whatsappPhones: e.target.value })}
                  placeholder={'01000000012\n01200000034'}
                  className="mt-1 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-sm tabular-nums focus:border-[#0B3F3A] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.branches.hoursLabel}</label>
                  <input
                    value={form.hours}
                    onChange={(e) => setForm({ ...form, hours: e.target.value })}
                    className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">{t.branches.roomsLabel}</label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={form.roomsCount}
                    onChange={(e) => setForm({ ...form, roomsCount: Number(e.target.value) })}
                    className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>
              </div>
              <label className="flex min-h-[44px] items-center gap-2 pt-1 text-xs font-bold text-[#0B3F3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="h-4 w-4 accent-[#0B3F3A]"
                />
                <span>
                  {isEn
                    ? 'Branch is active and open for bookings'
                    : 'الفرع نشط ومتاح للحجز (لا يتم حذف الفروع نهائياً)'}
                </span>
              </label>

              {error && <p className="text-xs font-bold text-[#7D221A]">{error}</p>}

              <div className="flex justify-end gap-2 border-t border-[#E2E7DC] pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] px-4 text-sm font-bold text-[#4E615C] hover:bg-[#F8F9F4] cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rosa-leaf-btn bg-[#0B3F3A] px-5 text-sm font-bold text-white hover:bg-[#082F2B] cursor-pointer"
                >
                  {t.branches.saveBranch}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
