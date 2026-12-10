import fs from 'fs';
import path from 'path';
import assert from 'assert';

/**
 * Phase 0 & Phase 5 Security Rules Verification Suite (Dirty Dozen + Blueprint Completeness)
 * Verifies every collection in firebase-blueprint.json is secured in firestore.rules and validates
 * every invariant from security_spec.md without leaking client-bypassable paths.
 */

const rootDir = process.cwd();
const rulesPath = path.join(rootDir, 'firestore.rules');
const blueprintPath = path.join(rootDir, 'firebase-blueprint.json');

const rulesSource = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
  entities: Record<string, unknown>;
  firestore: Record<string, { schema: { $ref: string }; description: string }>;
};

export interface DirtyDozenCase {
  id: number;
  name: string;
  targetPath: string;
  payload: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  assertEnforcedInRules: () => void;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on Subcollection Create',
    targetPath: '/users/victimUid/memories/1001',
    payload: { uid: 'victimUid', category: 'facts', content: 'spoofed' },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: () => {
      assert(rulesSource.includes('data.uid == request.auth.uid'), 'Missing uid == request.auth.uid invariant');
      assert(rulesSource.includes('isOwner(userId)'), 'Missing isOwner check');
    },
  },
  {
    id: 2,
    name: 'Cross-Tenant PII Read',
    targetPath: '/users/victimUid',
    payload: {},
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: () => {
      assert(
        rulesSource.includes('allow get: if isValidId(userId) && (isOwner(userId) || isAdmin());'),
        'Users PII get rule must restrict to owner or admin'
      );
      assert(rulesSource.includes('allow list: if isAdmin();'), 'Users list must be admin-only');
    },
  },
  {
    id: 3,
    name: 'Unverified Admin Email Spoof',
    targetPath: '/users/userUid/memories/1002',
    payload: { email: 'xhkbasharat786@gmail.com', email_verified: false },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: () => {
      assert(
        rulesSource.includes('request.auth.token.email_verified == true'),
        'Must verify email_verified == true'
      );
      assert(rulesSource.includes('isVerifiedUser()'), 'Admin helper must require isVerifiedUser()');
    },
  },
  {
    id: 4,
    name: 'Ghost / Shadow Field Injection',
    targetPath: '/users/userUid/memories/1003',
    payload: { isVerified: true, role: 'superadmin' },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: () => {
      assert(rulesSource.includes('data.keys().hasAll('), 'Missing strict hasAll');
      assert(rulesSource.includes('data.keys().hasOnly('), 'Missing strict hasOnly');
    },
  },
  {
    id: 5,
    name: 'System Telemetry Forgery on Agent Config',
    targetPath: '/users/userUid/agentConfigs/research',
    payload: { missionsCount: 9999, successCount: 9999 },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: () => {
      assert(
        rulesSource.includes("incoming().diff(existing()).affectedKeys().hasOnly(['enabled', 'permissionMode', 'allowedTools', 'customInstructions', 'maxSteps', 'timeoutMs', 'updatedAt'])"),
        'agentConfigs update must exclude missionsCount and successCount'
      );
    },
  },
  {
    id: 6,
    name: 'Client Timestamp Backdating',
    targetPath: '/users/userUid/memoryTasks/2001',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: () => {
      assert(rulesSource.includes('incoming().createdAt == request.time'), 'Must enforce request.time on create');
      assert(rulesSource.includes('incoming().updatedAt == request.time'), 'Must enforce request.time on update');
    },
  },
  {
    id: 7,
    name: 'ID Poisoning & Oversized Document ID',
    targetPath: `/users/userUid/memories/${'a'.repeat(500)}`,
    payload: {},
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: () => {
      assert(
        rulesSource.includes("id.size() <= 128 && id.matches('^[a-zA-Z0-9_\\\\-]+$')"),
        'Missing isValidId regex & length guard'
      );
    },
  },
  {
    id: 8,
    name: 'Type & Length Poisoning',
    targetPath: '/users/userUid/memoryTasks/2002',
    payload: { title: true },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: () => {
      assert(
        rulesSource.includes('val is string && val.size() >= 1 && val.size() <= maxLen'),
        'Missing string type and size enforcement'
      );
    },
  },
  {
    id: 9,
    name: 'Terminal State Unlock on Approval Request',
    targetPath: '/users/userUid/approvalRequests/3001',
    payload: { status: 'approved' },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: () => {
      assert(
        rulesSource.includes("existing().status == 'pending' &&"),
        'Missing terminal state lock on approvalRequests'
      );
    },
  },
  {
    id: 10,
    name: 'Immutable Owner / Sync Version Tampering',
    targetPath: '/users/userUid/syncedUserState/default',
    payload: { uid: 'otherUid', syncVersion: 0 },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: () => {
      assert(rulesSource.includes('incoming().uid == existing().uid'), 'Missing immutable uid check');
      assert(rulesSource.includes('incoming().syncVersion >= existing().syncVersion'), 'Missing monotonic syncVersion');
    },
  },
  {
    id: 11,
    name: 'System Audit Log Tampering',
    targetPath: '/users/userUid/memoryAuditLogs/4001',
    payload: { action: 'DELETE_AUDIT' },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: () => {
      assert(rulesSource.includes('match /memoryAuditLogs/{logId}'), 'Missing memoryAuditLogs rule');
      assert(rulesSource.includes('match /executionLogs/{logId}'), 'Missing executionLogs rule');
      assert(rulesSource.includes('match /workspaceAuditLogs/{logId}'), 'Missing workspaceAuditLogs rule');
    },
  },
  {
    id: 12,
    name: 'Global Catalog Poisoning & Unbounded Array Guard',
    targetPath: '/agents/research',
    payload: { allowedTools: Array.from({ length: 100 }, (_, i) => i) },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: () => {
      assert(rulesSource.includes('listVal.size() <= maxItems'), 'Missing bounded array guard');
      assert(rulesSource.includes('match /agents/{agentSlug}'), 'Missing agents catalog match block');
      assert(rulesSource.includes('match /tools/{toolName}'), 'Missing tools catalog match block');
    },
  },
];

function runVerification() {
  // Pillar 0 default deny check
  assert(
    rulesSource.includes('match /{document=**} {\n      allow read, write: if false;\n    }'),
    'Default-deny catch-all block must be present'
  );

  // Blueprint completeness check: every collection path in firebase-blueprint.json must be matched
  const collectionNames = Object.keys(blueprint.firestore).map((p) => {
    const parts = p.split('/').filter(Boolean);
    return parts.length === 2 ? parts[0] : parts[2];
  });

  for (const col of new Set(collectionNames)) {
    assert(
      rulesSource.includes(`match /${col}/`),
      `Blueprint collection "${col}" is missing a match block in firestore.rules`
    );
  }

  // Verify no insecure blanket reads or get()/exists() in allow list
  const listLines = rulesSource
    .split('\n')
    .filter((line) => line.trim().startsWith('allow list:'));
  for (const line of listLines) {
    assert(
      !line.includes('get(') && !line.includes('exists('),
      `allow list must not call get() or exists(): ${line}`
    );
  }

  for (const testCase of DIRTY_DOZEN_PAYLOADS) {
    testCase.assertEnforcedInRules();
  }

  console.log(
    `[firestore.rules.test] Verified ${collectionNames.length} blueprint paths and ${DIRTY_DOZEN_PAYLOADS.length}/12 Dirty Dozen invariants.`
  );
}

runVerification();
