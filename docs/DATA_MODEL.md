# توثيق قاعدة البيانات — نظام إتقان (Itqan)

## 1. المبادئ المعمارية
- **عزل المستأجرين (Multi-Tenancy)**: جميع المجموعات تقع تحت المسار `centers/{centerId}/...`.
- **الحقول الإلزامية المشتركة**: كل سجل يحتوي على:
  - `centerId` (string) — معرف المركز.
  - `branchId` (string) — معرف الفرع (لعزل الفروع).
  - `createdAt` (timestamp) — تاريخ الإنشاء (بتوقيت الخادم `request.time`).
  - `updatedAt` (timestamp) — آخر تعديل (بتوقيت الخادم).
  - `createdBy` (string) — `uid` منشئ السجل.
- **المبالغ المالية بالقروش**: كل مبلغ مالي يُخزّن كعدد صحيح بالقروش المصرية (`amountPiasters` / `pricePiasters` — مثال: `25000` = `250.00 ج.م`).
- **عدم الحذف النهائي (Soft Delete / Immutable Ledger)**:
  - يُمنع الحذف النهائي (`delete`) للسجلات الطبية (`medicalProfiles`, `visits`, `labResults`, `consents`, `measurements`, `physioAssessments`, `dietPlans`, `exercisePlans`, `prescriptions`, `injections`) والسجلات المالية (`invoices`, `installments`, `payments`, `refunds`, `expenses`, `cashClosings`, `commissions`, `purchases`) وكذلك `stockMovements` و`patients` (يتم دمج المكرر عبر `status: 'merged'` و`mergedIntoId`).
  - `auditLog` و`errorLog` للسجل الإضافي فقط (Append-only) لا يُعدّلان ولا يُحذفان.
- **البيئة التجريبية المنفصلة**: المركز التجريبي يستخدم `centerId = demo-itqan-center` مع وسم `environment = "sandbox"` منفصل تماماً عن مركز الإنتاج.

## 2. المجموعات (49 مجموعة تحت `centers/{centerId}`)

