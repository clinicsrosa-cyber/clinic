import { useMemo, useState } from 'react';
import {
  Search,
  ChevronDown,
  ChevronUp,
  ArrowUpRight,
  BookOpen,
  Calendar,
  UserCheck,
  Users,
  MessageCircle,
  CreditCard,
  Briefcase,
  Wallet,
  Stethoscope,
  Package,
  BarChart3,
  HelpCircle,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { useI18n } from '../context/I18nContext';
import type { AppView, Role } from '../types/domain';

type GuideRoleFilter = 'all' | 'reception' | 'clinical' | 'management' | 'inventory';

interface BilingualText {
  ar: string;
  en: string;
}

interface GuideStep {
  title: BilingualText;
  detail: BilingualText;
}

interface GuideSection {
  id: string;
  roles: Array<Exclude<GuideRoleFilter, 'all'>>;
  icon: ComponentType<{ className?: string }>;
  title: BilingualText;
  summary: BilingualText;
  targetView?: AppView | 'stocktake';
  targetLabel?: BilingualText;
  steps: GuideStep[];
  tip?: BilingualText;
}

interface GuideFaq {
  id: string;
  roles: Array<Exclude<GuideRoleFilter, 'all'>>;
  question: BilingualText;
  answer: BilingualText;
}

function defaultFilterForRole(role: Role): GuideRoleFilter {
  if (role === 'reception') return 'reception';
  if (role === 'doctor' || role === 'specialist') return 'clinical';
  if (role === 'inventory') return 'inventory';
  return 'all';
}

const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'getting-started',
    roles: ['reception', 'clinical', 'management', 'inventory'],
    icon: ShieldCheck,
    title: {
      ar: 'البدء وتسجيل الدخول اليومي',
      en: 'Getting Started & Daily Sign-In',
    },
    summary: {
      ar: 'طريقة الدخول الآمن بحسابك الوظيفي وتغيير كلمة السر واختيار اللغة والفرع.',
      en: 'How to sign in securely, change your temporary password, and choose your language and branch.',
    },
    steps: [
      {
        title: {
          ar: 'تسجيل الدخول بحسابك',
          en: 'Sign in with your account',
        },
        detail: {
          ar: 'أدخل اسم المستخدم وكلمة السر التي استلمتها من مدير الفرع أو الإدارة، ثم اضغط على زر «دخول».',
          en: 'Enter the username and password provided by your branch manager or administrator, then select Sign In.',
        },
      },
      {
        title: {
          ar: 'تغيير كلمة السر في أول دخول',
          en: 'Change your password on first login',
        },
        detail: {
          ar: 'عند الدخول لأول مرة سيُطلب منك اختيار كلمة سر خاصة بك لا يعلمها غيرك. احتفظ بها في مكان آمن ولا تشاركها مع أي زميل.',
          en: 'On your first sign-in, you will be asked to choose a private password. Keep it confidential and do not share it with colleagues.',
        },
      },
      {
        title: {
          ar: 'اختيار الفرع واللغة',
          en: 'Select branch and language',
        },
        detail: {
          ar: 'إذا كان لديك أكثر من فرع، اختر الفرع الحالي من القائمة أعلى الشاشة. يمكنك التبديل بين العربية والإنجليزية من زر اللغة.',
          en: 'If you have access to multiple branches, pick the active branch at the top of the screen. Switch between Arabic and English using the language button.',
        },
      },
      {
        title: {
          ar: 'التنقل داخل البرنامج',
          en: 'Navigating the app',
        },
        detail: {
          ar: 'على الكمبيوتر تظهر جميع الصفحات المتاحة لك في القائمة الجانبية. على الهاتف يظهر الشريط السفلي لأهم الصفحات، وزر «المزيد» لفتح باقي الصفحات من يمين الشاشة؛ اضغط خارج القائمة لإغلاقها.',
          en: 'On desktop, available pages appear in the side menu. On mobile, main pages sit on the bottom bar and the More button opens the remaining pages from the right edge; tap outside the menu to close it.',
        },
      },
      {
        title: {
          ar: 'الخروج التلقائي وحماية البيانات',
          en: 'Automatic sign-out & privacy',
        },
        detail: {
          ar: 'إذا تُرك الجهاز دون استخدام لفترة طويلة، تظهر رسالة تنبيه قبل تسجيل الخروج تلقائياً لحماية بيانات المرضى. عند انتهاء الوردية اضغط دائماً على «تسجيل الخروج».',
          en: 'If the device stays idle, a warning appears before automatic sign-out to protect patient records. Always select Sign Out at the end of your shift.',
        },
      },
    ],
    tip: {
      ar: 'لا تسجّل الدخول من جهاز مشترك مع تفعيل حفظ كلمة السر في المتصفح.',
      en: 'Avoid saving your password in the browser when using a shared clinic computer.',
    },
  },
  {
    id: 'calendar-appointments',
    roles: ['reception', 'clinical', 'management'],
    icon: Calendar,
    title: {
      ar: 'المواعيد والتقويم والانتظار',
      en: 'Appointments, Calendar & Waitlist',
    },
    summary: {
      ar: 'تنظيم الحجوزات بعرض اليوم أو الأسبوع أو الشهر وتحديث حالة كل موعد بسهولة.',
      en: 'Manage bookings by day, week, or month and update appointment statuses quickly.',
    },
    targetView: 'calendar',
    targetLabel: { ar: 'فتح المواعيد', en: 'Open Appointments' },
    steps: [
      {
        title: {
          ar: 'التبديل بين اليوم والأسبوع والشهر',
          en: 'Switch between Day, Week & Month',
        },
        detail: {
          ar: 'استخدم المفتاح أعلى الصفحة لاختيار عرض «يوم» لقائمة المواعيد بالساعة، أو «أسبوع» لمعرفة عدد مواعيد كل يوم، أو «شهر» لنظرة شاملة مع الضغط على أي يوم لفتحه.',
          en: 'Use the toggle at the top to view Day (hourly schedule), Week (daily counts), or Month (overview calendar). Tap any day to open its schedule.',
        },
      },
      {
        title: {
          ar: 'حجز موعد جديد',
          en: 'Book a new appointment',
        },
        detail: {
          ar: 'اضغط على «حجز موعد»، ثم حدد المريض أو أنشئ ملفاً جديداً، واختر الخدمة والطبيب أو الأخصائي واليوم والوقت والغرفة، ثم احفظ الحجز.',
          en: 'Select Book Appointment, pick an existing patient or create a new one, choose the service, provider, date, time, and room, then save.',
        },
      },
      {
        title: {
          ar: 'متابعة حالة الموعد',
          en: 'Track appointment status',
        },
        detail: {
          ar: 'حدّث الحالة حسب سير الزيارة: محجوز، حضرت/وصل، داخل الجلسة، مكتمل، ملغي، أو لم يحضر. يظهر كل لون بوضوح لتسهيل متابعة اليوم.',
          en: 'Update the status as the visit progresses: Booked, Arrived, In Session, Completed, Cancelled, or No-Show.',
        },
      },
      {
        title: {
          ar: 'قائمة الانتظار والعملاء المحتملين',
          en: 'Waitlist & prospective leads',
        },
        detail: {
          ar: 'عند عدم توفر موعد مناسب حالياً، سجّل المريض في قائمة الانتظار ليتم التواصل معه عند إلغاء أي حجز. ويمكن متابعة الاستفسارات الجديدة من قسم «العملاء المحتملون».',
          en: 'If no slot is free, add the patient to the waitlist so you can contact them if a slot opens. Track new inquiries in the Leads screen.',
        },
      },
    ],
  },
  {
    id: 'reception-checkin',
    roles: ['reception', 'management'],
    icon: UserCheck,
    title: {
      ar: 'الاستقبال وتسجيل الحضور والتقييم',
      en: 'Reception Check-In & Service Rating',
    },
    summary: {
      ar: 'تسجيل وصول المريض فور حضوره، إضافة مريض جديد من الاستقبال، وجمع تقييم الخدمة.',
      en: 'Check patients in on arrival, register new patients directly, and record visit ratings.',
    },
    targetView: 'checkin',
    targetLabel: { ar: 'فتح الاستقبال', en: 'Open Reception' },
    steps: [
      {
        title: {
          ar: 'تسجيل حضور المريض',
          en: 'Check in an arriving patient',
        },
        detail: {
          ar: 'افتح شاشة «الاستقبال» لمشاهدة حجوزات اليوم، واضغط على تسجيل الحضور فور وصول المريض ليظهر لدى الطبيب أو الأخصائي.',
          en: 'Open Reception to see today’s bookings and mark the patient as arrived so the provider knows they are waiting.',
        },
      },
      {
        title: {
          ar: 'تسجيل مريض جديد مباشرة',
          en: 'Register a new patient directly',
        },
        detail: {
          ar: 'إذا وصل مريض لأول مرة دون ملف مسبق، استخدم زر «تسجيل مريض جديد» داخل الاستقبال لإدخال بياناته دون مغادرة الشاشة.',
          en: 'For first-time walk-ins, use the New Patient button inside Reception to register them without leaving the screen.',
        },
      },
      {
        title: {
          ar: 'تقييم الخدمة بعد الزيارة',
          en: 'Record service rating after the visit',
        },
        detail: {
          ar: 'بعد انتهاء الجلسة يمكنك إدخال تقييم المريض للخدمة من 1 إلى 5 نجوم، مما يساعد الإدارة على متابعة جودة الخدمة في كل فرع.',
          en: 'After the visit, record the patient’s satisfaction rating from 1 to 5 stars to help management monitor service quality.',
        },
      },
    ],
  },
  {
    id: 'patients-wallet',
    roles: ['reception', 'clinical', 'management'],
    icon: Users,
    title: {
      ar: 'ملفات المرضى ورصيد المحفظة وكشف الحساب',
      en: 'Patients, Wallet Balance & Statement',
    },
    summary: {
      ar: 'إنشاء ملفات المرضى والبحث عنها وإدارة الرصيد المالي وكشف الحساب وموافقة واتساب.',
      en: 'Create and search patient files, manage wallet balances, view statements, and record WhatsApp consent.',
    },
    targetView: 'patients',
    targetLabel: { ar: 'فتح المرضى', en: 'Open Patients' },
    steps: [
      {
        title: {
          ar: 'البحث عن مريض',
          en: 'Search for a patient',
        },
        detail: {
          ar: 'ابحث بالاسم أو رقم الملف أو رقم الهاتف من شريط البحث أعلى الشاشة أو داخل صفحة «المرضى».',
          en: 'Search by name, file number, or phone number using the top search bar or the Patients page.',
        },
      },
      {
        title: {
          ar: 'إضافة مريض جديد',
          en: 'Add a new patient',
        },
        detail: {
          ar: 'أدخل البيانات الأساسية، وسجّل العرض أو الباقة التي جاء منها المريض إن وُجدت، وحدد ما إذا كان يوافق على استلام تذكيرات واتساب.',
          en: 'Enter basic contact details, record the offer or source that brought the patient in, and indicate whether they consent to WhatsApp reminders.',
        },
      },
      {
        title: {
          ar: 'إيداع دفعة في رصيد المريض',
          en: 'Deposit funds into patient balance',
        },
        detail: {
          ar: 'من ملف المريض اضغط «إيداع دفعة»، واختر طريقة الدفع (نقدي أو فيزا) والمبلغ. يصدر إيصال تلقائي ويُضاف المبلغ إلى الخزنة المفتوحة في نفس اللحظة.',
          en: 'Inside the patient profile, select Deposit Payment, choose Cash or Visa, and enter the amount. A receipt is issued and the open cash drawer updates immediately.',
        },
      },
      {
        title: {
          ar: 'متابعة كشف الحساب',
          en: 'Review the account statement',
        },
        detail: {
          ar: 'يظهر كل إيداع أو خصم من فاتورة أو استرداد في كشف حساب المريض بشكل مرتب ومؤرخ. لا يمكن تعديل الرصيد يدوياً دون حركة مالية مسجلة.',
          en: 'Every deposit, invoice deduction, and refund appears chronologically in the patient statement. Balances cannot be changed manually without a recorded transaction.',
        },
      },
    ],
    tip: {
      ar: 'تأكد من عدم تكرار تسجيل نفس المريض؛ ابحث برقم الهاتف أولاً قبل فتح ملف جديد.',
      en: 'Search by phone number before creating a new file to avoid duplicate patient records.',
    },
  },
  {
    id: 'whatsapp-reminders',
    roles: ['reception', 'management'],
    icon: MessageCircle,
    title: {
      ar: 'تذكيرات واتساب لمواعيد الغد',
      en: 'Tomorrow’s WhatsApp Reminders',
    },
    summary: {
      ar: 'إرسال تذكيرات مواعيد الغد لجميع المرضى الحاجزين والتأكد من اختفاء التنبيه الإلزامي.',
      en: 'Send next-day appointment reminders to all booked patients and clear the mandatory alert.',
    },
    targetView: 'patients',
    targetLabel: { ar: 'فتح المرضى للتذكير', en: 'Open Patients for Reminders' },
    steps: [
      {
        title: {
          ar: 'متابعة التنبيه أعلى الشاشة',
          en: 'Check the top reminder alert',
        },
        detail: {
          ar: 'عندما يوجد مرضى حاجزون ليوم الغد لم يُرسل لهم تذكير بعد، يظهر تنبيه واضح أعلى الصفحة للاستقبال ومدير الفرع بعدد المرضى المتبقين.',
          en: 'Whenever patients booked for tomorrow still need a reminder, a prominent banner appears at the top of the page for reception and managers.',
        },
      },
      {
        title: {
          ar: 'فتح قائمة مرضى الغد',
          en: 'Open tomorrow’s patient list',
        },
        detail: {
          ar: 'اضغط على زر «إرسال التذكيرات الآن» في التنبيه أو زر «تذكير» داخل صفحة المرضى لفتح قائمة جميع الحاجزين ليوم الغد مرتبين حسب الوقت.',
          en: 'Select Send Reminders Now in the banner, or the Remind button in the Patients page, to view tomorrow’s booked patients sorted by time.',
        },
      },
      {
        title: {
          ar: 'تسجيل الموافقة وإرسال الرسالة',
          en: 'Confirm consent & send the message',
        },
        detail: {
          ar: 'إذا لم تكن موافقة المريض مسجلة مسبقاً، سجّلها أولاً بعد استئذانه، ثم اضغط على زر الإرسال لفتح رسالة تذكير جاهزة ومناسبة للمريض دون أي معلومات طبية.',
          en: 'If consent is not yet recorded, confirm it with the patient first. Then tap Send to open a ready, non-medical reminder message tailored to the patient.',
        },
      },
      {
        title: {
          ar: 'إتمام جميع التذكيرات',
          en: 'Complete all reminders',
        },
        detail: {
          ar: 'يتحول كل مريض إلى «تم الإرسال» مع اسم الموظف، ولا يختفي التنبيه الإلزامي إلا بعد إرسال التذكير لجميع مرضى الغد الحاجزين.',
          en: 'Each patient switches to Sent with the staff member’s name. The mandatory banner clears only after every booked patient for tomorrow is reminded.',
        },
      },
    ],
    tip: {
      ar: 'لا تُضِف أي تشخيص أو تفاصيل طبية داخل رسائل واتساب حفاظاً على خصوصية المرضى.',
      en: 'Never include diagnoses or medical details in WhatsApp messages to protect patient privacy.',
    },
  },
  {
    id: 'membership-cards',
    roles: ['reception', 'management'],
    icon: CreditCard,
    title: {
      ar: 'تصميم وطباعة وربط كروت العضوية',
      en: 'Membership Cards & Linking',
    },
    summary: {
      ar: 'إصدار دفعات كروت مرقمة، معاينة الوجهين ببيانات الفرع، التصدير للمطبعة، وربط الكروت بالمرضى.',
      en: 'Issue numbered card batches, preview both sides with branch details, export for print, and link cards to patients.',
    },
    targetView: 'cards',
    targetLabel: { ar: 'فتح كروت العضوية', en: 'Open Membership Cards' },
    steps: [
      {
        title: {
          ar: 'اختيار الفرع ومعاينة الوجهين',
          en: 'Select branch & preview both sides',
        },
        detail: {
          ar: 'اختر الفرع المطلوب طباعة كروته لتظهر العناوين وأرقام الحجز تلقائياً كما هي مسجلة في شاشة «الفروع». راجع معاينة الوجه والظهر وتأكد من صحة البيانات قبل التصدير.',
          en: 'Pick the branch so its address and phone numbers appear automatically from the Branches screen. Preview front and back carefully before exporting.',
        },
      },
      {
        title: {
          ar: 'إصدار دفعة كروت وتصديرها',
          en: 'Issue and export a card batch',
        },
        detail: {
          ar: 'حدد عدد الكروت المطلوبة ثم أصدر الدفعة ليحصل كل كارت على رقم متسلسل ورمز QR فريد. يمكنك بعدها تصدير ملف جاهز للمطبعة وقائمة Excel بالأرقام.',
          en: 'Choose how many cards to issue; each receives a unique serial number and QR code. Then export a print-ready file and an Excel list.',
        },
      },
      {
        title: {
          ar: 'ربط كارت متاح بمريض',
          en: 'Link an available card to a patient',
        },
        detail: {
          ar: 'عند تسجيل مريض جديد أو من ملفه، امسح أو اختر كارتاً بحالة «متاح» لربطه به. لا يمكن ربط نفس الكارت بأكثر من مريض.',
          en: 'During registration or from the patient file, scan or pick an available card to link it. A single card cannot be linked to two patients.',
        },
      },
      {
        title: {
          ar: 'إلغاء كارت مفقود واستبداله',
          en: 'Cancel and replace a lost card',
        },
        detail: {
          ar: 'في حالة فقدان الكارت، غيّر حالته إلى «ملغي» حتى لا يُستخدم مرة أخرى، ثم اربط كارتاً متاحاً جديداً بملف المريض.',
          en: 'If a card is lost, cancel it so it can no longer be used, then link a new available card to the patient.',
        },
      },
    ],
  },
  {
    id: 'services-packages',
    roles: ['reception', 'clinical', 'management'],
    icon: Briefcase,
    title: {
      ar: 'الخدمات والباقات والعروض',
      en: 'Services, Packages & Offers',
    },
    summary: {
      ar: 'استعراض خدمات العيادة، إنشاء الباقات والعروض الزمنية، ومتابعة الجلسات المتبقية.',
      en: 'Browse clinic services, manage time-bound packages and offers, and track remaining sessions.',
    },
    targetView: 'packages',
    targetLabel: { ar: 'فتح الباقات والعروض', en: 'Open Packages' },
    steps: [
      {
        title: {
          ar: 'الاطلاع على الخدمات المتاحة',
          en: 'View available services',
        },
        detail: {
          ar: 'من صفحة «الخدمات» يمكنك مشاهدة جميع خدمات العيادة (مثل كشف التخسيس، InBody، كرايو، كافيتيشن، RF، تخسيس موضعي، حجامة، علاج طبيعي). تعديل الأسعار متاح للإدارة فقط.',
          en: 'Open Services to browse all clinic offerings such as Slimming Consult, InBody, Cryo, Cavitation, RF, Local Slimming, Cupping, and Physiotherapy. Only management can edit prices.',
        },
      },
      {
        title: {
          ar: 'إنشاء الباقات والعروض',
          en: 'Create packages and offers',
        },
        detail: {
          ar: 'تتيح صفحة «الباقات والعروض» تحديد عدد الجلسات وصلاحية الباقة وتاريخ بداية ونهاية كل عرض، مع إمكانية تسجيل مصدر العرض في ملف المريض.',
          en: 'Set session counts, validity periods, and offer start/end dates in Packages & Offers, and link patients to the promotion they responded to.',
        },
      },
      {
        title: {
          ar: 'تسجيل استهلاك الجلسات',
          en: 'Record session usage',
        },
        detail: {
          ar: 'عند إتمام كل جلسة يُخصم تلقائياً من رصيد الباقة ويظهر عدد الجلسات المتبقية بوضوح للمريض والطبيب والاستقبال.',
          en: 'As each session is completed, it is deducted from the package balance so everyone sees the remaining count clearly.',
        },
      },
    ],
  },
  {
    id: 'finance-cash',
    roles: ['reception', 'management'],
    icon: Wallet,
    title: {
      ar: 'الفواتير والخزنة والمصروفات',
      en: 'Invoices, Cash Drawer & Expenses',
    },
    summary: {
      ar: 'إصدار الفواتير وتطبيق الخصومات المعتمدة وإدارة الأقساط وفتح وإغلاق وردية الخزنة.',
      en: 'Issue invoices, apply approved discounts, manage installments, and open/close cash shifts.',
    },
    targetView: 'cash',
    targetLabel: { ar: 'فتح الخزنة', en: 'Open Cash Drawer' },
    steps: [
      {
        title: {
          ar: 'فتح وردية الخزنة يومياً',
          en: 'Open the daily cash shift',
        },
        detail: {
          ar: 'في بداية اليوم افتح وردية الخزنة وأدخل الرصيد الافتتاحي قبل تحصيل أي مبالغ أو تسجيل مصروفات.',
          en: 'Open the cash drawer shift at the start of each day and enter the opening balance before collecting payments or recording expenses.',
        },
      },
      {
        title: {
          ar: 'إصدار فاتورة وتحصيل دفعة',
          en: 'Create an invoice & collect payment',
        },
        detail: {
          ar: 'من «الفواتير» اختر المريض والخدمات أو الباقة. يمكن تطبيق كوبون خصم فعّال أو خصم بموافقة الإدارة، ثم اختيار الدفع النقدي أو بالفيزا أو من رصيد المريض.',
          en: 'Open Invoices, choose the patient and services or package, apply an active coupon or manager-approved discount if applicable, and collect via Cash, Visa, or patient wallet balance.',
        },
      },
      {
        title: {
          ar: 'الأقساط والاستردادات',
          en: 'Installments & refunds',
        },
        detail: {
          ar: 'تظهر الأقساط المتأخرة بوضوح لمتابعتها، وأي عملية استرداد لا يمكن أن تتجاوز المبلغ المدفوع فعلياً للمريض.',
          en: 'Overdue installments are clearly listed for follow-up. Refunds can never exceed the amount actually paid.',
        },
      },
      {
        title: {
          ar: 'تسجيل المصروفات وإغلاق الخزنة',
          en: 'Record expenses & close the drawer',
        },
        detail: {
          ar: 'سجّل مصروفات الفرع اليومية مع سبب كل مصروف. في نهاية الوردية أغلق الخزنة بمطابقة النقدية الفعلية مع الرصيد الظاهر.',
          en: 'Log daily branch expenses with a clear reason. At shift end, close the drawer by reconciling counted cash against the expected balance.',
        },
      },
    ],
  },
  {
    id: 'clinical-care',
    roles: ['clinical', 'management'],
    icon: Stethoscope,
    title: {
      ar: 'مواعيد الأطباء والجلسات والأجهزة',
      en: 'Doctor Schedule, Sessions & Devices',
    },
    summary: {
      ar: 'متابعة جدول الجلسات والملف الطبي وموانع الاستخدام وحالة أجهزة العيادة.',
      en: 'Manage daily session schedules, patient medical notes, contraindications, and clinic device upkeep.',
    },
    targetView: 'calendar',
    targetLabel: { ar: 'فتح مواعيدي', en: 'Open My Schedule' },
    steps: [
      {
        title: {
          ar: 'مراجعة جدولك اليومي',
          en: 'Review your daily schedule',
        },
        detail: {
          ar: 'تبدأ صفحة الطبيب أو الأخصائي على «مواعيدي» لعرض الحالات المحجوزة لليوم ومعرفة من وصل إلى الاستقبال بالفعل.',
          en: 'Doctors and specialists start directly on My Schedule to see today’s booked patients and who has arrived at reception.',
        },
      },
      {
        title: {
          ar: 'مراجعة موانع الاستخدام قبل الجلسة',
          en: 'Check contraindications before treatment',
        },
        detail: {
          ar: 'افتح ملف المريض للاطلاع على الملاحظات الصحية والأدوية وموانع الأجهزة أو الجلسات قبل البدء في أي إجراء.',
          en: 'Review the patient file for medical history, active medications, and device contraindications prior to starting any session.',
        },
      },
      {
        title: {
          ar: 'توثيق الجلسة والقياسات',
          en: 'Record session notes & measurements',
        },
        detail: {
          ar: 'بعد الجلسة سجّل الملاحظات والقياسات الدورية وتحديث حالة الموعد إلى «مكتمل».',
          en: 'Record treatment notes and updated measurements after the visit, then mark the appointment as Completed.',
        },
      },
      {
        title: {
          ar: 'متابعة الأجهزة والصيانة',
          en: 'Monitor devices & maintenance',
        },
        detail: {
          ar: 'عند ملاحظة أي عطل أو حاجة لصيانة جهاز، راجع قسم «الأجهزة» لتسجيل الحالة وتنبيه الإدارة فوراً.',
          en: 'If a device requires service or inspection, log it under Devices so management can schedule maintenance promptly.',
        },
      },
    ],
  },
  {
    id: 'inventory-stocktake',
    roles: ['inventory', 'management'],
    icon: Package,
    title: {
      ar: 'المخازن والجرد وتنبيهات النواقص',
      en: 'Inventory, Stock Count & Shortages',
    },
    summary: {
      ar: 'متابعة أرصدة المستلزمات وتواريخ الصلاحية وإجراء الجرد الدوري والتحويل بين الفروع.',
      en: 'Track supply quantities and expiry dates, conduct periodic stock counts, and transfer between branches.',
    },
    targetView: 'inventory',
    targetLabel: { ar: 'فتح المخازن', en: 'Open Inventory' },
    steps: [
      {
        title: {
          ar: 'متابعة الأصناف والكميات',
          en: 'Track items & stock levels',
        },
        detail: {
          ar: 'راجع قائمة الأصناف والدفعات وتواريخ الصلاحية بانتظام، وأعطِ الأولوية لصرف الدفعات الأقرب انتهاءً.',
          en: 'Check items, batches, and expiry dates regularly, prioritizing batches closest to expiration.',
        },
      },
      {
        title: {
          ar: 'متابعة إشعارات النواقص',
          en: 'Act on shortage alerts',
        },
        detail: {
          ar: 'عند وصول أي صنف إلى حد النقص يظهر إشعار داخل أيقونة الجرس أعلى الشاشة لتتمكن من تجهيز طلب الشراء مبكراً.',
          en: 'When an item falls below its threshold, an alert appears under the bell icon at the top so restocking can happen early.',
        },
      },
      {
        title: {
          ar: 'تنفيذ الجرد والتحويلات',
          en: 'Run stock counts & branch transfers',
        },
        detail: {
          ar: 'من قسم «الجرد» سجّل الكميات الفعلية وملاحظات الفروقات إن وُجدت، وسجّل أي تحويل مستلزمات بين الفروع لضبط الأرصدة.',
          en: 'Use Stock Count to record physical quantities and note discrepancies, and document any stock transfers between branches.',
        },
      },
    ],
  },
  {
    id: 'management-reports',
    roles: ['management'],
    icon: BarChart3,
    title: {
      ar: 'لوحة المدير والفروع والموظفين والتقارير',
      en: 'Manager Hub, Branches, Staff & Reports',
    },
    summary: {
      ar: 'متابعة أداء الفروع وإدارة حسابات الموظفين والحضور واستخراج تقارير Excel وPDF.',
      en: 'Monitor branch performance, manage staff accounts and attendance, and export Excel and PDF reports.',
    },
    targetView: 'reports',
    targetLabel: { ar: 'فتح التقارير', en: 'Open Reports' },
    steps: [
      {
        title: {
          ar: 'قراءة لوحة المدير',
          en: 'Review the Manager Hub',
        },
        detail: {
          ar: 'تعرض «لوحة المدير» ملخص الدخل والمصروفات والصافي وعدد المرضى والأقساط المتأخرة، مع بطاقة لكل فرع توضح نسبة الحضور وتقييم الخدمة وزر للدخول السريع إلى الفرع.',
          en: 'The Manager Hub summarizes revenue, expenses, net income, patients, and overdue installments, with a card per branch showing attendance and rating.',
        },
      },
      {
        title: {
          ar: 'تحديث بيانات الفروع',
          en: 'Update branch details',
        },
        detail: {
          ar: 'من شاشة «الفروع» يمكنك تعديل العنوان وأرقام الهاتف وأرقام الحجز وواتساب ومواعيد العمل. أي تعديل يظهر فوراً في تصميم كروت العضوية وتقارير الفرع.',
          en: 'Update branch addresses, phones, WhatsApp booking numbers, and hours in Branches. Changes reflect immediately in membership cards and reports.',
        },
      },
      {
        title: {
          ar: 'إدارة حسابات الموظفين',
          en: 'Manage staff accounts',
        },
        detail: {
          ar: 'من شاشة «الموظفين» أضف موظفاً جديداً بالاسم واسم المستخدم وكلمة سر مؤقتة والدور والفرع. يمكنك إيقاف أي حساب فوراً عند الحاجة، ولا يتكرر اسم المستخدم لأكثر من موظف.',
          en: 'Add staff with name, unique username, temporary password, role, and branch from the Staff screen. Deactivate accounts immediately whenever needed.',
        },
      },
      {
        title: {
          ar: 'الحضور والانصراف والعمولات',
          en: 'Attendance & commissions',
        },
        detail: {
          ar: 'راجع سجلات الحضور والانصراف وإشعارات التأخير والغياب والعمولات من قسم «الحضور والعمولات».',
          en: 'Monitor staff check-ins, late or absence alerts, and commissions in the Attendance screen.',
        },
      },
      {
        title: {
          ar: 'استخراج تقارير Excel وPDF',
          en: 'Export Excel & PDF reports',
        },
        detail: {
          ar: 'افتح «التقارير»، اختر نوع التقرير (الدخل، الخزينة، المخزون، أو الحضور والانصراف) وحدد الفترة الزمنية والفرع، ثم اضغط تحميل Excel أو تحميل PDF للحصول على تقرير منسق بشعار العيادة.',
          en: 'Open Reports, choose the report type (Income, Cash, Inventory, or Attendance), pick a date range and branch, then download a formatted Excel or PDF report with the clinic logo.',
        },
      },
    ],
  },
];

