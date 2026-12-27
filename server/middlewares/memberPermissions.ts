import type { Request, Response, NextFunction } from "express";
import type { StaffPermission } from "../../shared/member-permissions.js";

const PATH_PERMISSIONS: Array<[RegExp, StaffPermission]> = [
  [/^\/orientation\/wishes\/import(?:\/|$)/, "imports"],
  [/^\/students\/import(?:\/|$)/, "imports"],
  [/^\/students\/auto-detect-repeaters(?:\/|$)/, "yearend"],
  [/^\/students(?:\/|$)/, "students"],
  [/^\/teacher\/students(?:\/|$)/, "students"],
  [/^\/teacher\/grades(?:\/|$)/, "results"],
  [/^\/(?:grades|results|bem|bac|assessments)(?:\/|$)/, "results"],
  [/^\/absences(?:\/|$)/, "absences"],
  [/^\/v1\/attendance(?:\/|$)/, "absences"],
  [/^\/(?:yearend|repeaters)(?:\/|$)/, "yearend"],
  [/^\/(?:orientation|preorient|transfer-results|orientation-results|councils)(?:\/|$)/, "orientation"],
  [/^\/(?:stats|analytics)(?:\/|$)/, "analytics"],
  [/^\/(?:reports|documents|exam-reports)(?:\/|$)/, "reports"],
  [/^\/(?:import|excel-injection|ocr)(?:\/|$)/, "imports"],
  [/^\/(?:timetable|class-balancer|substitution|exams)(?:\/|$)/, "planning"],
  [/^\/v1\/(?:pedagogy|ai|notifications\/disciplinary)(?:\/|$)/, "pedagogy"],
];

// Owner-level surfaces members must never reach (school settings, backups,
// agent control, demo seeding, platform admin).
const OWNER_ONLY: Array<{ pattern: RegExp; methods?: string[] }> = [
  { pattern: /^\/backup(?:\/|$)/ },
  { pattern: /^\/agent\/(token|tokens|command|status|upload-excel|folders|logs)(?:\/|$)/ },
  { pattern: /^\/demo\// },
  { pattern: /^\/admin(?:\/|$)/ },
  { pattern: /^\/school(?:\/|$)/, methods: ["PUT", "PATCH", "DELETE"] },
];

export function memberPermissionMiddleware(req: Request, res: Response, next: NextFunction): void {
  const member = req.memberContext;
  if (!member || member.role === "parent") {
    next();
    return;
  }

  const ownerBlocked = OWNER_ONLY.some(({ pattern, methods }) =>
    pattern.test(req.path) && (!methods || methods.includes(req.method)));
  if (ownerBlocked) {
    res.status(403).json({ error: "This action is reserved for the school owner" });
    return;
  }

  const requiredPermission = PATH_PERMISSIONS.find(([pattern]) => pattern.test(req.path))?.[1];
  if (requiredPermission && !member.permissions.includes(requiredPermission)) {
    res.status(403).json({ error: "You do not have permission to access this feature" });
    return;
  }

  next();
}
