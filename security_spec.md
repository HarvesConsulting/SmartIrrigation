# Security Specification (Phase 0 — Payload-First Security TDD)

## 1. Data Invariants
1. **Strict Per-User Isolation (PII & Farm Ownership)**:
   - `/users/{userId}` contains PII (`email`, `displayName`, `photoURL`) and preferences. Only the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) may `get`, `create`, `update`, or `delete` their own profile. Collection-wide `list` on `/users` is strictly forbidden.
2. **Master Gate Relational Integrity**:
   - Every `/users/{userId}/enterprises/{enterpriseId}` document can only exist if `/users/{userId}` exists and `ownerId == userId == request.auth.uid`.
   - Every `/users/{userId}/enterprises/{enterpriseId}/stations/{stationDocId}` and `/users/{userId}/enterprises/{enterpriseId}/irrigationConfigs/{stationDocId}` document can only exist if both `/users/{userId}` and `/users/{userId}/enterprises/{enterpriseId}` exist and `ownerId == userId == request.auth.uid` and `enterpriseId` matches the parent path.
3. **Immutable Ownership & Temporal Integrity**:
   - `uid`, `ownerId`, `id`, `enterpriseId`, and `createdAt` are immutable after creation.
   - `createdAt` must equal `request.time` on `create`; `updatedAt` must equal `request.time` on both `create` and `update`.
4. **No Shadow Fields, No Value Poisoning, No ID Poisoning**:
   - All path IDs (`userId`, `enterpriseId`, `stationDocId`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` characters.
   - Every `create` enforces `hasAll` + `hasOnly` allowlists; every `update` enforces `isValid[Entity](incoming())` AND action-scoped `affectedKeys().hasOnly([...])`.
   - Every string field enforces `.size()` bounds; every numeric field enforces domain range bounds; every enum field enforces exact allowlist membership.
5. **Secure List Queries**:
   - `allow list` on `enterprises` and `stations` explicitly checks `resource.data.ownerId == request.auth.uid` (and bound path owner `request.auth.uid == userId`) in addition to the Master Gate `exists(...)` check.
   - `allow list` on `/loginActivity` and `/dailyLogins` is restricted strictly to the verified app admin (`request.auth.token.email_verified == true && request.auth.token.email == 'lashyn.aleksandr@gmail.com'`) and validates `resource.data` fields.
6. **Unique Login Statistics Integrity**:
   - `/loginActivity/{userId}` can only be created (`loginCount == 1`) or updated (`loginCount == existing().loginCount + 1`, immutable `uid` and `firstLoginAt`, server timestamp `lastLoginAt == request.time`) by the verified owner whose `/users/{userId}` profile already exists.
   - `/dailyLogins/{entryId}` requires `entryId == dayKey + '_' + request.auth.uid`, contains no PII, is create-only (`update` and `delete` are forbidden), and enforces `loggedInAt == request.time`.
7. **User-Defined Custom Crops Integrity (`/users/{userId}/customCrops/{cropId}`)**:
   - Strictly owner-only (`isOwner(userId)` + `existing().ownerId == request.auth.uid` on `list`) with Master Gate `exists(/databases/$(database)/documents/users/$(userId))`.
   - Fixed-size 5-element arrays (`stageFractions.size() == 5`, `stages.size() == 5`) where every index `0..4` is type-, range-, and key-validated (Total Array Guarding), `id == cropId`, `id.size() <= 64`, `ownerId` and `createdAt` immutable, and `updatedAt == request.time`.

## 2. The "Dirty Dozen" Attack Payloads (Must All Return `PERMISSION_DENIED`)
1. **Unauthenticated Profile Read**: Unauthenticated client calls `get(/users/userA)`.
2. **Cross-User PII Leak**: Authenticated `userB` calls `get(/users/userA)`.
3. **Users Collection Scrape**: Authenticated `userA` calls `list(/users)`.
4. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to `create` `/users/userA`.
5. **Email Spoofing on Profile Create**: `userA` (`email: "a@example.com"`) attempts to create `/users/userA` with `email: "victim@example.com"`.
6. **Shadow Field Injection (Ghost Field)**: `userA` creates or updates `/users/userA` with an extra field `isAdmin: true` or `role: "admin"`.
7. **ID Poisoning**: `userA` creates an enterprise at `/users/userA/enterprises/invalid$id!with*bad#chars` or with a 200-char ID.
8. **Orphaned Enterprise Write**: `userA` creates `/users/userA/enterprises/ent-1` when `/users/userA` does not exist.
9. **Ownership Spoofing**: `userA` creates `/users/userA/enterprises/ent-1` with `ownerId: "userB"`.
10. **Immutable Field Tampering**: `userA` updates `/users/userA/enterprises/ent-1` attempting to alter `createdAt` or `ownerId`.
11. **Value Poisoning on Update**: `userA` updates `/users/userA/enterprises/ent-1` with `name: 12345` or a 500-character string or an invalid `sheetId` (`"bad"`).
12. **Cross-Tenant Station Hijack / Orphaned Station**: `userB` tries to read/list/write `/users/userA/enterprises/ent-1/stations/st_1`, or `userA` writes a station whose `enterpriseId` does not match the parent path or whose parent enterprise does not exist.
13. **Non-Admin Login Stats Enumeration**: Non-admin authenticated `userB` calls `list(/loginActivity)` or `list(/dailyLogins)` or `get(/loginActivity/userA)`.
14. **Login Count Counter Tampering**: `userA` attempts to create `/loginActivity/userA` with `loginCount: 999` or update with `loginCount: existing + 50`.
15. **Daily Login Identity Forgery**: `userA` attempts to create `/dailyLogins/2026-12-25_userB` or mutate an existing `/dailyLogins/2026-12-25_userA` record.
16. **Custom Crop Array Poisoning & Cross-User Access**: `userA` creates `/users/userA/customCrops/custom_berry` with an unbounded `stages` array (or invalid stage object) or `userB` attempts to read/write `/users/userA/customCrops/custom_berry`.

