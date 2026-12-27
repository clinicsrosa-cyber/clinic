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
} from 'lucide-react';
import { useItqan, type QrLookupResult } from '../context/ItqanContext';
import { formatArabicDateTime } from '../lib/money';
import { todayYmd } from '../lib/seedData';
import type { AppointmentStatus } from '../types/domain';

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

export function ReceptionCheckInView({ onOpenPatient }: Props) {
  const {
    session,
    activeBranchId,
    accessibleBranches,
    appointments,
    lookupCardByQrToken,
    checkInAppointment,
    showToast,
  } = useItqan();

  const [manualToken, setManualToken] = useState('');
  const [autoCheckIn, setAutoCheckIn] = useState(false);
  const [result, setResult] = useState<QrLookupResult | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [scannerEngine, setScannerEngine] = useState<'native' | 'jsqr' | null>(null);
  const [checkingInId, setCheckingInId] = useState<string | null>(null);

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

  const arrivedCount = todayQueue.filter((a) =>
    ['arrived', 'in_session', 'completed'].includes(a.status)
  ).length;
  const qrCheckedCount = todayQueue.filter((a) => a.checkedInMethod === 'qr').length;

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
    setScannerEngine(null);
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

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
          todayAppointments: [{ ...target, status: 'arrived', checkedInMethod: 'qr', checkedInAt: new Date().toISOString() }],
          message: `تم تسجيل حضور ${lookup.patient?.fullName || ''} تلقائياً عبر QR.`,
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
      setCameraError('هذا المتصفح لا يدعم تشغيل الكاميرا. استخدم قارئ USB أو الإدخال اليدوي.');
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
      setScannerEngine(nativeDetector ? 'native' : 'jsqr');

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
      setCameraError('تعذر فتح الكاميرا — تأكد من منح الإذن أو استخدم قارئ USB / الإدخال اليدوي.');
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
                  ? { ...a, status: 'arrived', checkedInMethod: 'qr', checkedInAt: new Date().toISOString() }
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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#22304A]">استقبال QR وتسجيل الحضور</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#5C6B82] tabular-nums">
            <span>{activeBranch?.name || 'الفرع الحالي'}</span>
            <span aria-hidden="true">·</span>
            <span>{todayQueue.length} موعد اليوم</span>
            <span aria-hidden="true">·</span>
            <span>{arrivedCount} حضر</span>
            <span aria-hidden="true">·</span>
            <span>{qrCheckedCount} عبر QR</span>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-[#22304A] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={autoCheckIn}
            onChange={(e) => setAutoCheckIn(e.target.checked)}
            className="h-4 w-4 rounded border-[#CFD8E3] accent-[#1F7A70]"
          />
          <span>تسجيل حضور تلقائي عند المسح</span>
        </label>
      </div>

      {/* Scanner & Result Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Scanner Card */}
        <section className="rounded-xl border border-[#E5EAF0] bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#22304A]">مسح كارت المريض</h2>
            {!cameraActive ? (
              <button
                type="button"
                onClick={startCamera}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1F7A70] px-3.5 text-xs font-medium text-white hover:bg-[#186259] cursor-pointer"
              >
                <Camera className="h-4 w-4" />
                <span>تشغيل الكاميرا</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5EAF0] bg-white px-3.5 text-xs font-medium text-[#5C6B82] hover:bg-[#FAFBFC] cursor-pointer"
              >
                <CameraOff className="h-4 w-4" />
                <span>إيقاف الكاميرا</span>
              </button>
            )}
          </div>

          {cameraActive && (
            <div className="space-y-1.5">
              <div className="relative overflow-hidden rounded-xl border border-[#E5EAF0] bg-[#162032] aspect-video">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-40 w-40 rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(22,32,50,0.35)]" />
                </div>
              </div>
              {scannerEngine && (
                <p className="text-[11px] text-[#8896AA]">
                  {scannerEngine === 'native'
                    ? 'قارئ QR مدمج نشط (BarcodeDetector).'
                    : 'قارئ QR بديل نشط (jsQR) — متوافق مع iPhone Safari وFirefox.'}
                </p>
              )}
            </div>
          )}

          {cameraError && (
            <div className="rounded-lg border border-[#F0D9C8] bg-[#FBF1EA] px-3.5 py-2.5 text-xs leading-relaxed text-[#8F492C]">
              {cameraError}
            </div>
          )}

          <form onSubmit={handleManualSubmit} className="space-y-2.5">
            <label className="block text-xs font-medium text-[#22304A]">
              قارئ باركود USB أو إدخال رمز الكارت يدوياً
            </label>
            <div className="flex gap-2">
              <input
                ref={inputRef}
                dir="ltr"
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder="itq_card_..."
                className="h-11 flex-1 rounded-lg border border-[#CFD8E3] bg-[#FAFBFC] px-3 text-xs text-[#22304A] tabular-nums focus:border-[#1F7A70] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-[#22304A] px-4 text-xs font-medium text-white hover:bg-[#1A263C] cursor-pointer"
              >
                <ScanLine className="h-4 w-4" />
                <span>فحص</span>
              </button>
            </div>
          </form>

          {session?.environment === 'sandbox' && (
            <div className="flex flex-wrap items-center gap-2 border-t border-[#EDF1F5] pt-3 text-[11px] text-[#8896AA]">
              <span>اختبار سريع (تجريبية):</span>
              <button
                type="button"
                onClick={() => {
                  const t = 'itq_card_a1b2c3d4e5f60718293a4b5c';
                  setManualToken(t);
                  void processToken(t);
                }}
                className="rounded-md border border-[#CFE5E1] bg-[#EBF4F3] px-2.5 py-1 font-medium text-[#1F7A70] cursor-pointer"
              >
                كارت نشط (منى)
              </button>
              <button
                type="button"
                onClick={() => {
                  const t = 'itq_card_000000000000deadbeef0001';
                  setManualToken(t);
                  void processToken(t);
                }}
                className="rounded-md border border-[#F2C9C5] bg-[#FDF3F2] px-2.5 py-1 font-medium text-[#912018] cursor-pointer"
              >
                كارت ملغي
              </button>
            </div>
          )}
        </section>

        {/* Lookup Result Card */}
        <section className="rounded-xl border border-[#E5EAF0] bg-white p-5 flex flex-col justify-center">
          {!result ? (
            <div className="py-10 text-center">
              <QrCode className="mx-auto h-9 w-9 text-[#CFD8E3]" />
              <p className="mt-3 text-sm font-medium text-[#22304A]">بانتظار مسح الكارت</p>
              <p className="mt-1 text-xs text-[#8896AA]">
                تظهر هنا حالة الكارت ومواعيد اليوم دون عرض أي بيانات طبية حساسة.
              </p>
            </div>
          ) : result.status === 'ok' && result.patient ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#1F7A70]" />
                  <div>
                    <div className="text-xs font-medium text-[#1F7A70]">كارت نشط ومطابق</div>
                    <h3 className="mt-0.5 text-base font-semibold text-[#22304A]">
                      {result.patient.fullName}
                    </h3>
                    <div className="text-xs text-[#5C6B82] tabular-nums">
                      رقم الملف: {result.patient.fileNo}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenPatient(result.patient!.id)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5EAF0] px-2.5 text-xs text-[#5C6B82] hover:text-[#1F7A70] cursor-pointer"
                >
                  <UserRound className="h-3.5 w-3.5" />
                  <span>الملف</span>
                </button>
              </div>

              {result.patient.hasActiveContraindication && (
                <div className="flex items-start gap-2 rounded-lg border border-[#F2C9C5] bg-[#FDF3F2] px-3.5 py-2.5 text-xs text-[#912018]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    تنبيه: يوجد مانع طبي نشط مسجل في ملف المريض — يجب مراجعة الطبيب قبل الأجهزة أو الحقن.
                  </span>
                </div>
              )}

              <div className="space-y-2 border-t border-[#EDF1F5] pt-3">
                <div className="text-xs font-semibold text-[#22304A]">مواعيد المريض اليوم</div>
                {result.todayAppointments && result.todayAppointments.length > 0 ? (
                  result.todayAppointments.map((apt) => (
                    <div
                      key={apt.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[#E5EAF0] bg-[#FAFBFC] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[#22304A]">
                          {apt.serviceName}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#5C6B82] tabular-nums">
                          {apt.startTime} · {apt.roomName} · {STATUS_LABEL[apt.status]}
                        </div>
                      </div>
                      {apt.status === 'booked' ? (
                        <button
                          type="button"
                          disabled={checkingInId === apt.id}
                          onClick={() => handleConfirmCheckIn(apt.id)}
                          className="shrink-0 rounded-lg bg-[#1F7A70] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#186259] disabled:opacity-60 cursor-pointer"
                        >
                          {checkingInId === apt.id ? 'جاري التسجيل...' : 'تسجيل حضور'}
                        </button>
                      ) : (
                        <span className="shrink-0 text-[11px] font-medium text-[#1F7A70]">
                          {apt.checkedInMethod === 'qr' ? 'حضر بـ QR' : STATUS_LABEL[apt.status]}
                        </span>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-[#8896AA]">لا توجد مواعيد محجوزة لهذا المريض اليوم في هذا الفرع.</p>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-[#F2C9C5] bg-[#FDF3F2] p-5 text-[#912018]">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Ban className="h-5 w-5 shrink-0" />
                <span>
                  {result.status === 'revoked'
                    ? 'كارت ملغي — لا يُقبل لتسجيل الحضور'
                    : result.status === 'wrong_branch'
                      ? 'الكارت تابع لفرع آخر'
                      : 'رمز الكارت غير صالح أو غير مسجل'}
                </span>
              </div>
              <p className="text-xs leading-relaxed">{result.message}</p>
              {result.card?.revokedAt && (
                <p className="text-[11px] tabular-nums opacity-80">
                  تاريخ الإلغاء: {formatArabicDateTime(result.card.revokedAt)}
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Today's Queue */}
      <section className="overflow-hidden rounded-xl border border-[#E5EAF0] bg-white">
        <div className="border-b border-[#EDF1F5] bg-[#FAFBFC] px-5 py-3 text-xs font-semibold text-[#22304A]">
          قائمة حضور اليوم — {activeBranch?.name || 'الفرع الحالي'} ({todayQueue.length})
        </div>
        {todayQueue.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-[#8896AA]">
            لا توجد مواعيد مجدولة لهذا اليوم.
          </div>
        ) : (
          <div className="divide-y divide-[#EDF1F5]">
            {todayQueue.map((apt) => (
              <div
                key={apt.id}
                className="flex flex-col gap-2 px-5 py-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-12 shrink-0 font-semibold text-[#22304A] tabular-nums">
                    {apt.startTime}
                  </span>
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenPatient(apt.patientId)}
                      className="truncate font-semibold text-[#22304A] hover:text-[#1F7A70] cursor-pointer"
                    >
                      {apt.patientName}
                    </button>
                    <div className="truncate text-[11px] text-[#5C6B82]">
                      {apt.serviceName} · {apt.roomName}
                      {apt.deviceName ? ` · ${apt.deviceName}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {apt.checkedInMethod === 'qr' && (
                    <span className="rounded-md bg-[#EBF4F3] px-2 py-0.5 text-[11px] font-medium text-[#1F7A70]">
                      QR
                    </span>
                  )}
                  <span className="text-[#5C6B82]">{STATUS_LABEL[apt.status]}</span>
                  {apt.status === 'booked' && (
                    <button
                      type="button"
                      onClick={() => handleConfirmCheckIn(apt.id)}
                      className="rounded-md border border-[#E5EAF0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#22304A] hover:border-[#1F7A70] hover:text-[#1F7A70] cursor-pointer"
                    >
                      تسجيل حضور
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