const GUIDE_FAQS: GuideFaq[] = [
  {
    id: 'faq-forgot-password',
    roles: ['reception', 'clinical', 'management', 'inventory'],
    question: {
      ar: 'ماذا أفعل إذا نسيت كلمة السر الخاصة بي؟',
      en: 'What should I do if I forget my password?',
    },
    answer: {
      ar: 'تواصل مع مدير الفرع أو إدارة العيادة لإعطائك كلمة سر جديدة، وعند الدخول ستُطلب منك تحديثها بكلمة سر خاصة بك.',
      en: 'Contact your branch manager or clinic administrator to reset your password; you will be prompted to set a private one on your next login.',
    },
  },
  {
    id: 'faq-reminder-banner',
    roles: ['reception', 'management'],
    question: {
      ar: 'لماذا ما زال تنبيه تذكيرات مواعيد الغد ظاهراً أعلى الشاشة؟',
      en: 'Why is the tomorrow reminders banner still visible?',
    },
    answer: {
      ar: 'يبقى التنبيه ظاهراً طالما يوجد مريض واحد على الأقل حاجز ليوم الغد لم يُرسل له تذكير واتساب. اضغط «إرسال التذكيرات الآن» وأكمل القائمة وسيختفي التنبيه تلقائياً.',
      en: 'The banner stays visible until every patient booked for tomorrow has received a WhatsApp reminder. Select Send Reminders Now and complete the list to clear it.',
    },
  },
  {
    id: 'faq-lost-card',
    roles: ['reception', 'management'],
    question: {
      ar: 'أضاع المريض كارت العضوية الخاص به، ما التصرف الصحيح؟',
      en: 'A patient lost their membership card—what should I do?',
    },
    answer: {
      ar: 'افتح قسم «كروت العضوية» أو ملف المريض وألغِ الكارت المفقود فوراً حتى يصبح «ملغي»، ثم اربط كارتاً جديداً بحالة «متاح» بنفس ملف المريض.',
      en: 'Cancel the lost card immediately from Membership Cards or the patient profile, then link a new available card to the same patient file.',
    },
  },
  {
    id: 'faq-service-prices',
    roles: ['reception', 'clinical', 'management'],
    question: {
      ar: 'من يحق له تعديل أسعار الخدمات أو اعتماد خصومات خاصة؟',
      en: 'Who can change service prices or approve special discounts?',
    },
    answer: {
      ar: 'تعديل أسعار الخدمات متاح للإدارة فقط. ويمكن تطبيق الخصم على الفاتورة باستخدام كوبون فعّال أو بموافقة الإدارة.',
      en: 'Only management can edit service prices. Discounts on invoices require either an active coupon or management approval.',
    },
  },
  {
    id: 'faq-switch-branch',
    roles: ['reception', 'clinical', 'management', 'inventory'],
    question: {
      ar: 'كيف أنتقل للعمل على فرع آخر؟',
      en: 'How do I switch to another branch?',
    },
    answer: {
      ar: 'إذا كان حسابك مخصصاً لأكثر من فرع، استخدم قائمة اختيار الفرع أعلى الصفحة. على الهاتف تجدها أيضاً داخل قائمة «المزيد» على يمين الشاشة.',
      en: 'If your account covers multiple branches, use the branch selector in the top bar. On mobile, it is also inside the More menu on the right side.',
    },
  },
  {
    id: 'faq-offline',
    roles: ['reception', 'clinical', 'management', 'inventory'],
    question: {
      ar: 'ماذا أفعل عند ظهور رسالة انقطاع الاتصال؟',
      en: 'What should I do if the offline message appears?',
    },
    answer: {
      ar: 'انتظر عودة الاتصال بالإنترنت قبل إغلاق الصفحة أو إتمام عمليات الدفع وإصدار الفواتير للتأكد من حفظ جميع البيانات بشكل صحيح.',
      en: 'Wait for the connection to return before closing the page or completing payments and invoices so every record saves cleanly.',
    },
  },
  {
    id: 'faq-reports-pdf',
    roles: ['management'],
    question: {
      ar: 'هل يمكن طباعة أو مشاركة التقارير بصيغة جاهزة؟',
      en: 'Can I download reports in ready-to-share formats?',
    },
    answer: {
      ar: 'نعم، من صفحة «التقارير» يمكنك تنزيل أي تقرير بصيغة Excel منظمة أو ملف PDF مباشر يحمل اسم العيادة وشعارها وجداول واضحة جاهزة للطباعة أو المشاركة.',
      en: 'Yes. From the Reports screen you can download any report as a formatted Excel workbook or a direct PDF featuring the clinic name, logo, and clear tables.',
    },
  },
];

