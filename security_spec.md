# SHEIKH AI — Firestore Security Specification (Phase 0)

## 1. Data Invariants

1. **Zero-Trust Default Deny**: Every document path not explicitly matched under `/databases/{database}/documents` is denied by default (`match /{document=**} { allow read, write: if false; }`).
2. **Verified Operator Isolation (PII Protection)**: `/users/{userId}` contains sensitive PII (`email`, `displayName`). Reads (`get`) and writes are restricted strictly to the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) or a bootstrapped verified admin. Top-level `/users` `list` queries are forbidden for standard users.
3. **Master Gate Parent Synchronization**: Every subcollection document under `/users/{userId}/...` requires both `request.auth.uid == userId` AND `exists(/databases/$(database)/documents/users/$(userId))` on create/update/delete, ensuring instantaneous revocation if the parent user document is deleted.
4. **System-Generated & Server-Only Paths**:
   - Audit trails (`/memoryAuditLogs`, `/executionLogs`, `/workspaceAuditLogs`, `/toolExecutions`, `/taskResults`, `/backgroundJobRuns`, `/proactiveBriefings`, `/agents`, `/tools`, `/admins`) are server-written via Firebase Admin SDK (`adminDb`). Client writes are strictly forbidden (`allow write: if false`).
   - System telemetry fields (`missionsCount`, `successCount`, `lastStatus`, `lockedAt`, `lockOwner`, `embedding`) cannot be forged or overwritten from client updates.
5. **Temporal Integrity & Immutable Identity**:
   - `uid`, `id`, and `createdAt` cannot be changed after creation (`incoming().uid == existing().uid && incoming().id == existing().id && incoming().createdAt == existing().createdAt`).
   - Client `create` requires `incoming().createdAt == request.time && incoming().updatedAt == request.time`. Client `update` requires `incoming().updatedAt == request.time`.
6. **Terminal State Locking**:
   - `approvalRequests` and `userNotifications` approval decisions cannot be modified once `existing().status in ['approved', 'rejected']` (or `existing().approvalStatus in ['approved', 'rejected']`), unless overridden by a verified admin.
   - `orchestratorTasks` cannot transition out of terminal states (`completed`, `failed`, `cancelled`) via client updates.
7. **Query Enforcer (No Client Delegation)**:
   - Every `allow list` inside user subcollections evaluates `resource.data.uid == request.auth.uid` directly without calling `get()` or `exists()`.
8. **Path & Value Poisoning Prevention**:
   - Every document ID path variable is validated with `isValidId()` (`size() <= 128 && matches('^[a-zA-Z0-9_\\-]+$')`).
   - Every string validates `.size()`; every array enforces `.size() <= MAX` and validates element types when non-empty.

---

## 2. The "Dirty Dozen" Adversarial Test Payloads

| # | Attack Vector | Target Path | Malicious Payload / Context | Expected Outcome |
|---|--------------|-------------|----------------------------|------------------|
| 1 | **Identity Spoofing** | `/users/victimUid/memories/1001` | Signed in as `attackerUid`; payload has `{ uid: "victimUid", ... }` | `PERMISSION_DENIED` |
| 2 | **Cross-Tenant PII Read** | `/users/victimUid` | Signed in as `attackerUid`; `get(/users/victimUid)` | `PERMISSION_DENIED` |
| 3 | **Email Unverified Bypass** | `/users/userUid/memories/1002` | Signed in with `email_verified: false` claiming admin email `xhkbasharat786@gmail.com` | `PERMISSION_DENIED` |
| 4 | **Ghost / Shadow Field** | `/users/userUid/memories/1003` | Valid create fields + unexpected `{ isVerified: true, role: "admin" }` | `PERMISSION_DENIED` |
| 5 | **System Telemetry Forgery** | `/users/userUid/agentConfigs/research` | Update modifying `missionsCount: 9999, successCount: 9999` | `PERMISSION_DENIED` |
| 6 | **Timestamp Backdating** | `/users/userUid/memoryTasks/2001` | Create with client-forged `createdAt: Timestamp(2020-01-01)` != `request.time` | `PERMISSION_DENIED` |
| 7 | **ID Poisoning / DoW** | `/users/userUid/memories/${'a'.repeat(500)}` | Oversized or symbol-injected doc ID `../admin$poison` | `PERMISSION_DENIED` |
| 8 | **Type & Length Poisoning** | `/users/userUid/memoryTasks/2002` | Update setting `title: true` or 50KB `title` string | `PERMISSION_DENIED` |
| 9 | **Terminal State Unlock** | `/users/userUid/approvalRequests/3001` | Existing doc has `status: "rejected"`; client sends update `{ status: "approved" }` | `PERMISSION_DENIED` |
| 10 | **Immutable Owner Swap** | `/users/userUid/syncedUserState/default` | Update changing `uid` or `createdAt` | `PERMISSION_DENIED` |
| 11 | **Audit Log Tampering** | `/users/userUid/memoryAuditLogs/4001` | Owner attempts `create` or `delete` on audit trail | `PERMISSION_DENIED` |
| 12 | **Catalog Poisoning / Unbounded List** | `/agents/research` & `/users/userUid/agentConfigs/research` | Client writes to `/agents/research`, or sets `allowedTools` with 100 items or integer elements | `PERMISSION_DENIED` |
