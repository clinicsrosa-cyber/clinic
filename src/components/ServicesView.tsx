import { useMemo, useState } from 'react';
import { Edit3, Plus, Search, X } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { egpToPiasters, formatEgp, piastersToEgp } from '../lib/money';
import { serviceItemSchema } from '../lib/validation';
import type { ServiceCategory, ServiceItem } from '../types/domain';

const CATEGORY_LABEL: Record<ServiceCategory, string> = {
  nutrition: 'تغذية وتخسيس',
  devices: 'أجهزة ونحت قوام',
  physio: 'علاج طبيعي وحجامة',
};

export function ServicesView() {
  const { session, services, saveServiceItem } = useItqan();
  const canManage = session?.role === 'system_admin' || session?.role === 'branch_manager';

  const [queryText, setQueryText] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | ServiceCategory>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>();
  const [form, setForm] = useState({
    name: '',
    category: 'nutrition' as ServiceCategory,
    durationMin: '30',
    priceEgp: '350',
    description: '',
    isActive: true,
  });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return services.filter((s) => {
      if (catFilter !== 'all' && s.category !== catFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q)
      );
    });
  }, [services, queryText, catFilter]);

  const activeCount = useMemo(() => services.filter((s) => s.isActive).length, [services]);

  const openCreate = () => {
    setEditingId(undefined);
    setForm({
      name: '',
      category: 'nutrition',
      durationMin: '30',
      priceEgp: '',
      description: '',
      isActive: true,
    });
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (svc: ServiceItem) => {
    setEditingId(svc.id);
    setForm({
      name: svc.name,
      category: svc.category,
      durationMin: String(svc.durationMin),
      priceEgp: String(piastersToEgp(svc.pricePiasters)),
      description: svc.description || '',
      isActive: svc.isActive,
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const priceNum = Number(form.priceEgp);
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      setFormError('أدخل سعراً صحيحاً بالجنيه المصري.');
      return;
    }
    const parsed = serviceItemSchema.safeParse({
      name: form.name,
      category: form.category,
      durationMin: form.durationMin,
      pricePiasters: egpToPiasters(priceNum),
      description: form.description,
      isActive: form.isActive,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'راجع بيانات الخدمة.');
      return;
    }
    setSaving(true);
    try {
      await saveServiceItem(parsed.data, editingId);
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر حفظ الخدمة.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0B3F3A] sm:text-3xl [text-wrap:balance]">
            الخدمات والأسعار
          </h1>
          <p className="mt-2 text-sm text-[#4E615C] tabular-nums">
            {services.length} خدمة مسجلة · {activeCount} متاحة للحجز
            {canManage ? ' · يمكنك إضافة أو تعديل الأسعار والمدد في أي وقت.' : ' · عرض قائمة الخدمات المعتمدة.'}
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-[#0B3F3A] px-5 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>إضافة خدمة</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7E79]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="بحث باسم الخدمة..."
            className="min-h-[44px] w-full rounded-lg border border-[#DCE2D8] bg-white pr-10 pl-3 text-sm text-[#0B3F3A] placeholder:text-[#6E7E79] focus:border-[#0B3F3A] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#DCE2D8] bg-white p-1" role="tablist" aria-label="تصنيف الخدمات">
          {(
            [
              { key: 'all', label: 'الكل' },
              { key: 'nutrition', label: 'تغذية وتخسيس' },
              { key: 'devices', label: 'أجهزة ونحت' },
              { key: 'physio', label: 'علاج طبيعي وحجامة' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={catFilter === item.key}
              onClick={() => setCatFilter(item.key)}
              className={`min-h-[40px] rounded-md px-3 text-xs font-bold whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                catFilter === item.key
                  ? 'bg-[#B8CD34] text-[#0B3F3A]'
                  : 'text-[#4E615C] hover:text-[#0B3F3A]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Services Table / List */}
      <section className="overflow-hidden rounded-xl border border-[#DCE2D8] bg-white">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-[#6E7E79]">
            لا توجد خدمات مطابقة للبحث أو التصنيف المحدد.
          </div>
        ) : (
          <div className="divide-y divide-[#DCE2D8]">
            {filtered.map((svc) => (
              <div
                key={svc.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-extrabold text-[#0B3F3A]">{svc.name}</h2>
                    {!svc.isActive && (
                      <span className="text-xs font-bold text-[#7D221A]">متوقفة</span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4E615C] tabular-nums">
                    <span>{CATEGORY_LABEL[svc.category]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{svc.durationMin} دقيقة</span>
                    {svc.description && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{svc.description}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <div className="text-base font-extrabold text-[#0B3F3A] tabular-nums whitespace-nowrap">
                    {formatEgp(svc.pricePiasters)}
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openEdit(svc)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#DCE2D8] bg-[#FAFBF5] px-4 text-xs font-bold text-[#0B3F3A] transition-colors duration-150 hover:border-[#0B3F3A] whitespace-nowrap cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>تعديل</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal: Create / Edit Service */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B3F3A]/40 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="service-modal-title"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-xl border border-[#DCE2D8] bg-white p-6 sm:rounded-xl">
            <div className="flex items-center justify-between border-b border-[#DCE2D8] pb-3.5">
              <h2 id="service-modal-title" className="text-base font-extrabold text-[#0B3F3A]">
                {editingId ? 'تعديل الخدمة' : 'إضافة خدمة جديدة'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-[#4E615C] hover:text-[#0B3F3A] cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#0B3F3A]">اسم الخدمة</label>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="مثال: كشف تخسيس، كرايو، حجامة"
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">التصنيف</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as ServiceCategory })}
                    className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
                  >
                    <option value="nutrition">تغذية وتخسيس</option>
                    <option value="devices">أجهزة ونحت قوام</option>
                    <option value="physio">علاج طبيعي وحجامة</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">المدة (دقيقة)</label>
                  <input
                    type="number"
                    min={10}
                    max={240}
                    value={form.durationMin}
                    onChange={(e) => setForm({ ...form, durationMin: e.target.value })}
                    className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] tabular-nums focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">السعر (ج.م)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.priceEgp}
                    onChange={(e) => setForm({ ...form, priceEgp: e.target.value })}
                    className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] tabular-nums focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B3F3A]">وصف مختصر (اختياري)</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="توضيح بسيط يظهر للفريق عند الحجز"
                  className="mt-1.5 w-full rounded-lg border border-[#C3CCC0] bg-white px-3 py-2.5 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
                />
              </div>

              <label className="flex min-h-[44px] items-center gap-2.5 rounded-lg border border-[#DCE2D8] bg-[#FAFBF5] px-3.5 text-xs font-bold text-[#0B3F3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="h-4 w-4 accent-[#0B3F3A]"
                />
                <span>الخدمة متاحة للحجز وإصدار الفواتير</span>
              </label>

              {formError && <p className="text-xs font-bold text-[#7D221A]">{formError}</p>}

              <div className="flex justify-end gap-2.5 border-t border-[#DCE2D8] pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-lg border border-[#DCE2D8] bg-white px-5 text-xs font-bold text-[#0B3F3A] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] rounded-lg bg-[#0B3F3A] px-6 text-xs font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'جاري الحفظ...' : 'حفظ الخدمة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
