/**
 * School extras — announcements board, staff attendance, and demo data seed.
 *
 * GET    /api/announcements          — list (non-expired, newest first)
 * POST   /api/announcements          — create { title, body, priority, audience }
 * DELETE /api/announcements/:id      — delete own announcement
 *
 * GET    /api/staff-attendance?date= — list records for a date
 * PUT    /api/staff-attendance       — upsert { memberId, memberName, memberRole, date, status, note }
 *
 * POST   /api/demo/seed              — populate demo students/grades/absences
 * DELETE /api/demo/seed              — remove all demo data
 */
import { Router, type Request, type Response } from "express";
import { and, desc, eq, gt, isNull, or, sql } from "drizzle-orm";
import crypto from "node:crypto";
import {
  db,
  announcementsTable,
  absencesTable,
  gradesTable,
  staffAttendanceTable,
  studentsTable,
} from "../../shared/db.js";
import { getSchoolLevelsForRequest } from "../config/school-stage.js";
import { getSubjectsForLevel } from "../../shared/subjects.js";
import type { Niveau, LyceeFiliere } from "../../shared/types.js";

const router = Router();
const uid = () => crypto.randomBytes(12).toString("hex");

/* ─────────────────────────── Announcements ─────────────────────────── */

router.get("/announcements", async (req: Request, res: Response): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const rows = await db.select().from(announcementsTable)
    .where(and(
      eq(announcementsTable.userId, req.user!.id),
      or(isNull(announcementsTable.expiresAt), gt(announcementsTable.expiresAt, new Date())),
    ))
    .orderBy(desc(announcementsTable.createdAt))
    .limit(100);
  res.json(rows);
});

router.post("/announcements", async (req: Request, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const { title, body, priority, audience } = req.body ?? {};
  if (!title || typeof title !== "string" || !title.trim()) {
    res.status(400).json({ error: "العنوان مطلوب" }); return;
  }
  const [row] = await db.insert(announcementsTable).values({
    id: uid(),
    userId: req.user!.id,
    title: title.trim().slice(0, 255),
    body: typeof body === "string" ? body.trim().slice(0, 5000) : "",
    priority: ["pinned", "urgent", "normal"].includes(priority) ? priority : "normal",
    audience: ["all", "students", "parents", "staff"].includes(audience) ? audience : "all",
    authorId: req.user!.id,
    authorName: req.user!.firstName || req.user!.email || "مستخدم",
  }).returning();
  res.status(201).json(row);
});

router.delete("/announcements/:id", async (req: Request, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const [row] = await db.delete(announcementsTable)
    .where(and(eq(announcementsTable.id, req.params.id), eq(announcementsTable.userId, req.user!.id)))
    .returning({ id: announcementsTable.id });
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  res.json({ ok: true });
});

/* ─────────────────────────── Staff attendance ─────────────────────────── */

router.get("/staff-attendance", async (req: Request, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const date = typeof req.query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
    ? req.query.date
    : new Date().toISOString().slice(0, 10);
  const rows = await db.select().from(staffAttendanceTable)
    .where(and(eq(staffAttendanceTable.userId, req.user!.id), eq(staffAttendanceTable.date, date)))
    .orderBy(staffAttendanceTable.memberName);
  res.json(rows);
});

router.put("/staff-attendance", async (req: Request, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const { memberId, memberName, memberRole, date, status, note } = req.body ?? {};
  if (!memberId || !memberName || !date || !status) {
    res.status(400).json({ error: "بيانات ناقصة" }); return;
  }
  const cleanDate = String(date).slice(0, 10);
  const cleanStatus = ["present", "absent", "late"].includes(status) ? status : "present";
  const [existing] = await db.select({ id: staffAttendanceTable.id }).from(staffAttendanceTable)
    .where(and(
      eq(staffAttendanceTable.userId, req.user!.id),
      eq(staffAttendanceTable.memberId, memberId),
      eq(staffAttendanceTable.date, cleanDate),
    )).limit(1);
  if (existing) {
    const [row] = await db.update(staffAttendanceTable).set({
      status: cleanStatus, note: typeof note === "string" ? note.slice(0, 255) : null,
    }).where(eq(staffAttendanceTable.id, existing.id)).returning();
    res.json(row);
  } else {
    const [row] = await db.insert(staffAttendanceTable).values({
      id: uid(), userId: req.user!.id, memberId: String(memberId),
      memberName: String(memberName).slice(0, 255), memberRole: String(memberRole ?? "teacher").slice(0, 40),
      date: cleanDate, status: cleanStatus,
      note: typeof note === "string" ? note.slice(0, 255) : null,
    }).returning();
    res.json(row);
  }
});

/* ─────────────────────────── Demo seed ─────────────────────────── */

const DEMO_TAG = "__demo__";
const FIRST = ["أحمد", "محمد", "علي", "يوسف", "إبراهيم", "عبد الله", "بلال", "أنس", "وليد", "فارس"];
const LAST = ["بن عمر", "بوعلام", "مسعودي", "حمزاوي", "شريف", "بلقاسم", "دحماني", "عمراني", "زرقة", "عثماني"];
const FEMALE_FIRST = ["فاطمة", "مريم", "سارة", "آمنة", "خديجة", "ياسمين", "حنان", "نادية", "رشيدة", "سلمى"];
const FEMALE_LAST = ["بن علي", "بورقعة", "مقدم", "بلحاج", "زروقي", "حمودي", "صالح", "عيساوي", "مرابط", "خليفي"];

