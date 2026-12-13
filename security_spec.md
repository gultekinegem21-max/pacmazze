# Security Specification for PACMAZZE Cloud Friend Requests

## 1. Data Invariants
1. **UserProfile (`/users/{userId}`)**:
   - Only the owning authenticated, email-verified user (`request.auth.uid == userId`) or an admin can read or write `/users/{userId}`.
   - `uid` is immutable and must equal `request.auth.uid` on create.
   - `createdAt` is immutable and must equal `request.time` on create; `updatedAt` must equal `request.time` on create and update.
   - `list` is forbidden to prevent user enumeration.

2. **PublicHandle (`/usernames/{handleKey}`)**:
   - Contains zero PII (`email`, `phone`, `address`).
   - Only single-document `get` is permitted for signed-in users (`isSignedIn() && isValidId(handleKey)`); `list` is forbidden to prevent directory scraping.
   - `uid` must match `request.auth.uid` on create and cannot be reassigned on update.
   - `handleKey` must match `^[a-z0-9_\-]+$` (1–24 chars) and is validated by `isValidId`.

3. **FriendRequest (`/friendRequests/{requestId}`)**:
   - `requestId` must strictly equal `${fromUid}__${toUid}`.
   - `fromUid` must equal `request.auth.uid` on create, `toUid != fromUid`, and `/users/{toUid}` must exist (`exists()`).
   - Initial `status` must be `'pending'`.
   - Only `toUid` can transition `status` from `'pending'` to `'accepted'` or `'declined'` (terminal state locking prevents reverting `'accepted'` or `'declined'`).
   - `list` queries are strictly constrained to `resource.data.fromUid == request.auth.uid || resource.data.toUid == request.auth.uid`.
   - Only `fromUid`, `toUid`, or an admin can `delete` a friend request (cancel/unfriend).

## 2. Dirty Dozen Adversarial Payloads
1. **Unauthenticated Write**: Create `/usernames/hacker` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Create `/users/{uid}` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **UID Spoofing on Profile**: Create `/users/victimUid` as `attackerUid` -> `PERMISSION_DENIED`.
4. **Directory Scraping (`list`)**: `list` on `/users` or `/usernames` -> `PERMISSION_DENIED`.
5. **Handle Hijack**: Update `/usernames/alice` owned by `aliceUid` while signed in as `bobUid` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection**: Create `/friendRequests/a__b` with extra `"isAdmin": true` key -> `PERMISSION_DENIED`.
7. **Self-Friend Request**: Create `/friendRequests/a__a` where `fromUid == toUid` -> `PERMISSION_DENIED`.
8. **Orphaned Recipient**: Create `/friendRequests/a__ghost` where `/users/ghost` does not exist -> `PERMISSION_DENIED`.
9. **Auto-Accepted Request**: Create `/friendRequests/a__b` with `status: "accepted"` -> `PERMISSION_DENIED`.
10. **Sender Self-Accept**: Update `/friendRequests/a__b` to `status: "accepted"` while signed in as `a` (`fromUid`) -> `PERMISSION_DENIED`.
11. **Terminal State Replay**: Update `/friendRequests/a__b` after `status` is `'declined'` back to `'pending'` -> `PERMISSION_DENIED`.
12. **Timestamp Tampering & Oversized ID**: Create `/friendRequests/a__b` with backdated `createdAt` or `1.5KB` document ID -> `PERMISSION_DENIED`.
