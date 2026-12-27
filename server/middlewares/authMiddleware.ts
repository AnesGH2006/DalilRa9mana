import { type Request, type Response, type NextFunction } from "express";
import { and, eq, gte } from "drizzle-orm";
import { getSession, getSessionId, type SessionData } from "../lib/auth.js";
import { db, notificationsTable, schoolInfoTable, schoolMembersTable, usersTable } from "../../shared/db.js";
import type { AuthUser, MemberContext, SchoolSubscriptionPlan } from "../../shared/types.js";
import { DEFAULT_STAFF_PERMISSIONS, normalizeStaffPermissions } from "../../shared/member-permissions.js";
import { SCHOOL_STAGE } from "../config/school-stage.js";
import { maybeSendOwnerDigest } from "../services/ownerDigest.js";
import { maybeCreateWeeklyBackup } from "../routes/backup.js";
import { isSchoolStage, type SchoolStage } from "../../shared/school-stage.js";
import { tenantId } from "../lib/tenant.js";

export { tenantId };

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      memberContext?: MemberContext;
      schoolStage?: SchoolStage;
      adminUnlocked?: boolean;
      isAuthenticated(): boolean;
    }
  }
}

export async function authMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  const sid = getSessionId(req);

  if (!sid) {
    req.isAuthenticated = () => false;
    next();
    return;
  }

  let session: SessionData | null;
  try {
    session = await getSession(sid);
  } catch (error) {
    req.log.error({ error }, "Unable to verify the current sign-in session");
    res.set("Cache-Control", "private, no-store").status(503).json({ error: "Unable to verify sign-in session" });
    return;
  }

  if (!session) {
    req.isAuthenticated = () => false;
    next();
    return;
  }

  // Keep authorization state current after asynchronous payment webhooks.
  let currentUser: typeof usersTable.$inferSelect | undefined;
  try {
    [currentUser] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.id, session.user.id))
      .limit(1);
  } catch (error) {
    req.log.error({ error, userId: session.user.id }, "Unable to refresh the authenticated user");
    res.set("Cache-Control", "private, no-store").status(503).json({ error: "Unable to verify user account" });
    return;
  }
  req.user = currentUser
    ? {
        ...session.user,
        email: currentUser.email,
        firstName: currentUser.firstName,
        lastName: currentUser.lastName,
        profileImageUrl: currentUser.profileImageUrl,
        role: currentUser.role,
        subscriptionStatus: currentUser.subscriptionStatus,
        subscriptionPlan: currentUser.subscriptionPlan as AuthUser["subscriptionPlan"],
        subscriptionExpiresAt: currentUser.subscriptionExpiresAt?.toISOString() ?? null,
      }
    : session.user;
  req.isAuthenticated = () => true;
  req.adminUnlocked = session.adminUnlocked === true;

  // Throttled last-seen tracking — powers the admin "site activity" view.
  const lastSeen = currentUser?.lastSeenAt ? new Date(currentUser.lastSeenAt).getTime() : 0;
  if (!lastSeen || Date.now() - lastSeen > 5 * 60 * 1000) {
    void db.update(usersTable)
      .set({ lastSeenAt: new Date() })
      .where(eq(usersTable.id, session.user.id))
      .catch(() => { /* best-effort analytics write */ });
    void maybeNotifySubscriptionExpiring(currentUser);
    void maybeSendOwnerDigest(session.user.id);
    void maybeCreateWeeklyBackup(session.user.id);
  }

  // Enrich with member context if this user is a teacher/parent sub-account
  try {
    const [member] = await db
      .select()
      .from(schoolMembersTable)
      .where(eq(schoolMembersTable.memberUserId, session.user.id))
      .limit(1);

    if (member) {
      req.memberContext = {
        memberId: member.id,
        schoolUserId: member.schoolUserId,
        role: member.role,
        permissions: member.role === "parent"
          ? []
          : member.permissions == null
            ? [...DEFAULT_STAFF_PERMISSIONS[member.role]]
            : normalizeStaffPermissions(member.permissions, member.role),
        assignedClasses: (member.assignedClasses as string[]) ?? [],
        linkedStudentId: member.linkedStudentId ?? null,
        name: member.name,
      };
      if (member.role !== "parent") {
        const [schoolOwner] = await db.select({
          subscriptionPlan: usersTable.subscriptionPlan,
          subscriptionStatus: usersTable.subscriptionStatus,
          subscriptionExpiresAt: usersTable.subscriptionExpiresAt,
        })
          .from(usersTable)
          .where(eq(usersTable.id, member.schoolUserId))
          .limit(1);
        if (schoolOwner) {
          req.memberContext.schoolSubscriptionPlan = schoolOwner.subscriptionPlan as SchoolSubscriptionPlan;
          req.memberContext.schoolSubscriptionStatus = schoolOwner.subscriptionStatus;
          req.memberContext.schoolSubscriptionExpiresAt = schoolOwner.subscriptionExpiresAt?.toISOString() ?? null;
        }
      }
    }

    const schoolUserId = req.memberContext?.schoolUserId ?? req.user!.id;
    const [schoolInfo] = await db
      .select({ stage: schoolInfoTable.stage })
      .from(schoolInfoTable)
      .where(eq(schoolInfoTable.userId, schoolUserId))
      .limit(1);
    const storedStage: unknown = schoolInfo?.stage;
    if (storedStage !== undefined && !isSchoolStage(storedStage)) {
      throw new Error(`Invalid stored school stage "${storedStage}" for school ${schoolUserId}`);
    }
    req.schoolStage = isSchoolStage(storedStage) ? storedStage : SCHOOL_STAGE;
  } catch (error) {
    req.log.error({ error, userId: session.user.id }, "Unable to load school-member permissions or school stage");
    res.set("Cache-Control", "private, no-store").status(503).json({ error: "Unable to verify account permissions" });
    return;
  }

  next();
}