| # | المجموعة | المرحلة | الوصف والحقول الأساسية | العلاقات | الصلاحيات الأساسية |
|---|---|---|---|---|---|
| 1 | `branches` | 1 | `name, code, city, address, phone, hours, roomsCount, isActive` | مرجع للـ `branchId` في كل المجموعات | قراءة للجميع، تعديل للمدير |
| 2 | `users` | 1 | `uid, fullName, email, phone, role, branchId, branchIds[], specialty, twoFactorEnabled, isActive` | المصدر المعتمد للصلاحيات (RBAC) | قراءة للطاقم/المالك، تعديل لمدير النظام فقط |
| 3 | `shifts` | 2 | `staffId, date, startTime, endTime, roomId` | `users`, `branches` | إدارة وموظفو الفرع |
| 4 | `attendance` | 2 | `staffId, checkInAt, checkOutAt, status` | `users`, `branches` | إدارة والموظف نفسه |
| 5 | `leaves` | 2 | `staffId, fromDate, toDate, type, status, approvedBy` | `users`, `branches` | إدارة والموظف نفسه |
| 6 | `patients` | 1 | `fileNo, fullName, phone (+20), secondaryPhone, gender, birthDate, city, source, status (active/merged/archived), mergedIntoId, walletBalancePiasters, hasActiveContraindication, hasSignedPrivacyConsent` | الأب لـ `medicalProfiles`, `consents`, `appointments` | استقبال/طبيب/أخصائي/إدارة (بلا حذف نهائي) |
| 7 | `medicalProfiles` | 1 | `patientId, bloodType, chronicConditions[], surgeries[], allergies[], familyHistory, lifestyleNotes, heightCm, currentWeightKg, targetWeightKg, medications[], contraindications[]` | 1:1 مع `patients` | طبيب، أخصائي، مدير نظام فقط |
| 8 | `visits` | 2 | `patientId, appointmentId, staffId, notes, diagnosis` | `patients`, `appointments` | طبيب، أخصائي، مدير نظام فقط |
| 9 | `labResults` | 2 | `patientId, testName, value, unit, refRange, labDate, fileRef` | `patients` | طبيب، أخصائي، مدير نظام فقط |
| 10 | `consents` | 1 | `patientId, templateKey, title, bodyText, signerName, signerRelation, signatureDataUrl, signatureHash, signedAt, witnessName, status (signed/revoked)` | `patients` | إنشاء وتوثيق، غير قابل للتعديل أو الحذف |
| 11 | `privacyRequests` | 2 | `patientId, type, status, requestedAt, resolvedBy` | `patients` | إدارة واستقبال |
| 12 | `leads` | 2 | `fullName, phone, source, interest, status, assignedTo` | قد يتحول إلى `patients` | استقبال وإدارة |
| 13 | `services` | 1/2 | `name, category (nutrition/physio/devices), durationMin, pricePiasters, active` | `appointments`, `packageTemplates` | قراءة للجميع، تعديل للإدارة |
| 14 | `rooms` | 2 | `name, branchId, type, capacity, isActive` | `branches`, `appointments` | قراءة للجميع، تعديل للإدارة |
| 15 | `devices` | 2 | `name, model, serialNo, branchId, status, lastMaintenanceAt` | `branches`, `maintenance` | قراءة للجميع، تعديل للإدارة/المخزن |
| 16 | `appointments` | 1/2 | `patientId, patientName, serviceId, serviceName, serviceCategory, staffId, staffName, roomName, date, startTime, durationMin, pricePiasters, status, notes` | `patients`, `services`, `users` | استقبال، طبيب، أخصائي، إدارة |
| 17 | `waitlist` | 2 | `patientId, serviceId, preferredDate, priority, status` | `patients`, `services` | استقبال وإدارة |
| 18 | `packageTemplates` | 2 | `name, sessionsCount, pricePiasters, validityDays, serviceIds[]` | `services` | قراءة للجميع، تعديل للإدارة |
| 19 | `patientPackages` | 2 | `patientId, templateId, totalSessions, usedSessions, pricePiasters, expiresAt, status` | `patients`, `packageTemplates` | استقبال، إدارة، طبيب |
| 20 | `sessions` | 2 | `appointmentId, patientId, patientPackageId, staffId, notes, completedAt` | `appointments`, `patientPackages` | طبيب، أخصائي، إدارة |
| 21 | `measurements` | 2 | `patientId, weightKg, fatPct, muscleKg, visceralFat, waistCm, hipCm, recordedAt` | `patients` | طبيب، أخصائي، مدير نظام |
| 22 | `physioAssessments` | 2 | `patientId, painScale, romNotes, diagnosis, planSummary` | `patients` | طبيب، أخصائي، مدير نظام |
| 23 | `dietPlans` | 2 | `patientId, calories, meals[], notes, startDate, endDate` | `patients` | طبيب، أخصائي، مدير نظام |
| 24 | `exercisePlans` | 2 | `patientId, exercises[], frequency, cautions` | `patients` | طبيب، أخصائي، مدير نظام |
| 25 | `prescriptions` | 2 | `patientId, doctorId, items[], instructions, issuedAt` | `patients`, `users` | طبيب ومدير نظام |
| 26 | `injections` | 2 | `patientId, productName, batchId, dose, site, administeredBy, administeredAt` | `patients`, `stockBatches` | طبيب ومدير نظام |
| 27 | `invoices` | 3 | `invoiceNo, patientId, items[], subtotalPiasters, discountPiasters, totalPiasters, status` | `patients` | استقبال، إدارة (لا حذف نهائي) |
| 28 | `installments` | 3 | `invoiceId, patientId, dueDate, amountPiasters, status` | `invoices`, `patients` | استقبال، إدارة (لا حذف نهائي) |
| 29 | `payments` | 3 | `invoiceId, patientId, amountPiasters, method, drawerId, receivedBy` | `invoices`, `cashDrawers` | استقبال، إدارة (لا حذف نهائي) |
| 30 | `refunds` | 3 | `paymentId, invoiceId, amountPiasters, reason, approvedBy` | `payments`, `invoices` | إدارة فقط (لا حذف نهائي) |
| 31 | `coupons` | 3 | `code, discountType, value, maxUses, usedCount, expiresAt` | `invoices` | إدارة فقط |
| 32 | `expenses` | 3 | `category, amountPiasters, vendor, paidAt, approvedBy` | `branches` | **الإدارة فقط** (الأرباح والمصروفات) |
| 33 | `cashDrawers` | 3 | `name, branchId, openingBalancePiasters, status` | `branches` | استقبال، إدارة |
| 34 | `cashClosings` | 3 | `drawerId, expectedPiasters, actualPiasters, variancePiasters, closedBy` | `cashDrawers` | إدارة فقط (لا حذف نهائي) |
| 35 | `commissions` | 3 | `staffId, period, basePiasters, rateBps, amountPiasters, status` | `users` | **الإدارة فقط** |
| 36 | `items` | 3 | `sku, name, unit, reorderLevel, costPiasters, isActive` | `stockBatches` | مخزن، إدارة |
| 37 | `stockBatches` | 3 | `itemId, batchNo, expiryDate, qtyOnHand, unitCostPiasters` | `items`, `branches` | مخزن، إدارة |
| 38 | `stockMovements` | 3 | `itemId, batchId, type (in/out/adjust/transfer), qty, refId` | `items`, `stockBatches` | مخزن، إدارة (سجل لا يُحذف) |
| 39 | `transfers` | 3 | `fromBranchId, toBranchId, items[], status, approvedBy` | `branches`, `items` | مخزن، إدارة |
| 40 | `suppliers` | 3 | `name, phone, taxId, terms, isActive` | `purchases` | مخزن، إدارة |
| 41 | `purchases` | 3 | `supplierId, items[], totalPiasters, status` | `suppliers` | مخزن، إدارة (لا حذف نهائي) |
| 42 | `maintenance` | 3 | `deviceId, issue, vendor, costPiasters, status` | `devices` | مخزن، إدارة |
| 43 | `messageTemplates` | 3 | `key, channel (whatsapp/sms), body, isActive` | `messageLog` | إدارة |
| 44 | `messageLog` | 3 | `patientId, channel, templateKey, status, sentAt` | `patients`, `messageTemplates` | استقبال، إدارة |
| 45 | `ratings` | 3 | `patientId, appointmentId, score, comment` | `patients`, `appointments` | إدارة |
| 46 | `notifications` | 2 | `targetUid, title, body, readAt` | `users` | المستخدم المستهدف والإدارة |
| 47 | `auditLog` | 1 | `actorUid, actorName, actorRole, action, entityType, entityId, summary, createdAt` | مستقل | **إضافة فقط، لا تعديل ولا حذف** |
| 48 | `errorLog` | 1 | `source, code, message, severity, createdAt` | مستقل | إضافة فقط، قراءة لمدير النظام |
| 49 | `settings` | 1 | `centerName, taxId, licenseNo, currency, slotDurationMin, workDayStart, workDayEnd, idleTimeoutMin, enforce2FAForManagers, enforceBranchIsolation` | `centers/{centerId}` | قراءة للطاقم، تعديل لمدير النظام |

