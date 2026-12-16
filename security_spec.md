# Security Specification: Tiến Lên Quán Multiplayer

## 1. Data Invariants
1. A `/rooms/{roomCode}` document may only be created by an authenticated, email-verified user whose `request.auth.uid` equals `hostUid`, with `memberUids == [request.auth.uid]`, `phase == 'LOBBY'`, and server timestamps (`request.time`).
2. `memberUids` and `seats` are strictly bounded (`memberUids.size() >= 1 && memberUids.size() <= 4`, `seats.size() == 4`).
3. Private cards in `/rooms/{roomCode}/hands/{seatId}` are isolated by seat owner (`ownerUid == request.auth.uid`) during `LOBBY` and `PLAYING`, and only become readable to room members when `phase == 'ROUND_SUMMARY'`.
4. Only room members (`request.auth.uid in room.memberUids`) may read or post messages in `/rooms/{roomCode}/messages/{messageId}`, and `senderUid` must equal `request.auth.uid`.
5. Unauthenticated or unverified requests are universally denied via the global catch-all rule.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated `get` or `create` on `/rooms/TL842K`.
2. Unverified email (`email_verified: false`) attempting `create` on `/rooms/TL842K`.
3. Identity spoofing on create: `hostUid: "otherUser"` while authenticated as `"attacker"`.
4. Ghost/shadow field injection on create: `{ ...validRoom, isAdmin: true }`.
5. Oversized ID poisoning: `roomCode: "A".repeat(300)` on `/rooms/{roomCode}`.
6. Arbitrary `list` scrape on `/rooms` without filtering to `memberUids`.
7. Non-member reading `/rooms/TL842K/hands/0` during `PLAYING`.
8. Non-owner reading `/rooms/TL842K/hands/1` while `phase == 'PLAYING'`.
9. Non-host updating `mode` or `bet` in `/rooms/TL842K`.
10. Client-forged timestamp (`createdAt: new Date(0)`) instead of `request.time`.
11. Non-member posting a chat message to `/rooms/TL842K/messages/m1`.
12. Message text exceeding 100 chars or `senderUid` mismatch in `/rooms/TL842K/messages/m1`.