function demoStudentName(i: number, sexe: "M" | "F"): string {
  if (sexe === "M") return `${FIRST[i % FIRST.length]} ${LAST[(i * 3 + 1) % LAST.length]}`;
  return `${FEMALE_FIRST[i % FEMALE_FIRST.length]} ${FEMALE_LAST[(i * 5 + 2) % FEMALE_LAST.length]}`;
}

router.post("/demo/seed", async (req: Request, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user!.id;
  const annee = String(req.query.annee || "2026-2027");

  // Don't double-seed
  const existing = await db.select({ id: studentsTable.id }).from(studentsTable)
    .where(and(eq(studentsTable.userId, userId), sql`${studentsTable.classe} LIKE ${DEMO_TAG + "-%"}`)).limit(1);
  if (existing.length) { res.status(409).json({ error: "البيانات التجريبية موجودة بالفعل" }); return; }

  const levels = getSchoolLevelsForRequest(req).slice(0, 3);
  const classes = ["1", "2", "3"];
  const students: typeof studentsTable.$inferInsert[] = [];

  levels.forEach((niveau, li) => {
    classes.forEach((classe, ci) => {
      for (let i = 0; i < 10; i++) {
        const sexe: "M" | "F" = (li * 3 + ci * 10 + i) % 2 === 0 ? "M" : "F";
        const idx = li * 30 + ci * 10 + i;
        const resultat = idx % 7 === 0 ? "mustarrak" : idx % 4 === 0 ? "non_admis" : "admis";
        students.push({
          id: uid(), userId, nomPrenom: demoStudentName(idx, sexe),
          dateNaissance: `${2008 + (idx % 3)}-0${(idx % 8) + 1}-15`,
          niveau: niveau as Niveau,
          classe: `${DEMO_TAG}-${classe}`,
          filiere: undefined,
          internat: ["داخلي", "نصف داخلي", "خارجي"][idx % 3],
          sexe, statut: idx % 5 === 0 ? "redoublant" : "nouveau",
          resultat: resultat as "admis" | "non_admis" | "mustarrak",
          annee, raqm: idx + 1,
          parentPhone: `0550${String(idx).padStart(6, "0")}`,
        });
      }
    });
  });

  await db.insert(studentsTable).values(students);

  // Grades: for each student, per subject (first 5 subjects of their level), trimesters 1-3
  const gradeRows: typeof gradesTable.$inferInsert[] = [];
  const absenceRows: typeof absencesTable.$inferInsert[] = [];
  for (const s of students) {
    const subs = getSubjectsForLevel(s.niveau as Niveau, (s.filiere ?? undefined) as LyceeFiliere | undefined).slice(0, 5);
    const seed = s.id.charCodeAt(0) + s.id.charCodeAt(3);
    for (const [ti, trimestre] of [1, 2, 3].entries()) {
      for (const [si, subject] of subs.entries()) {
        const base = 8 + ((seed + ti * 7 + si * 3) % 12); // 8..19
        gradeRows.push({
          id: uid(), userId, studentId: s.id, annee, trimestre: trimestre + 1,
          subject: subject.key, gradeType: "general",
          score: Math.min(20, base + ((seed + si) % 3) * 0.5).toFixed(2),
        });
      }
    }
    // Some absences for ~30% of students
    if (seed % 10 < 3) {
      absenceRows.push({
        id: uid(), userId, studentId: s.id, annee, trimestre: 1 + (seed % 3),
        justifiedHours: seed % 4, unjustifiedHours: (seed * 2) % 8,
      });
    }
  }
  // __avg__ stored averages per trimester so councils/results show properly
  for (const s of students) {
    const subs = getSubjectsForLevel(s.niveau as Niveau, (s.filiere ?? undefined) as LyceeFiliere | undefined).slice(0, 5);
    const seed = s.id.charCodeAt(0) + s.id.charCodeAt(3);
    for (let t = 1; t <= 3; t++) {
      let sum = 0, wsum = 0;
      for (const [si, subject] of subs.entries()) {
        const sc = Math.min(20, 8 + ((seed + (t - 1) * 7 + si * 3) % 12) + ((seed + si) % 3) * 0.5);
        sum += sc * subject.coef; wsum += subject.coef;
      }
      gradeRows.push({
        id: uid(), userId, studentId: s.id, annee, trimestre: t,
        subject: "__avg__", gradeType: "general", score: (sum / wsum).toFixed(2),
      });
    }
  }

  if (gradeRows.length) await db.insert(gradesTable).values(gradeRows);
  if (absenceRows.length) await db.insert(absencesTable).values(absenceRows);

  res.json({ ok: true, students: students.length, grades: gradeRows.length, absences: absenceRows.length });
});

router.delete("/demo/seed", async (req: Request, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user!.id;
  const allDemo = await db.select({ id: studentsTable.id }).from(studentsTable)
    .where(and(eq(studentsTable.userId, userId), sql`${studentsTable.classe} LIKE ${DEMO_TAG + "-%"}`));
  const ids = allDemo.map(s => s.id);
  if (!ids.length) { res.json({ ok: true, deleted: 0 }); return; }
  await db.delete(gradesTable).where(and(eq(gradesTable.userId, userId), sql`${gradesTable.studentId} = ANY(${ids})`));
  await db.delete(absencesTable).where(and(eq(absencesTable.userId, userId), sql`${absencesTable.studentId} = ANY(${ids})`));
  await db.delete(studentsTable).where(and(eq(studentsTable.userId, userId), sql`${studentsTable.id} = ANY(${ids})`));
  res.json({ ok: true, deleted: ids.length });
});

export default router;
