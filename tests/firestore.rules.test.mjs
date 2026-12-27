/**
 * Run on a machine with Java 11+ and @firebase/rules-unit-testing installed:
 *   npm install -D @firebase/rules-unit-testing
 *   firebase emulators:exec --only firestore "node tests/firestore.rules.test.mjs"
 */
import fs from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
} from 'firebase/firestore';

const PROJECT_ID = 'itqan-rules-test';
const CENTER_A = 'itqan-cairo-01';
const CENTER_B = 'other-clinic-02';

const testEnv = await initializeTestEnvironment({
  projectId: PROJECT_ID,
  firestore: {
    rules: fs.readFileSync('firestore.rules', 'utf8'),
    host: '127.0.0.1',
    port: 8080,
  },
});

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS | ${name}`);
}

try {
  // Seed baseline documents with rules disabled (simulating manual Firebase Console setup)
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = new Date();
    const baseStaff = (uid, role, branchId) => ({
      centerId: CENTER_A,
      branchId,
      branchIds: [branchId],
      uid,
      fullName: `Staff ${role}`,
      email: `${role}@itqan.test`,
      role,
      twoFactorEnabled: role === 'system_admin' || role === 'branch_manager',
      isActive: true,
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });

    // Manually created Console-only role docs
    await setDoc(doc(db, 'systemAdmins', 'uid-console-admin'), {
      role: 'system_admin',
      isActive: true,
      note: 'Created manually from Firebase Console',
    });
    await setDoc(doc(db, 'systemAdmins', 'uid-inactive-admin'), {
      role: 'system_admin',
      isActive: false,
    });
    await setDoc(doc(db, 'twoFactorSecrets', 'uid-console-admin'), {
      secretEnc: 'server-only-never-readable',
    });

    await setDoc(doc(db, 'centers', CENTER_A), {
      name: 'Itqan Cairo',
      environment: 'production',
      currency: 'EGP',
      isActive: true,
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/users/uid-bm-maadi`), baseStaff('uid-bm-maadi', 'branch_manager', 'br-maadi'));
    await setDoc(doc(db, `centers/${CENTER_A}/users/uid-rec-maadi`), baseStaff('uid-rec-maadi', 'reception', 'br-maadi'));
    await setDoc(doc(db, `centers/${CENTER_A}/users/uid-doc-maadi`), baseStaff('uid-doc-maadi', 'doctor', 'br-maadi'));
    await setDoc(doc(db, `centers/${CENTER_A}/users/uid-spec-maadi`), baseStaff('uid-spec-maadi', 'specialist', 'br-maadi'));
    await setDoc(doc(db, `centers/${CENTER_A}/users/uid-inv-maadi`), baseStaff('uid-inv-maadi', 'inventory', 'br-maadi'));
    await setDoc(doc(db, `centers/${CENTER_A}/patients/pt-maadi`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      fileNo: 'ITQ-1001',
      fullName: 'مريم حسن',
      phone: '+201012345678',
      gender: 'female',
      status: 'active',
      hasActiveContraindication: false,
      hasSignedPrivacyConsent: false,
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-rec-maadi',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/patients/pt-nasr`), {
      centerId: CENTER_A,
      branchId: 'br-nasr',
      fileNo: 'ITQ-1002',
      fullName: 'سارة علي',
      phone: '+201112345678',
      gender: 'female',
      status: 'active',
      hasActiveContraindication: false,
      hasSignedPrivacyConsent: false,
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/medicalProfiles/pt-maadi`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      bloodType: 'O+',
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-doc-maadi',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/expenses/exp-maadi`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      amountPiasters: 50000,
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-bm-maadi',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/auditLog/aud-nasr`), {
      centerId: CENTER_A,
      branchId: 'br-nasr',
      actorUid: 'uid-console-admin',
      actorRole: 'system_admin',
      action: 'branch.update',
      entityType: 'branches',
      entityId: 'br-nasr',
      summary: 'Update Nasr branch',
      createdAt: ts,
    });
    await setDoc(doc(db, `centers/${CENTER_B}/patients/pt-other`), {
      centerId: CENTER_B,
      branchId: 'br-other',
      fileNo: 'OTH-1',
      fullName: 'Other Tenant',
      phone: '+201212345678',
      gender: 'male',
      status: 'active',
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-other-admin',
    });
  });

  const adminDb = testEnv.authenticatedContext('uid-console-admin', { email_verified: true }).firestore();
  const inactiveAdminDb = testEnv.authenticatedContext('uid-inactive-admin', { email_verified: true }).firestore();
  const newcomerDb = testEnv.authenticatedContext('uid-newcomer', { email_verified: true }).firestore();
  const fakeEmailDb = testEnv.authenticatedContext('uid-spoof', {
    email: 'mohamed.alanani21@gmail.com',
    email_verified: true,
  }).firestore();
  const bmDb = testEnv.authenticatedContext('uid-bm-maadi', { email_verified: true }).firestore();
  const recDb = testEnv.authenticatedContext('uid-rec-maadi', { email_verified: true }).firestore();
  const docDb = testEnv.authenticatedContext('uid-doc-maadi', { email_verified: true }).firestore();
  const specDb = testEnv.authenticatedContext('uid-spec-maadi', { email_verified: true }).firestore();
  const invDb = testEnv.authenticatedContext('uid-inv-maadi', { email_verified: true }).firestore();
  const anonDb = testEnv.unauthenticatedContext().firestore();

  // ---- Console-Only systemAdmins Role Doc & Anti-Self-Escalation ----
  await check('Console-created active systemAdmins/{uid} reads own role doc', () =>
    assertSucceeds(getDoc(doc(adminDb, 'systemAdmins/uid-console-admin')))
  );
  await check('Console-created active systemAdmins/{uid} reads across branches', () =>
    assertSucceeds(getDoc(doc(adminDb, `centers/${CENTER_A}/patients/pt-nasr`)))
  );
  await check('Inactive systemAdmins/{uid} (isActive:false) is DENIED admin access', () =>
    assertFails(getDoc(doc(inactiveAdminDb, `centers/${CENTER_A}/patients/pt-nasr`)))
  );
  await check('SELF-ESCALATION BLOCKED: newcomer cannot create systemAdmins/{ownUid}', () =>
    assertFails(setDoc(doc(newcomerDb, 'systemAdmins/uid-newcomer'), { role: 'system_admin', isActive: true }))
  );
  await check('SELF-ESCALATION BLOCKED: inactive admin cannot reactivate systemAdmins/{ownUid}', () =>
    assertFails(updateDoc(doc(inactiveAdminDb, 'systemAdmins/uid-inactive-admin'), { isActive: true }))
  );
  await check('SELF-ESCALATION BLOCKED: even active system_admin cannot update/delete systemAdmins', async () => {
    await assertFails(updateDoc(doc(adminDb, 'systemAdmins/uid-console-admin'), { isActive: false }));
    await assertFails(deleteDoc(doc(adminDb, 'systemAdmins/uid-console-admin')));
  });
  await check('ENUMERATION BLOCKED: cannot list /systemAdmins or read another admin doc', async () => {
    await assertFails(getDocs(collection(recDb, 'systemAdmins')));
    await assertFails(getDoc(doc(recDb, 'systemAdmins/uid-console-admin')));
  });
  await check('SELF-ESCALATION BLOCKED: newcomer cannot create centers/evil-center', () =>
    assertFails(setDoc(doc(newcomerDb, 'centers/evil-center'), {
      name: 'Evil',
      environment: 'production',
      currency: 'EGP',
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-newcomer',
    }))
  );
  await check('SELF-ESCALATION BLOCKED: newcomer cannot create own staff doc with role=system_admin', () =>
    assertFails(setDoc(doc(newcomerDb, `centers/${CENTER_A}/users/uid-newcomer`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      fullName: 'Attacker',
      email: 'a@b.com',
      role: 'system_admin',
      twoFactorEnabled: true,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-newcomer',
    }))
  );
  await check('SELF-ESCALATION BLOCKED: EVERY non-admin role cannot promote self to system_admin', async () => {
    for (const [db, uid] of [
      [bmDb, 'uid-bm-maadi'],
      [recDb, 'uid-rec-maadi'],
      [docDb, 'uid-doc-maadi'],
      [specDb, 'uid-spec-maadi'],
      [invDb, 'uid-inv-maadi'],
    ]) {
      await assertFails(updateDoc(doc(db, `centers/${CENTER_A}/users/${uid}`), {
        role: 'system_admin',
        updatedAt: serverTimestamp(),
      }));
    }
  });
  await check('Hardcoded email WITHOUT systemAdmins doc is DENIED', () =>
    assertFails(getDoc(doc(fakeEmailDb, `centers/${CENTER_A}/patients/pt-nasr`)))
  );
  await check('2FA SECRETS ISOLATION: nobody (not even system_admin) can read or write /twoFactorSecrets', async () => {
    await assertFails(getDoc(doc(adminDb, 'twoFactorSecrets/uid-console-admin')));
    await assertFails(setDoc(doc(adminDb, 'twoFactorSecrets/uid-console-admin'), { secretEnc: 'x' }));
    await assertFails(getDoc(doc(recDb, 'twoFactorSecrets/uid-console-admin')));
  });

  // ---- Core RBAC, Branch/Center Isolation & Immutability ----
  await check('Unauthenticated denied read', () => assertFails(getDoc(doc(anonDb, `centers/${CENTER_A}/patients/pt-maadi`))));
  await check('Cross-branch: reception Maadi denied reading Nasr patient', () =>
    assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/patients/pt-nasr`)))
  );
  await check('Cross-center: branch_manager denied reading Center B patient', () =>
    assertFails(getDoc(doc(bmDb, `centers/${CENTER_B}/patients/pt-other`)))
  );
  await check('Branch-hop update blocked for reception', () =>
    assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/patients/pt-maadi`), { branchId: 'br-nasr', updatedAt: serverTimestamp() }))
  );
  await check('Medical isolation: reception & branch_manager denied medicalProfiles; doctor allowed', async () => {
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/medicalProfiles/pt-maadi`)));
    await assertFails(getDoc(doc(bmDb, `centers/${CENTER_A}/medicalProfiles/pt-maadi`)));
    await assertSucceeds(getDoc(doc(docDb, `centers/${CENTER_A}/medicalProfiles/pt-maadi`)));
  });
  await check('Specialist limited to contraindication + privacy flags on patients', async () => {
    await assertSucceeds(updateDoc(doc(specDb, `centers/${CENTER_A}/patients/pt-maadi`), {
      hasActiveContraindication: true,
      hasSignedPrivacyConsent: true,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(specDb, `centers/${CENTER_A}/patients/pt-maadi`), {
      status: 'merged',
      updatedAt: serverTimestamp(),
    }));
  });
  await check('Profits isolation: doctor & reception denied expenses; branch_manager allowed own branch', async () => {
    await assertFails(getDoc(doc(docDb, `centers/${CENTER_A}/expenses/exp-maadi`)));
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/expenses/exp-maadi`)));
    await assertSucceeds(getDoc(doc(bmDb, `centers/${CENTER_A}/expenses/exp-maadi`)));
  });
  await check('Inventory role denied patients', () =>
    assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/patients/pt-maadi`)))
  );
  await check('Branch manager denied reading auditLog from another branch', () =>
    assertFails(getDoc(doc(bmDb, `centers/${CENTER_A}/auditLog/aud-nasr`)))
  );
  await check('Hard delete denied on patients, medicalProfiles, expenses, auditLog', async () => {
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/patients/pt-maadi`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/medicalProfiles/pt-maadi`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/expenses/exp-maadi`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/auditLog/aud-nasr`)));
  });
  await check('AuditLog immutable even for system_admin', () =>
    assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/auditLog/aud-nasr`), { summary: 'tampered' }))
  );
  await check('Bounded branch query succeeds for reception', () =>
    assertSucceeds(getDocs(query(collection(recDb, `centers/${CENTER_A}/patients`), where('branchId', '==', 'br-maadi'))))
  );

  // ---- Phase 2A: Leads, Waitlist, Patient QR Cards, Appointment QR Check-In ----
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = new Date();
    await setDoc(doc(db, `centers/${CENTER_A}/leads/lead-nasr`), {
      centerId: CENTER_A,
      branchId: 'br-nasr',
      fullName: 'عميل مدينة نصر',
      phone: '+201033334444',
      gender: 'female',
      source: 'فيسبوك',
      status: 'new',
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/waitlist/wl-nasr`), {
      centerId: CENTER_A,
      branchId: 'br-nasr',
      patientId: 'pt-nasr',
      serviceId: 'svc-nut-init',
      preferredDate: '2026-12-28',
      priority: 'normal',
      status: 'waiting',
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/patientCards/card-nasr`), {
      centerId: CENTER_A,
      branchId: 'br-nasr',
      patientId: 'pt-nasr',
      patientName: 'سارة علي',
      fileNo: 'ITQ-1002',
      token: 'itq_card_111122223333444455556666',
      tokenHash: 'abcd1234abcd1234abcd1234abcd1234',
      status: 'active',
      issuedAt: ts.toISOString(),
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
  });

  await check('Phase 2A leads: reception creates/reads same branch; inventory & cross-branch denied; delete blocked', async () => {
    await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/leads/lead-maadi-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      fullName: 'عميل المعادي',
      phone: '+201055556666',
      gender: 'male',
      source: 'إنستغرام',
      status: 'new',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/leads/lead-nasr`)));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/leads/lead-maadi-1`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/leads/lead-maadi-1`)));
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/leads/lead-maadi-1`), {
      branchId: 'br-nasr',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/leads/lead-bad-phone`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      fullName: 'هاتف غير صالح',
      phone: '01234',
      gender: 'male',
      source: 'فيسبوك',
      status: 'new',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
  });

  await check('Phase 2A waitlist: reception creates; specialist reads only; inventory & cross-branch denied; delete blocked', async () => {
    await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/waitlist/wl-maadi-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      serviceId: 'svc-nut-init',
      preferredDate: '2026-12-28',
      priority: 'high',
      status: 'waiting',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertSucceeds(getDoc(doc(specDb, `centers/${CENTER_A}/waitlist/wl-maadi-1`)));
    await assertFails(setDoc(doc(specDb, `centers/${CENTER_A}/waitlist/wl-spec-fail`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      serviceId: 'svc-nut-init',
      preferredDate: '2026-12-28',
      priority: 'normal',
      status: 'waiting',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-spec-maadi',
    }));
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/waitlist/wl-nasr`)));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/waitlist/wl-maadi-1`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/waitlist/wl-maadi-1`)));
  });

  await check('Phase 2A patientCards: valid opaque token created; invalid/PII token rejected; inventory & cross-branch denied', async () => {
    await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/patientCards/card-maadi-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      patientName: 'مريم حسن',
      fileNo: 'ITQ-1001',
      token: 'itq_card_aabbccddeeff001122334455',
      tokenHash: '1234567890abcdef1234567890abcdef',
      status: 'active',
      issuedAt: '2026-12-27T10:00:00.000Z',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/patientCards/card-pii-fail`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      patientName: 'مريم حسن',
      fileNo: 'ITQ-1001',
      token: 'name=mariam&phone=01012345678',
      tokenHash: '1234567890abcdef1234567890abcdef',
      status: 'active',
      issuedAt: '2026-12-27T10:00:00.000Z',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/patientCards/card-nasr`)));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/patientCards/card-maadi-1`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/patientCards/card-maadi-1`)));
  });

  await check('Phase 2A patientCards: token immutable, revoke allowed, reactivate blocked', async () => {
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/patientCards/card-maadi-1`), {
      token: 'itq_card_ffffffffffffffffffffffff',
      updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(recDb, `centers/${CENTER_A}/patientCards/card-maadi-1`), {
      status: 'revoked',
      revokedAt: '2026-12-27T11:00:00.000Z',
      revokedBy: 'Staff reception',
      revokeReason: 'فقدان الكارت',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/patientCards/card-maadi-1`), {
      status: 'active',
      updatedAt: serverTimestamp(),
    }));
  });

  await check('Phase 2A appointments: valid checkedInMethod=qr accepted, invalid method rejected', async () => {
    await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/appointments/apt-qr-ok`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      serviceCategory: 'nutrition',
      date: '2026-12-27',
      startTime: '14:00',
      durationMin: 30,
      pricePiasters: 35000,
      status: 'arrived',
      deviceName: 'InBody 570',
      checkedInAt: '2026-12-27T13:55:00.000Z',
      checkedInMethod: 'qr',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/appointments/apt-qr-bad`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      serviceCategory: 'nutrition',
      date: '2026-12-27',
      startTime: '15:00',
      durationMin: 30,
      pricePiasters: 35000,
      status: 'arrived',
      checkedInMethod: 'spoofed',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
  });

  await check('Phase 2A bookingLocks: valid lock create, anti-hijack, list denied, inventory denied, cross-branch isolation, release & delete', async () => {
    const lockIdMaadi = 'room_20261227_1200_a1b2c3d4e5f60718';
    const lockIdBad = 'room_bad_id';
    const lockIdNasr = 'room_20261227_1200_1122334455667788';
    const lockIdSpec = 'staff_20261227_1200_9988776655443322';

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const ts = new Date();
      await setDoc(doc(db, `centers/${CENTER_A}/bookingLocks/${lockIdNasr}`), {
        centerId: CENTER_A,
        branchId: 'br-nasr',
        appointmentId: 'apt-nasr-1',
        resourceType: 'room',
        resourceKey: '1122334455667788',
        date: '2026-12-27',
        slot: '12:00',
        status: 'locked',
        createdAt: ts,
        updatedAt: ts,
        createdBy: 'uid-console-admin',
      });
    });

    // Reception in Maadi creates deterministic lock
    await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/bookingLocks/${lockIdMaadi}`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      appointmentId: 'apt-maadi-1',
      resourceType: 'room',
      resourceKey: 'a1b2c3d4e5f60718',
      date: '2026-12-27',
      slot: '12:00',
      status: 'locked',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));

    // Malformed / non-deterministic lock ID rejected
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/bookingLocks/${lockIdBad}`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      appointmentId: 'apt-maadi-1',
      resourceType: 'room',
      resourceKey: 'a1b2c3d4e5f60718',
      date: '2026-12-27',
      slot: '12:00',
      status: 'locked',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));

    // Hijacking an active lock (even by another booking user or admin) is blocked
    await assertFails(updateDoc(doc(docDb, `centers/${CENTER_A}/bookingLocks/${lockIdMaadi}`), {
      appointmentId: 'apt-hijack',
      status: 'locked',
      updatedAt: serverTimestamp(),
    }));

    // Listing locks forbidden (no enumeration across branches)
    await assertFails(getDocs(collection(recDb, `centers/${CENTER_A}/bookingLocks`)));
    await assertFails(getDocs(collection(adminDb, `centers/${CENTER_A}/bookingLocks`)));

    // Inventory role denied even exact get
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/bookingLocks/${lockIdMaadi}`)));

    // Specialist cannot create locks
    await assertFails(setDoc(doc(specDb, `centers/${CENTER_A}/bookingLocks/${lockIdSpec}`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      appointmentId: 'apt-spec-1',
      resourceType: 'staff',
      resourceKey: '9988776655443322',
      date: '2026-12-27',
      slot: '12:00',
      status: 'locked',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-spec-maadi',
    }));

    // Cross-branch zero-PII get allowed for conflict checking, but cross-branch delete/release DENIED
    await assertSucceeds(getDoc(doc(recDb, `centers/${CENTER_A}/bookingLocks/${lockIdNasr}`)));
    await assertFails(deleteDoc(doc(recDb, `centers/${CENTER_A}/bookingLocks/${lockIdNasr}`)));
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/bookingLocks/${lockIdNasr}`), {
      status: 'released',
      updatedAt: serverTimestamp(),
    }));

    // Owning branch can release and then another appointment can re-acquire
    await assertSucceeds(updateDoc(doc(recDb, `centers/${CENTER_A}/bookingLocks/${lockIdMaadi}`), {
      status: 'released',
      updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(docDb, `centers/${CENTER_A}/bookingLocks/${lockIdMaadi}`), {
      appointmentId: 'apt-maadi-2',
      status: 'locked',
      createdBy: 'uid-doc-maadi',
      updatedAt: serverTimestamp(),
    }));

    // Owning branch can delete ephemeral lock on cancellation/no_show
    await assertSucceeds(deleteDoc(doc(recDb, `centers/${CENTER_A}/bookingLocks/${lockIdMaadi}`)));

    // Appointment with lockIds array accepted
    await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/appointments/apt-locked-ok`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      serviceCategory: 'devices',
      date: '2026-12-27',
      startTime: '16:00',
      durationMin: 30,
      pricePiasters: 45000,
      status: 'booked',
      lockIds: [lockIdMaadi],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
  });

  // ---- Phase 2B: Packages, Sessions, Clinical Collections & Mounjaro ----
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = new Date();
    await setDoc(doc(db, `centers/${CENTER_A}/patientPackages/ppkg-nasr`), {
      centerId: CENTER_A,
      branchId: 'br-nasr',
      patientId: 'pt-nasr',
      totalSessions: 8,
      usedSessions: 0,
      remainingSessions: 8,
      status: 'active',
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/visits/vis-nasr`), {
      centerId: CENTER_A,
      branchId: 'br-nasr',
      patientId: 'pt-nasr',
      visitType: 'initial',
      visitDate: '2026-12-27',
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/prescriptions/rx-nasr`), {
      centerId: CENTER_A,
      branchId: 'br-nasr',
      patientId: 'pt-nasr',
      medicationName: 'Mounjaro (Tirzepatide)',
      doseText: 'manual-doc-dose',
      contraindicationConfirmed: true,
      status: 'active',
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
  });

  await check('Phase 2B packageTemplates: management creates; reception reads only; inventory & delete denied', async () => {
    await assertSucceeds(setDoc(doc(bmDb, `centers/${CENTER_A}/packageTemplates/tpl-1`), {
      centerId: CENTER_A,
      branchId: 'all',
      name: 'باقة نحت 8 جلسات',
      totalSessions: 8,
      validityDays: 60,
      pricePiasters: 320000,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-bm-maadi',
    }));
    await assertSucceeds(getDoc(doc(recDb, `centers/${CENTER_A}/packageTemplates/tpl-1`)));
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/packageTemplates/tpl-rec-fail`), {
      centerId: CENTER_A,
      branchId: 'all',
      name: 'غير مصرح',
      totalSessions: 4,
      validityDays: 30,
      pricePiasters: 100000,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/packageTemplates/tpl-1`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/packageTemplates/tpl-1`)));
  });

  await check('Phase 2B patientPackages: same-branch create/read; transfer management-only; inventory & cross-branch & delete denied', async () => {
    await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      totalSessions: 6,
      usedSessions: 0,
      remainingSessions: 6,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-nasr`)));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`)));
    // Reception cannot transfer branch
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
      branchId: 'br-nasr',
      updatedAt: serverTimestamp(),
    }));
    // Management can transfer branch
    await assertSucceeds(updateDoc(doc(bmDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
      branchId: 'br-nasr',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`)));
  });

  await check('Phase 2B sessions: deterministic ses_<16-hex> create ok; malformed ID, update, delete & inventory denied', async () => {
    const validSesId = 'ses_0123456789abcdef';
    await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/sessions/${validSesId}`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      patientPackageId: 'ppkg-maadi-1',
      idempotencyKey: 'appt_apt-100',
      serviceName: 'جلسة كرايو',
      sessionDate: '2026-12-27',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/sessions/ses_bad`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      patientPackageId: 'ppkg-maadi-1',
      idempotencyKey: 'appt_apt-101',
      serviceName: 'جلسة كرايو',
      sessionDate: '2026-12-27',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    // Immutability guarantees no double-deduction or tampering
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/sessions/${validSesId}`), {
      notes: 'tampered',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/sessions/${validSesId}`)));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/sessions/${validSesId}`)));
  });

  await check('Phase 2B medical sub-collections: doctor & specialist ok; reception, BM, inventory, cross-branch & delete denied', async () => {
    for (const col of ['visits', 'labResults', 'measurements', 'physioAssessments', 'dietPlans', 'exercisePlans']) {
      const refDoc = `centers/${CENTER_A}/${col}/rec-${col}`;
      await assertSucceeds(setDoc(doc(docDb, refDoc), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        patientId: 'pt-maadi',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-doc-maadi',
      }));
      await assertSucceeds(getDoc(doc(specDb, refDoc)));
      await assertFails(getDoc(doc(recDb, refDoc)));
      await assertFails(getDoc(doc(bmDb, refDoc)));
      await assertFails(getDoc(doc(invDb, refDoc)));
      await assertFails(deleteDoc(doc(adminDb, refDoc)));
    }
    await assertFails(getDoc(doc(docDb, `centers/${CENTER_A}/visits/vis-nasr`)));
  });

  await check('Phase 2B prescriptions: doctor write only with contraindicationConfirmed=true; specialist/reception/BM/inventory & delete denied', async () => {
    await assertSucceeds(setDoc(doc(docDb, `centers/${CENTER_A}/prescriptions/rx-maadi-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      medicationName: 'Mounjaro (Tirzepatide)',
      doseText: 'manual-physician-dose',
      contraindicationConfirmed: true,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-doc-maadi',
    }));
    // Specialist may read but CANNOT prescribe
    await assertSucceeds(getDoc(doc(specDb, `centers/${CENTER_A}/prescriptions/rx-maadi-1`)));
    await assertFails(setDoc(doc(specDb, `centers/${CENTER_A}/prescriptions/rx-spec-fail`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      medicationName: 'Mounjaro (Tirzepatide)',
      doseText: 'blocked',
      contraindicationConfirmed: true,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-spec-maadi',
    }));
    // Reception, BM, Inventory denied read & write
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/prescriptions/rx-maadi-1`)));
    await assertFails(getDoc(doc(bmDb, `centers/${CENTER_A}/prescriptions/rx-maadi-1`)));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/prescriptions/rx-maadi-1`)));
    await assertFails(getDoc(doc(docDb, `centers/${CENTER_A}/prescriptions/rx-nasr`)));
    // Empty dose or unconfirmed contraindications rejected
    await assertFails(setDoc(doc(docDb, `centers/${CENTER_A}/prescriptions/rx-no-confirm`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      medicationName: 'Mounjaro (Tirzepatide)',
      doseText: 'manual',
      contraindicationConfirmed: false,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-doc-maadi',
    }));
    await assertFails(setDoc(doc(docDb, `centers/${CENTER_A}/prescriptions/rx-empty-dose`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      medicationName: 'Mounjaro (Tirzepatide)',
      doseText: '',
      contraindicationConfirmed: true,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-doc-maadi',
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/prescriptions/rx-maadi-1`)));
  });

  await check('Phase 2B injections: expired batch HARD-BLOCKED; specialist write denied; dose/batch/expiry immutable; side-effect log update allowed', async () => {
    // Valid unexpired batch succeeds for doctor
    await assertSucceeds(setDoc(doc(docDb, `centers/${CENTER_A}/injections/inj-ok`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      prescriptionId: 'rx-maadi-1',
      doseText: 'manual-physician-dose',
      batchNumber: 'LOT-VALID-01',
      injectionDate: '2026-12-27',
      expiryDate: '2027-06-30',
      sideEffects: [],
      sideEffectSeverity: 'none',
      sideEffectNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-doc-maadi',
    }));
    // Expired batch (expiryDate < injectionDate) HARD-BLOCKED even for system_admin
    await assertFails(setDoc(doc(adminDb, `centers/${CENTER_A}/injections/inj-expired`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      prescriptionId: 'rx-maadi-1',
      doseText: 'manual-physician-dose',
      batchNumber: 'LOT-EXP-99',
      injectionDate: '2026-12-27',
      expiryDate: '2026-10-01',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-console-admin',
    }));
    // Specialist denied dispensing
    await assertFails(setDoc(doc(specDb, `centers/${CENTER_A}/injections/inj-spec-fail`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      prescriptionId: 'rx-maadi-1',
      doseText: 'manual',
      batchNumber: 'LOT-VALID-01',
      injectionDate: '2026-12-27',
      expiryDate: '2027-06-30',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-spec-maadi',
    }));
    // Side-effects-only update by doctor succeeds
    await assertSucceeds(updateDoc(doc(docDb, `centers/${CENTER_A}/injections/inj-ok`), {
      sideEffects: ['غثيان خفيف'],
      sideEffectSeverity: 'mild',
      sideEffectNotes: 'متابعة خلال 48 ساعة',
      updatedAt: serverTimestamp(),
    }));
    // Mutating batchNumber, doseText, or expiryDate after dispensing DENIED
    await assertFails(updateDoc(doc(docDb, `centers/${CENTER_A}/injections/inj-ok`), {
      batchNumber: 'LOT-TAMPERED',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(docDb, `centers/${CENTER_A}/injections/inj-ok`), {
      doseText: 'tampered',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(docDb, `centers/${CENTER_A}/injections/inj-ok`), {
      expiryDate: '2030-01-01',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/injections/inj-ok`)));
  });

  // ---- Phase 2C: Invoices, Payments, Installments, Coupons, Refunds, Expenses, Cash Drawers, Closings, HR & Commissions ----
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = new Date();
    await setDoc(doc(db, `centers/${CENTER_A}/invoices/inv-nasr`), {
      centerId: CENTER_A,
      branchId: 'br-nasr',
      patientId: 'pt-nasr',
      invoiceNo: 'INV-N-01',
      subtotalPiasters: 100000,
      discountPiasters: 0,
      discountStatus: 'none',
      totalPiasters: 100000,
      paidPiasters: 50000,
      refundedPiasters: 0,
      status: 'partial',
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/expenses/exp-nasr`), {
      centerId: CENTER_A,
      branchId: 'br-nasr',
      category: 'utilities',
      title: 'كهرباء مدينة نصر',
      amountPiasters: 50000,
      paymentSource: 'bank',
      expenseDate: '2026-12-27',
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/shifts/sh-nasr`), {
      centerId: CENTER_A,
      branchId: 'br-nasr',
      staffId: 'uid-rec-nasr',
      date: '2026-12-27',
      shiftType: 'morning',
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
  });

  await check('Phase 2C invoices: reception discount requires pending approval; self-approval & refundedPiasters tampering & doctor/spec/inv & cross-branch & delete denied', async () => {
    // Reception creates invoice with manual discount -> MUST be pending
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-auto-approve`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      invoiceNo: 'INV-M-01',
      subtotalPiasters: 100000,
      discountPiasters: 20000,
      discountStatus: 'approved',
      totalPiasters: 80000,
      paidPiasters: 0,
      refundedPiasters: 0,
      status: 'unpaid',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      invoiceNo: 'INV-M-02',
      subtotalPiasters: 100000,
      discountPiasters: 15000,
      discountStatus: 'pending',
      totalPiasters: 85000,
      paidPiasters: 0,
      refundedPiasters: 0,
      status: 'unpaid',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    // Reception cannot approve own discount or mutate refundedPiasters
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      discountStatus: 'approved',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      refundedPiasters: 1000,
      updatedAt: serverTimestamp(),
    }));
    // BM approves discount & records paid amount
    await assertSucceeds(updateDoc(doc(bmDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      discountStatus: 'approved',
      paidPiasters: 85000,
      status: 'paid',
      updatedAt: serverTimestamp(),
    }));
    // refundedPiasters > paidPiasters denied even for BM
    await assertFails(updateDoc(doc(bmDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      refundedPiasters: 90000,
      updatedAt: serverTimestamp(),
    }));
    // Doctor, specialist, inventory, cross-branch & delete denied
    await assertFails(getDoc(doc(docDb, `centers/${CENTER_A}/invoices/inv-rec-ok`)));
    await assertFails(getDoc(doc(specDb, `centers/${CENTER_A}/invoices/inv-rec-ok`)));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/invoices/inv-rec-ok`)));
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-nasr`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/invoices/inv-rec-ok`)));
  });

  await check('Phase 2C payments: append-only ledger; cash/visa positive amount; update/delete & doctor/inv denied', async () => {
    await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/payments/pay-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      invoiceId: 'inv-rec-ok',
      patientId: 'pt-maadi',
      method: 'visa',
      cardRef: '4242',
      amountPiasters: 50000,
      paidDate: '2026-12-27',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/payments/pay-zero`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      invoiceId: 'inv-rec-ok',
      patientId: 'pt-maadi',
      method: 'cash',
      amountPiasters: 0,
      paidDate: '2026-12-27',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/payments/pay-bad-method`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      invoiceId: 'inv-rec-ok',
      patientId: 'pt-maadi',
      method: 'crypto',
      amountPiasters: 1000,
      paidDate: '2026-12-27',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/payments/pay-1`), {
      amountPiasters: 10000,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/payments/pay-1`)));
    await assertFails(getDoc(doc(docDb, `centers/${CENTER_A}/payments/pay-1`)));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/payments/pay-1`)));
  });

  await check('Phase 2C installments: same-branch reception CRUD (no delete); negative/zero amount & inventory denied', async () => {
    await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/installments/inst-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      invoiceId: 'inv-rec-ok',
      patientId: 'pt-maadi',
      sequenceNo: 1,
      dueDate: '2027-01-27',
      amountPiasters: 35000,
      paidPiasters: 0,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertSucceeds(updateDoc(doc(recDb, `centers/${CENTER_A}/installments/inst-1`), {
      paidPiasters: 35000,
      status: 'paid',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/installments/inst-bad`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      invoiceId: 'inv-rec-ok',
      patientId: 'pt-maadi',
      dueDate: '2027-01-27',
      amountPiasters: 0,
      paidPiasters: 0,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/installments/inst-1`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/installments/inst-1`)));
  });

  await check('Phase 2C coupons: management creates; reception reads & increments usedCount by EXACTLY +1 only; value edit & +2 jump & delete denied', async () => {
    await assertSucceeds(setDoc(doc(bmDb, `centers/${CENTER_A}/coupons/cpn-1`), {
      centerId: CENTER_A,
      branchId: 'all',
      code: 'WELCOME10',
      discountType: 'percent',
      value: 10,
      maxUses: 50,
      usedCount: 0,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-bm-maadi',
    }));
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/coupons/cpn-rec-fail`), {
      centerId: CENTER_A,
      branchId: 'all',
      code: 'FREE99',
      discountType: 'percent',
      value: 99,
      usedCount: 0,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertSucceeds(getDoc(doc(recDb, `centers/${CENTER_A}/coupons/cpn-1`)));
    // +1 increment allowed for reception
    await assertSucceeds(updateDoc(doc(recDb, `centers/${CENTER_A}/coupons/cpn-1`), {
      usedCount: 1,
      updatedAt: serverTimestamp(),
    }));
    // +2 jump blocked
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/coupons/cpn-1`), {
      usedCount: 3,
      updatedAt: serverTimestamp(),
    }));
    // Changing coupon value blocked
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/coupons/cpn-1`), {
      value: 50,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/coupons/cpn-1`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/coupons/cpn-1`)));
  });

  await check('Phase 2C refunds & expenses & cashClosings: management-only; refunds & cashClosings append-only', async () => {
    // Refunds
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/refunds/ref-rec-fail`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      invoiceId: 'inv-rec-ok',
      patientId: 'pt-maadi',
      method: 'cash',
      amountPiasters: 5000,
      reason: 'غير مصرح',
      refundDate: '2026-12-27',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertSucceeds(setDoc(doc(bmDb, `centers/${CENTER_A}/refunds/ref-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      invoiceId: 'inv-rec-ok',
      patientId: 'pt-maadi',
      method: 'cash',
      amountPiasters: 5000,
      reason: 'إلغاء جلسة',
      refundDate: '2026-12-27',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-bm-maadi',
    }));
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/refunds/ref-1`), {
      amountPiasters: 1000,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/refunds/ref-1`)));

    // Expenses
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/expenses/exp-rec-fail`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      category: 'supplies',
      title: 'مشتريات',
      amountPiasters: 10000,
      paymentSource: 'cash_drawer',
      expenseDate: '2026-12-27',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertSucceeds(setDoc(doc(bmDb, `centers/${CENTER_A}/expenses/exp-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      category: 'supplies',
      title: 'مناشف ومستهلكات',
      amountPiasters: 15000,
      paymentSource: 'cash_drawer',
      expenseDate: '2026-12-27',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-bm-maadi',
    }));
    await assertFails(getDoc(doc(bmDb, `centers/${CENTER_A}/expenses/exp-nasr`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/expenses/exp-1`)));

    // Cash Closings (Daily Z-Report)
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/cashClosings/cls-rec-fail`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      closingDate: '2026-12-27',
      expectedCashPiasters: 100000,
      actualCountedCashPiasters: 100000,
      variancePiasters: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertSucceeds(setDoc(doc(bmDb, `centers/${CENTER_A}/cashClosings/cls-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      closingDate: '2026-12-27',
      expectedCashPiasters: 100000,
      actualCountedCashPiasters: 99000,
      variancePiasters: -1000,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-bm-maadi',
    }));
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/cashClosings/cls-1`), {
      actualCountedCashPiasters: 100000,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/cashClosings/cls-1`)));
  });

  await check('Phase 2C cashDrawers: reception opens as open; handover/close ok; updating closed drawer & doctor/inv & delete denied', async () => {
    await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/cashDrawers/drw-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      staffId: 'uid-rec-maadi',
      shiftLabel: 'صباحية',
      date: '2026-12-27',
      openingCashPiasters: 50000,
      cashPaymentsPiasters: 0,
      cashRefundsPiasters: 0,
      cashExpensesPiasters: 0,
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertSucceeds(updateDoc(doc(recDb, `centers/${CENTER_A}/cashDrawers/drw-1`), {
      status: 'handed_over',
      handedOverToName: 'منى',
      updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(recDb, `centers/${CENTER_A}/cashDrawers/drw-1`), {
      status: 'closed',
      countedCashPiasters: 50000,
      updatedAt: serverTimestamp(),
    }));
    // Closed drawer is immutable even for system_admin
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/cashDrawers/drw-1`), {
      countedCashPiasters: 99999,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(getDoc(doc(docDb, `centers/${CENTER_A}/cashDrawers/drw-1`)));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/cashDrawers/drw-1`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/cashDrawers/drw-1`)));
  });

  await check('Phase 2C commissions & HR (shifts/attendance/leaves): commissions management-only with rate 0..100; HR branch-isolated; deletes denied', async () => {
    // Commissions
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/commissions/com-rec-fail`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      staffId: 'uid-rec-maadi',
      month: '2026-12',
      baseRevenuePiasters: 100000,
      ratePct: 10,
      netPiasters: 10000,
      status: 'draft',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(setDoc(doc(bmDb, `centers/${CENTER_A}/commissions/com-bad-rate`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      staffId: 'uid-doc-maadi',
      month: '2026-12',
      baseRevenuePiasters: 100000,
      ratePct: 150,
      netPiasters: 150000,
      status: 'draft',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-bm-maadi',
    }));
    await assertSucceeds(setDoc(doc(bmDb, `centers/${CENTER_A}/commissions/com-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      staffId: 'uid-doc-maadi',
      month: '2026-12',
      baseRevenuePiasters: 200000,
      ratePct: 10,
      netPiasters: 20000,
      status: 'draft',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-bm-maadi',
    }));
    await assertFails(getDoc(doc(docDb, `centers/${CENTER_A}/commissions/com-1`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/commissions/com-1`)));

    // HR: shifts, attendance, leaves
    for (const col of ['shifts', 'attendance', 'leaves']) {
      await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/${col}/hr-1`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        staffId: 'uid-rec-maadi',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      }));
      await assertSucceeds(getDoc(doc(docDb, `centers/${CENTER_A}/${col}/hr-1`)));
      await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/${col}/hr-1`)));
      await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/${col}/hr-1`)));
    }
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/shifts/sh-nasr`)));
  });

  // ---- Phase 2D: Inventory, Cold-Chain, Suppliers, Purchases, Transfers, Stock Counts, Devices & Maintenance ----
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = new Date();
    await setDoc(doc(db, `centers/${CENTER_A}/stockBatches/bat-nasr`), {
      centerId: CENTER_A,
      branchId: 'br-nasr',
      itemId: 'itm-1',
      batchNumber: 'LOT-NASR-01',
      expiryDate: '2027-06-30',
      quantity: 10,
      quarantined: false,
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/suppliers/sup-nasr`), {
      centerId: CENTER_A,
      branchId: 'all',
      name: 'مورد تجريبي',
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
  });

  await check('Phase 2D items: inventory manages; reception/doctor read only; reception write & delete denied', async () => {
    await assertSucceeds(setDoc(doc(invDb, `centers/${CENTER_A}/items/itm-1`), {
      centerId: CENTER_A,
      branchId: 'all',
      sku: 'MJ-25',
      name: 'مونجارو 2.5',
      minStockLevel: 5,
      unitCostPiasters: 320000,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-inv-maadi',
    }));
    await assertSucceeds(getDoc(doc(docDb, `centers/${CENTER_A}/items/itm-1`)));
    await assertSucceeds(getDoc(doc(recDb, `centers/${CENTER_A}/items/itm-1`)));
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/items/itm-fail`), {
      centerId: CENTER_A,
      branchId: 'all',
      name: 'غير مصرح',
      minStockLevel: 1,
      unitCostPiasters: 100,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/items/itm-1`)));
  });

  await check('Phase 2D stockBatches: inventory CRUD same branch; doctor ONLY decrements unexpired non-quarantined qty; reception & cross-branch & delete denied', async () => {
    await assertSucceeds(setDoc(doc(invDb, `centers/${CENTER_A}/stockBatches/bat-maadi`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      itemId: 'itm-1',
      batchNumber: 'LOT-M-01',
      expiryDate: '2027-08-01',
      quantity: 10,
      quarantined: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-inv-maadi',
    }));
    // Cross-branch denied
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/stockBatches/bat-nasr`)));
    // Reception denied
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/stockBatches/bat-maadi`)));
    // Doctor can read & decrement quantity only
    await assertSucceeds(getDoc(doc(docDb, `centers/${CENTER_A}/stockBatches/bat-maadi`)));
    await assertSucceeds(updateDoc(doc(docDb, `centers/${CENTER_A}/stockBatches/bat-maadi`), {
      quantity: 9,
      updatedAt: serverTimestamp(),
    }));
    // Doctor CANNOT increase quantity or edit expiryDate
    await assertFails(updateDoc(doc(docDb, `centers/${CENTER_A}/stockBatches/bat-maadi`), {
      quantity: 15,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(docDb, `centers/${CENTER_A}/stockBatches/bat-maadi`), {
      expiryDate: '2030-01-01',
      updatedAt: serverTimestamp(),
    }));
    // Quarantined batch cannot be decremented by doctor
    await assertSucceeds(updateDoc(doc(invDb, `centers/${CENTER_A}/stockBatches/bat-maadi`), {
      quarantined: true,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(docDb, `centers/${CENTER_A}/stockBatches/bat-maadi`), {
      quantity: 8,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/stockBatches/bat-maadi`)));
  });

  await check('Phase 2D stockMovements & fridgeLogs: strictly append-only; deterministic mov_<16-hex> enforced for auto_deduct', async () => {
    const validAutoId = 'mov_0123456789abcdef';
    await assertSucceeds(setDoc(doc(docDb, `centers/${CENTER_A}/stockMovements/${validAutoId}`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      itemId: 'itm-1',
      batchId: 'bat-maadi',
      qtyDelta: -1,
      movementType: 'auto_deduct',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-doc-maadi',
    }));
    // Malformed auto_deduct ID rejected
    await assertFails(setDoc(doc(invDb, `centers/${CENTER_A}/stockMovements/mov_bad`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      itemId: 'itm-1',
      batchId: 'bat-maadi',
      qtyDelta: -1,
      movementType: 'auto_deduct',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-inv-maadi',
    }));
    // Doctor cannot add positive stock
    await assertFails(setDoc(doc(docDb, `centers/${CENTER_A}/stockMovements/mov-doc-in`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      itemId: 'itm-1',
      batchId: 'bat-maadi',
      qtyDelta: 5,
      movementType: 'manual_in',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-doc-maadi',
    }));
    // Append-only enforcement
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/stockMovements/${validAutoId}`), {
      qtyDelta: -2,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/stockMovements/${validAutoId}`)));

    // Fridge logs append-only
    await assertSucceeds(setDoc(doc(invDb, `centers/${CENTER_A}/fridgeLogs/frg-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      tempC: 4.5,
      isOutOfRange: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-inv-maadi',
    }));
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/fridgeLogs/frg-1`), {
      tempC: 3.0,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/fridgeLogs/frg-1`)));
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/fridgeLogs/frg-1`)));
  });

  await check('Phase 2D suppliers, purchases, transfers, stockCounts, devices & maintenance: role isolation, same-branch transfer rejected, approved count immutable, deletes denied', async () => {
    // Suppliers: doctor/reception denied
    await assertFails(getDoc(doc(docDb, `centers/${CENTER_A}/suppliers/sup-nasr`)));
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/suppliers/sup-nasr`)));
    await assertSucceeds(getDoc(doc(invDb, `centers/${CENTER_A}/suppliers/sup-nasr`)));

    // Purchases
    await assertSucceeds(setDoc(doc(invDb, `centers/${CENTER_A}/purchases/po-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      totalPiasters: 50000,
      status: 'ordered',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-inv-maadi',
    }));
    await assertFails(getDoc(doc(docDb, `centers/${CENTER_A}/purchases/po-1`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/purchases/po-1`)));

    // Transfers: same-branch transfer denied; valid cross-branch allowed
    await assertFails(setDoc(doc(invDb, `centers/${CENTER_A}/transfers/trf-same`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      fromBranchId: 'br-maadi',
      toBranchId: 'br-maadi',
      quantity: 2,
      status: 'in_transit',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-inv-maadi',
    }));
    await assertSucceeds(setDoc(doc(invDb, `centers/${CENTER_A}/transfers/trf-ok`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      fromBranchId: 'br-maadi',
      toBranchId: 'br-nasr',
      quantity: 2,
      status: 'in_transit',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-inv-maadi',
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/transfers/trf-ok`)));

    // Stock counts: draft -> approved ok; approved is immutable
    await assertSucceeds(setDoc(doc(invDb, `centers/${CENTER_A}/stockCounts/cnt-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      systemQty: 10,
      countedQty: 9,
      status: 'draft',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-inv-maadi',
    }));
    await assertSucceeds(updateDoc(doc(invDb, `centers/${CENTER_A}/stockCounts/cnt-1`), {
      status: 'approved',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/stockCounts/cnt-1`), {
      countedQty: 10,
      updatedAt: serverTimestamp(),
    }));

    // Devices: active staff read, inventory writes; maintenance inventory-only
    await assertSucceeds(setDoc(doc(invDb, `centers/${CENTER_A}/devices/dev-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      name: 'InBody 770',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-inv-maadi',
    }));
    await assertSucceeds(getDoc(doc(recDb, `centers/${CENTER_A}/devices/dev-1`)));
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/devices/dev-rec-fail`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      name: 'blocked',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertSucceeds(setDoc(doc(invDb, `centers/${CENTER_A}/maintenance/mnt-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      costPiasters: 15000,
      status: 'scheduled',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-inv-maadi',
    }));
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/maintenance/mnt-1`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/maintenance/mnt-1`)));
  });

  console.log(`\nALL ${passed} EMULATOR RULE TESTS PASSED.`);
} finally {
  await testEnv.cleanup();
}