## 3. الفهارس المركبة (`firestore.indexes.json`)
- `patients`: `(branchId ASC, status ASC, updatedAt DESC)` و`(phone ASC, status ASC)`.
- `appointments`: `(branchId ASC, date ASC, startTime ASC)` و`(patientId ASC, date DESC)`.
- `consents`: `(patientId ASC, signedAt DESC)`.
- `users`: `(branchId ASC, role ASC, isActive ASC)`.
- `auditLog`: `(branchId ASC, createdAt DESC)` و`(entityType ASC, entityId ASC, createdAt DESC)`.
- `invoices`: `(branchId ASC, status ASC, createdAt DESC)`.
- `payments`: `(branchId ASC, createdAt DESC)`.
- `stockBatches`: `(branchId ASC, expiryDate ASC)`.

## 4. مصفوفة الصلاحيات
- **مدير نظام (`system_admin`)**: وصول كامل ضمن المركز، الفروع، الموظفون، الإعدادات، الأرباح والعمولات، الملف الطبي، سجل العمليات. (2FA إلزامي).
- **مدير فرع (`branch_manager`)**: إدارة فرعه فقط، الموظفين ضمن فرعه، التقويم، المرضى، الأرباح والعمولات الخاصة بفرعه، قراءة سجل العمليات. (2FA إلزامي).
- **استقبال (`reception`)**: التقويم والحجز، إنشاء/تحديث البيانات الأساسية للمرضى، دمج المكرر (محدود)، الإقرارات، بدون الوصول إلى التاريخ الطبي الحساس أو الأرباح والعمولات.
- **طبيب (`doctor`)**: التقويم، المرضى، التاريخ الطبي الكامل، الأدوية، الموانع، الإقرارات، خطط العلاج والوصفات. بدون الأرباح والعمولات.
- **أخصائي (`specialist`)**: التقويم، المرضى، الملف الطبي والموانع للجلسات، خطط التغذية/التمارين، الإقرارات. بدون الأرباح والعمولات.
- **مخزن (`inventory`)**: المخزون، التشغيلات، الحركات، التحويلات، الموردون، المشتريات، الصيانة. بدون الملفات الطبية أو الأرباح.
