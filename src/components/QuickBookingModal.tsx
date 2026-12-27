import { useMemo, useState } from 'react';
import { X, AlertTriangle, Plus } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { formatEgp } from '../lib/money';
import { CLINIC_DEVICES, CLINIC_ROOMS, findAppointmentConflicts } from '../lib/scheduling';
import type { ServiceCategory } from '../types/domain';

interface Props {
  date: string;
  startTime: string;
  roomName: string;
  initialPatientId?: string;
  initialServiceId?: string;
  initialStaffId?: string;
  waitlistId?: string;
  onClose: () => void;
  onOpenNewPatient?: () => void;
}

const CATEGORY_LABEL: Record<ServiceCategory, string> = {
  nutrition: 'تغذية وتخسيس',
  physio: 'علاج طبيعي',
  devices: 'أجهزة ونحت',
};

export function QuickBookingModal({
  date,
  startTime,
  roomName,
  initialPatientId,
  initialServiceId,
  initialStaffId,
  waitlistId,
  onClose,
}: Props) {
  const {
    activeBranchId,
    activePatients,
    appointments,
    services,
    staff,
    createAppointment,
    savePatient,
    showToast,
  } = useItqan();

  const branchPatients = activePatients.filter((p) => p.branchId === activeBranchId);
  const allSelectablePatients = branchPatients.length ? branchPatients : activePatients;
  const clinicalStaff = staff.filter((s) =>
    ['doctor', 'specialist', 'system_admin'].includes(s.role) && s.isActive
  );

  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [patientId, setPatientId] = useState<string>(initialPatientId || allSelectablePatients[0]?.id || '');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newGender, setNewGender] = useState<'female' | 'male'>('female');
  const [serviceId, setServiceId] = useState<string>(initialServiceId || services[0]?.id || '');
  const [staffId, setStaffId] = useState<string>(initialStaffId || clinicalStaff[0]?.id || '');
  const [selectedRoom, setSelectedRoom] = useState(roomName);
  const [deviceName, setDeviceName] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState(date);
  const [selectedTime, setSelectedTime] = useState(startTime);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const selectedService = services.find((s) => s.id === serviceId);
  const selectedPatient = activePatients.find((p) => p.id === patientId);

  const conflicts = useMemo(() => {
    if (!selectedService || !selectedDate || !selectedTime) return [];
    return findAppointmentConflicts(appointments, {
      branchId: activeBranchId,
      patientId: mode === 'existing' ? patientId : '',
      staffId,
      roomName: selectedRoom,
      deviceName: deviceName || undefined,
      date: selectedDate,
      startTime: selectedTime,
      durationMin: selectedService.durationMin,
    });
  }, [appointments, activeBranchId, mode, patientId, staffId, selectedRoom, deviceName, selectedDate, selectedTime, selectedService]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      let targetPatientId = patientId;
      if (mode === 'new') {
        if (newName.trim().length < 3) {
          setError('أدخل اسم المريض الكامل.');
          setSubmitting(false);
          return;
        }
        const created = await savePatient({
          branchId: activeBranchId,
          fullName: newName.trim(),
          phone: newPhone.trim(),
          secondaryPhone: '',
          nationalIdLast4: '',
          gender: newGender,
          birthDate: '',
          city: 'القاهرة',
          source: 'حجز سريع',
          emergencyName: '',
          emergencyPhone: '',
          notes: '',
        });
        targetPatientId = created.id;
      }

      if (!targetPatientId || !selectedService || !staffId) {
        setError('يرجى استكمال المريض والخدمة والطبيب.');
        setSubmitting(false);
        return;
      }

      if (conflicts.length > 0) {
        setError(conflicts[0].message);
        setSubmitting(false);
        return;
      }

      await createAppointment({
        branchId: activeBranchId,
        patientId: targetPatientId,
        serviceId: selectedService.id,
        staffId,
        roomName: selectedRoom,
        deviceName: deviceName || undefined,
        date: selectedDate,
        startTime: selectedTime,
        durationMin: selectedService.durationMin,
        pricePiasters: selectedService.pricePiasters,
        notes,
        waitlistId,
      });
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر حفظ الحجز';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#22304A]/40 p-0 sm:items-center sm:p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-t-2xl sm:rounded-xl border border-[#E5EAF0] bg-white p-6 shadow-xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 border-b border-[#E5EAF0] pb-4">
          <div>
            <h2 className="text-base font-semibold text-[#22304A]">حجز موعد سريع</h2>
            <p className="mt-0.5 text-xs text-[#5C6B82] tabular-nums">
              {selectedDate} · الساعة {selectedTime} · {selectedRoom}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5C6B82] hover:bg-[#F3F6F9] cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Patient mode switch */}
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[#22304A]">المريض</label>
              <button
                type="button"
                onClick={() => setMode(mode === 'existing' ? 'new' : 'existing')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1F7A70] hover:underline cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{mode === 'existing' ? 'مريض جديد' : 'اختيار مريض حالي'}</span>
              </button>
            </div>

            {mode === 'existing' ? (
              <select
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm text-[#22304A] focus:border-[#1F7A70] focus:outline-none"
              >
                {allSelectablePatients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} — {p.fileNo}
                  </option>
                ))}
              </select>
            ) : (
              <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="الاسم الكامل للمريض"
                  className="h-11 rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm sm:col-span-2 focus:border-[#1F7A70] focus:outline-none"
                />
                <input
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="01012345678"
                  dir="ltr"
                  className="h-11 rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm tabular-nums focus:border-[#1F7A70] focus:outline-none"
                />
                <select
                  value={newGender}
                  onChange={(e) => setNewGender(e.target.value as 'female' | 'male')}
                  className="h-11 rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
                >
                  <option value="female">أنثى</option>
                  <option value="male">ذكر</option>
                </select>
              </div>
            )}

            {mode === 'existing' && selectedPatient?.hasActiveContraindication && (
              <div className="mt-2 flex items-start gap-2 rounded-lg bg-[#FDF3F2] px-3 py-2 text-xs text-[#912018]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>تنبيه: يوجد مانع طبي نشط مسجل في ملف هذا المريض. يرجى مراجعة الطبيب قبل أجهزة النحت أو الحقن.</span>
              </div>
            )}
          </div>

          {/* Service */}
          <div>
            <label className="block text-xs font-medium text-[#22304A]">الخدمة</label>
            <select
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm text-[#22304A] focus:border-[#1F7A70] focus:outline-none"
            >
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({CATEGORY_LABEL[s.category]} · {s.durationMin} د · {formatEgp(s.pricePiasters)})
                </option>
              ))}
            </select>
          </div>

          {/* Staff & Room */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#22304A]">الطبيب / الأخصائي</label>
              <select
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
              >
                {clinicalStaff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#22304A]">الغرفة</label>
              <select
                value={selectedRoom}
                onChange={(e) => setSelectedRoom(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
              >
                {CLINIC_ROOMS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#22304A]">الجهاز (اختياري — لمنع التعارض)</label>
              <select
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
              >
                {CLINIC_DEVICES.map((d) => (
                  <option key={d || 'none'} value={d}>
                    {d || 'بدون جهاز محدد'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#22304A]">التاريخ</label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm tabular-nums focus:border-[#1F7A70] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#22304A]">الوقت</label>
              <input
                type="time"
                value={selectedTime}
                onChange={(e) => setSelectedTime(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm tabular-nums focus:border-[#1F7A70] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#22304A]">ملاحظات الاستقبال</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: تجهيز InBody أو توقيع إقرار قبل الجلسة"
              className="mt-1.5 h-11 w-full rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
            />
          </div>

          {conflicts.length > 0 && (
            <div className="rounded-lg border border-[#F2C9C5] bg-[#FDF3F2] px-3.5 py-2.5 text-xs text-[#912018] space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>تعذر الحجز لوجود تعارض في الموعد:</span>
              </div>
              {conflicts.map((c, idx) => (
                <p key={`${c.kind}-${c.conflicting.id}-${idx}`} className="pr-5">
                  • {c.message}
                </p>
              ))}
            </div>
          )}

          {error && conflicts.length === 0 && <p className="text-xs font-medium text-[#B42318]">{error}</p>}

          <div className="flex items-center justify-between gap-3 border-t border-[#E5EAF0] pt-4">
            <div className="text-xs text-[#5C6B82]">
              القيمة:{' '}
              <span className="font-semibold text-[#22304A] tabular-nums">
                {selectedService ? formatEgp(selectedService.pricePiasters) : '—'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] rounded-lg border border-[#E5EAF0] px-4 py-2 text-sm text-[#5C6B82] hover:bg-[#F3F6F9] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={submitting || conflicts.length > 0}
                className="min-h-[42px] rounded-lg bg-[#1F7A70] px-5 py-2 text-sm font-medium text-white hover:bg-[#186259] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'جاري الحجز...' : 'تأكيد الحجز'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
