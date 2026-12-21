# Security Specification & Threat Model

## 1. Data Invariants
1. **Owner Isolation**: All user-scoped subcollections (`preferences`, `memories`, `proactiveOffers`, `threads`, `messages`, `devices`, `systemPlans`) require `request.auth.uid == userId`, `request.auth.token.email_verified == true`, and parent document verification via `get()`. No user can read, write, customize, or kill-switch another user's Melissa instance.
2. **Group Collaboration Isolation**: Shared collaboration collections (`groupTasks`, `groupNotes`, `groupMeetings`) contain zero PII (`email`) and restrict `list`, `get`, `update` strictly to `isAdmin()` or verified users whose `request.auth.uid` matches `createdByUid` or is present in `memberUids` (`size() <= 50`).
3. **Creator UID Lock & Audit Integrity**: Only the verified creator (`isCreator()`, verified against both `request.auth.token.email == 'aarondelahoussaye14@gmail.com'` and the immutable `/systemConfig/creatorLock` UID binding) may mutate `killSwitchActive` and `killSwitchReason` on `systemConfig/global`, read or append immutable records in `/killSwitchLogs`, or grant/revoke admin records. Delegated admins (`isAdmin()`) may only manage `rolloutStage`, `allowedTestingGrounds`, and `groupMembers`.
4. **PII Isolation**: `groupMembers` documents contain `email` and are strictly readable only by `isAdmin()` or the verified user whose `request.auth.token.email == resource.data.email`. `/systemConfig/creatorLock` and `/killSwitchLogs` are strictly unreadable by non-creators.
5. **Temporal, ID & No-Shadow Integrity**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), all `createdAt` / `updatedAt` / `boundAt` / `triggeredAt` timestamps match `request.time`, and every `create`/`update` enforces `hasAll` + `hasOnly` and `affectedKeys().hasOnly(...)`.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Write**: Create `/users/u1/threads/t1` with `auth == null`.
2. **Unverified Email Write**: Create `/users/u1/proactiveOffers/o1` with `email_verified: false`.
3. **Cross-Tenant Preference Tampering**: User `u2` updates `/users/u1/preferences/default` attempting to alter user `u1`'s assistant name, face, or schedule.
4. **Non-Member Group Task Scrape**: Outsider user queries `/groupTasks` without being in `memberUids`.
5. **Group Task Creator Spoofing**: User `u2` creates `/groupTasks/t1` with `createdByUid: 'u1'`.
6. **Group Member Self-Promotion**: Active member updates `/groupMembers/m1` trying to change `role` from `'member'` to `'admin'`.
7. **Kill Switch Tampering**: Non-creator user (even a delegated admin) updates `/systemConfig/global` with `{ killSwitchActive: true }` or `{ killSwitchActive: false }`.
8. **Creator Lock Hijack / Audit Forgery**: Non-creator or mismatched UID attempts to overwrite `/systemConfig/creatorLock` or delete `/killSwitchLogs/{id}`.
9. **Shadow Field Injection**: Owner creates `/users/u1/preferences/default` with extra `isAdmin: true`.
10. **ID Poisoning**: Owner creates `/groupNotes/bad..id..with..1500chars`.
11. **Immutable CreatedAt Tampering**: Collaborator updates `/groupNotes/n1` changing `createdAt`.
12. **Unbounded Check-In Array Injection**: Owner writes 50 items into `checkInTimes` or invalid `avatarId` on `/users/u1/preferences/default`.
