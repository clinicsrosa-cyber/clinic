export type AppLanguage = 'ar' | 'en';

export const LANG_STORAGE_KEY = 'rosa_lang_v1';

let currentLanguage: AppLanguage = readStoredLanguage();

export function readStoredLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'ar';
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    return raw === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
}

export function getCurrentLanguage(): AppLanguage {
  return currentLanguage;
}

export function setCurrentLanguage(lang: AppLanguage): void {
  currentLanguage = lang;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage errors (private mode / quota)
    }
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }
}

export function getDateLocale(lang: AppLanguage = currentLanguage): string {
  return lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
}

export function getCurrencyLabel(lang: AppLanguage = currentLanguage): string {
  return lang === 'ar' ? 'ج.م' : 'EGP';
}

export interface TranslationTree {
  meta: {
    appName: string;
    title: string;
    description: string;
    loading: string;
  };
  lang: {
    switchToEn: string;
    switchToAr: string;
    label: string;
    arabic: string;
    english: string;
    description: string;
  };
  common: {
    all: string;
    save: string;
    saving: string;
    saveChanges: string;
    cancel: string;
    close: string;
    edit: string;
    add: string;
    create: string;
    open: string;
    ok: string;
    confirm: string;
    active: string;
    inactive: string;
    protected: string;
    you: string;
    more: string;
    otherSections: string;
    logout: string;
    logoutNow: string;
    continueWork: string;
    noResults: string;
    closeAlert: string;
    wait: string;
    optional: string;
    backHome: string;
    reloadApp: string;
    unexpectedError: string;
    cannotDisplayPage: string;
    actions: string;
    status: string;
    notes: string;
    phone: string;
    email: string;
    branch: string;
    city: string;
    address: string;
    hours: string;
    rooms: string;
    price: string;
    duration: string;
    minutes: string;
    category: string;
    description: string;
    name: string;
    code: string;
    date: string;
    time: string;
    today: string;
    search: string;
  };
  nav: {
    dashboard: string;
    calendar: string;
    checkin: string;
    cards: string;
    services: string;
    packages: string;
    patients: string;
    leads: string;
    waitlist: string;
    finance: string;
    cash: string;
    reports: string;
    inventory: string;
    devices: string;
    hr: string;
    branches: string;
    staff: string;
    audit: string;
    settings: string;
  };
  shell: {
    searchPlaceholder: string;
    staffTag: string;
    notifications: string;
    notificationsCount: (count: number) => string;
    markAllRead: string;
    noAlerts: string;
    alertLate: string;
    alertAbsent: string;
    alertShortage: string;
    selectBranch: string;
    mainMenu: string;
    bottomNav: string;
    closeMenu: string;
    idleTitle: string;
    idleMessage: (seconds: number) => string;
    idleLogoutToast: string;
    offlineBanner: string;
  };
  roles: {
    system_admin: { label: string; description: string };
    branch_manager: { label: string; description: string };
    reception: { label: string; description: string };
    doctor: { label: string; description: string };
    specialist: { label: string; description: string };
    inventory: { label: string; description: string };
  };
  login: {
    welcome: string;
    subtitle: string;
    heading: string;
    subheading: string;
    formAria: string;
    methodAria: string;
    tabGoogle: string;
    tabPassword: string;
    continueGoogle: string;
    verifyingGoogle: string;
    googleHint: string;
    identifierLabel: string;
    identifierPlaceholder: string;
    passwordLabel: string;
    forgotPassword: string;
    sendingReset: string;
    showPassword: string;
    hidePassword: string;
    capsLockOn: string;
    signIn: string;
    signingIn: string;
    waitSeconds: (seconds: number) => string;
    footer: string;
    errIdentifierRequired: string;
    errEmailInvalid: string;
    errUsernameInvalid: string;
    errPasswordRequired: string;
    errPasswordMin: string;
    errInvalidCreds: string;
    errCooldown: (seconds: number) => string;
    errTooManyAttempts: (seconds: number, attempts: number) => string;
    errResetIdentifierRequired: string;
    errResetUsername: string;
    rejNotRegistered: string;
    rejInvalidAdmin: string;
    rejEmailUnverified: string;
    rejInactive: string;
    rejPermissionError: string;
    rejNotRegisteredDescProd: string;
    rejNotRegisteredDescDev: string;
    rejInvalidAdminDescProd: string;
    rejInvalidAdminDescDev: string;
    rejEmailUnverifiedDesc: string;
    rejInactiveDesc: string;
    rejPermissionDescProd: string;
    rejPermissionDescDev: string;
    currentValues: string;
    copy: string;
    copied: string;
    accountId: string;
    database: string;
    docPath: string;
    openConsole: string;
    devPreviewTitle: string;
    devRoleLabel: string;
    devEnterAs: (role: string) => string;
  };
  forcePassword: {
    title: string;
    subtitle: (name: string) => string;
    sectionAria: string;
    newPasswordLabel: string;
    newPasswordPlaceholder: string;
    confirmPasswordLabel: string;
    confirmPasswordPlaceholder: string;
    showPassword: string;
    hidePassword: string;
    showConfirm: string;
    hideConfirm: string;
    submit: string;
    submitting: string;
    minError: string;
    mismatchError: string;
    genericError: string;
  };
  dashboard: {
    eyebrowAll: string;
    eyebrowBranch: string;
    title: string;
    periodAria: string;
    periodDay: string;
    periodWeek: string;
    periodMonth: string;
    captionDay: string;
    captionWeek: string;
    captionMonth: string;
    metricsAria: string;
    totalIncome: string;
    expenses: string;
    net: string;
    netCaption: string;
    patients: string;
    activePatientsSub: (count: string) => string;
    overdueInstallments: string;
    overdueCountSub: (count: string) => string;
    noOverdue: string;
    branchesPerformanceAria: string;
    branchesTitle: string;
    branchesSubtitle: (period: string, count: number) => string;
    emptyBranchesTitle: string;
    emptyBranchesDesc: string;
    income: string;
    patientsCount: string;
    attendanceRate: string;
    appointmentsRatio: (attended: number, total: number) => string;
    noAppointmentsPeriod: string;
    serviceRating: string;
    ratingsCount: (count: string) => string;
    noRatingYet: string;
    openBranch: string;
  };
  staff: {
    title: string;
    subtitle: (count: number, branchOnly: boolean) => string;
    createBtn: string;
    colEmployee: string;
    colUsername: string;
    colRole: string;
    colBranch: string;
    colStatus: string;
    colActions: string;
    pendingPasswordChange: string;
    deactivate: string;
    activate: string;
    empty: string;
    createModalTitle: string;
    editModalTitle: string;
    fullName: string;
    fullNamePlaceholder: string;
    username: string;
    usernameHint: string;
    tempPassword: string;
    tempPasswordPlaceholder: string;
    tempPasswordHint: string;
    role: string;
    branch: string;
    phoneOptional: string;
    specialtyOptional: string;
    specialty: string;
    activeCheckbox: string;
    creating: string;
    createAccountSubmit: string;
    errCreate: string;
    errEdit: string;
    errReview: string;
  };
  settings: {
    title: string;
    subtitle: (envLabel: string) => string;
    envProd: string;
    envSandbox: string;
    languageSection: string;
    languageHint: string;
    operationalSection: string;
    centerName: string;
    licenseNo: string;
    taxId: string;
    workDayStart: string;
    workDayEnd: string;
    slotDuration: string;
    minutesOption: (n: number) => string;
    securitySection: string;
    idleTimeout: string;
    whatsappSender: string;
    enforce2FA: string;
    enforceBranchIsolation: string;
    resetSandbox: string;
    saveSettings: string;
    reviewError: string;
    dbSectionTitle: string;
    dbSectionDesc: string;
  };
  branches: {
    title: string;
    subtitle: (count: number) => string;
    addBtn: string;
    roomsCount: (count: number) => string;
    addModalTitle: string;
    editModalTitle: string;
    branchName: string;
    branchCode: string;
    roomsLabel: string;
    hoursLabel: string;
    activeLabel: string;
    saveBranch: string;
  };
  services: {
    title: string;
    subtitle: string;
    addBtn: string;
    editModalTitle: string;
    addModalTitle: string;
    catNutrition: string;
    catPhysio: string;
    catDevices: string;
    serviceName: string;
    durationMin: string;
    priceEgp: string;
    activeLabel: string;
    empty: string;
    readOnlyHint: string;
    saveService: string;
    noResults: string;
  };
  calendar: {
    title: string;
    newBooking: string;
    prevDay: string;
    nextDay: string;
    today: string;
    appointmentsCount: (count: number) => string;
    emptyTitle: string;
    emptyDesc: string;
    statusBooked: string;
    statusArrived: string;
    statusInSession: string;
    statusCompleted: string;
    statusCancelled: string;
    statusNoShow: string;
    openPatientFile: string;
    room: string;
    specialist: string;
    checkIn: string;
    startSession: string;
    completeSession: string;
    cancelBooking: string;
    noShow: string;
  };
  patients: {
    title: string;
    subtitle: (count: number) => string;
    addBtn: string;
    searchPlaceholder: string;
    duplicatesBanner: (count: number) => string;
    colPatient: string;
    colFileNo: string;
    colPhone: string;
    colGender: string;
    colBranch: string;
    colSource: string;
    colConsent: string;
    male: string;
    female: string;
    signed: string;
    missing: string;
    empty: string;
    openFile: string;
    whatsappConsent: string;
    sendWhatsApp: string;
  };
  pwa: {
    installBtn: string;
    guideTitle: string;
    guideSubtitle: string;
    iosStep1: string;
    iosStep2: string;
    iosStep3: string;
    desktopStep1: string;
    desktopStep2: string;
  };
}

