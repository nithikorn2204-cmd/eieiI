# Security Specification — eiei computer (`eieil`)

## 1. Data Invariants
1. **Default Deny**: Every unmatched path in `/databases/{database}/documents` denies read and write access.
2. **Verified Identity**: All authenticated writes require `request.auth != null` and `request.auth.token.email_verified == true`.
3. **No Self-Assigned Privileges**: Creating `/users/{userId}` restricts `role` strictly to `'member'`; creating or editing `/admins/{userId}` and `/technicians/{userId}` is admin-only.
4. **Bootstrapped Admin**: `nithikorn2204@gmail.com` is recognized as admin only when `request.auth.token.email_verified == true`.
5. **PII Isolation**: `/users/{userId}` contains `email`, `phone`, and `address` and is readable/listable strictly by the owner (`userId == request.auth.uid`) or an admin.
6. **Parent Integrity**: Every `/payments/{paymentId}` creation verifies that `/repairs/{repairId}` exists and belongs to `request.auth.uid`.
7. **Server Timestamp Enforcement**: `createdAt` and `updatedAt` must equal `request.time`.
8. **Immutable Fields**: `uid`, `memberId`, `ticketCode`, `repairId`, `role` (for non-admins), and `createdAt` cannot be modified after creation.
9. **Terminal State Locking**: Once a repair reaches `status` `'delivered'` or `'cancelled'`, non-admin updates are blocked.
10. **Strict Keys & Bounded Sizes**: Every validation helper enforces `keys().hasAll(...)`, `keys().hasOnly(...)`, string `.size()` limits, numeric bounds, list `.size() <= 20`, and ID regex `^[a-zA-Z0-9_\-]+$`.
11. **Secure List Queries**: Every `allow list` rule evaluates `resource.data` (or `request.auth.uid` role lookup), never blanket `isSignedIn()`.
12. **Immutable Audit Logs**: `/auditLogs/{logId}` allows only admin create/read and forbids update/delete.

## 2. The "Dirty Dozen" Attack Payloads
1. **Privilege Escalation on Signup**: Member creates `/users/{uid}` with `{"role": "admin"}`.
2. **Shadow Field Injection**: Member updates `/users/{uid}` adding `{"isVerified": true}`.
3. **Email Spoofing Admin**: Unverified token (`email_verified: false`) matching `nithikorn2204@gmail.com` attempts admin write to `/services/svc1`.
4. **PII Cross-User Read**: Signed-in member A attempts `get /users/{memberB}`.
5. **Blanket User List Scraping**: Signed-in member A attempts `list /users`.
6. **Cross-Owner Repair Creation**: Member A creates `/repairs/rep1` with `{"memberId": "memberB"}`.
7. **Orphan Payment Creation**: Member A creates `/payments/pay1` pointing to nonexistent `repairId: "rep_missing"`.
8. **Client Timestamp Forgery**: Member A creates `/repairs/rep2` with `createdAt: "2020-01-01T00:00:00Z"`.
9. **Terminal Repair Mutation**: Technician attempts to update `/repairs/repDone` where existing `status == "delivered"`.
10. **Resource Poisoning ID**: Attacker creates `/repairs/{invalidIdWithSpacesOrHugeLength}`.
11. **Unbounded Array / Value Poisoning**: Member creates `/repairs/rep3` with `selectedServices` containing >20 items or `issueDescription` >1500 chars.
12. **Audit Log Tampering**: Admin or user attempts `update` or `delete` on `/auditLogs/log1`.
