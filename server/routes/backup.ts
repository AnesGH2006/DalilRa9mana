/**
 * Data backup — full JSON export of the owner's school data plus automatic
 * weekly snapshots stored server-side.
 *
 * GET  /api/backup/export            — download everything as JSON now
 * GET  /api/backup/snapshots         — list automatic snapshots
 * GET  /api/backup/snapshots/:id     — download one snapshot
 *
 * maybeCreateWeeklyBackup() is called from the throttled auth middleware.
 */
import { Router, type Request, type Response } from "express";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import {
  db,
  absencesTable,
  dailyAbsenceReportsTable,
  dataBackupsTable,
  gradesTable,
  schoolInfoTable,
  schoolMembersTable,
  studentDailyAttendanceTable,
  studentsTable,
  usersTable,
} from "../../shared/db.js";

const router = Router();
const BACKUP_KEEP = 4;
const WEEK_MS = 7 * 86400000;

/** Collect all core tenant data for a school owner. */
async function collectBackupData(userId: string) {
  const [schoolInfo] = await db.select().from(schoolInfoTable)
    .where(eq(schoolInfoTable.userId, userId)).limit(1);
  const students = await db.select().from(studentsTable).where(eq(studentsTable.userId, userId));
  const studentIds = students.map(s => s.id);

  const grades = studentIds.length
    ? await db.select().from(gradesTable).where(and(eq(gradesTable.userId, userId), sql`${gradesTable.studentId} = ANY(${studentIds})`))
    : [];
  const absences = studentIds.length
    ? await db.select().from(absencesTable).where(and(eq(absencesTable.userId, userId), sql`${absencesTable.studentId} = ANY(${studentIds})`))
    : [];
  const dailyAttendance = studentIds.length
    ? await db.select().from(studentDailyAttendanceTable).where(and(eq(studentDailyAttendanceTable.userId, userId), sql`${studentDailyAttendanceTable.studentId} = ANY(${studentIds})`))
    : [];

  const dailyReports = await db.select().from(dailyAbsenceReportsTable)
    .where(eq(dailyAbsenceReportsTable.userId, userId));
  const members = await db.select({
    id: schoolMembersTable.id,
    name: schoolMembersTable.name,
    role: schoolMembersTable.role,
    email: schoolMembersTable.email,
    permissions: schoolMembersTable.permissions,
    assignedClasses: schoolMembersTable.assignedClasses,
    createdAt: schoolMembersTable.createdAt,
  }).from(schoolMembersTable).where(eq(schoolMembersTable.schoolUserId, userId));

  return {
    exportedAt: new Date().toISOString(),
    version: 1,
    schoolInfo: schoolInfo ?? null,
    students,
    grades,
    absences,
    dailyAttendance,
    dailyReports,
    members,
  };
}

// ── GET /api/backup/export — full JSON download ──────────────────────────────
router.get("/backup/export", async (req: Request, res: Response): Promise<void> => {
  if (!req.isAuthenticated() || !req.user) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;
  try {
    const data = await collectBackupData(userId);
    const payload = JSON.stringify(data);
    res.set({
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="backup-${userId.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    });
    res.send(payload);
  } catch (error) {
    req.log.error({ error }, "Backup export failed");
    res.status(500).json({ error: "فشل إنشاء النسخة الاحتياطية" });
  }
});

// ── GET /api/backup/snapshots — list auto snapshots ──────────────────────────
router.get("/backup/snapshots", async (req: Request, res: Response): Promise<void> => {
  if (!req.isAuthenticated() || !req.user) { res.status(401).json({ error: "Unauthorized" }); return; }
  const rows = await db
    .select({ id: dataBackupsTable.id, rowCount: dataBackupsTable.rowCount, createdAt: dataBackupsTable.createdAt })
    .from(dataBackupsTable)
    .where(eq(dataBackupsTable.userId, req.user.id))
    .orderBy(desc(dataBackupsTable.createdAt))
    .limit(20);
  res.json({ snapshots: rows });
});

// ── GET /api/backup/snapshots/:id — download one snapshot ────────────────────
router.get("/backup/snapshots/:id", async (req: Request, res: Response): Promise<void> => {
  if (!req.isAuthenticated() || !req.user) { res.status(401).json({ error: "Unauthorized" }); return; }
  const [row] = await db.select().from(dataBackupsTable)
    .where(and(eq(dataBackupsTable.id, String(req.params.id)), eq(dataBackupsTable.userId, req.user.id)))
    .limit(1);
  if (!row) { res.status(404).json({ error: "اللقطة غير موجودة" }); return; }
  res.set({
    "Content-Type": "application/json; charset=utf-8",
    "Content-Disposition": `attachment; filename="auto-backup-${row.createdAt.toISOString().slice(0, 10)}.json"`,
    "Cache-Control": "no-store",
  });
  res.send(JSON.stringify(row.data));
});

// ── Auto weekly snapshot — called from throttled auth middleware ─────────────
export async function maybeCreateWeeklyBackup(userId: string): Promise<void> {
  try {
    if (!userId) return;
    // Only school owners get snapshots — members' data lives under the owner.
    const [user] = await db.select({ role: usersTable.role })
      .from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    if (!user || user.role === "admin") return;
    const [membership] = await db.select({ id: schoolMembersTable.id })
      .from(schoolMembersTable)
      .where(eq(schoolMembersTable.memberUserId, userId)).limit(1);
    if (membership) return;
    const weekAgo = new Date(Date.now() - WEEK_MS);
    const [recent] = await db
      .select({ id: dataBackupsTable.id })
      .from(dataBackupsTable)
      .where(and(eq(dataBackupsTable.userId, userId), sql`${dataBackupsTable.createdAt} >= ${weekAgo}`))
      .limit(1);
    if (recent) return;

    const data = await collectBackupData(userId);
    const rowCount = (data.students?.length ?? 0) + (data.grades?.length ?? 0)
      + (data.absences?.length ?? 0) + (data.dailyAttendance?.length ?? 0);

    await db.insert(dataBackupsTable).values({ userId, data, rowCount });

    // Keep only the newest BACKUP_KEEP snapshots.
    const all = await db
      .select({ id: dataBackupsTable.id })
      .from(dataBackupsTable)
      .where(eq(dataBackupsTable.userId, userId))
      .orderBy(desc(dataBackupsTable.createdAt));
    const stale = all.slice(BACKUP_KEEP).map(r => r.id);
    if (stale.length) {
      await db.delete(dataBackupsTable).where(sql`${dataBackupsTable.id} = ANY(${stale})`);
    }
  } catch { /* best-effort backup */ }
}

export default router;
