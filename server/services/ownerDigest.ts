/**
 * Owner digest — a once-daily inbox notification summarizing today's
 * activity (absences logged, low grades entered, new students), plus a
 * weekly rollup roughly once every 7 days. Runs from the throttled
 * last-seen block in authMiddleware, so cost is bounded.
 */
import { and, eq, gte, lt, sql } from "drizzle-orm";
import {
  db,
  absencesTable,
  gradesTable,
  notificationsTable,
  schoolMembersTable,
  studentsTable,
  usersTable,
} from "../../shared/db.js";

const DAY_MS = 86400000;

function startOfDay(d = new Date()): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

async function alreadySent(userId: string, type: string, since: Date): Promise<boolean> {
  const [row] = await db
    .select({ id: notificationsTable.id })
    .from(notificationsTable)
    .where(and(
      eq(notificationsTable.userId, userId),
      eq(notificationsTable.type, type),
      gte(notificationsTable.createdAt, since),
    ))
    .limit(1);
  return !!row;
}

export async function maybeSendOwnerDigest(userId: string): Promise<void> {
  try {
    const [user] = await db
      .select({ id: usersTable.id, role: usersTable.role })
      .from(usersTable)
      .where(eq(usersTable.id, userId))
      .limit(1);
    if (!user || user.role === "admin") return;

    // Members get access through their school — the owner gets the digest.
    const [membership] = await db
      .select({ id: schoolMembersTable.id })
      .from(schoolMembersTable)
      .where(eq(schoolMembersTable.memberUserId, userId))
      .limit(1);
    if (membership) return;

    const today = startOfDay();
    if (await alreadySent(userId, "daily_digest", today)) return;

    const tomorrow = new Date(today.getTime() + DAY_MS);
    const weekAgo = new Date(Date.now() - 7 * DAY_MS);

    const [absToday] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(absencesTable)
      .where(and(eq(absencesTable.userId, userId), gte(absencesTable.createdAt, today), lt(absencesTable.createdAt, tomorrow)));

    const [lowGradesToday] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(gradesTable)
      .where(and(
        eq(gradesTable.userId, userId),
        gte(gradesTable.createdAt, today),
        lt(gradesTable.createdAt, tomorrow),
        lt(gradesTable.score, "8"),
      ));

    const [newStudentsWeek] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(studentsTable)
      .where(and(eq(studentsTable.userId, userId), gte(studentsTable.createdAt, weekAgo)));

    const parts: string[] = [];
    if ((absToday?.n ?? 0) > 0) parts.push(`${absToday!.n} سجل غياب`);
    if ((lowGradesToday?.n ?? 0) > 0) parts.push(`${lowGradesToday!.n} درجة تحت 8`);
    if ((newStudentsWeek?.n ?? 0) > 0) parts.push(`${newStudentsWeek!.n} تلميذ جديد هذا الأسبوع`);

    const body = parts.length
      ? `اليوم: ${parts.join(" · ")}. راجع لوحة التحكم لمتابعة التفاصيل.`
      : "لا نشاط جديد اليوم — يوم هادئ في المؤسسة.";

    await db.insert(notificationsTable).values({
      userId,
      title: "ملخص اليوم",
      body,
      type: "daily_digest",
      metadata: { url: "/" },
    });

    // Weekly rollup — at most once every 7 days, piggybacks on the daily check.
    if (!(await alreadySent(userId, "weekly_digest", weekAgo))) {
      const [absWeek] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(absencesTable)
        .where(and(eq(absencesTable.userId, userId), gte(absencesTable.createdAt, weekAgo)));
      const [gradesWeek] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(gradesTable)
        .where(and(eq(gradesTable.userId, userId), gte(gradesTable.createdAt, weekAgo)));
      await db.insert(notificationsTable).values({
        userId,
        title: "ملخص الأسبوع",
        body: `آخر 7 أيام: ${absWeek?.n ?? 0} سجل غياب · ${gradesWeek?.n ?? 0} درجة مدخلة. افتح التقارير لعرض مفصل.`,
        type: "weekly_digest",
        metadata: { url: "/reports" },
      });
    }
  } catch { /* best-effort digest */ }
}