const EXPIRY_WARN_DAYS = 3;
const EXPIRY_NOTIFY_TYPE = "subscription_expiring";

/**
 * Warn account owners once per day when their paid plan expires within
 * EXPIRY_WARN_DAYS. Members are skipped — their access comes from the
 * school's subscription, which the owner is already notified about.
 */
async function maybeNotifySubscriptionExpiring(user: typeof usersTable.$inferSelect | undefined): Promise<void> {
  try {
    if (!user || user.role === "admin") return;
    const plan = String(user.subscriptionPlan ?? "");
    if (!["basic", "pro", "staff", "parent"].includes(plan)) return;
    if (String(user.subscriptionStatus) !== "active") return;
    if (!user.subscriptionExpiresAt) return;

    const expiresAt = new Date(user.subscriptionExpiresAt).getTime();
    const now = Date.now();
    const daysLeft = Math.ceil((expiresAt - now) / 86400000);
    if (daysLeft <= 0 || daysLeft > EXPIRY_WARN_DAYS) return;

    // Already warned today?
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const [existing] = await db.select({ id: notificationsTable.id })
      .from(notificationsTable)
      .where(and(
        eq(notificationsTable.userId, user.id),
        eq(notificationsTable.type, EXPIRY_NOTIFY_TYPE),
        gte(notificationsTable.createdAt, startOfDay),
      ))
      .limit(1);
    if (existing) return;

    const planLabel = plan === "basic" ? "الأساسية" : plan === "pro" ? "المتقدمة" : plan === "staff" ? "الأستاذ" : "ولي الأمر";
    await db.insert(notificationsTable).values({
      userId: user.id,
      title: "اشتراكك يقترب من الانتهاء",
      body: `باقتك ${planLabel} تنتهي خلال ${daysLeft} ${daysLeft === 1 ? "يوم" : "أيام"} (${new Date(expiresAt).toLocaleDateString("ar-DZ")}). جدّدها من صفحة الاشتراك للاستمرار دون انقطاع.`,
      type: EXPIRY_NOTIFY_TYPE,
      metadata: { url: "/subscription", expiresAt: new Date(expiresAt).toISOString(), daysLeft },
    });
  } catch { /* best-effort notification */ }
}
