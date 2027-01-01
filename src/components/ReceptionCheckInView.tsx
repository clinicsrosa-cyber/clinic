import { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  Ban,
  ScanLine,
  UserRound,
  QrCode,
  Star,
  X,
  Loader2,
  MessageCircle,
  UserPlus,
} from 'lucide-react';
import { useItqan, type QrLookupResult } from '../context/ItqanContext';
import { formatArabicDateTime } from '../lib/money';
import { todayYmd } from '../lib/seedData';
import type { Appointment, AppointmentStatus } from '../types/domain';
import { WhatsAppActionModal } from './WhatsAppActionModal';
import { RegisterPatientModal } from './RegisterPatientModal';

interface Props {
  onOpenPatient: (patientId: string) => void;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

const STATUS_LABEL: Record<AppointmentStatus, string> = {
  booked: 'محجوز',
  arrived: 'وصل',
  in_session: 'بالجلسة',
  completed: 'مكتمل',
  cancelled: 'ملغي',
  no_show: 'لم يحضر',
};

const SCORE_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'ضعيف',
  2: 'مقبول',
  3: 'جيد',
  4: 'جيد جداً',
  5: 'ممتاز',
};

export function ReceptionCheckInView({ onOpenPatient }: Props) {
  const {
    session,
    activeBranchId,
    accessibleBranches,
    patients,
    appointments,
    ratings,
    lookupCardByQrToken,
    checkInAppointment,
    updateAppointmentStatus,
    recordServiceRating,
    showToast,
  } = useItqan();

  const [manualToken, setManualToken] = useState('');
  const [autoCheckIn, setAutoCheckIn] = useState(false);
  const [result, setResult] = useState<QrLookupResult | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [checkingInId, setCheckingInId] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);

  // Service rating modal state (1 to 5 recorded by Reception after session)
  const [ratingTarget, setRatingTarget] = useState<Appointment | null>(null);
  const [ratingScore, setRatingScore] = useState<1 | 2 | 3 | 4 | 5 | null>(null);
  const [ratingNotes, setRatingNotes] = useState('');
  const [ratingError, setRatingError] = useState('');
  const [savingRating, setSavingRating] = useState(false);
  const [waApt, setWaApt] = useState<Appointment | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [registerCardToken, setRegisterCardToken] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameAtRef = useRef<number>(0);
  const lastScannedRef = useRef<{ token: string; at: number }>({ token: '', at: 0 });
  const inputRef = useRef<HTMLInputElement | null>(null);

  const activeBranch = accessibleBranches.find((b) => b.id === activeBranchId);
  const today = todayYmd();

  const todayQueue = useMemo(() => {
    return appointments
      .filter((a) => a.branchId === activeBranchId && a.date === today && a.status !== 'cancelled')
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [appointments, activeBranchId, today]);

  const ratingsByAptId = useMemo(() => {
    const map = new Map<string, { score: 1 | 2 | 3 | 4 | 5; notes: string }>();
    for (const r of ratings) {
      map.set(r.appointmentId, { score: r.score, notes: r.notes });
    }
    return map;
  }, [ratings]);

  const arrivedCount = todayQueue.filter((a) =>
    ['arrived', 'in_session', 'completed'].includes(a.status)
  ).length;
  const completedCount = todayQueue.filter((a) => a.status === 'completed').length;

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const openRatingModal = (apt: Appointment) => {
    const existing = ratingsByAptId.get(apt.id);
    setRatingTarget(apt);
    setRatingScore(existing?.score ?? null);
    setRatingNotes(existing?.notes ?? '');
    setRatingError('');
  };

  const closeRatingModal = () => {
    setRatingTarget(null);
    setRatingScore(null);
    setRatingNotes('');
    setRatingError('');
  };

  const handleSaveRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ratingTarget) return;
    if (!ratingScore) {
      setRatingError('اختر تقييماً من 1 إلى 5 أولاً.');
      return;
    }
    setRatingError('');
    setSavingRating(true);
    try {
      await recordServiceRating({
        appointmentId: ratingTarget.id,
        branchId: ratingTarget.branchId,
        patientId: ratingTarget.patientId,
        patientName: ratingTarget.patientName,
        serviceName: ratingTarget.serviceName,
        score: ratingScore,
        notes: ratingNotes,
        ratingDate: ratingTarget.date || today,
      });
      closeRatingModal();
    } catch (err) {
      setRatingError(err instanceof Error ? err.message : 'تعذر حفظ التقييم.');
    } finally {
      setSavingRating(false);
    }
  };

  const handleCompleteAndRate = async (apt: Appointment) => {
    setCompletingId(apt.id);
    try {
      await updateAppointmentStatus(apt.id, 'completed');
      openRatingModal({ ...apt, status: 'completed' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إنهاء الجلسة.', 'error');
    } finally {
      setCompletingId(null);
    }
  };

  const processToken = async (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned) return;
    const lookup = lookupCardByQrToken(cleaned);
    setResult(lookup);

    if (
      autoCheckIn &&
      lookup.status === 'ok' &&
      lookup.todayAppointments &&
      lookup.todayAppointments.length === 1 &&
      lookup.todayAppointments[0].status === 'booked'
    ) {
      const target = lookup.todayAppointments[0];
      try {
        await checkInAppointment(target.id, 'qr');
        setResult({
          ...lookup,
          todayAppointments: [
            {
              ...target,
              status: 'arrived',
              checkedInMethod: 'qr',
              checkedInAt: new Date().toISOString(),
            },
          ],
          message: `تم تسجيل حضور ${lookup.patient?.fullName || ''} تلقائياً.`,
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'تعذر تسجيل الحضور التلقائي.', 'error');
      }
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await processToken(manualToken);
  };

  const startCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('هذا المتصفح لا يدعم تشغيل الكاميرا. يمكنك استخدام قارئ الباركود أو الإدخال اليدوي.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      await new Promise((r) => window.setTimeout(r, 60));

      const video = videoRef.current;
      if (!video) {
        stopCamera();
        return;
      }
      video.srcObject = stream;
      video.setAttribute('playsinline', 'true');
      await video.play();

      let nativeDetector: BarcodeDetectorLike | null = null;
      if (typeof window.BarcodeDetector === 'function') {
        try {
          nativeDetector = new window.BarcodeDetector({ formats: ['qr_code'] });
        } catch {
          nativeDetector = null;
        }
      }

      const handleDecoded = (rawValue: string) => {
        const cleaned = rawValue.trim();
        if (!cleaned) return;
        const nowMs = Date.now();
        if (
          cleaned !== lastScannedRef.current.token ||
          nowMs - lastScannedRef.current.at > 3000
        ) {
          lastScannedRef.current = { token: cleaned, at: nowMs };
          setManualToken(cleaned);
          void processToken(cleaned);
        }
      };

      const scanFrame = async (ts: number) => {
        if (!streamRef.current || !videoRef.current) return;
        const v = videoRef.current;
        try {
          if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            if (nativeDetector) {
              const barcodes = await nativeDetector.detect(v);
              if (barcodes[0]?.rawValue) {
                handleDecoded(barcodes[0].rawValue);
              }
            } else if (ts - lastFrameAtRef.current >= 140) {
              lastFrameAtRef.current = ts;
              const canvas = canvasRef.current || document.createElement('canvas');
              canvasRef.current = canvas;
              const scale = Math.min(1, 640 / v.videoWidth);
              const w = Math.max(1, Math.floor(v.videoWidth * scale));
              const h = Math.max(1, Math.floor(v.videoHeight * scale));
              if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
              }
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, w, h);
                const imgData = ctx.getImageData(0, 0, w, h);
                const decoded = jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' });
                if (decoded?.data) {
                  handleDecoded(decoded.data);
                }
              }
            }
          }
        } catch {
          // Ignore transient frame decode failures
        }
        rafRef.current = requestAnimationFrame((nextTs) => {
          void scanFrame(nextTs);
        });
      };

      rafRef.current = requestAnimationFrame((nextTs) => {
        void scanFrame(nextTs);
      });
    } catch {
      stopCamera();
      setCameraError('تعذر فتح الكاميرا. تأكد من منح الإذن أو استخدم الإدخال اليدوي.');
    }
  };

  const handleConfirmCheckIn = async (aptId: string) => {
    setCheckingInId(aptId);
    try {
      await checkInAppointment(aptId, 'qr');
      setResult((prev) =>
        prev
          ? {
              ...prev,
              todayAppointments: prev.todayAppointments?.map((a) =>
                a.id === aptId
                  ? {
                      ...a,
                      status: 'arrived',
                      checkedInMethod: 'qr',
                      checkedInAt: new Date().toISOString(),
                    }
                  : a
              ),
            }
          : null
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تسجيل الحضور.', 'error');
    } finally {
      setCheckingInId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0B3F3A]">الاستقبال</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#4E615C] tabular-nums">
            <span>{activeBranch?.name || 'الفرع الحالي'}</span>
            <span aria-hidden="true">·</span>
            <span>{todayQueue.length} موعد اليوم</span>
            <span aria-hidden="true">·</span>
            <span>{arrivedCount} حضر</span>
            <span aria-hidden="true">·</span>
            <span>{completedCount} مكتمل</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setRegisterCardToken('');
              setRegisterOpen(true);
            }}
            className="inline-flex min-h-[44px] items-center gap-2 rosa-leaf-btn bg-[#0B3F3A] px-4 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="h-4 w-4 text-[#B8CD34]" aria-hidden="true" />
            <span>تسجيل مريض جديد</span>
          </button>

          <label className="inline-flex min-h-[44px] items-center gap-2.5 text-sm font-bold text-[#0B3F3A] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoCheckIn}
              onChange={(e) => setAutoCheckIn(e.target.checked)}
              className="h-4 w-4 rounded border-[#C3CCC0] accent-[#0B3F3A]"
            />
            <span>تسجيل حضور تلقائي عند المسح</span>
          </label>
        </div>
      </div>

      {/* Scanner & Lookup Result */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="space-y-5 rosa-leaf-card border border-[#E2E7DC] bg-white p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#0B3F3A]">مسح كارت المريض</h2>
            {!cameraActive ? (
              <button
                type="button"
                onClick={startCamera}
                className="inline-flex min-h-[44px] items-center gap-2 rosa-leaf-btn bg-[#0B3F3A] px-4 text-xs font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] whitespace-nowrap cursor-pointer"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>تشغيل الكاميرا</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex min-h-[44px] items-center gap-2 rosa-leaf-sm border border-[#E2E7DC] bg-white px-4 text-xs font-bold text-[#0B3F3A] transition-colors duration-150 hover:bg-[#F8F9F4] whitespace-nowrap cursor-pointer"
              >
                <CameraOff className="h-4 w-4" aria-hidden="true" />
                <span>إيقاف الكاميرا</span>
              </button>
            )}
          </div>

          {cameraActive && (
            <div className="relative overflow-hidden rounded-xl border border-[#E2E7DC] bg-[#0B3F3A] aspect-video">
              <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-40 w-40 rounded-xl border-2 border-[#B8CD34]" />
              </div>
            </div>
          )}

          {cameraError && (
            <div
              role="alert"
              className="rosa-leaf-sm border border-[#DFB8B4] bg-[#FCF4F3] px-4 py-3 text-xs leading-relaxed text-[#7D221A]"
            >
              {cameraError}
            </div>
          )}

          <form onSubmit={handleManualSubmit} className="space-y-2.5">
            <label htmlFor="rosa-qr-input" className="block text-xs font-bold text-[#0B3F3A]">
              إدخال رمز الكارت أو قارئ الباركود
            </label>
            <div className="flex gap-2">
              <input
                id="rosa-qr-input"
                ref={inputRef}
                dir="ltr"
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder="رمز الكارت"
                className="min-h-[48px] flex-1 rosa-leaf-sm border border-[#C3CCC0] bg-[#F8F9F4] px-3.5 text-sm text-[#0B3F3A] tabular-nums focus:border-[#0B3F3A] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex min-h-[48px] shrink-0 items-center gap-2 rosa-leaf-btn bg-[#0B3F3A] px-5 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] cursor-pointer"
              >
                <ScanLine className="h-4 w-4" aria-hidden="true" />
                <span>بحث</span>
              </button>
            </div>
          </form>

          {session?.environment === 'sandbox' && (
            <div className="flex flex-wrap items-center gap-2 border-t border-[#E2E7DC] pt-4 text-xs text-[#6E7E79]">
              <span>تجربة سريعة:</span>
              <button
                type="button"
                onClick={() => {
                  const t = 'itq_card_a1b2c3d4e5f60718293a4b5c';
                  setManualToken(t);
                  void processToken(t);
                }}
                className="min-h-[44px] rosa-leaf-sm bg-[#B8CD34] px-3.5 font-bold text-[#0B3F3A] transition-opacity duration-150 hover:opacity-90 cursor-pointer"
              >
                كارت نشط
              </button>
              <button
                type="button"
                onClick={() => {
                  const t = 'itq_card_000000000000deadbeef0001';
                  setManualToken(t);
                  void processToken(t);
                }}
                className="min-h-[44px] rosa-leaf-sm border border-[#DFB8B4] bg-[#FCF4F3] px-3.5 font-bold text-[#7D221A] cursor-pointer"
              >
                كارت ملغي
              </button>
            </div>
          )}
        </section>

        <section className="flex flex-col justify-center rosa-leaf-card border border-[#E2E7DC] bg-white p-6">
          {!result ? (
            <div className="py-10 text-center">
              <QrCode className="mx-auto h-9 w-9 text-[#C3CCC0]" aria-hidden="true" />
              <p className="mt-3 text-base font-bold text-[#0B3F3A]">بانتظار مسح الكارت</p>
              <p className="mt-1.5 text-sm text-[#4E615C]">
                ستظهر هنا حالة الكارت ومواعيد المريض اليوم.
              </p>
            </div>
          ) : result.status === 'ok' && result.patient ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0B3F3A]" aria-hidden="true" />
                  <div>
                    <div className="text-xs font-bold text-[#0B3F3A]">كارت نشط</div>
                    <h3 className="mt-0.5 text-lg font-bold text-[#0B3F3A]">
                      {result.patient.fullName}
                    </h3>
                    <div className="text-xs text-[#4E615C] tabular-nums">
                      رقم الملف: {result.patient.fileNo}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenPatient(result.patient!.id)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#E2E7DC] px-3.5 text-xs font-bold text-[#0B3F3A] hover:bg-[#F8F9F4] cursor-pointer"
                >
                  <UserRound className="h-4 w-4" aria-hidden="true" />
                  <span>الملف</span>
                </button>
              </div>

              {result.patient.hasActiveContraindication && (
                <div className="flex items-start gap-2.5 rosa-leaf-sm border border-[#DFB8B4] bg-[#FCF4F3] px-4 py-3 text-xs leading-relaxed text-[#7D221A]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>يوجد تنبيه طبي نشط في ملف المريض — يرجى مراجعة الطبيب قبل الجلسة.</span>
                </div>
              )}

              <div className="space-y-2.5 border-t border-[#E2E7DC] pt-4">
                <div className="text-xs font-bold text-[#0B3F3A]">مواعيد اليوم</div>
                {result.todayAppointments && result.todayAppointments.length > 0 ? (
                  result.todayAppointments.map((apt) => (
                    <div
                      key={apt.id}
                      className="flex flex-wrap items-center justify-between gap-3 rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] px-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-[#0B3F3A]">
                          {apt.serviceName}
                        </div>
                        <div className="mt-0.5 text-xs text-[#4E615C] tabular-nums">
                          {apt.startTime} · {apt.roomName} · {STATUS_LABEL[apt.status]}
                        </div>
                      </div>
                      {apt.status === 'booked' ? (
                        <button
                          type="button"
                          disabled={checkingInId === apt.id}
                          onClick={() => handleConfirmCheckIn(apt.id)}
                          className="min-h-[44px] shrink-0 rosa-leaf-btn bg-[#0B3F3A] px-4 text-xs font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] disabled:opacity-60 cursor-pointer"
                        >
                          {checkingInId === apt.id ? 'جاري التسجيل...' : 'تسجيل حضور'}
                        </button>
                      ) : (
                        <span className="shrink-0 text-xs font-bold text-[#0B3F3A]">
                          {STATUS_LABEL[apt.status]}
                        </span>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-[#6E7E79]">لا توجد مواعيد محجوزة اليوم.</p>
                )}
              </div>
            </div>
          ) : result.status === 'available' && result.card ? (
            <div className="space-y-4 rosa-leaf-sm border border-[#B8CD34] bg-[#F5F8E2] p-5 text-[#0B3F3A]">
              <div className="flex items-center gap-2 text-sm font-bold">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[#0B3F3A]" aria-hidden="true" />
                <span>كارت متاح وغير مربوط ({result.card.cardNumber || result.card.id})</span>
              </div>
              <p className="text-xs leading-relaxed text-[#4E615C]">{result.message}</p>
              <button
                type="button"
                onClick={() => {
                  setRegisterCardToken(result.card!.token);
                  setRegisterOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rosa-leaf-btn bg-[#0B3F3A] px-4 text-xs font-bold text-white hover:bg-[#082F2B] cursor-pointer"
              >
                <UserPlus className="h-4 w-4 text-[#B8CD34]" aria-hidden="true" />
                <span>تسجيل مريض جديد وربط هذا الكارت</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3 rosa-leaf-sm border border-[#DFB8B4] bg-[#FCF4F3] p-5 text-[#7D221A]">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Ban className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>
                  {result.status === 'revoked'
                    ? 'كارت ملغي'
                    : result.status === 'wrong_branch'
                      ? 'الكارت تابع لفرع آخر'
                      : 'رمز الكارت غير صالح'}
                </span>
              </div>
              <p className="text-xs leading-relaxed">{result.message}</p>
              {result.card?.revokedAt && (
                <p className="text-xs tabular-nums opacity-80">
                  تاريخ الإلغاء: {formatArabicDateTime(result.card.revokedAt)}
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Today's Queue with 1–5 Service Rating after Session */}
      <section className="overflow-hidden rosa-leaf-card border border-[#E2E7DC] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E7DC] bg-[#F8F9F4] px-6 py-4">
          <h2 className="text-sm font-bold text-[#0B3F3A]">
            قائمة حضور اليوم — {activeBranch?.name || 'الفرع الحالي'}
          </h2>
          <span className="text-xs font-bold text-[#4E615C] tabular-nums">
            {todayQueue.length} موعد
          </span>
        </div>

        {todayQueue.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-bold text-[#0B3F3A]">لا توجد مواعيد مجدولة اليوم</p>
            <p className="mt-1 text-xs text-[#6E7E79]">
              عند إضافة مواعيد اليوم ستظهر هنا لتسجيل الحضور وتقييم الخدمة.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E7DC]">
            {todayQueue.map((apt) => {
              const savedRating = ratingsByAptId.get(apt.id);
              return (
                <div
                  key={apt.id}
                  className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <span className="w-12 shrink-0 text-sm font-bold text-[#0B3F3A] tabular-nums">
                      {apt.startTime}
                    </span>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenPatient(apt.patientId)}
                        className="truncate text-sm font-bold text-[#0B3F3A] hover:underline cursor-pointer"
                      >
                        {apt.patientName}
                      </button>
                      <div className="mt-0.5 truncate text-xs text-[#4E615C]">
                        {apt.serviceName}
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        {apt.roomName}
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        {STATUS_LABEL[apt.status]}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {savedRating && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0B3F3A] tabular-nums">
                        <Star className="h-3.5 w-3.5 fill-[#B8CD34] text-[#0B3F3A]" aria-hidden="true" />
                        <span>{savedRating.score}/5</span>
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => setWaApt(apt)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#E2E7DC] bg-white px-3.5 text-xs font-bold text-[#0B3F3A] hover:border-[#0B3F3A] whitespace-nowrap cursor-pointer"
                      aria-label={`واتساب ${apt.patientName}`}
                    >
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>واتساب</span>
                    </button>

                    {apt.status === 'booked' && (
                      <button
                        type="button"
                        disabled={checkingInId === apt.id}
                        onClick={() => handleConfirmCheckIn(apt.id)}
                        className="min-h-[44px] rosa-leaf-btn bg-[#0B3F3A] px-4 text-xs font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                      >
                        تسجيل حضور
                      </button>
                    )}

                    {(apt.status === 'arrived' || apt.status === 'in_session') && (
                      <button
                        type="button"
                        disabled={completingId === apt.id}
                        onClick={() => void handleCompleteAndRate(apt)}
                        className="min-h-[44px] rosa-leaf-sm border border-[#0B3F3A] bg-white px-4 text-xs font-bold text-[#0B3F3A] transition-colors duration-150 hover:bg-[#0B3F3A]/5 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                      >
                        {completingId === apt.id ? 'جاري الإنهاء...' : 'إنهاء وتقييم'}
                      </button>
                    )}

                    {apt.status === 'completed' && (
                      <button
                        type="button"
                        onClick={() => openRatingModal(apt)}
                        className={`min-h-[44px] rosa-leaf-sm px-4 text-xs font-bold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                          savedRating
                            ? 'border border-[#E2E7DC] bg-[#F8F9F4] text-[#0B3F3A] hover:border-[#0B3F3A]'
                            : 'bg-[#B8CD34] text-[#0B3F3A] hover:opacity-90'
                        }`}
                      >
                        {savedRating ? 'تعديل التقييم' : 'تقييم الخدمة'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 1–5 Service Rating Modal */}
      {ratingTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/35 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rosa-rating-title"
          onClick={closeRatingModal}
        >
          <form
            onSubmit={handleSaveRating}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-5 rounded-xl border border-[#E2E7DC] bg-[#F8F9F4] p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="rosa-rating-title" className="text-lg font-bold text-[#0B3F3A]">
                  تقييم الخدمة
                </h3>
                <p className="mt-1 text-xs text-[#4E615C]">
                  {ratingTarget.patientName} · {ratingTarget.serviceName}
                </p>
              </div>
              <button
                type="button"
                onClick={closeRatingModal}
                className="flex h-11 w-11 shrink-0 items-center justify-center rosa-leaf-sm text-[#4E615C] hover:bg-[#0B3F3A]/5 hover:text-[#0B3F3A] cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div>
              <span className="block text-xs font-bold text-[#0B3F3A]">
                اختر تقييم المريض من 1 إلى 5
              </span>
              <div className="mt-3 grid grid-cols-5 gap-2" role="radiogroup" aria-label="درجة التقييم">
                {([1, 2, 3, 4, 5] as const).map((score) => {
                  const selected = ratingScore === score;
                  return (
                    <button
                      key={score}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        setRatingScore(score);
                        setRatingError('');
                      }}
                      className={`flex min-h-[56px] flex-col items-center justify-center gap-1 rosa-leaf-sm border text-sm font-bold tabular-nums transition-colors duration-150 cursor-pointer ${
                        selected
                          ? 'border-[#0B3F3A] bg-[#B8CD34] text-[#0B3F3A]'
                          : 'border-[#E2E7DC] bg-white text-[#0B3F3A] hover:border-[#0B3F3A]'
                      }`}
                    >
                      <Star
                        className={`h-4 w-4 ${selected ? 'fill-[#0B3F3A]' : ''}`}
                        aria-hidden="true"
                      />
                      <span>{score}</span>
                    </button>
                  );
                })}
              </div>
              {ratingScore && (
                <p className="mt-2 text-center text-xs font-bold text-[#0B3F3A]">
                  {SCORE_LABELS[ratingScore]} ({ratingScore} من 5)
                </p>
              )}
            </div>

            <div>
              <label htmlFor="rosa-rating-notes" className="block text-xs font-bold text-[#0B3F3A]">
                ملاحظة قصيرة (اختياري)
              </label>
              <textarea
                id="rosa-rating-notes"
                rows={3}
                maxLength={400}
                value={ratingNotes}
                onChange={(e) => setRatingNotes(e.target.value)}
                placeholder="رأي المريض أو أي ملاحظة لتحسين الخدمة"
                className="mt-1.5 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3.5 py-2.5 text-sm text-[#0B3F3A] placeholder:text-[#8A9793] focus:border-[#0B3F3A] focus:outline-none"
              />
            </div>

            {ratingError && (
              <p role="alert" className="text-xs font-bold text-[#7D221A]">
                {ratingError}
              </p>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={closeRatingModal}
                className="min-h-[48px] flex-1 rosa-leaf-sm border border-[#E2E7DC] bg-white px-4 text-sm font-bold text-[#0B3F3A] hover:bg-[#F8F9F4] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingRating}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rosa-leaf-btn bg-[#0B3F3A] px-4 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] disabled:opacity-65 cursor-pointer"
              >
                {savingRating && (
                  <Loader2 className="h-4 w-4 animate-spin text-[#B8CD34]" aria-hidden="true" />
                )}
                <span>{savingRating ? 'جاري الحفظ...' : 'حفظ التقييم'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {waApt && (() => {
        const patient = patients.find((p) => p.id === waApt.patientId);
        if (!patient) return null;
        return (
          <WhatsAppActionModal
            patient={patient}
            initialType="confirmation"
            branchName={activeBranch?.name}
            date={waApt.date}
            time={waApt.startTime}
            onClose={() => setWaApt(null)}
          />
        );
      })()}

      {registerOpen && (
        <RegisterPatientModal
          open={registerOpen}
          defaultBranchId={activeBranchId}
          initialCardToken={registerCardToken}
          onClose={() => {
            setRegisterOpen(false);
            setRegisterCardToken('');
          }}
          onCreated={(created) => {
            onOpenPatient(created.id);
          }}
        />
      )}
    </div>
  );
}
