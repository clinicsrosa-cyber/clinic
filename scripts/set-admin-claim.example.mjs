/**
 * One-time script to grant the `system_admin` Firebase Auth Custom Claim.
 * Run ONLY on a user-owned (upgraded/Blaze) Firebase project with Application Default Credentials:
 *
 *   npm install firebase-admin
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json node scripts/set-admin-claim.example.mjs <USER_UID>
 *
 * After running, the user must sign out and sign back in so Firebase refreshes their ID token.
 * Do NOT commit service account keys to git.
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

const uid = process.argv[2];
if (!uid) {
  console.error('Usage: node scripts/set-admin-claim.example.mjs <FIREBASE_USER_UID>');
  process.exit(1);
}

initializeApp({
  credential: applicationDefault(),
  projectId: firebaseConfig.projectId,
});

await getAuth().setCustomUserClaims(uid, { role: 'system_admin' });
console.log(`Custom claim { role: "system_admin" } set for UID: ${uid}`);
console.log('Sign out and back in to refresh the ID token.');