interface UserGuideViewProps {
  role: Role;
  allowedViews: Array<AppView | 'stocktake'>;
  onNavigate: (view: AppView | 'stocktake') => void;
}

export function UserGuideView({ role, allowedViews, onNavigate }: UserGuideViewProps) {
  const { lang } = useI18n();
  const isEn = lang === 'en';
  const pick = (b: BilingualText) => (isEn ? b.en : b.ar);

  const [roleFilter, setRoleFilter] = useState<GuideRoleFilter>(() => defaultFilterForRole(role));
  const [searchQuery, setSearchQuery] = useState('');
  const [openIds, setOpenIds] = useState<Set<string>>(() => {
    if (role === 'reception') return new Set(['getting-started', 'calendar-appointments', 'whatsapp-reminders']);
    if (role === 'doctor' || role === 'specialist') return new Set(['getting-started', 'clinical-care']);
    if (role === 'inventory') return new Set(['getting-started', 'inventory-stocktake']);
    return new Set(['getting-started', 'management-reports']);
  });
  const [openFaqIds, setOpenFaqIds] = useState<Set<string>>(() => new Set(['faq-forgot-password']));

  const allowedSet = useMemo(() => new Set(allowedViews), [allowedViews]);

  const filterTabs: Array<{ key: GuideRoleFilter; label: string }> = [
    { key: 'all', label: isEn ? 'All Topics' : 'الكل' },
    { key: 'reception', label: isEn ? 'Reception' : 'الاستقبال' },
    { key: 'clinical', label: isEn ? 'Doctors & Specialists' : 'الأطباء والأخصائيون' },
    { key: 'management', label: isEn ? 'Management' : 'الإدارة والفروع' },
    { key: 'inventory', label: isEn ? 'Inventory' : 'المخازن' },
  ];

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredSections = useMemo(() => {
    return GUIDE_SECTIONS.filter((sec) => {
      if (roleFilter !== 'all' && !sec.roles.includes(roleFilter)) return false;
      if (!normalizedQuery) return true;
      const haystack = [
        sec.title.ar,
        sec.title.en,
        sec.summary.ar,
        sec.summary.en,
        sec.tip?.ar ?? '',
        sec.tip?.en ?? '',
        ...sec.steps.flatMap((s) => [s.title.ar, s.title.en, s.detail.ar, s.detail.en]),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [roleFilter, normalizedQuery]);

  const filteredFaqs = useMemo(() => {
    return GUIDE_FAQS.filter((faq) => {
      if (roleFilter !== 'all' && !faq.roles.includes(roleFilter)) return false;
      if (!normalizedQuery) return true;
      const haystack = `${faq.question.ar} ${faq.question.en} ${faq.answer.ar} ${faq.answer.en}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [roleFilter, normalizedQuery]);

  const toggleSection = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleFaq = (id: string) => {
    setOpenFaqIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allVisibleExpanded =
    filteredSections.length > 0 && filteredSections.every((s) => openIds.has(s.id));

  const toggleExpandAll = () => {
    if (allVisibleExpanded) {
      setOpenIds(new Set());
    } else {
      setOpenIds(new Set(filteredSections.map((s) => s.id)));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="rosa-leaf-card bg-[#0B3F3A] px-6 py-6 text-white">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#B8CD34]">
              <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isEn ? 'Rosa Clinics Staff Handbook' : 'دليل موظفي عيادات روزا'}</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-[28px]">
              {isEn ? 'User Guide' : 'دليل الاستخدام'}
            </h1>
            <p className="text-sm leading-relaxed text-[#DCE7E3]">
              {isEn
                ? 'Clear, step-by-step instructions for every daily clinic task—from booking appointments and reception check-ins to membership cards, cash shifts, and reports.'
                : 'شرح مبسط وخطوات عملية لجميع مهام العمل اليومي داخل العيادة، من حجز المواعيد والاستقبال وتذكيرات واتساب إلى كروت العضوية والخزنة والتقارير.'}
            </p>
          </div>

          <div className="relative w-full lg:w-80">
            <Search
              className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7E79]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isEn ? 'Search the guide...' : 'ابحث في دليل الاستخدام...'}
              className="rosa-leaf-btn min-h-[44px] w-full bg-white ps-10 pe-10 text-sm text-[#0B3F3A] placeholder:text-[#6E7E79] focus:outline-none focus:ring-2 focus:ring-[#B8CD34]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={isEn ? 'Clear search' : 'مسح البحث'}
                className="absolute end-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center text-[#6E7E79] hover:text-[#0B3F3A] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Quick Start 3-Step Strip */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          {
            num: '01',
            title: isEn ? 'Sign in & update password' : 'الدخول وتحديث كلمة السر',
            desc: isEn
              ? 'Use the username from your manager and choose a private password on first entry.'
              : 'سجّل الدخول بحسابك الوظيفي واختر كلمة سر خاصة بك عند أول دخول.',
          },
          {
            num: '02',
            title: isEn ? 'Check branch & daily alerts' : 'راجع الفرع والتنبيهات اليومية',
            desc: isEn
              ? 'Confirm your active branch and clear tomorrow’s reminder banner or shortage alerts.'
              : 'تأكد من الفرع الحالي، وتابع تنبيه تذكيرات مواعيد الغد وإشعارات الجرس.',
          },
          {
            num: '03',
            title: isEn ? 'Protect records & sign out' : 'احفظ الخصوصية وسجّل الخروج',
            desc: isEn
              ? 'Keep WhatsApp messages non-medical and always sign out at the end of your shift.'
              : 'اجعل رسائل واتساب دون تفاصيل طبية وسجّل خروجك عند انتهاء الوردية.',
          },
        ].map((item) => (
          <div
            key={item.num}
            className="rosa-leaf-card border border-[#E2E7DC] bg-white p-4"
          >
            <div className="text-xs font-bold text-[#4E615C] tabular-nums">{item.num}</div>
            <h2 className="mt-1 text-sm font-bold text-[#0B3F3A]">{item.title}</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#4E615C]">{item.desc}</p>
          </div>
        ))}
      </section>

      {/* Role Filter Bar + Expand/Collapse Control */}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label={isEn ? 'Filter guide by role' : 'تصفية الدليل حسب الدور'}
          className="flex flex-wrap items-center gap-1.5"
        >
          {filterTabs.map((tab) => {
            const active = roleFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setRoleFilter(tab.key)}
                className={`rosa-leaf-btn min-h-[44px] px-4 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#B8CD34] text-[#0B3F3A]'
                    : 'border border-[#E2E7DC] bg-white text-[#4E615C] hover:border-[#0B3F3A] hover:text-[#0B3F3A]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {filteredSections.length > 0 && (
          <button
            type="button"
            onClick={toggleExpandAll}
            className="rosa-leaf-btn inline-flex min-h-[44px] shrink-0 items-center justify-center border border-[#E2E7DC] bg-white px-4 text-xs font-semibold text-[#0B3F3A] hover:border-[#0B3F3A] whitespace-nowrap cursor-pointer"
          >
            {allVisibleExpanded
              ? isEn
                ? 'Collapse All'
                : 'طي الكل'
              : isEn
                ? 'Expand All'
                : 'توسيع الكل'}
          </button>
        )}
      </section>

      {/* Guide Sections Accordion */}
      <section className="space-y-3">
        {filteredSections.length === 0 ? (
          <div className="rosa-leaf-card border border-[#E2E7DC] bg-white px-6 py-10 text-center">
            <p className="text-sm font-bold text-[#0B3F3A]">
              {isEn ? 'No matching guide topics found' : 'لا توجد موضوعات مطابقة للبحث'}
            </p>
            <p className="mt-1 text-xs text-[#6E7E79]">
              {isEn
                ? 'Try a different keyword or choose All Topics above.'
                : 'جرّب كلمة بحث أخرى أو اختر «الكل» لعرض جميع الأقسام.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setRoleFilter('all');
              }}
              className="rosa-leaf-btn mt-4 min-h-[44px] bg-[#0B3F3A] px-5 text-xs font-semibold text-white cursor-pointer"
            >
              {isEn ? 'Reset Filters' : 'عرض جميع الموضوعات'}
            </button>
          </div>
        ) : (
          filteredSections.map((sec, idx) => {
            const expanded = Boolean(normalizedQuery) || openIds.has(sec.id);
            const Icon = sec.icon;
            const canOpenTarget = sec.targetView && allowedSet.has(sec.targetView);

            return (
              <article
                key={sec.id}
                className="rosa-leaf-card overflow-hidden border border-[#E2E7DC] bg-white"
              >
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={`guide-panel-${sec.id}`}
                  onClick={() => toggleSection(sec.id)}
                  className="flex min-h-[68px] w-full items-center justify-between gap-4 px-5 py-4 text-start transition-colors hover:bg-[#F8F9F4] cursor-pointer"
                >
                  <div className="flex min-w-0 items-start gap-3.5">
                    <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECEFE3] text-[#0B3F3A]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-[#6E7E79] tabular-nums">
                        {String(idx + 1).padStart(2, '0')} · {sec.steps.length}{' '}
                        {isEn ? 'steps' : 'خطوات'}
                      </div>
                      <h2 className="text-base font-bold text-[#0B3F3A]">{pick(sec.title)}</h2>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#4E615C]">
                        {pick(sec.summary)}
                      </p>
                    </div>
                  </div>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center text-[#4E615C]">
                    {expanded ? (
                      <ChevronUp className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-5 w-5" aria-hidden="true" />
                    )}
                  </span>
                </button>

                {expanded && (
                  <div
                    id={`guide-panel-${sec.id}`}
                    className="border-t border-[#E2E7DC] bg-[#F8F9F4]/60 px-5 py-5 space-y-4"
                  >
                    <ol className="space-y-3">
                      {sec.steps.map((step, sIdx) => (
                        <li
                          key={step.title.en}
                          className="flex items-start gap-3 text-start"
                        >
                          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0B3F3A] text-[11px] font-bold text-white tabular-nums">
                            {sIdx + 1}
                          </span>
                          <div className="min-w-0 space-y-0.5">
                            <h3 className="text-sm font-bold text-[#0B3F3A]">
                              {pick(step.title)}
                            </h3>
                            <p className="text-xs leading-relaxed text-[#4E615C]">
                              {pick(step.detail)}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ol>

                    {sec.tip && (
                      <div className="rosa-leaf-sm border border-[#D8E2B0] bg-[#F5F8E2] px-4 py-3 text-xs leading-relaxed text-[#0B3F3A]">
                        <span className="font-bold">
                          {isEn ? 'Helpful reminder: ' : 'ملاحظة مهمة: '}
                        </span>
                        {pick(sec.tip)}
                      </div>
                    )}

                    {canOpenTarget && sec.targetView && sec.targetLabel && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => onNavigate(sec.targetView!)}
                          className="rosa-leaf-btn inline-flex min-h-[44px] items-center gap-2 bg-[#0B3F3A] px-4 text-xs font-bold text-white hover:bg-[#082F2B] cursor-pointer"
                        >
                          <span>{pick(sec.targetLabel)}</span>
                          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>

      {/* Role Responsibility Overview */}
      <section className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-[#0B3F3A]">
            {isEn ? 'Main Pages by Job Role' : 'الصفحات الرئيسية حسب الوظيفة'}
          </h2>
          <p className="mt-0.5 text-xs text-[#6E7E79]">
            {isEn
              ? 'Each team member sees only the pages needed for their daily work.'
              : 'تظهر لكل موظف الصفحات المناسبة لدوره فقط لضمان سهولة الاستخدام وحماية البيانات.'}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              roleTitle: isEn ? 'Reception' : 'الاستقبال',
              pages: isEn
                ? 'Appointments · Reception · Patients · Cash Drawer · Invoices · Member Cards'
                : 'المواعيد · الاستقبال · المرضى · الخزنة · الفواتير · كروت العضوية',
            },
            {
              roleTitle: isEn ? 'Doctor & Specialist' : 'الأطباء والأخصائيون',
              pages: isEn
                ? 'My Schedule · Patients · Sessions · Waitlist · Services · Devices'
                : 'مواعيدي · المرضى · الجلسات · الانتظار · الخدمات · الأجهزة',
            },
            {
              roleTitle: isEn ? 'Manager & Admin' : 'المدير والإدارة',
              pages: isEn
                ? 'Manager Hub · Reports · Appointments · Staff · Branches · Attendance'
                : 'لوحة المدير · التقارير · المواعيد · الموظفون · الفروع · الحضور',
            },
            {
              roleTitle: isEn ? 'Inventory' : 'المخازن',
              pages: isEn ? 'Inventory · Stock Count · Shortage Alerts' : 'المخازن · الجرد · تنبيهات النواقص',
            },
          ].map((item) => (
            <div
              key={item.roleTitle}
              className="rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] p-4 space-y-1.5"
            >
              <div className="text-sm font-bold text-[#0B3F3A]">{item.roleTitle}</div>
              <p className="text-xs leading-relaxed text-[#4E615C]">{item.pages}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ Section */}
      {filteredFaqs.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-5 w-5 text-[#0B3F3A]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#0B3F3A]">
              {isEn ? 'Frequently Asked Questions' : 'أسئلة شائعة'}
            </h2>
          </div>

          <div className="rosa-leaf-card divide-y divide-[#E2E7DC] overflow-hidden border border-[#E2E7DC] bg-white">
            {filteredFaqs.map((faq) => {
              const expanded = Boolean(normalizedQuery) || openFaqIds.has(faq.id);
              return (
                <div key={faq.id}>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => toggleFaq(faq.id)}
                    className="flex min-h-[52px] w-full items-center justify-between gap-3 px-5 py-3.5 text-start text-sm font-bold text-[#0B3F3A] hover:bg-[#F8F9F4] cursor-pointer"
                  >
                    <span>{pick(faq.question)}</span>
                    {expanded ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-[#4E615C]" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-[#4E615C]" aria-hidden="true" />
                    )}
                  </button>
                  {expanded && (
                    <div className="bg-[#F8F9F4]/60 px-5 pb-4 pt-1 text-xs leading-relaxed text-[#4E615C]">
                      {pick(faq.answer)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
