import type { Request } from "express";

/**
 * Tenant key for school-scoped data: the school owner's user id.
 * Member accounts (teacher/supervisor/counselor/parent) resolve to their school's owner;
 * everyone else resolves to their own id. ALWAYS use this — never `req.user.id` —
 * when filtering tenant tables (students, grades, absences, ...).
 */
export function tenantId(req: Request): string {
  return req.memberContext?.schoolUserId ?? req.user!.id;
}
