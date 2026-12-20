# PhishShield Firestore Security Specification

## 1. Data Invariants
1. **Default Deny**: All paths are denied unless explicitly matched under `/users/{userId}`.
2. **Owner-Only PII Isolation**: `email` and entitlement fields are readable only by the matching verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`). Collection `list` queries are forbidden.
3. **ID Hardening**: `userId` and `uid` must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
4. **Immutable Ownership & Creation Time**: `uid`, `email`, and `createdAt` cannot change after creation.
5. **Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
6. **Terminal Paid Entitlement**: Once `is_paid` becomes `true`, client updates cannot revert `is_paid` back to `false`.
7. **Strict Key Allowlist**: Unknown/shadow fields (e.g., `isAdmin`, `role`) are strictly rejected on both `create` and `update`.

## 2. Dirty Dozen Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. Unauthenticated read of `/users/alice`
2. Unauthenticated write to `/users/alice`
3. Authenticated user `bob` reading `/users/alice` (PII leak)
4. Collection `list` query on `/users` (user enumeration)
5. Unverified email user creating `/users/alice` (`email_verified: false`)
6. Identity spoofing: `bob` creating `/users/bob` with `uid: "alice"`
7. Shadow field injection: creating `/users/alice` with extra field `isAdmin: true`
8. Fake timestamp: creating `/users/alice` with client-supplied past `createdAt`
9. Self-grant on create: creating `/users/alice` with `is_paid: true` before payment
10. Invalid payment ID format: updating `is_paid: true` with `razorpay_payment_id: "hacked"`
11. Poisoned string size: updating `displayName` with a 500-character string
12. Entitlement downgrade / immutable field tamper: changing `uid`, `email`, or reverting `is_paid: true -> false`
