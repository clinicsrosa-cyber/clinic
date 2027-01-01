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
  writeBatch,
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
      expiryDate: '2028-06-30',
      status: 'active',
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/patientPackages/ppkg-expired`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      totalSessions: 4,
      usedSessions: 0,
      remainingSessions: 4,
      expiryDate: '2025-01-01',
      status: 'active',
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/patientPackages/ppkg-frozen`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      totalSessions: 4,
      usedSessions: 0,
      remainingSessions: 4,
      expiryDate: '2028-06-30',
      status: 'frozen',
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
    await setDoc(doc(db, `centers/${CENTER_A}/prescriptions/rx-stopped`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      medicationName: 'Mounjaro (Tirzepatide)',
      doseText: 'manual-physician-dose',
      contraindicationConfirmed: true,
      status: 'stopped',
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/prescriptions/rx-other-pt`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-other',
      medicationName: 'Mounjaro (Tirzepatide)',
      doseText: 'manual-physician-dose',
      contraindicationConfirmed: true,
      status: 'active',
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/stockBatches/bat-mj-ok`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      itemId: 'itm-mj',
      batchNumber: 'LOT-VALID-01',
      expiryDate: '2028-06-30',
      quantity: 5,
      quarantined: false,
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/stockBatches/bat-mj-exp`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      itemId: 'itm-mj',
      batchNumber: 'LOT-EXP-99',
      expiryDate: '2025-10-01',
      quantity: 5,
      quarantined: false,
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/stockBatches/bat-mj-quar`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      itemId: 'itm-mj',
      batchNumber: 'LOT-QUAR-01',
      expiryDate: '2028-06-30',
      quantity: 5,
      quarantined: true,
      createdAt: ts,
      updatedAt: ts,
      createdBy: 'uid-console-admin',
    });
    await setDoc(doc(db, `centers/${CENTER_A}/stockBatches/bat-mj-zero`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      itemId: 'itm-mj',
      batchNumber: 'LOT-ZERO-01',
      expiryDate: '2028-06-30',
      quantity: 0,
      quarantined: false,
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

  await check('Phase 2B patientPackages & sessions: atomic -1 deduction paired with new ses_<16-hex>; balance raise, solo session, solo deduct, wrong patient, expired/frozen, replay & delete denied', async () => {
    // Valid initial package: usedSessions=0, remainingSessions=totalSessions, valid expiryDate
    await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      totalSessions: 6,
      usedSessions: 0,
      remainingSessions: 6,
      expiryDate: '2028-06-30',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    // Exploit: create package with usedSessions > 0 or remaining != totalSessions
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-bad-init-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      totalSessions: 6,
      usedSessions: 1,
      remainingSessions: 5,
      expiryDate: '2028-06-30',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-bad-init-2`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      totalSessions: 6,
      usedSessions: 0,
      remainingSessions: 10,
      expiryDate: '2028-06-30',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-nasr`)));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`)));

    // Exploit: reception or specialist increases remainingSessions (6 -> 7)
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
      remainingSessions: 7,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(specDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
      remainingSessions: 7,
      updatedAt: serverTimestamp(),
    }));
    // Exploit: reception decreases remainingSessions by 1 WITHOUT creating a session doc
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
      usedSessions: 1,
      remainingSessions: 5,
      lastSessionId: 'ses_aaaaaaaaaaaa0001',
      status: 'active',
      updatedAt: serverTimestamp(),
    }));
    // Exploit: standalone session WITHOUT deducting package balance
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/sessions/ses_aaaaaaaaaaaa0002`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      patientPackageId: 'ppkg-maadi-1',
      idempotencyKey: 'appt_solo',
      serviceName: 'جلسة كرايو',
      sessionDate: '2026-12-30',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    // Exploit: deduct by 2 in one batch with a single session doc
    {
      const badBatch = writeBatch(recDb);
      const badSesId = 'ses_bbbbbbbbbbbb0001';
      badBatch.set(doc(recDb, `centers/${CENTER_A}/sessions/${badSesId}`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        patientId: 'pt-maadi',
        patientPackageId: 'ppkg-maadi-1',
        idempotencyKey: 'appt_two',
        serviceName: 'جلسة كرايو',
        sessionDate: '2026-12-30',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      badBatch.update(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
        usedSessions: 2,
        remainingSessions: 4,
        lastSessionId: badSesId,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      await assertFails(badBatch.commit());
    }
    // Exploit: deduct session for wrong patientId
    {
      const wrongPtBatch = writeBatch(recDb);
      const sesId = 'ses_cccccccccccc0001';
      wrongPtBatch.set(doc(recDb, `centers/${CENTER_A}/sessions/${sesId}`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        patientId: 'pt-other',
        patientPackageId: 'ppkg-maadi-1',
        idempotencyKey: 'appt_wrong_pt',
        serviceName: 'جلسة كرايو',
        sessionDate: '2026-12-30',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      wrongPtBatch.update(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
        usedSessions: 1,
        remainingSessions: 5,
        lastSessionId: sesId,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      await assertFails(wrongPtBatch.commit());
    }
    // Exploit: deduct session from expired package
    {
      const expBatch = writeBatch(recDb);
      const sesId = 'ses_dddddddddddd0001';
      expBatch.set(doc(recDb, `centers/${CENTER_A}/sessions/${sesId}`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        patientId: 'pt-maadi',
        patientPackageId: 'ppkg-expired',
        idempotencyKey: 'appt_expired',
        serviceName: 'جلسة كرايو',
        sessionDate: '2026-12-30',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      expBatch.update(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-expired`), {
        usedSessions: 1,
        remainingSessions: 3,
        lastSessionId: sesId,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      await assertFails(expBatch.commit());
    }
    // Exploit: deduct session from frozen package
    {
      const frzBatch = writeBatch(recDb);
      const sesId = 'ses_eeeeeeeeeeee0001';
      frzBatch.set(doc(recDb, `centers/${CENTER_A}/sessions/${sesId}`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        patientId: 'pt-maadi',
        patientPackageId: 'ppkg-frozen',
        idempotencyKey: 'appt_frozen',
        serviceName: 'جلسة كرايو',
        sessionDate: '2026-12-30',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      frzBatch.update(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-frozen`), {
        usedSessions: 1,
        remainingSessions: 3,
        lastSessionId: sesId,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      await assertFails(frzBatch.commit());
    }
    // Exploit: malformed session ID even with atomic batch
    {
      const badIdBatch = writeBatch(recDb);
      badIdBatch.set(doc(recDb, `centers/${CENTER_A}/sessions/ses_bad`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        patientId: 'pt-maadi',
        patientPackageId: 'ppkg-maadi-1',
        idempotencyKey: 'appt_bad_id',
        serviceName: 'جلسة كرايو',
        sessionDate: '2026-12-30',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      badIdBatch.update(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
        usedSessions: 1,
        remainingSessions: 5,
        lastSessionId: 'ses_bad',
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      await assertFails(badIdBatch.commit());
    }

    // Valid: atomic writeBatch creating ses_<16-hex> + decrementing package by exactly 1
    const validSesId = 'ses_0123456789abcdef';
    {
      const okBatch = writeBatch(recDb);
      okBatch.set(doc(recDb, `centers/${CENTER_A}/sessions/${validSesId}`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        patientId: 'pt-maadi',
        patientPackageId: 'ppkg-maadi-1',
        idempotencyKey: 'appt_apt-100',
        serviceName: 'جلسة كرايو',
        sessionDate: '2026-12-30',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      okBatch.update(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
        usedSessions: 1,
        remainingSessions: 5,
        lastSessionId: validSesId,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      await assertSucceeds(okBatch.commit());
    }
    // Exploit: replay lastSessionId to deduct again
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
      usedSessions: 2,
      remainingSessions: 4,
      lastSessionId: validSesId,
      status: 'active',
      updatedAt: serverTimestamp(),
    }));
    // Valid Mode B: freeze/unfreeze with ZERO balance change
    await assertSucceeds(updateDoc(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
      status: 'frozen',
      updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
      status: 'active',
      updatedAt: serverTimestamp(),
    }));
    // Reception cannot transfer branch; management can (Mode B with unchanged balance)
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
      branchId: 'br-nasr',
      updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(bmDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`), {
      branchId: 'br-nasr',
      updatedAt: serverTimestamp(),
    }));
    // Immutability & no hard delete
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/sessions/${validSesId}`), {
      notes: 'tampered',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/sessions/${validSesId}`)));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/sessions/${validSesId}`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/patientPackages/ppkg-maadi-1`)));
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

  await check('Phase 2B prescriptions: doctor write only; doseText & medicationName IMMUTABLE after creation; status/stopReason/notes allowed; delete denied', async () => {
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
    // Valid update: status / stopReason / notes only
    await assertSucceeds(updateDoc(doc(docDb, `centers/${CENTER_A}/prescriptions/rx-maadi-1`), {
      status: 'paused',
      stopReason: 'متابعة تحاليل',
      notes: 'تقييم بعد أسبوع',
      updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(docDb, `centers/${CENTER_A}/prescriptions/rx-maadi-1`), {
      status: 'active',
      updatedAt: serverTimestamp(),
    }));
    // Exploit: doctor & system_admin CANNOT edit doseText or medicationName (must issue new prescription)
    await assertFails(updateDoc(doc(docDb, `centers/${CENTER_A}/prescriptions/rx-maadi-1`), {
      doseText: 'tampered-dose',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/prescriptions/rx-maadi-1`), {
      doseText: 'admin-tampered-dose',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(docDb, `centers/${CENTER_A}/prescriptions/rx-maadi-1`), {
      medicationName: 'Other Drug',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/prescriptions/rx-maadi-1`), {
      medicationName: 'Admin Other Drug',
      updatedAt: serverTimestamp(),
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

  await check('Phase 2B injections: requires active same-patient Rx + unexpired non-quarantined positive-qty stockBatch (expiry read from batch doc); forged expiry, wrong patient, quarantined, zero qty & tampering denied', async () => {
    // Valid unexpired, non-quarantined batch with matching active same-patient Rx succeeds
    await assertSucceeds(setDoc(doc(docDb, `centers/${CENTER_A}/injections/inj-ok`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      prescriptionId: 'rx-maadi-1',
      stockBatchId: 'bat-mj-ok',
      doseText: 'manual-physician-dose',
      batchNumber: 'LOT-VALID-01',
      injectionDate: '2026-12-30',
      expiryDate: '2028-06-30',
      sideEffects: [],
      sideEffectSeverity: 'none',
      sideEffectNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-doc-maadi',
    }));
    // Exploit: stopped prescription
    await assertFails(setDoc(doc(docDb, `centers/${CENTER_A}/injections/inj-rx-stopped`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      prescriptionId: 'rx-stopped',
      stockBatchId: 'bat-mj-ok',
      doseText: 'manual-physician-dose',
      batchNumber: 'LOT-VALID-01',
      injectionDate: '2026-12-30',
      expiryDate: '2028-06-30',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-doc-maadi',
    }));
    // Exploit: prescription belongs to another patient
    await assertFails(setDoc(doc(docDb, `centers/${CENTER_A}/injections/inj-rx-other`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      prescriptionId: 'rx-other-pt',
      stockBatchId: 'bat-mj-ok',
      doseText: 'manual-physician-dose',
      batchNumber: 'LOT-VALID-01',
      injectionDate: '2026-12-30',
      expiryDate: '2028-06-30',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-doc-maadi',
    }));
    // Exploit: expired batch in Firestore doc — HARD-BLOCKED even with forged future expiryDate and system_admin
    await assertFails(setDoc(doc(adminDb, `centers/${CENTER_A}/injections/inj-expired-forged`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      prescriptionId: 'rx-maadi-1',
      stockBatchId: 'bat-mj-exp',
      doseText: 'manual-physician-dose',
      batchNumber: 'LOT-EXP-99',
      injectionDate: '2026-12-30',
      expiryDate: '2029-01-01',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-console-admin',
    }));
    // Exploit: quarantined batch
    await assertFails(setDoc(doc(docDb, `centers/${CENTER_A}/injections/inj-quar`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      prescriptionId: 'rx-maadi-1',
      stockBatchId: 'bat-mj-quar',
      doseText: 'manual-physician-dose',
      batchNumber: 'LOT-QUAR-01',
      injectionDate: '2026-12-30',
      expiryDate: '2028-06-30',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-doc-maadi',
    }));
    // Exploit: zero-quantity batch
    await assertFails(setDoc(doc(docDb, `centers/${CENTER_A}/injections/inj-zero`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      prescriptionId: 'rx-maadi-1',
      stockBatchId: 'bat-mj-zero',
      doseText: 'manual-physician-dose',
      batchNumber: 'LOT-ZERO-01',
      injectionDate: '2026-12-30',
      expiryDate: '2028-06-30',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-doc-maadi',
    }));
    // Exploit: missing or non-existent stockBatchId
    await assertFails(setDoc(doc(docDb, `centers/${CENTER_A}/injections/inj-no-batch`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      prescriptionId: 'rx-maadi-1',
      doseText: 'manual-physician-dose',
      batchNumber: 'LOT-FAKE',
      injectionDate: '2026-12-30',
      expiryDate: '2028-06-30',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-doc-maadi',
    }));
    // Exploit: doseText mismatch vs prescription
    await assertFails(setDoc(doc(docDb, `centers/${CENTER_A}/injections/inj-dose-mismatch`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      prescriptionId: 'rx-maadi-1',
      stockBatchId: 'bat-mj-ok',
      doseText: 'tampered-dose',
      batchNumber: 'LOT-VALID-01',
      injectionDate: '2026-12-30',
      expiryDate: '2028-06-30',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-doc-maadi',
    }));
    // Exploit: specialist denied dispensing
    await assertFails(setDoc(doc(specDb, `centers/${CENTER_A}/injections/inj-spec-fail`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      prescriptionId: 'rx-maadi-1',
      stockBatchId: 'bat-mj-ok',
      doseText: 'manual-physician-dose',
      batchNumber: 'LOT-VALID-01',
      injectionDate: '2026-12-30',
      expiryDate: '2028-06-30',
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
    // Mutating batchNumber, doseText, expiryDate, or stockBatchId after dispensing DENIED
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
    await assertFails(updateDoc(doc(docDb, `centers/${CENTER_A}/injections/inj-ok`), {
      stockBatchId: 'bat-mj-quar',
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
      remainingPiasters: 50000,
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

  await check('Phase 2C invoices: must start with paid=0, exact totals, reception cannot alter totals/discounts or self-approve, pending discount holds full subtotal', async () => {
    // Exploit: reception creates invoice already paid without payment doc
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-exploit-prepaid`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      invoiceNo: 'INV-EXP-01',
      subtotalPiasters: 100000,
      discountPiasters: 0,
      discountStatus: 'none',
      totalPiasters: 100000,
      paidPiasters: 100000,
      refundedPiasters: 0,
      remainingPiasters: 0,
      status: 'paid',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    // Exploit: invoice created with mismatched remainingPiasters
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-exploit-rem`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      invoiceNo: 'INV-EXP-02',
      subtotalPiasters: 100000,
      discountPiasters: 0,
      discountStatus: 'none',
      totalPiasters: 100000,
      paidPiasters: 0,
      refundedPiasters: 0,
      remainingPiasters: 50000,
      status: 'unpaid',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    // Exploit: invoice created with status='paid' while total > 0
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-exploit-status`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      invoiceNo: 'INV-EXP-03',
      subtotalPiasters: 100000,
      discountPiasters: 0,
      discountStatus: 'none',
      totalPiasters: 100000,
      paidPiasters: 0,
      refundedPiasters: 0,
      remainingPiasters: 100000,
      status: 'paid',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    // Exploit: reception creates invoice with auto-approved manual discount (no coupon)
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
      remainingPiasters: 80000,
      status: 'unpaid',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    // Exploit: reception creates pending-discount invoice but ALREADY subtracts discount from total
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-pending-cut`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      invoiceNo: 'INV-M-01B',
      subtotalPiasters: 100000,
      discountPiasters: 15000,
      discountStatus: 'pending',
      totalPiasters: 85000,
      paidPiasters: 0,
      refundedPiasters: 0,
      remainingPiasters: 85000,
      status: 'unpaid',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    // Exploit: manager creates invoice with paidPiasters > 0 (must STILL start at 0)
    await assertFails(setDoc(doc(bmDb, `centers/${CENTER_A}/invoices/inv-bm-prepaid`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      invoiceNo: 'INV-BM-01',
      subtotalPiasters: 100000,
      discountPiasters: 0,
      discountStatus: 'none',
      totalPiasters: 100000,
      paidPiasters: 10000,
      refundedPiasters: 0,
      remainingPiasters: 90000,
      status: 'partial',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-bm-maadi',
    }));
    // Valid: reception creates invoice with pending discount holding full subtotal and paid=0
    await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      invoiceNo: 'INV-M-02',
      subtotalPiasters: 100000,
      discountPiasters: 15000,
      discountStatus: 'pending',
      totalPiasters: 100000,
      paidPiasters: 0,
      refundedPiasters: 0,
      remainingPiasters: 100000,
      status: 'unpaid',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    // Exploit: reception tries to approve own discount, mutate totalPiasters, or mutate refundedPiasters
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      discountStatus: 'approved',
      totalPiasters: 85000,
      remainingPiasters: 85000,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      totalPiasters: 1000,
      remainingPiasters: 1000,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      refundedPiasters: 1000,
      updatedAt: serverTimestamp(),
    }));
    // Exploit: paying on a pending-discount invoice MUST fail even with paired payment doc
    {
      const badBatch = writeBatch(recDb);
      badBatch.set(doc(recDb, `centers/${CENTER_A}/payments/pay-pending-fail`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        invoiceId: 'inv-rec-ok',
        patientId: 'pt-maadi',
        method: 'cash',
        amountPiasters: 10000,
        paidDate: '2026-12-27',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      badBatch.update(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
        paidPiasters: 10000,
        remainingPiasters: 90000,
        lastPaymentId: 'pay-pending-fail',
        status: 'partial',
        updatedAt: serverTimestamp(),
      });
      await assertFails(badBatch.commit());
    }
    // Exploit: BM tries to invent a fake total or mix discount approval with fake paidPiasters
    await assertFails(updateDoc(doc(bmDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      discountStatus: 'approved',
      totalPiasters: 50000,
      remainingPiasters: 50000,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(bmDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      discountStatus: 'approved',
      totalPiasters: 85000,
      paidPiasters: 85000,
      remainingPiasters: 0,
      status: 'paid',
      updatedAt: serverTimestamp(),
    }));
    // Valid: BM approves pending discount with EXACT recomputed total & paid unchanged (0)
    await assertSucceeds(updateDoc(doc(bmDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      discountStatus: 'approved',
      totalPiasters: 85000,
      remainingPiasters: 85000,
      updatedAt: serverTimestamp(),
    }));
    // Exploit: BM tries to increase paidPiasters WITHOUT creating a payment doc
    await assertFails(updateDoc(doc(bmDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      paidPiasters: 85000,
      remainingPiasters: 0,
      status: 'paid',
      updatedAt: serverTimestamp(),
    }));
    // Doctor, specialist, inventory, cross-branch & delete denied
    await assertFails(getDoc(doc(docDb, `centers/${CENTER_A}/invoices/inv-rec-ok`)));
    await assertFails(getDoc(doc(specDb, `centers/${CENTER_A}/invoices/inv-rec-ok`)));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/invoices/inv-rec-ok`)));
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-nasr`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/invoices/inv-rec-ok`)));
  });

  await check('Phase 2C payments: strict atomic getAfter/existsAfter pairing, amount match, replay/overpay/standalone/update/delete denied', async () => {
    // Exploit: standalone payment without updating invoice
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/payments/pay-standalone`), {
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
    // Exploit: mismatched payment amount (pay=10000, invoice paidPiasters += 50000)
    {
      const mismatchBatch = writeBatch(recDb);
      mismatchBatch.set(doc(recDb, `centers/${CENTER_A}/payments/pay-mismatch`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        invoiceId: 'inv-rec-ok',
        patientId: 'pt-maadi',
        method: 'cash',
        amountPiasters: 10000,
        paidDate: '2026-12-27',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      mismatchBatch.update(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
        paidPiasters: 50000,
        remainingPiasters: 35000,
        lastPaymentId: 'pay-mismatch',
        status: 'partial',
        updatedAt: serverTimestamp(),
      });
      await assertFails(mismatchBatch.commit());
    }
    // Exploit: reception sneaks totalPiasters reduction into a payment batch
    {
      const cutBatch = writeBatch(recDb);
      cutBatch.set(doc(recDb, `centers/${CENTER_A}/payments/pay-sneak-cut`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        invoiceId: 'inv-rec-ok',
        patientId: 'pt-maadi',
        method: 'cash',
        amountPiasters: 10000,
        paidDate: '2026-12-27',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      cutBatch.update(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
        totalPiasters: 50000,
        paidPiasters: 10000,
        remainingPiasters: 40000,
        lastPaymentId: 'pay-sneak-cut',
        status: 'partial',
        updatedAt: serverTimestamp(),
      });
      await assertFails(cutBatch.commit());
    }
    // Exploit: payment with zero amount or invalid method
    {
      const zeroBatch = writeBatch(recDb);
      zeroBatch.set(doc(recDb, `centers/${CENTER_A}/payments/pay-zero`), {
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
      });
      zeroBatch.update(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
        paidPiasters: 0,
        remainingPiasters: 85000,
        lastPaymentId: 'pay-zero',
        status: 'unpaid',
        updatedAt: serverTimestamp(),
      });
      await assertFails(zeroBatch.commit());
    }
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
    // Valid: atomic partial payment (50,000 of 85,000) by reception
    {
      const okBatch = writeBatch(recDb);
      okBatch.set(doc(recDb, `centers/${CENTER_A}/payments/pay-1`), {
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
      });
      okBatch.update(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
        paidPiasters: 50000,
        remainingPiasters: 35000,
        lastPaymentId: 'pay-1',
        status: 'partial',
        updatedAt: serverTimestamp(),
      });
      await assertSucceeds(okBatch.commit());
    }
    // Exploit: replay existing paymentId 'pay-1' to inflate paidPiasters again without new payment doc
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      paidPiasters: 85000,
      remainingPiasters: 0,
      lastPaymentId: 'pay-1',
      status: 'paid',
      updatedAt: serverTimestamp(),
    }));
    // Exploit: overpayment (40,000 when only 35,000 remains) even with matching payment doc
    {
      const overBatch = writeBatch(recDb);
      overBatch.set(doc(recDb, `centers/${CENTER_A}/payments/pay-over`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        invoiceId: 'inv-rec-ok',
        patientId: 'pt-maadi',
        method: 'cash',
        amountPiasters: 40000,
        paidDate: '2026-12-27',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      overBatch.update(doc(recDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
        paidPiasters: 90000,
        remainingPiasters: -5000,
        lastPaymentId: 'pay-over',
        status: 'paid',
        updatedAt: serverTimestamp(),
      });
      await assertFails(overBatch.commit());
    }
    // Exploit: BM decreases paidPiasters or sets refundedPiasters > paidPiasters
    await assertFails(updateDoc(doc(bmDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      paidPiasters: 10000,
      remainingPiasters: 75000,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(bmDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
      refundedPiasters: 60000,
      updatedAt: serverTimestamp(),
    }));
    // Valid: BM records remaining 35,000 atomically to close invoice as paid
    {
      const finalBatch = writeBatch(bmDb);
      finalBatch.set(doc(bmDb, `centers/${CENTER_A}/payments/pay-2`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        invoiceId: 'inv-rec-ok',
        patientId: 'pt-maadi',
        method: 'cash',
        amountPiasters: 35000,
        paidDate: '2026-12-27',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-bm-maadi',
      });
      finalBatch.update(doc(bmDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
        paidPiasters: 85000,
        remainingPiasters: 0,
        lastPaymentId: 'pay-2',
        status: 'paid',
        updatedAt: serverTimestamp(),
      });
      await assertSucceeds(finalBatch.commit());
    }
    // Append-only payment ledger & RBAC
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/payments/pay-1`), {
      amountPiasters: 10000,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/payments/pay-1`)));
    await assertFails(getDoc(doc(docDb, `centers/${CENTER_A}/payments/pay-1`)));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/payments/pay-1`)));
  });

  await check('Phase 2C installments: paidPiasters requires atomic matching payment doc; standalone balance edit & zero amount & delete denied', async () => {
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
    // Exploit: raising paidPiasters without matching payment document is DENIED
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/installments/inst-1`), {
      paidPiasters: 35000,
      status: 'paid',
      updatedAt: serverTimestamp(),
    }));
    // Exploit: marking status paid/partial without payment is DENIED
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/installments/inst-1`), {
      status: 'paid',
      updatedAt: serverTimestamp(),
    }));
    // Valid metadata update (no balance change)
    await assertSucceeds(updateDoc(doc(recDb, `centers/${CENTER_A}/installments/inst-1`), {
      notes: 'مؤجل أسبوع',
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

  await check('Phase 2C coupons & invoice discount: real coupon doc required for non-management approved discount; fake coupon & +2 jump denied', async () => {
    await assertSucceeds(setDoc(doc(bmDb, `centers/${CENTER_A}/coupons/cpn-1`), {
      centerId: CENTER_A,
      branchId: 'all',
      code: 'WELCOME10',
      type: 'percent',
      value: 10,
      minInvoicePiasters: 10000,
      maxUses: 50,
      usedCount: 0,
      expiryDate: '2030-01-01',
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-bm-maadi',
    }));
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/coupons/cpn-rec-fail`), {
      centerId: CENTER_A,
      branchId: 'all',
      code: 'FREE99',
      type: 'percent',
      value: 99,
      usedCount: 0,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    // Exploit: fake couponCode string without existing coupon doc is DENIED
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/invoices/inv-fake-cpn`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      patientId: 'pt-maadi',
      subtotalPiasters: 50000,
      discountPiasters: 5000,
      couponCode: 'FAKE10',
      discountStatus: 'approved',
      totalPiasters: 45000,
      paidPiasters: 0,
      refundedPiasters: 0,
      remainingPiasters: 45000,
      status: 'unpaid',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    // Valid: real coupon atomically incremented +1 with exact discount
    {
      const cpnBatch = writeBatch(recDb);
      cpnBatch.set(doc(recDb, `centers/${CENTER_A}/invoices/inv-cpn-ok`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        patientId: 'pt-maadi',
        subtotalPiasters: 50000,
        discountPiasters: 5000,
        couponId: 'cpn-1',
        couponCode: 'WELCOME10',
        discountStatus: 'approved',
        totalPiasters: 45000,
        paidPiasters: 0,
        refundedPiasters: 0,
        remainingPiasters: 45000,
        status: 'unpaid',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      cpnBatch.update(doc(recDb, `centers/${CENTER_A}/coupons/cpn-1`), {
        usedCount: 1,
        updatedAt: serverTimestamp(),
      });
      await assertSucceeds(cpnBatch.commit());
    }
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

  await check('Phase 2C cashDrawers & refunds & expenses: zero init, atomic movement links, refund <= paid, closed drawer immutable', async () => {
    // Open drawer with zero totals
    await assertSucceeds(setDoc(doc(recDb, `centers/${CENTER_A}/cashDrawers/drw-1`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      staffId: 'uid-rec-maadi',
      shiftLabel: 'صباحية',
      date: '2026-12-27',
      openingCashPiasters: 50000,
      cashPaymentsPiasters: 0,
      visaTotalPiasters: 0,
      cashRefundsPiasters: 0,
      cashExpensesPiasters: 0,
      expectedCashPiasters: 50000,
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    // Exploit: inflating drawer totals without a matching movement doc is DENIED
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/cashDrawers/drw-1`), {
      cashPaymentsPiasters: 25000,
      expectedCashPiasters: 75000,
      updatedAt: serverTimestamp(),
    }));
    // Exploit: reception cannot create refund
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
    // Exploit: refund exceeding paid amount is DENIED even for management
    {
      const overRef = writeBatch(bmDb);
      overRef.set(doc(bmDb, `centers/${CENTER_A}/refunds/ref-over`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        invoiceId: 'inv-rec-ok',
        patientId: 'pt-maadi',
        method: 'visa',
        amountPiasters: 999999,
        reason: 'تجاوز المدفوع',
        refundDate: '2026-12-27',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-bm-maadi',
      });
      overRef.update(doc(bmDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
        refundedPiasters: 999999,
        lastRefundId: 'ref-over',
        updatedAt: serverTimestamp(),
      });
      await assertFails(overRef.commit());
    }
    // Valid: refund <= paid atomically paired with invoice & cashDrawer
    {
      const okRef = writeBatch(bmDb);
      okRef.set(doc(bmDb, `centers/${CENTER_A}/refunds/ref-1`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        invoiceId: 'inv-rec-ok',
        patientId: 'pt-maadi',
        cashDrawerId: 'drw-1',
        method: 'cash',
        amountPiasters: 5000,
        reason: 'إلغاء جلسة',
        refundDate: '2026-12-27',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-bm-maadi',
      });
      okRef.update(doc(bmDb, `centers/${CENTER_A}/invoices/inv-rec-ok`), {
        refundedPiasters: 5000,
        lastRefundId: 'ref-1',
        updatedAt: serverTimestamp(),
      });
      okRef.update(doc(bmDb, `centers/${CENTER_A}/cashDrawers/drw-1`), {
        cashRefundsPiasters: 5000,
        expectedCashPiasters: 45000,
        lastMovementId: 'ref-1',
        lastMovementType: 'refund',
        updatedAt: serverTimestamp(),
      });
      await assertSucceeds(okRef.commit());
    }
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
    // Valid cash_drawer expense linked atomically to drw-1
    {
      const okExp = writeBatch(bmDb);
      okExp.set(doc(bmDb, `centers/${CENTER_A}/expenses/exp-1`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        category: 'supplies',
        title: 'مناشف ومستهلكات',
        amountPiasters: 15000,
        paymentSource: 'cash_drawer',
        cashDrawerId: 'drw-1',
        expenseDate: '2026-12-27',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-bm-maadi',
      });
      okExp.update(doc(bmDb, `centers/${CENTER_A}/cashDrawers/drw-1`), {
        cashExpensesPiasters: 15000,
        expectedCashPiasters: 30000,
        lastMovementId: 'exp-1',
        lastMovementType: 'expense',
        updatedAt: serverTimestamp(),
      });
      await assertSucceeds(okExp.commit());
    }
    await assertFails(getDoc(doc(bmDb, `centers/${CENTER_A}/expenses/exp-nasr`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/expenses/exp-1`)));

    // Handover / close OK without touching numeric totals
    await assertSucceeds(updateDoc(doc(recDb, `centers/${CENTER_A}/cashDrawers/drw-1`), {
      status: 'handed_over',
      handedOverToName: 'منى',
      updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(recDb, `centers/${CENTER_A}/cashDrawers/drw-1`), {
      status: 'closed',
      countedCashPiasters: 30000,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/cashDrawers/drw-1`), {
      countedCashPiasters: 99999,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(getDoc(doc(docDb, `centers/${CENTER_A}/cashDrawers/drw-1`)));
    await assertFails(getDoc(doc(invDb, `centers/${CENTER_A}/cashDrawers/drw-1`)));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/cashDrawers/drw-1`)));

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

  await check('Services catalog & prices: management-only create/update; reception/doctor/specialist denied write; delete denied', async () => {
    await assertSucceeds(setDoc(doc(bmDb, `centers/${CENTER_A}/services/svc-cryo`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      name: 'كرايو',
      category: 'devices',
      durationMin: 45,
      pricePiasters: 65000,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-bm-maadi',
    }));
    await assertSucceeds(getDoc(doc(recDb, `centers/${CENTER_A}/services/svc-cryo`)));
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/services/svc-cryo`), {
      pricePiasters: 1000,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(docDb, `centers/${CENTER_A}/services/svc-cryo`), {
      pricePiasters: 1000,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/services/svc-cryo`)));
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

  // ---- Username (@rosa.invalid) Staff Accounts, Uniqueness, First-Login Flag, Deactivation & Branch Manager Scope ----
  await check('Username (@rosa.invalid) staff accounts: email_verified exempted ONLY for active staff docs; unverified real email & orphaned @rosa.invalid denied', async () => {
    const rogueStaffDb = testEnv.authenticatedContext('uid-rogue-rosa', {
      email: 'hacker@rosa.invalid',
      email_verified: false,
    }).firestore();
    const unverifiedRealDb = testEnv.authenticatedContext('uid-unv-real', {
      email: 'realuser@gmail.com',
      email_verified: false,
    }).firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const ts = new Date();
      // Even if a staff doc exists for an unverified REAL email, rules MUST STILL reject it
      await setDoc(doc(db, `centers/${CENTER_A}/users/uid-unv-real`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        branchIds: ['br-maadi'],
        uid: 'uid-unv-real',
        fullName: 'Unverified Real Email',
        email: 'realuser@gmail.com',
        role: 'reception',
        twoFactorEnabled: false,
        isActive: true,
        createdAt: ts,
        updatedAt: ts,
        createdBy: 'uid-console-admin',
      });
      // Even if a /systemAdmins doc exists for an unverified @rosa.invalid account, MUST be rejected
      await setDoc(doc(db, 'systemAdmins/uid-rogue-rosa'), {
        role: 'system_admin',
        isActive: true,
      });
    });

    await assertFails(getDoc(doc(rogueStaffDb, `centers/${CENTER_A}`)));
    await assertFails(getDoc(doc(rogueStaffDb, `centers/${CENTER_A}/patients/pt-maadi`)));
    await assertFails(getDoc(doc(rogueStaffDb, `centers/${CENTER_A}/branches/br-maadi`)));
    await assertFails(getDoc(doc(rogueStaffDb, 'systemAdmins/uid-rogue-rosa')));
    await assertFails(getDoc(doc(unverifiedRealDb, `centers/${CENTER_A}/patients/pt-maadi`)));
    await assertFails(getDoc(doc(unverifiedRealDb, `centers/${CENTER_A}/users/uid-unv-real`)));
  });

  await check('Username creation: atomic /users + /usernames batch enforced, duplicate denied, branch_manager scoped to own branch & non-admin roles', async () => {
    const newStaffUid = 'uid-sara-rosa';
    const bmNewStaffUid = 'uid-mona-rosa';

    // Exploit: create username user WITHOUT /usernames lock doc
    await assertFails(setDoc(doc(adminDb, `centers/${CENTER_A}/users/uid-no-lock`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      branchIds: ['br-maadi'],
      uid: 'uid-no-lock',
      username: 'nolock_user',
      fullName: 'بدون حجز',
      email: 'nolock_user@rosa.invalid',
      role: 'reception',
      twoFactorEnabled: false,
      mustChangePassword: true,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-console-admin',
    }));

    // Exploit: system_admin role with synthetic @rosa.invalid email MUST be denied
    {
      const badAdminBatch = writeBatch(adminDb);
      badAdminBatch.set(doc(adminDb, `centers/${CENTER_A}/users/uid-bad-rosa-admin`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        branchIds: ['br-maadi'],
        uid: 'uid-bad-rosa-admin',
        username: 'fake_admin',
        fullName: 'مدير وهمي',
        email: 'fake_admin@rosa.invalid',
        role: 'system_admin',
        twoFactorEnabled: false,
        mustChangePassword: true,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-console-admin',
      });
      badAdminBatch.set(doc(adminDb, `centers/${CENTER_A}/usernames/fake_admin`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        uid: 'uid-bad-rosa-admin',
        username: 'fake_admin',
        createdAt: serverTimestamp(),
        createdBy: 'uid-console-admin',
      });
      await assertFails(badAdminBatch.commit());
    }

    // Valid: system_admin creates @sara_maadi atomically with /usernames/sara_maadi
    {
      const okBatch = writeBatch(adminDb);
      okBatch.set(doc(adminDb, `centers/${CENTER_A}/users/${newStaffUid}`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        branchIds: ['br-maadi'],
        uid: newStaffUid,
        username: 'sara_maadi',
        fullName: 'سارة محمد',
        email: 'sara_maadi@rosa.invalid',
        role: 'reception',
        twoFactorEnabled: false,
        mustChangePassword: true,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-console-admin',
      });
      okBatch.set(doc(adminDb, `centers/${CENTER_A}/usernames/sara_maadi`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        uid: newStaffUid,
        username: 'sara_maadi',
        createdAt: serverTimestamp(),
        createdBy: 'uid-console-admin',
      });
      await assertSucceeds(okBatch.commit());
    }

    // Exploit: duplicate username reservation MUST fail
    {
      const dupBatch = writeBatch(adminDb);
      dupBatch.set(doc(adminDb, `centers/${CENTER_A}/users/uid-dup-user`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        branchIds: ['br-maadi'],
        uid: 'uid-dup-user',
        username: 'sara_maadi',
        fullName: 'مستخدم مكرر',
        email: 'sara_maadi@rosa.invalid',
        role: 'reception',
        twoFactorEnabled: false,
        mustChangePassword: true,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-console-admin',
      });
      dupBatch.set(doc(adminDb, `centers/${CENTER_A}/usernames/sara_maadi`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        uid: 'uid-dup-user',
        username: 'sara_maadi',
        createdAt: serverTimestamp(),
        createdBy: 'uid-console-admin',
      });
      await assertFails(dupBatch.commit());
    }

    // Exploit: branch_manager CANNOT create system_admin or branch_manager or staff in another branch
    for (const bad of [
      { id: 'uid-bm-sys', uname: 'bm_sys', branchId: 'br-maadi', role: 'system_admin' },
      { id: 'uid-bm-bm', uname: 'bm_otherbm', branchId: 'br-maadi', role: 'branch_manager' },
      { id: 'uid-bm-nasr', uname: 'bm_nasr', branchId: 'br-nasr', role: 'reception' },
    ]) {
      const b = writeBatch(bmDb);
      b.set(doc(bmDb, `centers/${CENTER_A}/users/${bad.id}`), {
        centerId: CENTER_A,
        branchId: bad.branchId,
        branchIds: [bad.branchId],
        uid: bad.id,
        username: bad.uname,
        fullName: 'اختبار مرفوض',
        email: `${bad.uname}@rosa.invalid`,
        role: bad.role,
        twoFactorEnabled: false,
        mustChangePassword: true,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-bm-maadi',
      });
      b.set(doc(bmDb, `centers/${CENTER_A}/usernames/${bad.uname}`), {
        centerId: CENTER_A,
        branchId: bad.branchId,
        uid: bad.id,
        username: bad.uname,
        createdAt: serverTimestamp(),
        createdBy: 'uid-bm-maadi',
      });
      await assertFails(b.commit());
    }

    // Valid: branch_manager creates reception staff inside their OWN branch
    {
      const bmOk = writeBatch(bmDb);
      bmOk.set(doc(bmDb, `centers/${CENTER_A}/users/${bmNewStaffUid}`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        branchIds: ['br-maadi'],
        uid: bmNewStaffUid,
        username: 'mona_maadi',
        fullName: 'منى عادل',
        email: 'mona_maadi@rosa.invalid',
        role: 'reception',
        twoFactorEnabled: false,
        mustChangePassword: true,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-bm-maadi',
      });
      bmOk.set(doc(bmDb, `centers/${CENTER_A}/usernames/mona_maadi`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        uid: bmNewStaffUid,
        username: 'mona_maadi',
        createdAt: serverTimestamp(),
        createdBy: 'uid-bm-maadi',
      });
      await assertSucceeds(bmOk.commit());
    }

    // Username lock docs cannot be listed by anyone, read by non-management, updated, or deleted
    await assertFails(getDoc(doc(recDb, `centers/${CENTER_A}/usernames/sara_maadi`)));
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/usernames/sara_maadi`), {
      uid: 'uid-hijack',
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/usernames/sara_maadi`)));
  });

  await check('Username staff lifecycle: first-login mustChangePassword self-clear ok; self role/branch/active tampering denied; instant deactivation blocks immediately', async () => {
    const saraDb = testEnv.authenticatedContext('uid-sara-rosa', {
      email: 'sara_maadi@rosa.invalid',
      email_verified: false,
    }).firestore();

    // Active @rosa.invalid staff can read own doc & branch patients
    await assertSucceeds(getDoc(doc(saraDb, `centers/${CENTER_A}/users/uid-sara-rosa`)));
    await assertSucceeds(getDoc(doc(saraDb, `centers/${CENTER_A}/patients/pt-maadi`)));

    // Exploit: cannot read another branch's patients or modify own role/branch/isActive
    await assertFails(getDoc(doc(saraDb, `centers/${CENTER_A}/patients/pt-nasr`)));
    await assertFails(updateDoc(doc(saraDb, `centers/${CENTER_A}/users/uid-sara-rosa`), {
      role: 'system_admin',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(saraDb, `centers/${CENTER_A}/users/uid-sara-rosa`), {
      branchId: 'br-nasr',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(bmDb, `centers/${CENTER_A}/users/uid-bm-maadi`), {
      role: 'system_admin',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(bmDb, `centers/${CENTER_A}/users/uid-bm-maadi`), {
      branchId: 'br-nasr',
      updatedAt: serverTimestamp(),
    }));

    // Valid: clear mustChangePassword true -> false ONLY
    await assertSucceeds(updateDoc(doc(saraDb, `centers/${CENTER_A}/users/uid-sara-rosa`), {
      mustChangePassword: false,
      passwordChangedAt: '2026-12-30T12:00:00Z',
      updatedAt: serverTimestamp(),
    }));
    // Exploit: cannot flip it back or change anything else afterwards
    await assertFails(updateDoc(doc(saraDb, `centers/${CENTER_A}/users/uid-sara-rosa`), {
      mustChangePassword: true,
      updatedAt: serverTimestamp(),
    }));

    // Deactivation by branch_manager blocks @rosa.invalid staff IMMEDIATELY
    await assertSucceeds(updateDoc(doc(bmDb, `centers/${CENTER_A}/users/uid-sara-rosa`), {
      isActive: false,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(getDoc(doc(saraDb, `centers/${CENTER_A}/patients/pt-maadi`)));
    await assertFails(getDoc(doc(saraDb, `centers/${CENTER_A}/branches/br-maadi`)));
    await assertFails(updateDoc(doc(saraDb, `centers/${CENTER_A}/users/uid-sara-rosa`), {
      isActive: true,
      updatedAt: serverTimestamp(),
    }));
  });

  // ---- Rosa Cards, nationalIdLast4 removal & Patient Balance Wallet ----
  await check('nationalIdLast4 field is REJECTED on patient create and update', async () => {
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/patients/pt-nid-fail`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      fileNo: 'RS-9901',
      fullName: 'مريض مرفوض',
      phone: '+201099887766',
      gender: 'female',
      nationalIdLast4: '1234',
      status: 'active',
      hasActiveContraindication: false,
      hasSignedPrivacyConsent: false,
      walletBalancePiasters: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/patients/pt-maadi`), {
      nationalIdLast4: '1234',
      updatedAt: serverTimestamp(),
    }));
  });

  await check('Membership card batches: management issues ROSA-xxxx atomically; reception & mismatched ID denied; atomic link works; dual-link & re-link cancelled denied', async () => {
    // Non-management denied issuing counter, batch, or available cards
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/counters/membershipCards`), {
      centerId: CENTER_A,
      nextSeq: 3,
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/cardBatches/batch-rec-fail`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      count: 1,
      startSeq: 1,
      endSeq: 1,
      startCardNumber: 'ROSA-0001',
      endCardNumber: 'ROSA-0001',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/patientCards/card_ROSA-0001`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      cardNumber: 'ROSA-0001',
      batchId: 'batch-1',
      patientId: '',
      patientName: '',
      fileNo: '',
      token: 'itq_card_0123456789abcdef01234567',
      tokenHash: 'hash_0123456789abcdef01234567',
      status: 'available',
      issuedAt: '2026-12-31T10:00:00.000Z',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));

    // Management denied if doc ID does not match card_<cardNumber>
    await assertFails(setDoc(doc(bmDb, `centers/${CENTER_A}/patientCards/wrong_id_0001`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      cardNumber: 'ROSA-0001',
      batchId: 'batch-1',
      patientId: '',
      patientName: '',
      fileNo: '',
      token: 'itq_card_0123456789abcdef01234567',
      tokenHash: 'hash_0123456789abcdef01234567',
      status: 'available',
      issuedAt: '2026-12-31T10:00:00.000Z',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-bm-maadi',
    }));

    // Valid: branch_manager issues batch of 2 cards atomically with counter
    {
      const issueBatch = writeBatch(bmDb);
      issueBatch.set(doc(bmDb, `centers/${CENTER_A}/counters/membershipCards`), {
        centerId: CENTER_A,
        nextSeq: 3,
        updatedAt: serverTimestamp(),
        createdBy: 'uid-bm-maadi',
      });
      issueBatch.set(doc(bmDb, `centers/${CENTER_A}/cardBatches/batch-rosa-1`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        count: 2,
        startSeq: 1,
        endSeq: 2,
        startCardNumber: 'ROSA-0001',
        endCardNumber: 'ROSA-0002',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-bm-maadi',
      });
      issueBatch.set(doc(bmDb, `centers/${CENTER_A}/patientCards/card_ROSA-0001`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        cardNumber: 'ROSA-0001',
        batchId: 'batch-rosa-1',
        patientId: '',
        patientName: '',
        fileNo: '',
        token: 'itq_card_aaaa0000bbbb1111cccc2222',
        tokenHash: 'hash_aaaa0000bbbb1111cccc2222',
        status: 'available',
        issuedAt: '2026-12-31T10:00:00.000Z',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-bm-maadi',
      });
      issueBatch.set(doc(bmDb, `centers/${CENTER_A}/patientCards/card_ROSA-0002`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        cardNumber: 'ROSA-0002',
        batchId: 'batch-rosa-1',
        patientId: '',
        patientName: '',
        fileNo: '',
        token: 'itq_card_dddd3333eeee4444ffff5555',
        tokenHash: 'hash_dddd3333eeee4444ffff5555',
        status: 'available',
        issuedAt: '2026-12-31T10:00:00.000Z',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-bm-maadi',
      });
      await assertSucceeds(issueBatch.commit());
    }

    // Valid: reception registers new patient AND links ROSA-0001 atomically
    {
      const regBatch = writeBatch(recDb);
      regBatch.set(doc(recDb, `centers/${CENTER_A}/patients/pt-card-new`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        fileNo: 'RS-2001',
        fullName: 'ياسمين خالد',
        phone: '+201022334455',
        gender: 'female',
        status: 'active',
        hasActiveContraindication: false,
        hasSignedPrivacyConsent: false,
        walletBalancePiasters: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      regBatch.update(doc(recDb, `centers/${CENTER_A}/patientCards/card_ROSA-0001`), {
        status: 'linked',
        patientId: 'pt-card-new',
        patientName: 'ياسمين خالد',
        fileNo: 'RS-2001',
        linkedAt: '2026-12-31T10:05:00.000Z',
        linkedBy: 'uid-rec-maadi',
        updatedAt: serverTimestamp(),
      });
      await assertSucceeds(regBatch.commit());
    }

    // Exploit: dual-linking already linked ROSA-0001 to a second patient DENIED (even for system_admin)
    await assertFails(updateDoc(doc(recDb, `centers/${CENTER_A}/patientCards/card_ROSA-0001`), {
      status: 'linked',
      patientId: 'pt-maadi',
      patientName: 'مريم حسن',
      fileNo: 'ITQ-1001',
      linkedAt: '2026-12-31T10:06:00.000Z',
      linkedBy: 'uid-rec-maadi',
      updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/patientCards/card_ROSA-0001`), {
      status: 'linked',
      patientId: 'pt-maadi',
      patientName: 'مريم حسن',
      fileNo: 'ITQ-1001',
      linkedAt: '2026-12-31T10:06:00.000Z',
      linkedBy: 'uid-console-admin',
      updatedAt: serverTimestamp(),
    }));

    // Valid: cancel lost card ROSA-0001 and replace with ROSA-0002 atomically
    {
      const replaceBatch = writeBatch(recDb);
      replaceBatch.update(doc(recDb, `centers/${CENTER_A}/patientCards/card_ROSA-0001`), {
        status: 'cancelled',
        revokedAt: '2026-12-31T10:10:00.000Z',
        revokedBy: 'uid-rec-maadi',
        revokeReason: 'فقدان الكارت',
        updatedAt: serverTimestamp(),
      });
      replaceBatch.update(doc(recDb, `centers/${CENTER_A}/patientCards/card_ROSA-0002`), {
        status: 'linked',
        patientId: 'pt-card-new',
        patientName: 'ياسمين خالد',
        fileNo: 'RS-2001',
        linkedAt: '2026-12-31T10:10:00.000Z',
        linkedBy: 'uid-rec-maadi',
        updatedAt: serverTimestamp(),
      });
      await assertSucceeds(replaceBatch.commit());
    }

    // Exploit: cancelled card cannot be re-linked or reactivated
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/patientCards/card_ROSA-0001`), {
      status: 'linked',
      patientId: 'pt-maadi',
      patientName: 'مريم حسن',
      fileNo: 'ITQ-1001',
      linkedAt: '2026-12-31T10:15:00.000Z',
      linkedBy: 'uid-console-admin',
      updatedAt: serverTimestamp(),
    }));
  });

  await check('Patient wallet balance: manual edit blocked even for system_admin; atomic deposit/invoice_deduction/refund enforced; negative balance denied', async () => {
    // Seed an open cash drawer and an unpaid invoice for pt-maadi
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const ts = new Date();
      await setDoc(doc(db, `centers/${CENTER_A}/cashDrawers/drw-wallet-1`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        openingCashPiasters: 10000,
        cashPaymentsPiasters: 0,
        visaTotalPiasters: 0,
        cashRefundsPiasters: 0,
        cashExpensesPiasters: 0,
        expectedCashPiasters: 10000,
        status: 'open',
        createdAt: ts,
        updatedAt: ts,
        createdBy: 'uid-rec-maadi',
      });
      await setDoc(doc(db, `centers/${CENTER_A}/invoices/inv-wallet-1`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        patientId: 'pt-maadi',
        subtotalPiasters: 30000,
        discountPiasters: 0,
        discountStatus: 'none',
        totalPiasters: 30000,
        paidPiasters: 0,
        remainingPiasters: 30000,
        status: 'unpaid',
        createdAt: ts,
        updatedAt: ts,
        createdBy: 'uid-rec-maadi',
      });
    });

    // Exploit: creating patient with positive wallet balance or lastLedgerEntryId denied
    await assertFails(setDoc(doc(recDb, `centers/${CENTER_A}/patients/pt-pos-bal`), {
      centerId: CENTER_A,
      branchId: 'br-maadi',
      fileNo: 'RS-3001',
      fullName: 'رصيد مزيف',
      phone: '+201066778899',
      gender: 'male',
      status: 'active',
      walletBalancePiasters: 50000,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: 'uid-rec-maadi',
    }));

    // Exploit: direct manual edit of walletBalancePiasters DENIED for EVERY role including system_admin
    for (const db of [recDb, bmDb, adminDb]) {
      await assertFails(updateDoc(doc(db, `centers/${CENTER_A}/patients/pt-maadi`), {
        walletBalancePiasters: 100000,
        updatedAt: serverTimestamp(),
      }));
    }

    // Exploit: cash deposit without open drawer update denied
    {
      const badDep = writeBatch(recDb);
      badDep.set(doc(recDb, `centers/${CENTER_A}/patientLedger/led_bad_nodrw`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        patientId: 'pt-maadi',
        type: 'deposit',
        method: 'cash',
        amountPiasters: 50000,
        signedDeltaPiasters: 50000,
        balanceBeforePiasters: 0,
        balanceAfterPiasters: 50000,
        entryDate: '2026-12-31',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      badDep.update(doc(recDb, `centers/${CENTER_A}/patients/pt-maadi`), {
        walletBalancePiasters: 50000,
        lastLedgerEntryId: 'led_bad_nodrw',
        updatedAt: serverTimestamp(),
      });
      await assertFails(badDep.commit());
    }

    // Valid: atomic cash deposit + open cash drawer + patient balance (0 -> 50000)
    {
      const depOk = writeBatch(recDb);
      depOk.set(doc(recDb, `centers/${CENTER_A}/patientLedger/led_dep_001`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        patientId: 'pt-maadi',
        type: 'deposit',
        method: 'cash',
        amountPiasters: 50000,
        signedDeltaPiasters: 50000,
        balanceBeforePiasters: 0,
        balanceAfterPiasters: 50000,
        entryDate: '2026-12-31',
        cashDrawerId: 'drw-wallet-1',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      depOk.update(doc(recDb, `centers/${CENTER_A}/patients/pt-maadi`), {
        walletBalancePiasters: 50000,
        lastLedgerEntryId: 'led_dep_001',
        updatedAt: serverTimestamp(),
      });
      depOk.update(doc(recDb, `centers/${CENTER_A}/cashDrawers/drw-wallet-1`), {
        cashPaymentsPiasters: 50000,
        expectedCashPiasters: 60000,
        lastMovementId: 'led_dep_001',
        lastMovementType: 'wallet_deposit',
        updatedAt: serverTimestamp(),
      });
      await assertSucceeds(depOk.commit());
    }

    // Valid: atomic invoice payment from wallet (50000 -> 20000, invoice paid 0 -> 30000, no drawer)
    {
      const payWallet = writeBatch(recDb);
      payWallet.set(doc(recDb, `centers/${CENTER_A}/patientLedger/led_ded_001`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        patientId: 'pt-maadi',
        type: 'invoice_deduction',
        method: 'wallet',
        amountPiasters: 30000,
        signedDeltaPiasters: -30000,
        balanceBeforePiasters: 50000,
        balanceAfterPiasters: 20000,
        entryDate: '2026-12-31',
        invoiceId: 'inv-wallet-1',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      payWallet.set(doc(recDb, `centers/${CENTER_A}/payments/pay_wal_001`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        invoiceId: 'inv-wallet-1',
        patientId: 'pt-maadi',
        method: 'wallet',
        amountPiasters: 30000,
        walletLedgerId: 'led_ded_001',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      payWallet.update(doc(recDb, `centers/${CENTER_A}/patients/pt-maadi`), {
        walletBalancePiasters: 20000,
        lastLedgerEntryId: 'led_ded_001',
        updatedAt: serverTimestamp(),
      });
      payWallet.update(doc(recDb, `centers/${CENTER_A}/invoices/inv-wallet-1`), {
        paidPiasters: 30000,
        remainingPiasters: 0,
        status: 'paid',
        lastPaymentId: 'pay_wal_001',
        updatedAt: serverTimestamp(),
      });
      await assertSucceeds(payWallet.commit());
    }

    // Exploit: reception CANNOT issue wallet refund (management only)
    {
      const recRefund = writeBatch(recDb);
      recRefund.set(doc(recDb, `centers/${CENTER_A}/patientLedger/led_ref_rec`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        patientId: 'pt-maadi',
        type: 'refund',
        method: 'cash',
        amountPiasters: 5000,
        signedDeltaPiasters: -5000,
        balanceBeforePiasters: 20000,
        balanceAfterPiasters: 15000,
        entryDate: '2026-12-31',
        cashDrawerId: 'drw-wallet-1',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-rec-maadi',
      });
      recRefund.update(doc(recDb, `centers/${CENTER_A}/patients/pt-maadi`), {
        walletBalancePiasters: 15000,
        lastLedgerEntryId: 'led_ref_rec',
        updatedAt: serverTimestamp(),
      });
      recRefund.update(doc(recDb, `centers/${CENTER_A}/cashDrawers/drw-wallet-1`), {
        cashRefundsPiasters: 5000,
        expectedCashPiasters: 55000,
        lastMovementId: 'led_ref_rec',
        lastMovementType: 'wallet_refund',
        updatedAt: serverTimestamp(),
      });
      await assertFails(recRefund.commit());
    }

    // Exploit: over-refund causing negative balance denied even for branch_manager
    {
      const overRefund = writeBatch(bmDb);
      overRefund.set(doc(bmDb, `centers/${CENTER_A}/patientLedger/led_ref_over`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        patientId: 'pt-maadi',
        type: 'refund',
        method: 'cash',
        amountPiasters: 25000,
        signedDeltaPiasters: -25000,
        balanceBeforePiasters: 20000,
        balanceAfterPiasters: -5000,
        entryDate: '2026-12-31',
        cashDrawerId: 'drw-wallet-1',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-bm-maadi',
      });
      overRefund.update(doc(bmDb, `centers/${CENTER_A}/patients/pt-maadi`), {
        walletBalancePiasters: -5000,
        lastLedgerEntryId: 'led_ref_over',
        updatedAt: serverTimestamp(),
      });
      overRefund.update(doc(bmDb, `centers/${CENTER_A}/cashDrawers/drw-wallet-1`), {
        cashRefundsPiasters: 25000,
        expectedCashPiasters: 35000,
        lastMovementId: 'led_ref_over',
        lastMovementType: 'wallet_refund',
        updatedAt: serverTimestamp(),
      });
      await assertFails(overRefund.commit());
    }

    // Valid: branch_manager atomic cash refund (20000 -> 15000) with open drawer
    {
      const okRefund = writeBatch(bmDb);
      okRefund.set(doc(bmDb, `centers/${CENTER_A}/patientLedger/led_ref_ok`), {
        centerId: CENTER_A,
        branchId: 'br-maadi',
        patientId: 'pt-maadi',
        type: 'refund',
        method: 'cash',
        amountPiasters: 5000,
        signedDeltaPiasters: -5000,
        balanceBeforePiasters: 20000,
        balanceAfterPiasters: 15000,
        entryDate: '2026-12-31',
        cashDrawerId: 'drw-wallet-1',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'uid-bm-maadi',
      });
      okRefund.update(doc(bmDb, `centers/${CENTER_A}/patients/pt-maadi`), {
        walletBalancePiasters: 15000,
        lastLedgerEntryId: 'led_ref_ok',
        updatedAt: serverTimestamp(),
      });
      okRefund.update(doc(bmDb, `centers/${CENTER_A}/cashDrawers/drw-wallet-1`), {
        cashRefundsPiasters: 5000,
        expectedCashPiasters: 55000,
        lastMovementId: 'led_ref_ok',
        lastMovementType: 'wallet_refund',
        updatedAt: serverTimestamp(),
      });
      await assertSucceeds(okRefund.commit());
    }

    // Ledger entries are strictly append-only (no update or delete)
    await assertFails(updateDoc(doc(adminDb, `centers/${CENTER_A}/patientLedger/led_dep_001`), {
      amountPiasters: 999999,
      updatedAt: serverTimestamp(),
    }));
    await assertFails(deleteDoc(doc(adminDb, `centers/${CENTER_A}/patientLedger/led_dep_001`)));
  });

  console.log(`\nALL ${passed} EMULATOR RULE TESTS PASSED.`);
} finally {
  await testEnv.cleanup();
}
