# Apps Miles Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership**: Documents under `/users/{userId}/settings/{settingId}` and `/users/{userId}/trips/{tripId}` can only be read, listed, created, updated, or deleted by the authenticated, email-verified user whose `request.auth.uid == userId` and `ownerId == request.auth.uid`.
2. **Path Variable Hardening**: Every `userId`, `settingId`, and `tripId` must match `^[a-zA-Z0-9_\-]+$` with length `<= 128` on single-document operations (`get`, `create`, `update`, `delete`).
3. **Immutable Ownership & Temporal Integrity**: `ownerId` and `createdAt` (on trips) cannot change after creation; `createdAt` and `updatedAt` must equal `request.time`.
4. **Strict Field Allowlisting & Bounds**: Every create must match `hasAll` and `hasOnly` of the exact blueprint keys; every update must declare explicit action branches using `affectedKeys().hasOnly(...)` and validate the full resulting document via `isValidUserPreferences` or `isValidWorkTrip`.
5. **No Blanket Reads or Unprotected Collections**: The catch-all rule denies all paths by default; `allow list` verifies `resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write** on `/users/uid1/trips/trip1` (`request.auth == null`).
2. **Unverified email write** (`request.auth.token.email_verified == false`) creating a trip.
3. **Cross-user read** by `uid2` on `/users/uid1/trips/trip1`.
4. **Cross-user list** by `uid2` listing `/users/uid1/trips`.
5. **Identity spoofing create** by `uid1` setting `ownerId: "uid2"` under `/users/uid1/trips/trip1`.
6. **Shadow field injection** on create adding `isAdmin: true` to `/users/uid1/trips/trip1`.
7. **Shadow field injection** on update adding `ghostField: "hack"` via `affectedKeys()`.
8. **ID poisoning** creating `/users/uid1/trips/bad$id!with/slashes` or a 200-char ID.
9. **Oversized string DoS** setting `perkara` to a 500-char string (limit 200) or `notes` to 2000 chars (limit 500).
10. **Immutable field tampering** changing `ownerId` or `createdAt` during an update on `/users/uid1/trips/trip1`.
11. **Forged client timestamp** sending a fixed past timestamp instead of `request.time` for `createdAt` or `updatedAt`.
12. **Negative/out-of-range numeric poisoning** setting `baseDistanceKm: -50` or `totalDistanceKm: 999999`.
