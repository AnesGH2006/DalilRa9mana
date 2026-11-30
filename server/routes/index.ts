import { Router, type IRouter } from "express";
import healthRouter from "./health.js";
import authRouter from "./auth.js";
import schoolRouter from "./school.js";
import schoolStageRouter from "./school-stage.js";
import studentsRouter from "./students.js";
import gradesRouter from "./grades.js";
import bemRouter from "./bem.js";
import bacRouter from "./bac.js";
import adminRouter from "./admin.js";
import absencesRouter from "./absences.js";
import assistantRouter from "./assistant.js";
import parentAssistantRouter from "./parent-assistant.js";
import orientationRouter from "./orientation.js";
import agentRouter from "./agent.js";
import documentsRouter from "./documents.js";
import substitutionRouter from "./substitution.js";
import classBalancerRouter from "./classBalancer.js";
import notificationsRouter from "./notifications.js";
import ocrRouter from "./ocr.js";
import ocrVisionRouter from "./ocrRoutes.js";
import membersRouter from "./members.js";
import auditLogsRouter from "./audit-logs.js";
import timetableRouter from "./timetable.js";
import examOperationsRouter from "./examOperations.js";
import fetRouter from "./fet.js";
import rgfRouter from "./rgf.js";
import censusRouter from "./census.js";
import ocrReviewRouter from "./ocrReview.js";
import aiSettingsRouter from "./ai-settings.js";
import paymentsRouter from "./payments.js";
import excelInjectionRouter from "./excel-injection.js";
import pedagogyRouter from "./pedagogy.js";
import assessmentsRouter from "./assessments.js";
import { requirePaidPlan, requireProPlan } from "../middlewares/planAccess.js";
import { memberPermissionMiddleware } from "../middlewares/memberPermissions.js";
import smsRouter from "./sms.js";
import whatsappRouter from "./whatsapp.js";
import parentLinkRouter from "./Parent-link.js";
import reviewsRouter from "./reviews.js";
import trackRouter from "./track.js";
import invitesRouter from "./invites.js";
import lessonPlanRouter from "./lessonPlan.js";
import backupRouter from "./backup.js";
const router: IRouter = Router();

router.use(memberPermissionMiddleware);
router.use(healthRouter);

router.use(authRouter);
router.use(paymentsRouter);
router.use(schoolStageRouter);
// Parents must be able to find a school and link their account before purchasing a plan.
router.use(parentLinkRouter);
// Public reviews list must be reachable from the login page (no paid plan required).
router.use(reviewsRouter);
// Page-view tracking — any authenticated user, any plan.
router.use(trackRouter);
// Staff invite links — invitees may not have a paid plan yet.
router.use(invitesRouter);
router.use(requirePaidPlan);
  router.use(smsRouter);
  router.use(whatsappRouter);
router.use(schoolRouter);
router.use(studentsRouter);
router.use(gradesRouter);
router.use(bemRouter);
router.use(bacRouter);
router.use(adminRouter);
router.use(absencesRouter);
router.use(assistantRouter);
router.use(lessonPlanRouter);
router.use(backupRouter);
router.use(parentAssistantRouter);
router.use(orientationRouter);
router.use(agentRouter);
router.use(documentsRouter);
router.use(substitutionRouter);
router.use(classBalancerRouter);
router.use(notificationsRouter);
router.use(ocrRouter);
router.use(ocrVisionRouter);
router.use(ocrReviewRouter);
router.use(membersRouter);
router.use(auditLogsRouter);
router.use(timetableRouter);
router.use(aiSettingsRouter);
router.use(excelInjectionRouter);
router.use(pedagogyRouter);
router.use(assessmentsRouter);
// Pro-only (3000 DA) premium features: exams management + official exam reports,
// FET timetable import, RGF annual report, and the comprehensive census.
router.use(requireProPlan);
router.use(examOperationsRouter);
router.use(fetRouter);
router.use(rgfRouter);
router.use(censusRouter);

export default router;
