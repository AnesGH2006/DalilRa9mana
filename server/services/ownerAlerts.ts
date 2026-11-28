/**
 * Owner-facing threshold alerts — notify the school owner (inbox) when a
 * student crosses an absence threshold or receives a low grade.
 * Deduped to once per student per day per alert kind.
 */
import { and, eq, gte, sql } from "drizzle-orm";
import {
  db,
  notificationsTable,
  studentDailyAttendanceTable,
  studentsTable,
} from "../../shared/db.js";

const ABSENCE_THRESHOLD = 5;
const LOW_GRADE_THRESHOLD = 8;

function startOfDay(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

async function alreadyAlertedToday(userId: string, type: string, studentId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: notificationsTable.id })
    .from(notificationsTable)
    .where(and(
      eq(notificationsTable.userId, userId),
      eq(notificationsTable.type, type),
      gte(notificationsTable.createdAt, startOfDay()),
      sql`${notificationsTable.metadata}->>'studentId' = ${studentId}`,
    ))
    .limit(1);
  return !!row;
}

async function studentName(userId: string, studentId: string): Promise<string> {
  const [s] = await db
    .select({ nomPrenom: studentsTable.nomPrenom })
    .from(studentsTable)
    .where(and(eq(studentsTable.id, studentId), eq(studentsTable.userId, userId)))
    .limit(1);
  return s?.nomPrenom ?? "تلميذ";
}

/** Call after recording a daily absence — alerts once the student hits 5+ absent days. */
export async function maybeAlertOwnerAbsences(input: {
  schoolUserId: string;
  studentId: string;
  annee: string;
}): Promise<void> {
  try {
    const type = "owner_absence_alert";
    if (await alreadyAlertedToday(input.schoolUserId, type, input.studentId)) return;

    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(studentDailyAttendanceTable)
      .where(and(
        eq(studentDailyAttendanceTable.userId, input.schoolUserId),
        eq(studentDailyAttendanceTable.studentId, input.studentId),
        eq(studentDailyAttendanceTable.annee, input.annee),
        eq(studentDailyAttendanceTable.isAbsent, true),
      ));
    const count = row?.n ?? 0;
    if (count < ABSENCE_THRESHOLD) return;

    const name = await studentName(input.schoolUserId, input.studentId);
    await db.insert(notificationsTable).values({
      userId: input.schoolUserId,
      title: "تلميذ تجاوز عتبة الغيابات",
      body: `${name} سجّل ${count} يوماً غياباً غير مبرر هذا الموسم — راجع ملفه.`,
      type,
      metadata: { url: "/students", studentId: input.studentId },
    });
  } catch { /* best-effort alert */ }
}

/** Call after entering a test/exam grade — alerts on scores below 8, once/day/student. */
export async function maybeAlertOwnerLowGrade(input: {
  schoolUserId: string;
  studentId: string;
  subject: string;
  score: number;
}): Promise<void> {
  try {
    if (!(input.score < LOW_GRADE_THRESHOLD)) return;
    const type = "owner_low_grade";
    if (await alreadyAlertedToday(input.schoolUserId, type, input.studentId)) return;

    const name = await studentName(input.schoolUserId, input.studentId);
    await db.insert(notificationsTable).values({
      userId: input.schoolUserId,
      title: "درجة منخفضة جديدة",
      body: `${name} حصل على ${input.score}/20 في ${input.subject} — يستحق المتابعة.`,
      type,
      metadata: { url: "/results", studentId: input.studentId },
    });
  } catch { /* best-effort alert */ }
}
