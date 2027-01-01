import { useMemo, useState } from 'react';
import { Edit3, Plus, Search, X } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { useItqan } from '../context/ItqanContext';
import { egpToPiasters, piastersToEgp } from '../lib/money';
import { serviceItemSchema } from '../lib/validation';
import type { ServiceCategory, ServiceItem } from '../types/domain';

export function ServicesView() {
  const { session, services, saveServiceItem } = useItqan();
  const { t, lang, formatCurrency } = useI18n();
  const isEn = lang === 'en';
  const canManage = session?.role === 'system_admin' || session?.role === 'branch_manager';

  const categoryLabel: Record<ServiceCategory, string> = {
    nutrition: t.services.catNutrition,
    devices: t.services.catDevices,
    physio: t.services.catPhysio,
  };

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
      setFormError(isEn ? 'Enter a valid price in EGP.' : 'أدخل سعراً صحيحاً بالجنيه المصري.');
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
      setFormError(parsed.error.issues[0]?.message || (isEn ? 'Review service details.' : 'راجع بيانات الخدمة.'));
      return;
    }
    setSaving(true);
    try {
      await saveServiceItem(parsed.data, editingId);
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : (isEn ? 'Could not save service.' : 'تعذر حفظ الخدمة.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0B3F3A] sm:text-3xl [text-wrap:balance]">
            {t.services.title}
          </h1>
          <p className="mt-2 text-sm text-[#4E615C] tabular-nums">
            {isEn
              ? `${services.length} services · ${activeCount} available${canManage ? ' · Add or update pricing anytime.' : ` · ${t.services.readOnlyHint}`}`
              : `${services.length} خدمة مسجلة · ${activeCount} متاحة للحجز${canManage ? ' · يمكنك إضافة أو تعديل الأسعار والمدد في أي وقت.' : ' · عرض قائمة الخدمات المعتمدة.'}`}
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rosa-leaf-btn bg-[#0B3F3A] px-5 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4 text-[#B8CD34]" aria-hidden="true" />
            <span>{t.services.addBtn}</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7E79]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder={isEn ? 'Search service name...' : 'بحث باسم الخدمة...'}
            className="min-h-[44px] w-full rosa-leaf-sm border border-[#E2E7DC] bg-white ps-10 pe-3 text-sm text-[#0B3F3A] placeholder:text-[#6E7E79] focus:border-[#0B3F3A] focus:outline-none"
          />
        </div>

        <div
          className="flex flex-wrap items-center gap-1 rosa-leaf-sm border border-[#E2E7DC] bg-white p-1"
          role="tablist"
          aria-label={t.common.category}
        >
          {(
            [
              { key: 'all', label: t.common.all },
              { key: 'nutrition', label: t.services.catNutrition },
              { key: 'devices', label: t.services.catDevices },
              { key: 'physio', label: t.services.catPhysio },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={catFilter === item.key}
              onClick={() => setCatFilter(item.key)}
              className={`min-h-[44px] rosa-leaf-sm px-3 text-xs font-bold whitespace-nowrap transition-colors duration-150 cursor-pointer ${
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

      {/* Services List */}
      <section className="overflow-hidden rosa-leaf-card border border-[#E2E7DC] bg-white">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-[#6E7E79]">
            {t.services.noResults}
          </div>
        ) : (
          <div className="divide-y divide-[#E2E7DC]">
            {filtered.map((svc) => (
              <div
                key={svc.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-[#0B3F3A]">{svc.name}</h2>
                    {!svc.isActive && (
                      <span className="text-xs font-bold text-[#7D221A]">{t.common.inactive}</span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4E615C] tabular-nums">
                    <span>{categoryLabel[svc.category]}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {svc.durationMin} {t.common.minutes}
                    </span>
                    {svc.description && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{svc.description}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <div className="text-base font-bold text-[#0B3F3A] tabular-nums whitespace-nowrap">
                    {formatCurrency(svc.pricePiasters)}
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openEdit(svc)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] px-4 text-xs font-bold text-[#0B3F3A] transition-colors duration-150 hover:border-[#0B3F3A] whitespace-nowrap cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t.common.edit}</span>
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
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-xl border border-[#E2E7DC] bg-white p-6 sm:rounded-xl">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3.5">
              <h2 id="service-modal-title" className="text-base font-bold text-[#0B3F3A]">
                {editingId ? t.services.editModalTitle : t.services.addModalTitle}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-11 w-11 items-center justify-center rosa-leaf-sm text-[#4E615C] hover:text-[#0B3F3A] cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#0B3F3A]">
                  {t.services.serviceName}
                </label>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={isEn ? 'e.g. Slimming Consult, Cryo, InBody' : 'مثال: كشف تخسيس، كرايو، حجامة'}
                  className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">
                    {t.common.category}
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as ServiceCategory })}
                    className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
                  >
                    <option value="nutrition">{t.services.catNutrition}</option>
                    <option value="devices">{t.services.catDevices}</option>
                    <option value="physio">{t.services.catPhysio}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">
                    {t.services.durationMin}
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={240}
                    value={form.durationMin}
                    onChange={(e) => setForm({ ...form, durationMin: e.target.value })}
                    className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] tabular-nums focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">
                    {t.services.priceEgp}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.priceEgp}
                    onChange={(e) => setForm({ ...form, priceEgp: e.target.value })}
                    className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] tabular-nums focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B3F3A]">
                  {isEn ? 'Short description (optional)' : 'وصف مختصر (اختياري)'}
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder={isEn ? 'Brief note visible during booking' : 'توضيح بسيط يظهر للفريق عند الحجز'}
                  className="mt-1.5 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 py-2.5 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
                />
              </div>

              <label className="flex min-h-[44px] items-center gap-2.5 rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] px-3.5 text-xs font-bold text-[#0B3F3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="h-4 w-4 accent-[#0B3F3A]"
                />
                <span>{t.services.activeLabel}</span>
              </label>

              {formError && <p className="text-xs font-bold text-[#7D221A]">{formError}</p>}

              <div className="flex justify-end gap-2.5 border-t border-[#E2E7DC] pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] bg-white px-5 text-xs font-bold text-[#0B3F3A] cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] rosa-leaf-btn bg-[#0B3F3A] px-6 text-xs font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? t.common.saving : t.services.saveService}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
