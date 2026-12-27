# Security Specification — Itqan (إتقان)

## Data Invariants
1. All tenant data lives strictly under `/centers/{centerId}/...`. Cross-center reads/writes are denied.
2. Every document ID matches `^[a-zA-Z0-9_\-]+$` and length `<= 128`.
3. `role`, `centerId`, `branchId`, `createdBy`, `createdAt` are validated against trusted Firestore staff documents (`centers/{centerId}/users/{uid}`) and never trusted from client claims.
4. Medical collections (`medicalProfiles`, `visits`, `labResults`, `measurements`, `physioAssessments`, `dietPlans`, `exercisePlans`, `prescriptions`, `injections`) are readable/writable only by `doctor`, `specialist`, or `system_admin`.
5. Management financial collections (`expenses`, `commissions`, `cashClosings`, `refunds`) are readable/writable only by `system_admin` or `branch_manager`.
6. Permanent deletes (`delete`) are forbidden on medical, financial, patient, consent, auditLog, errorLog, and stockMovements collections.
7. `auditLog` is strictly append-only (`update` and `delete` always denied).
8. Managers (`system_admin`, `branch_manager`) require server-verified 2FA in API routes.
9. Monetary fields store integer piasters (`amountPiasters`, `pricePiasters`).

## Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/centers/c1/patients/p1`.
2. Verified user from Center A attempting to list `/centers/c2/patients`.
3. `reception` user attempting `get` on `/centers/c1/medicalProfiles/p1`.
4. `doctor` user attempting `list` on `/centers/c1/commissions`.
5. `inventory` user attempting `create` on `/centers/c1/patients/p2`.
6. `specialist` attempting to update own `role` to `system_admin` in `/centers/c1/users/{uid}`.
7. Any user attempting `delete` on `/centers/c1/patients/p1`, `/centers/c1/consents/k1`, or `/centers/c1/invoices/i1`.
8. Any user attempting `update` or `delete` on `/centers/c1/auditLog/a1`.
9. Client creating a patient with extra shadow field `{ isVerified: true }`.
10. Client creating a patient with invalid Egyptian phone (`"12345"`).
11. Client injecting a 2KB document ID into `/centers/c1/branches/{hugeId}`.
12. Client spoofing `createdAt` or `createdBy` (`createdBy != request.auth.uid`).
