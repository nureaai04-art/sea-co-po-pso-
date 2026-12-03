# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Bootstrapped Admin Integrity**: Only verified `nureaai04@gmail.com` or an UID explicitly registered in `/admins/{uid}` by an existing Admin holds `ADMIN` privileges.
2. **Prevent Self-Assigned Roles**: A newly signing-in non-admin user cannot create a `/users/{uid}` document with `role: "ADMIN"`. They may only claim a `TEACHER` profile if a matching `/teacherInvites/{inviteId}` exists for their verified email.
3. **Subject Isolation for Teachers**: Subject Teachers can only query, read, and write marks, question papers, attainment snapshots, and authorized mappings for subjects where `assignedTeacherEmail == request.auth.token.email` or `assignedTeacherUid == request.auth.uid`.
4. **Master Student Protection**: Only Admins can create, update, archive, or soft-delete `/students/{studentId}` records. Teachers have read-only access to the student roster.
5. **Immutable Audit Logs**: `/auditLogs/{logId}` supports `create` by authenticated active faculty/admin (with `actorUid == request.auth.uid`) and `read` only by Admin. `update` and `delete` are strictly forbidden.
6. **NULL vs Zero & Mark Bounds**: Marks documents must store explicit `status` (`NOT_ENTERED`, `ENTERED`, `ABSENT`) and numeric totals within valid bounds (`>= 0`, `<= 1000`).
7. **Strict Path & Payload Bounds**: Every document ID matches `^[a-zA-Z0-9_\-]+$`, every string enforces `.size()` limits, and every write validates exact required and allowed keys (`hasAll` + `hasOnly`).
8. **View-Only Cross-Subject Access**: Verified active faculty may view non-PII course configurations, question papers, marks, and storage indexes across all subjects, while writes remain strictly restricted to Admin or the subject's assigned teacher.
9. **Firebase Storage Metadata & Bucket Integrity**: Cloud Storage files (`seacet-obe/{category}/{scopeId}/{fileName}`) require verified email authentication and bounded file sizes (`<= 25 MB`), indexed in `/storageFiles/{fileId}` with strict creator `uploadedByUid == request.auth.uid` checks.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Elevation to Admin**: Unprivileged user writes `/users/{uid}` with `role: "ADMIN"`. Expected: `PERMISSION_DENIED`.
2. **Shadow Field Injection on Marks**: Teacher writes `/subjects/1BCS302/marks/s1_ia1` with extra `isFinalizedByAdmin: true`. Expected: `PERMISSION_DENIED`.
3. **Cross-Subject Tampering**: Teacher assigned to `1BCS302` writes marks to `/subjects/1BCS303/marks/s1_ia1`. Expected: `PERMISSION_DENIED`.
4. **Unverified Email Spoof**: User token has `email: "nureaai04@gmail.com"` with `email_verified: false`. Expected: `PERMISSION_DENIED`.
5. **Oversized Document ID**: Client attempts write to `/students/` with 500-char document ID. Expected: `PERMISSION_DENIED`.
6. **Student Roster Tampering by Teacher**: Subject Teacher tries to archive or edit a student in `/students/stu_01`. Expected: `PERMISSION_DENIED`.
7. **Audit Log Mutation**: User attempts `update` or `delete` on `/auditLogs/log_1`. Expected: `PERMISSION_DENIED`.
8. **Actor Spoofing in Audit Log**: User writes `/auditLogs/log_2` with `actorUid: "other_user_uid"`. Expected: `PERMISSION_DENIED`.
9. **Teacher Reassigning Subject Ownership**: Teacher updates `/subjects/1BCS302` attempting to change `assignedTeacherUid` or `code`. Expected: `PERMISSION_DENIED`.
10. **PII Scraping on Users Collection**: Teacher attempts `list` on `/users` to enumerate all faculty emails. Expected: `PERMISSION_DENIED`.
11. **Oversized String DoS**: Payload sets `name` to a 50,000-character string. Expected: `PERMISSION_DENIED`.
12. **Blanket Unauthenticated Read**: Unauthenticated client queries `/students` or `/subjects`. Expected: `PERMISSION_DENIED`.