export const TRANSLATIONS: Record<AppLanguage, TranslationTree> = {
  ar: {
    meta: {
      appName: 'عيادات روزا',
      title: 'عيادات روزا',
      description: 'نظام عيادات روزا لإدارة الفروع والمواعيد والمرضى والفواتير والمصروفات وتقييم الخدمة.',
      loading: 'جاري تحميل عيادات روزا...',
    },
    lang: {
      switchToEn: 'English',
      switchToAr: 'العربية',
      label: 'اللغة',
      arabic: 'العربية',
      english: 'English',
      description: 'اختر لغة عرض الواجهة واتجاه الصفحات (من اليمين لليسار أو من اليسار لليمين).',
    },
    common: {
      all: 'الكل',
      save: 'حفظ',
      saving: 'جاري الحفظ...',
      saveChanges: 'حفظ التعديلات',
      cancel: 'إلغاء',
      close: 'إغلاق',
      edit: 'تعديل',
      add: 'إضافة',
      create: 'إنشاء',
      open: 'فتح',
      ok: 'حسناً',
      confirm: 'تأكيد',
      active: 'نشط',
      inactive: 'موقوف',
      protected: 'محمي',
      you: 'أنت',
      more: 'المزيد',
      otherSections: 'أقسام أخرى',
      logout: 'تسجيل الخروج',
      logoutNow: 'خروج الآن',
      continueWork: 'متابعة العمل',
      noResults: 'لا توجد نتائج مطابقة.',
      closeAlert: 'إغلاق التنبيه',
      wait: 'انتظر',
      optional: 'اختياري',
      backHome: 'العودة للرئيسية',
      reloadApp: 'إعادة تحميل التطبيق',
      unexpectedError: 'حدث خطأ غير متوقع.',
      cannotDisplayPage: 'تعذر عرض هذه الصفحة',
      actions: 'إجراءات',
      status: 'الحالة',
      notes: 'ملاحظات',
      phone: 'الهاتف',
      email: 'البريد الإلكتروني',
      branch: 'الفرع',
      city: 'المدينة',
      address: 'العنوان',
      hours: 'مواعيد العمل',
      rooms: 'الغرف',
      price: 'السعر',
      duration: 'المدة',
      minutes: 'دقيقة',
      category: 'التصنيف',
      description: 'الوصف',
      name: 'الاسم',
      code: 'الكود',
      date: 'التاريخ',
      time: 'الوقت',
      today: 'اليوم',
      search: 'بحث',
    },
    nav: {
      dashboard: 'لوحة المدير',
      calendar: 'التقويم',
      checkin: 'الاستقبال',
      cards: 'تصميم وطباعة الكروت',
      services: 'الخدمات',
      packages: 'الباقات والعروض',
      patients: 'المرضى',
      leads: 'العملاء',
      waitlist: 'الانتظار',
      finance: 'الفواتير',
      cash: 'الخزنة',
      reports: 'التقارير',
      inventory: 'المخازن',
      devices: 'الأجهزة والصيانة',
      hr: 'الدوام والعمولات',
      branches: 'الفروع',
      staff: 'الموظفون',
      audit: 'سجل العمليات',
      settings: 'الإعدادات',
    },
    shell: {
      searchPlaceholder: 'بحث عن مريض أو رقم ملف...',
      staffTag: 'موظف',
      notifications: 'الإشعارات والتنبيهات',
      notificationsCount: (n) => `الإشعارات (${n})`,
      markAllRead: 'تحديد الكل كمقروء',
      noAlerts: 'لا توجد تنبيهات للتأخير أو الغياب أو النواقص حالياً.',
      alertLate: 'تأخير',
      alertAbsent: 'غياب',
      alertShortage: 'نقص مخزون',
      selectBranch: 'اختيار الفرع',
      mainMenu: 'القائمة الرئيسية',
      bottomNav: 'التنقل السفلي',
      closeMenu: 'إغلاق القائمة',
      idleTitle: 'تنبيه خمول الجلسة',
      idleMessage: (s) => `سيتم تسجيل الخروج تلقائياً لحماية البيانات خلال ${s} ثانية.`,
      idleLogoutToast: 'تم تسجيل الخروج تلقائياً لحماية البيانات.',
      offlineBanner: 'وضع عدم الاتصال — يتم عرض البيانات المحفوظة مؤقتاً.',
    },
    roles: {
      system_admin: {
        label: 'مدير نظام',
        description: 'صلاحيات كاملة على الفروع والموظفين والإعدادات والملفات الطبية والأرباح وسجل العمليات.',
      },
      branch_manager: {
        label: 'مدير فرع',
        description: 'إدارة فرعه فقط، موظفي الفرع، الأرباح والعمولات الخاصة بالفرع، وسجل العمليات.',
      },
      reception: {
        label: 'استقبال',
        description: 'التقويم والحجز السريع، تسجيل المرضى ودمج المكرر وتوقيع الإقرارات دون التاريخ الطبي الحساس.',
      },
      doctor: {
        label: 'طبيب',
        description: 'الوصول الكامل للتاريخ الطبي، الأدوية الحالية، الموانع الطبية، الإقرارات وجدول المواعيد.',
      },
      specialist: {
        label: 'أخصائي',
        description: 'متابعة الجلسات، قراءة وتحديث الملف الطبي والموانع وتوقيع الإقرارات الخاصة بالخدمة.',
      },
      inventory: {
        label: 'مخزن',
        description: 'إدارة الأصناف والتشغيلات والموردين دون صلاحية الاطلاع على الملفات الطبية أو الأرباح.',
      },
    },
    login: {
      welcome: 'مرحباً بعودتك',
      subtitle: 'بوابة الدخول الخاصة بفريق عمل عيادات روزا.',
      heading: 'تسجيل الدخول',
      subheading: 'استخدم حسابك المعتمد للوصول إلى فرعك.',
      formAria: 'نموذج تسجيل الدخول',
      methodAria: 'طريقة تسجيل الدخول',
      tabGoogle: 'حساب Google',
      tabPassword: 'اسم المستخدم وكلمة السر',
      continueGoogle: 'المتابعة بحساب Google',
      verifyingGoogle: 'جاري التحقق من الحساب...',
      googleHint: 'سيتم توجيهك تلقائياً إلى لوحة فرعك بعد التحقق.',
      identifierLabel: 'اسم المستخدم أو البريد الإلكتروني',
      identifierPlaceholder: 'sara_agami',
      passwordLabel: 'كلمة المرور',
      forgotPassword: 'نسيت كلمة السر',
      sendingReset: 'جاري الإرسال...',
      showPassword: 'إظهار كلمة المرور',
      hidePassword: 'إخفاء كلمة المرور',
      capsLockOn: 'مفتاح الأحرف الكبيرة (Caps Lock) مفعّل.',
      signIn: 'دخول',
      signingIn: 'جاري تسجيل الدخول...',
      waitSeconds: (s) => `انتظر ${s} ثانية`,
      footer: 'الدخول مخصص لفريق عمل عيادات روزا المعتمد فقط.',
      errIdentifierRequired: 'يرجى إدخال اسم المستخدم أو البريد الإلكتروني.',
      errEmailInvalid: 'صيغة البريد الإلكتروني غير صحيحة.',
      errUsernameInvalid: 'اسم المستخدم غير صالح (3 إلى 32 حرفاً إنجليزياً أو أرقاماً أو _ أو -).',
      errPasswordRequired: 'يرجى إدخال كلمة المرور.',
      errPasswordMin: 'كلمة المرور يجب ألا تقل عن 8 أحرف.',
      errInvalidCreds: 'اسم المستخدم أو كلمة المرور غير صحيحة.',
      errCooldown: (s) => `تم إيقاف المحاولات مؤقتاً لحماية الحساب. يرجى الانتظار ${s} ثانية.`,
      errTooManyAttempts: (s, a) => `تم إيقاف المحاولات لمدة ${s} ثانية بعد ${a} محاولات غير صحيحة.`,
      errResetIdentifierRequired: 'أدخل البريد الإلكتروني أو اسم المستخدم أولاً.',
      errResetUsername: 'حسابات الموظفين باسم المستخدم يتم إعادة تعيين كلمة السر لها عن طريق مدير العيادة.',
      rejNotRegistered: 'هذا الحساب غير مفعّل للدخول بعد',
      rejInvalidAdmin: 'تعذر التحقق من صلاحيات الحساب',
      rejEmailUnverified: 'يرجى تأكيد البريد الإلكتروني أولاً',
      rejInactive: 'هذا الحساب موقوف حالياً',
      rejPermissionError: 'تعذر الاتصال بخدمة التحقق حالياً',
      rejNotRegisteredDescProd: 'تواصل مع إدارة العيادة لإضافة حسابك وتحديد فرعك، ويمكنك نسخ معرّف الحساب أدناه.',
      rejNotRegisteredDescDev: 'الحساب غير مضاف في قائمة الموظفين أو مديري النظام بعد. استخدم البيانات أدناه لإتمام الإعداد.',
      rejInvalidAdminDescProd: 'يرجى التواصل مع إدارة العيادة لمراجعة صلاحيات الحساب.',
      rejInvalidAdminDescDev: 'تحقق من صحة قيم الحقول في سجل مدير النظام.',
      rejEmailUnverifiedDesc: 'افتح رسالة التفعيل المرسلة إلى بريدك الإلكتروني ثم أعد المحاولة.',
      rejInactiveDesc: 'تواصل مع إدارة العيادة لإعادة تفعيل حسابك.',
      rejPermissionDescProd: 'يرجى المحاولة بعد قليل أو التواصل مع إدارة العيادة.',
      rejPermissionDescDev: 'تعذر قراءة الصلاحيات. أعد المحاولة.',
      currentValues: 'القيم الحالية:',
      copy: 'نسخ',
      copied: 'تم النسخ',
      accountId: 'معرّف الحساب',
      database: 'قاعدة البيانات',
      docPath: 'مسار الوثيقة',
      openConsole: 'فتح وحدة التحكم',
      devPreviewTitle: 'معاينة الأدوار (بيئة المراجعة فقط)',
      devRoleLabel: 'اختيار الدور للمعاينة',
      devEnterAs: (role) => `الدخول كـ ${role}`,
    },
    forcePassword: {
      title: 'تغيير كلمة السر مطلوب',
      subtitle: (name) => `مرحباً ${name}. لحماية حسابك، يرجى تعيين كلمة سر خاصة بك قبل الدخول إلى النظام.`,
      sectionAria: 'تعيين كلمة السر الجديدة',
      newPasswordLabel: 'كلمة السر الجديدة',
      newPasswordPlaceholder: '8 أحرف على الأقل',
      confirmPasswordLabel: 'تأكيد كلمة السر الجديدة',
      confirmPasswordPlaceholder: 'أعد كتابة كلمة السر',
      showPassword: 'إظهار كلمة السر',
      hidePassword: 'إخفاء كلمة السر',
      showConfirm: 'إظهار تأكيد كلمة السر',
      hideConfirm: 'إخفاء تأكيد كلمة السر',
      submit: 'حفظ ومتابعة الدخول',
      submitting: 'جاري حفظ كلمة السر...',
      minError: 'كلمة السر الجديدة يجب ألا تقل عن 8 أحرف.',
      mismatchError: 'كلمتا السر غير متطابقتين.',
      genericError: 'تعذر تحديث كلمة السر.',
    },
    dashboard: {
      eyebrowAll: 'ملخص جميع الفروع',
      eyebrowBranch: 'ملخص الفرع',
      title: 'لوحة المدير',
      periodAria: 'الفترة الزمنية',
      periodDay: 'يوم',
      periodWeek: 'أسبوع',
      periodMonth: 'شهر',
      captionDay: 'اليوم',
      captionWeek: 'آخر 7 أيام',
      captionMonth: 'آخر 30 يوماً',
      metricsAria: 'المؤشرات المالية والتشغيلية',
      totalIncome: 'إجمالي الدخل',
      expenses: 'المصروفات',
      net: 'الصافي',
      netCaption: 'الدخل مطروحاً منه المصروفات',
      patients: 'المرضى',
      activePatientsSub: (c) => `من أصل ${c} نشط`,
      overdueInstallments: 'الأقساط المتأخرة',
      overdueCountSub: (c) => `${c} قسط مستحق`,
      noOverdue: 'لا توجد أقساط متأخرة',
      branchesPerformanceAria: 'أداء الفروع',
      branchesTitle: 'الفروع',
      branchesSubtitle: (p, n) => `مقارنة الأداء خلال ${p} · ${n} فرع`,
      emptyBranchesTitle: 'لا توجد فروع مسجلة بعد',
      emptyBranchesDesc: 'عند إضافة الفروع ستظهر هنا مقارنات الدخل والحضور والتقييم لكل فرع.',
      income: 'الدخل',
      patientsCount: 'عدد المرضى',
      attendanceRate: 'نسبة الحضور',
      appointmentsRatio: (a, t) => `${a} من ${t} موعد`,
      noAppointmentsPeriod: 'لا توجد مواعيد في هذه الفترة',
      serviceRating: 'تقييم الخدمة',
      ratingsCount: (c) => `${c} تقييم`,
      noRatingYet: 'لا يوجد تقييم بعد',
      openBranch: 'فتح صفحات الفرع',
    },
    staff: {
      title: 'الموظفون',
      subtitle: (count, branchOnly) =>
        `${count} موظف${branchOnly ? ' في فرعك' : ''} — يُنشأ الحساب باسم مستخدم وكلمة سر مؤقتة تتغير عند أول دخول.`,
      createBtn: 'إنشاء حساب موظف',
      colEmployee: 'الموظف',
      colUsername: 'اسم الدخول',
      colRole: 'الدور',
      colBranch: 'الفرع',
      colStatus: 'الحالة',
      colActions: 'إجراءات',
      pendingPasswordChange: 'بانتظار تغيير كلمة السر',
      deactivate: 'إيقاف',
      activate: 'تفعيل',
      empty: 'لا يوجد موظفون مطابقون لهذا التصفية.',
      createModalTitle: 'إنشاء حساب موظف جديد',
      editModalTitle: 'تعديل بيانات الموظف',
      fullName: 'الاسم الكامل',
      fullNamePlaceholder: 'مثال: سارة محمود',
      username: 'اسم المستخدم',
      usernameHint: 'حروف إنجليزية صغيرة، أرقام، _ أو - (3 إلى 32 حرفاً).',
      tempPassword: 'كلمة السر المؤقتة',
      tempPasswordPlaceholder: '8 أحرف على الأقل',
      tempPasswordHint: 'سيُجبر الموظف على تغييرها في أول دخول.',
      role: 'الدور الوظيفي',
      branch: 'الفرع',
      phoneOptional: 'الهاتف (اختياري)',
      specialtyOptional: 'التخصص (اختياري)',
      specialty: 'التخصص',
      activeCheckbox: 'الحساب نشط (إلغاء التفعيل يمنع الدخول فوراً)',
      creating: 'جاري الإنشاء...',
      createAccountSubmit: 'إنشاء الحساب',
      errCreate: 'تعذر إنشاء الحساب.',
      errEdit: 'تعذر حفظ تعديلات الموظف. تحقق من الصلاحيات.',
      errReview: 'راجع بيانات الموظف.',
    },
    settings: {
      title: 'إعدادات المركز',
      subtitle: (env) => `العملة: جنيه مصري (تُحفظ المبالغ بالقروش كأعداد صحيحة) · البيئة: ${env}`,
      envProd: 'الإنتاج (Firestore)',
      envSandbox: 'تجريبية منفصلة (Sandbox)',
      languageSection: 'لغة الواجهة',
      languageHint: 'تبديل فوري بين العربية (RTL) والإنجليزية (LTR) مع حفظ تفضيلك على هذا الجهاز.',
      operationalSection: 'الهوية التشغيلية ومواعيد العمل',
      centerName: 'اسم المركز',
      licenseNo: 'رقم الترخيص الطبي',
      taxId: 'الرقم الضريبي',
      workDayStart: 'بداية يوم العمل',
      workDayEnd: 'نهاية يوم العمل',
      slotDuration: 'مدة خانة التقويم',
      minutesOption: (n) => `${n} دقيقة`,
      securitySection: 'سياسات الأمان والجلسات',
      idleTimeout: 'الخروج التلقائي عند الخمول (دقائق)',
      whatsappSender: 'اسم مرسل واتساب',
      enforce2FA: 'سياسة التحقق بخطوتين للمديرين (تُدار حالياً عبر حساب Google نفسه)',
      enforceBranchIsolation: 'عزل البيانات بين الفروع لغير مدير النظام',
      resetSandbox: 'إعادة ضبط البيانات التجريبية',
      saveSettings: 'حفظ الإعدادات',
      reviewError: 'راجع القيم المدخلة.',
      dbSectionTitle: 'هيكلة قاعدة البيانات الموثقة',
      dbSectionDesc: 'كل سجل يتضمن branchId وتواريخ الخادم ومنشئ السجل.',
    },
    branches: {
      title: 'الفروع',
      subtitle: (n) => `${n} فرع مسجل · يمكنك إدارة بيانات الفروع وأرقام التواصل والغرف.`,
      addBtn: 'إضافة فرع',
      roomsCount: (n) => `${n} غرفة`,
      addModalTitle: 'إضافة فرع جديد',
      editModalTitle: 'تعديل بيانات الفرع',
      branchName: 'اسم الفرع',
      branchCode: 'كود الفرع',
      roomsLabel: 'عدد الغرف',
      hoursLabel: 'مواعيد العمل',
      activeLabel: 'الفرع نشط',
      saveBranch: 'حفظ الفرع',
    },
    services: {
      title: 'الخدمات والأسعار',
      subtitle: 'إدارة قائمة الخدمات ومدة الجلسات والأسعار المعتمدة.',
      addBtn: 'إضافة خدمة',
      editModalTitle: 'تعديل الخدمة',
      addModalTitle: 'إضافة خدمة جديدة',
      catNutrition: 'تغذية وتخسيس',
      catPhysio: 'علاج طبيعي',
      catDevices: 'أجهزة ونحت',
      serviceName: 'اسم الخدمة',
      durationMin: 'المدة (دقيقة)',
      priceEgp: 'السعر (ج.م)',
      activeLabel: 'الخدمة متاحة للحجز',
      empty: 'لا توجد خدمات مطابقة.',
      readOnlyHint: 'تعديل الأسعار متاح للإدارة فقط.',
      saveService: 'حفظ الخدمة',
      noResults: 'لا توجد خدمات مطابقة لهذا التصنيف.',
    },
    calendar: {
      title: 'التقويم والمواعيد',
      newBooking: 'حجز جديد',
      prevDay: 'اليوم السابق',
      nextDay: 'اليوم التالي',
      today: 'اليوم',
      appointmentsCount: (n) => `${n} موعد`,
      emptyTitle: 'لا توجد مواعيد في هذا اليوم',
      emptyDesc: 'ابدأ بإضافة حجز جديد للمريض.',
      statusBooked: 'محجوز',
      statusArrived: 'حضر',
      statusInSession: 'بالجلسة',
      statusCompleted: 'مكتمل',
      statusCancelled: 'ملغي',
      statusNoShow: 'لم يحضر',
      openPatientFile: 'فتح ملف المريض',
      room: 'الغرفة',
      specialist: 'الأخصائي',
      checkIn: 'تسجيل وصول',
      startSession: 'بدء الجلسة',
      completeSession: 'إنهاء الجلسة',
      cancelBooking: 'إلغاء',
      noShow: 'غياب',
    },
    patients: {
      title: 'المرضى',
      subtitle: (n) => `${n} ملف مريض نشط`,
      addBtn: 'مريض جديد',
      searchPlaceholder: 'بحث بالاسم أو الهاتف أو رقم الملف...',
      duplicatesBanner: (n) => `تم رصد ${n} مجموعة محتملة من الملفات المكررة.`,
      colPatient: 'المريض',
      colFileNo: 'رقم الملف',
      colPhone: 'الهاتف',
      colGender: 'النوع',
      colBranch: 'الفرع',
      colSource: 'المصدر / العرض',
      colConsent: 'الإقرار',
      male: 'ذكر',
      female: 'أنثى',
      signed: 'موقّع',
      missing: 'غير موقّع',
      empty: 'لا يوجد مرضى مطابقون.',
      openFile: 'فتح الملف',
      whatsappConsent: 'موافقة واتساب',
      sendWhatsApp: 'واتساب',
    },
    pwa: {
      installBtn: 'تثبيت التطبيق',
      guideTitle: 'تثبيت التطبيق على الجهاز',
      guideSubtitle: 'يعمل كتطبيق مستقل لسرعة الوصول من الشاشة الرئيسية.',
      iosStep1: '1. اضغط على زر مشاركة (Share) في شريط Safari.',
      iosStep2: '2. اختر إضافة إلى الشاشة الرئيسية.',
      iosStep3: '3. اضغط إضافة ليظهر التطبيق على شاشتك.',
      desktopStep1: '1. من قائمة المتصفح، اختر تثبيت التطبيق أو أيقونة التثبيت في شريط العنوان.',
      desktopStep2: '2. وافق على التثبيت ليفتح التطبيق مباشرة من جهازك.',
    },
  },
  en: {
    meta: {
      appName: 'Rosa Clinics',
      title: 'Rosa Clinics',
      description: 'Rosa Clinics system for managing branches, appointments, patients, billing, expenses, and service ratings.',
      loading: 'Loading Rosa Clinics...',
    },
    lang: {
      switchToEn: 'English',
      switchToAr: 'العربية',
      label: 'Language',
      arabic: 'العربية',
      english: 'English',
      description: 'Switch the interface language and page direction (RTL / LTR).',
    },
    common: {
      all: 'All',
      save: 'Save',
      saving: 'Saving...',
      saveChanges: 'Save Changes',
      cancel: 'Cancel',
      close: 'Close',
      edit: 'Edit',
      add: 'Add',
      create: 'Create',
      open: 'Open',
      ok: 'OK',
      confirm: 'Confirm',
      active: 'Active',
      inactive: 'Inactive',
      protected: 'Protected',
      you: 'You',
      more: 'More',
      otherSections: 'More Sections',
      logout: 'Sign Out',
      logoutNow: 'Sign Out Now',
      continueWork: 'Continue Working',
      noResults: 'No matching results found.',
      closeAlert: 'Dismiss alert',
      wait: 'Wait',
      optional: 'Optional',
      backHome: 'Back to Home',
      reloadApp: 'Reload App',
      unexpectedError: 'An unexpected error occurred.',
      cannotDisplayPage: 'Unable to display this page',
      actions: 'Actions',
      status: 'Status',
      notes: 'Notes',
      phone: 'Phone',
      email: 'Email',
      branch: 'Branch',
      city: 'City',
      address: 'Address',
      hours: 'Working Hours',
      rooms: 'Rooms',
      price: 'Price',
      duration: 'Duration',
      minutes: 'min',
      category: 'Category',
      description: 'Description',
      name: 'Name',
      code: 'Code',
      date: 'Date',
      time: 'Time',
      today: 'Today',
      search: 'Search',
    },
    nav: {
      dashboard: 'Dashboard',
      calendar: 'Calendar',
      checkin: 'Reception',
      cards: 'Membership Cards',
      services: 'Services',
      packages: 'Packages & Offers',
      patients: 'Patients',
      leads: 'Leads',
      waitlist: 'Waitlist',
      finance: 'Invoices',
      cash: 'Treasury',
      reports: 'Reports',
      inventory: 'Inventory',
      devices: 'Devices & Maint.',
      hr: 'HR & Commissions',
      branches: 'Branches',
      staff: 'Staff',
      audit: 'Audit Log',
      settings: 'Settings',
    },
    shell: {
      searchPlaceholder: 'Search patient or file no...',
      staffTag: 'Staff',
      notifications: 'Notifications & Alerts',
      notificationsCount: (n) => `Notifications (${n})`,
      markAllRead: 'Mark all read',
      noAlerts: 'No late, absence, or stock shortage alerts right now.',
      alertLate: 'Late',
      alertAbsent: 'Absent',
      alertShortage: 'Low Stock',
      selectBranch: 'Select branch',
      mainMenu: 'Main menu',
      bottomNav: 'Bottom navigation',
      closeMenu: 'Close menu',
      idleTitle: 'Session Idle Warning',
      idleMessage: (s) => `You will be signed out automatically to protect clinic data in ${s} seconds.`,
      idleLogoutToast: 'Signed out automatically due to inactivity.',
      offlineBanner: 'Offline mode — displaying cached data temporarily.',
    },
    roles: {
      system_admin: {
        label: 'System Admin',
        description: 'Full access across branches, staff, settings, medical records, financials, and audit logs.',
      },
      branch_manager: {
        label: 'Branch Manager',
        description: 'Manages own branch, branch staff, profits/commissions, and branch audit log.',
      },
      reception: {
        label: 'Reception',
        description: 'Calendar booking, patient registration, merging duplicates, and consents without sensitive medical history.',
      },
      doctor: {
        label: 'Doctor',
        description: 'Full access to medical history, medications, contraindications, consents, and appointments.',
      },
      specialist: {
        label: 'Specialist',
        description: 'Follows sessions, views and updates clinical notes/contraindications, and signs service consents.',
      },
      inventory: {
        label: 'Inventory',
        description: 'Manages stock items, batches, and suppliers without access to medical files or profits.',
      },
    },
    login: {
      welcome: 'Welcome Back',
      subtitle: 'Staff sign-in portal for Rosa Clinics.',
      heading: 'Sign In',
      subheading: 'Use your authorized account to access your branch.',
      formAria: 'Sign in form',
      methodAria: 'Sign in method',
      tabGoogle: 'Google Account',
      tabPassword: 'Username & Password',
      continueGoogle: 'Continue with Google',
      verifyingGoogle: 'Verifying account...',
      googleHint: 'You will be directed to your branch dashboard after verification.',
      identifierLabel: 'Username or Email',
      identifierPlaceholder: 'sara_agami',
      passwordLabel: 'Password',
      forgotPassword: 'Forgot password',
      sendingReset: 'Sending...',
      showPassword: 'Show password',
      hidePassword: 'Hide password',
      capsLockOn: 'Caps Lock is on.',
      signIn: 'Sign In',
      signingIn: 'Signing in...',
      waitSeconds: (s) => `Wait ${s}s`,
      footer: 'Access is restricted to authorized Rosa Clinics staff only.',
      errIdentifierRequired: 'Please enter your username or email.',
      errEmailInvalid: 'Please enter a valid email address.',
      errUsernameInvalid: 'Invalid username (3–32 lowercase letters, numbers, _ or -).',
      errPasswordRequired: 'Please enter your password.',
      errPasswordMin: 'Password must be at least 8 characters.',
      errInvalidCreds: 'Invalid username or password.',
      errCooldown: (s) => `Attempts paused for security. Please wait ${s} seconds.`,
      errTooManyAttempts: (s, a) => `Sign-in paused for ${s} seconds after ${a} failed attempts.`,
      errResetIdentifierRequired: 'Enter your email or username first.',
      errResetUsername: 'Username staff accounts must contact the clinic manager to reset their password.',
      rejNotRegistered: 'Account not activated yet',
      rejInvalidAdmin: 'Unable to verify account permissions',
      rejEmailUnverified: 'Please verify your email first',
      rejInactive: 'This account is currently suspended',
      rejPermissionError: 'Unable to reach verification service',
      rejNotRegisteredDescProd: 'Contact clinic management to activate your account and assign your branch. You can copy your Account ID below.',
      rejNotRegisteredDescDev: 'Account is not registered in staff or systemAdmins yet. Use the details below to complete setup.',
      rejInvalidAdminDescProd: 'Please contact clinic management to review your account permissions.',
      rejInvalidAdminDescDev: 'Check field values in the system admin document.',
      rejEmailUnverifiedDesc: 'Open the verification email sent to your inbox and try again.',
      rejInactiveDesc: 'Contact clinic management to reactivate your account.',
      rejPermissionDescProd: 'Please try again shortly or contact clinic management.',
      rejPermissionDescDev: 'Could not read permissions. Please retry.',
      currentValues: 'Current values:',
      copy: 'Copy',
      copied: 'Copied',
      accountId: 'Account ID',
      database: 'Database',
      docPath: 'Document Path',
      openConsole: 'Open Console',
      devPreviewTitle: 'Role Preview (Review Env Only)',
      devRoleLabel: 'Select preview role',
      devEnterAs: (role) => `Enter as ${role}`,
    },
    forcePassword: {
      title: 'Password Change Required',
      subtitle: (name) => `Hello ${name}. For your security, please set a personal password before accessing the system.`,
      sectionAria: 'Set new password',
      newPasswordLabel: 'New Password',
      newPasswordPlaceholder: 'At least 8 characters',
      confirmPasswordLabel: 'Confirm New Password',
      confirmPasswordPlaceholder: 'Re-enter your password',
      showPassword: 'Show password',
      hidePassword: 'Hide password',
      showConfirm: 'Show confirmation password',
      hideConfirm: 'Hide confirmation password',
      submit: 'Save & Continue',
      submitting: 'Saving password...',
      minError: 'New password must be at least 8 characters.',
      mismatchError: 'Passwords do not match.',
      genericError: 'Could not update password.',
    },
    dashboard: {
      eyebrowAll: 'All Branches Overview',
      eyebrowBranch: 'Branch Overview',
      title: 'Dashboard',
      periodAria: 'Time period',
      periodDay: 'Day',
      periodWeek: 'Week',
      periodMonth: 'Month',
      captionDay: 'Today',
      captionWeek: 'Last 7 days',
      captionMonth: 'Last 30 days',
      metricsAria: 'Financial and operational metrics',
      totalIncome: 'Total Income',
      expenses: 'Expenses',
      net: 'Net',
      netCaption: 'Income minus expenses',
      patients: 'Patients',
      activePatientsSub: (c) => `of ${c} active`,
      overdueInstallments: 'Overdue Installments',
      overdueCountSub: (c) => `${c} due`,
      noOverdue: 'No overdue installments',
      branchesPerformanceAria: 'Branch performance',
      branchesTitle: 'Branches',
      branchesSubtitle: (p, n) => `Comparison for ${p} · ${n} branches`,
      emptyBranchesTitle: 'No branches registered yet',
      emptyBranchesDesc: 'Once branches are added, income, attendance, and rating comparisons will appear here.',
      income: 'Income',
      patientsCount: 'Patients',
      attendanceRate: 'Attendance Rate',
      appointmentsRatio: (a, t) => `${a} of ${t} visits`,
      noAppointmentsPeriod: 'No appointments in this period',
      serviceRating: 'Service Rating',
      ratingsCount: (c) => `${c} ratings`,
      noRatingYet: 'No ratings yet',
      openBranch: 'Open Branch Pages',
    },
    staff: {
      title: 'Staff',
      subtitle: (count, branchOnly) =>
        `${count} staff${branchOnly ? ' in your branch' : ''} — accounts are created with a username and temporary password changed at first login.`,
      createBtn: 'Create Staff Account',
      colEmployee: 'Employee',
      colUsername: 'Login ID',
      colRole: 'Role',
      colBranch: 'Branch',
      colStatus: 'Status',
      colActions: 'Actions',
      pendingPasswordChange: 'Pending password change',
      deactivate: 'Suspend',
      activate: 'Activate',
      empty: 'No staff members match this filter.',
      createModalTitle: 'Create New Staff Account',
      editModalTitle: 'Edit Staff Member',
      fullName: 'Full Name',
      fullNamePlaceholder: 'e.g. Sara Mahmoud',
      username: 'Username',
      usernameHint: 'Lowercase letters, numbers, _ or - (3–32 chars).',
      tempPassword: 'Temporary Password',
      tempPasswordPlaceholder: 'At least 8 characters',
      tempPasswordHint: 'Staff must change this on first sign-in.',
      role: 'Role',
      branch: 'Branch',
      phoneOptional: 'Phone (optional)',
      specialtyOptional: 'Specialty (optional)',
      specialty: 'Specialty',
      activeCheckbox: 'Active account (unchecking blocks access immediately)',
      creating: 'Creating...',
      createAccountSubmit: 'Create Account',
      errCreate: 'Could not create account.',
      errEdit: 'Could not save changes. Check permissions.',
      errReview: 'Please review the staff details.',
    },
    settings: {
      title: 'Center Settings',
      subtitle: (env) => `Currency: EGP (stored as integer piasters) · Environment: ${env}`,
      envProd: 'Production (Firestore)',
      envSandbox: 'Sandbox Preview',
      languageSection: 'Interface Language',
      languageHint: 'Instantly switch between Arabic (RTL) and English (LTR). Saved on this device.',
      operationalSection: 'Operations & Working Hours',
      centerName: 'Center Name',
      licenseNo: 'Medical License No.',
      taxId: 'Tax ID',
      workDayStart: 'Workday Start',
      workDayEnd: 'Workday End',
      slotDuration: 'Calendar Slot Duration',
      minutesOption: (n) => `${n} min`,
      securitySection: 'Security & Session Policies',
      idleTimeout: 'Auto sign-out on idle (minutes)',
      whatsappSender: 'WhatsApp Sender Name',
      enforce2FA: 'Require 2FA for managers (managed via Google Sign-In)',
      enforceBranchIsolation: 'Enforce branch isolation for non-admin staff',
      resetSandbox: 'Reset Demo Data',
      saveSettings: 'Save Settings',
      reviewError: 'Please review the entered values.',
      dbSectionTitle: 'Documented Database Structure',
      dbSectionDesc: 'Every record includes branchId, server timestamps, and creator UID.',
    },
    branches: {
      title: 'Branches',
      subtitle: (n) => `${n} registered branches · Manage branch details, phones, and rooms.`,
      addBtn: 'Add Branch',
      roomsCount: (n) => `${n} rooms`,
      addModalTitle: 'Add New Branch',
      editModalTitle: 'Edit Branch',
      branchName: 'Branch Name',
      branchCode: 'Branch Code',
      roomsLabel: 'Rooms Count',
      hoursLabel: 'Working Hours',
      activeLabel: 'Branch is active',
      saveBranch: 'Save Branch',
    },
    services: {
      title: 'Services & Pricing',
      subtitle: 'Manage clinic services, session durations, and approved pricing.',
      addBtn: 'Add Service',
      editModalTitle: 'Edit Service',
      addModalTitle: 'Add New Service',
      catNutrition: 'Nutrition & Slimming',
      catPhysio: 'Physical Therapy',
      catDevices: 'Devices & Contouring',
      serviceName: 'Service Name',
      durationMin: 'Duration (min)',
      priceEgp: 'Price (EGP)',
      activeLabel: 'Available for booking',
      empty: 'No matching services.',
      readOnlyHint: 'Pricing edits are restricted to management.',
      saveService: 'Save Service',
      noResults: 'No services match this category.',
    },
    calendar: {
      title: 'Calendar & Appointments',
      newBooking: 'New Booking',
      prevDay: 'Previous day',
      nextDay: 'Next day',
      today: 'Today',
      appointmentsCount: (n) => `${n} appointments`,
      emptyTitle: 'No appointments on this day',
      emptyDesc: 'Start by creating a new booking.',
      statusBooked: 'Booked',
      statusArrived: 'Arrived',
      statusInSession: 'In Session',
      statusCompleted: 'Completed',
      statusCancelled: 'Cancelled',
      statusNoShow: 'No Show',
      openPatientFile: 'Open Patient File',
      room: 'Room',
      specialist: 'Specialist',
      checkIn: 'Check In',
      startSession: 'Start Session',
      completeSession: 'Complete',
      cancelBooking: 'Cancel',
      noShow: 'No Show',
    },
    patients: {
      title: 'Patients',
      subtitle: (n) => `${n} active patient files`,
      addBtn: 'New Patient',
      searchPlaceholder: 'Search by name, phone, or file no...',
      duplicatesBanner: (n) => `Detected ${n} potential duplicate record groups.`,
      colPatient: 'Patient',
      colFileNo: 'File No.',
      colPhone: 'Phone',
      colGender: 'Gender',
      colBranch: 'Branch',
      colSource: 'Source / Offer',
      colConsent: 'Consent',
      male: 'Male',
      female: 'Female',
      signed: 'Signed',
      missing: 'Missing',
      empty: 'No matching patients.',
      openFile: 'Open File',
      whatsappConsent: 'WhatsApp Consent',
      sendWhatsApp: 'WhatsApp',
    },
    pwa: {
      installBtn: 'Install App',
      guideTitle: 'Install on Your Device',
      guideSubtitle: 'Works as a standalone app for quick access from your home screen.',
      iosStep1: '1. Tap the Share button in Safari.',
      iosStep2: '2. Choose Add to Home Screen.',
      iosStep3: '3. Tap Add to place the app on your screen.',
      desktopStep1: '1. From the browser menu, select Install App or the install icon in the address bar.',
      desktopStep2: '2. Confirm installation to launch the app directly from your device.',
    },
  },
};
