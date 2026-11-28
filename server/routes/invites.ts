/**
 * Staff invite links — a school admin shares /invite/<token> with a teacher,
 * supervisor, or counselor. The invitee signs in (any plan) and accepts,
 * which links their user account to the school_members row.
 *
 * GET  /api/invite/:token        — public preview (school, role, status)
 * POST /api/invite/:token/accept — authenticated accept
 */
import { Router, type IRouter, type Request, type Response } from "express";
import crypto from "crypto";
import { eq } from "drizzle-orm";
import { db, schoolInfoTable, schoolMembersTable } from "../../shared/db.js";

const router: IRouter = Router();

const ROLE_LABELS: Record<string, string> = {
  teacher: "أستاذ",
  supervisor: "مشرف",
  counselor: "مستشار",
  parent: "ولي أمر",
};

async function findInvite(token: string) {
  const [member] = await db
    .select({
      id: schoolMembersTable.id,
      name: schoolMembersTable.name,
      role: schoolMembersTable.role,
      email: schoolMembersTable.email,
      memberUserId: schoolMembersTable.memberUserId,
      schoolUserId: schoolMembersTable.schoolUserId,
      schoolName: schoolInfoTable.nom,
    })
    .from(schoolMembersTable)
    .leftJoin(schoolInfoTable, eq(schoolInfoTable.userId, schoolMembersTable.schoolUserId))
    .where(eq(schoolMembersTable.inviteToken, token))
    .limit(1);
  return member ?? null;
}

// Public preview — no auth needed so the landing page can render before login.
router.get("/invite/:token", async (req: Request, res: Response): Promise<void> => {
  const member = await findInvite(String(req.params.token ?? ""));
  if (!member) { res.status(404).json({ error: "رابط الدعوة غير صالح أو منتهي." }); return; }
  res.set("Cache-Control", "no-store").json({
    schoolName: member.schoolName || "المؤسسة",
    memberName: member.name,
    role: member.role,
    roleLabel: ROLE_LABELS[member.role] ?? member.role,
    status: member.memberUserId ? "linked" : "pending",
    requiresEmail: Boolean(member.email),
  });
});

// Accept the invite — links the signed-in user to the member row.
router.post("/invite/:token/accept", async (req: Request, res: Response): Promise<void> => {
  if (!req.isAuthenticated() || !req.user) { res.status(401).json({ error: "Unauthorized" }); return; }
  if (req.memberContext) { res.status(409).json({ error: "لديك حساب عضو في مؤسسة أخرى بالفعل." }); return; }

  const member = await findInvite(String(req.params.token ?? ""));
  if (!member) { res.status(404).json({ error: "رابط الدعوة غير صالح." }); return; }

  if (member.memberUserId && member.memberUserId !== req.user.id) {
    res.status(409).json({ error: "تم استخدام رابط الدعوة هذا مسبقاً." });
    return;
  }
  // If the invite carries an email, the account must match it.
  if (member.email && req.user.email
    && member.email.trim().toLowerCase() !== req.user.email.trim().toLowerCase()) {
    res.status(409).json({ error: `هذه الدعوة موجهة إلى ${member.email} — سجّل الدخول بنفس البريد.` });
    return;
  }

  await db.update(schoolMembersTable)
    .set({ memberUserId: req.user.id })
    .where(eq(schoolMembersTable.id, member.id));

  res.json({ success: true, schoolName: member.schoolName, role: member.role });
});

/** Regenerate a member's invite token (head-admin only). */
router.post("/members/:id/regenerate-invite", async (req: Request, res: Response): Promise<void> => {
  if (!req.isAuthenticated() || req.memberContext) { res.status(403).json({ error: "Forbidden" }); return; }
  const [member] = await db.select().from(schoolMembersTable)
    .where(eq(schoolMembersTable.id, String(req.params.id)))
    .limit(1);
  if (!member || member.schoolUserId !== req.user!.id) { res.status(404).json({ error: "Member not found" }); return; }

  const inviteToken = crypto.randomBytes(16).toString("hex");
  await db.update(schoolMembersTable).set({ inviteToken }).where(eq(schoolMembersTable.id, member.id));
  res.json({ success: true, inviteToken });
});

export default router;
