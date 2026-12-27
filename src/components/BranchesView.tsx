import { useState } from 'react';
import { Plus, X, MapPin, Phone, Clock, Building2 } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';
import { branchInputSchema } from '../lib/validation';
import type { Branch } from '../types/domain';

export function BranchesView() {
  const { session, branches, patients, staff, saveBranch } = useItqan();
  const canManage = session ? getRoleMeta(session.role).canManageBranches : false;

  const [editing, setEditing] = useState<Branch | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    code: '',
    city: 'القاهرة',
    address: '',
    phone: '',
    hours: '10:00 ص – 10:00 م',
    roomsCount: 4,
    isActive: true,
  });
  const [error, setError] = useState('');

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      code: '',
      city: 'القاهرة',
      address: '',
      phone: '',
      hours: '10:00 ص – 10:00 م',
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
      setError(parsed.error.issues[0]?.message || 'راجع بيانات الفرع.');
      return;
    }
    await saveBranch(parsed.data, editing?.id);
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#22304A]">الفروع</h1>
          <p className="mt-1 text-xs text-[#5C6B82]">
            {branches.length} فروع مسجلة · عزل البيانات مفعّل تلقائياً بين الفروع.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#1F7A70] px-4 py-2 text-xs font-medium text-white hover:bg-[#186259] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة فرع</span>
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
              className="flex flex-col justify-between rounded-xl border border-[#E5EAF0] bg-white p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-medium text-[#5C6B82] tabular-nums">
                      {branch.code} · {branch.city}
                    </p>
                    <h2 className="mt-1 text-base font-semibold text-[#22304A]">{branch.name}</h2>
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      branch.isActive ? 'text-[#1F7A70]' : 'text-[#8896AA]'
                    }`}
                  >
                    {branch.isActive ? 'نشط' : 'موقوف'}
                  </span>
                </div>

                <div className="mt-4 space-y-2 text-xs text-[#5C6B82]">
                  {branch.address && (
                    <div className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8896AA]" />
                      <span>{branch.address}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-[#8896AA]" />
                    <span className="tabular-nums" dir="ltr">
                      {branch.phone}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-[#8896AA]" />
                    <span>{branch.hours}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-[#8896AA]" />
                    <span className="tabular-nums">{branch.roomsCount} غرف علاجية</span>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[#EDF1F5] pt-3.5 text-xs">
                <span className="text-[#5C6B82] tabular-nums">
                  {branchPatients} مريض · {branchStaff} موظف
                </span>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => openEdit(branch)}
                    className="font-medium text-[#1F7A70] hover:underline cursor-pointer"
                  >
                    تعديل
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#22304A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rounded-xl border border-[#E5EAF0] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E5EAF0] pb-3.5">
              <h2 className="text-base font-semibold text-[#22304A]">
                {editing ? 'تعديل الفرع' : 'إضافة فرع جديد'}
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
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">اسم الفرع</label>
                  <input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="فرع مدينة نصر"
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">الكود</label>
                  <input
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                    placeholder="NSR-04"
                    dir="ltr"
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm tabular-nums focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">المدينة / المحافظة</label>
                  <input
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">رقم الهاتف</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="01022448804"
                    dir="ltr"
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm tabular-nums focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#22304A]">العنوان التفصيلي</label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">مواعيد العمل</label>
                  <input
                    value={form.hours}
                    onChange={(e) => setForm({ ...form, hours: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">عدد الغرف</label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={form.roomsCount}
                    onChange={(e) => setForm({ ...form, roomsCount: Number(e.target.value) })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm tabular-nums focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 pt-1 text-xs text-[#22304A]">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="h-4 w-4 accent-[#1F7A70]"
                />
                <span>الفرع نشط ومتاح للحجز (لا يتم حذف الفروع نهائياً)</span>
              </label>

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
                  حفظ الفرع
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
