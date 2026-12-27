import crypto from "crypto";
import { Router, type IRouter } from "express";
import { logAudit } from "../lib/audit.js";
import { eq, and, ilike, inArray } from "drizzle-orm";
import multer from "multer";
import * as XLSX from "xlsx";
import { db, studentsTable, gradesTable, absencesTable, usersTable, schoolInfoTable } from "../../shared/db.js";
import {
  ListStudentsResponse, ImportStudentsResponse, DashboardStatsResponse,
  NiveauEnum, SexeEnum, StatutEnum,
} from "../../shared/schemas.js";
import type { SchoolLevel } from "../../shared/school-stage.js";
import { FREE_STUDENT_LIMIT } from "../../shared/subscription.js";
import { getSchoolLevelsForRequest, getSchoolStageForRequest } from "../config/school-stage.js";
import { SCHOOL_STAGE_LEVELS, type SchoolStage } from "../../shared/school-stage.js";
import { normalizeLyceeFiliere, LYCEE_FILIERE_LABELS, getSubjectsForLevel, calcWeightedAvg } from "../../shared/subjects.js";
import type { Niveau, LyceeFiliere } from "../../shared/types.js";
import { tenantId } from "../lib/tenant.js";

const router: IRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });
async function ensureFreeStudentLimit(userId: string, newStudents: number): Promise<boolean> {
  const [user] = await db.select({ subscriptionPlan: usersTable.subscriptionPlan }).from(usersTable)
    .where(eq(usersTable.id, userId)).limit(1);
  if (user?.subscriptionPlan !== "free") return true;
  const existingStudents = await db.select({ id: studentsTable.id }).from(studentsTable)
    .where(eq(studentsTable.userId, userId));
  return existingStudents.length + newStudents <= FREE_STUDENT_LIMIT;
}

// ─── Normalisation ─────────────────────────────────────────────────────────────
function norm(s: string): string {
  return String(s ?? "")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/\u200B|\u200C|\u200D|\uFEFF/g, "")
    .replace(/[أإآا]/g, "ا")
    .replace(/[ةه]/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function contains(hay: string, needles: string[]): boolean {
  const h = norm(hay);
  return needles.some(n => h.includes(norm(n)));
}

// ─── HTML entity decoder ──────────────────────────────────────────────────────
function decodeHTMLEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_: string, n: string) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_: string, h: string) => String.fromCharCode(parseInt(h, 16)));
}

// ─── HTML-XLS parser ─────────────────────────────────────────────────────────
export function parseHTMLWorkbook(buffer: Buffer): { rows: unknown[][]; error?: string } {
  const text = buffer.toString("utf-8");
  const trimmed = text.trimStart();
  if (!trimmed.startsWith("<")) return { rows: [], error: "ليس ملف HTML" };
  if (/<frameset/i.test(text) && /<frame\s/i.test(text) && !/<tbody/i.test(text)) {
    return { rows: [], error: "هذا الملف يستخدم نسق الإطارات (Frameset). الرجاء تصدير الملف بصيغة .xlsx مباشرة." };
  }

  const rows: unknown[][] = [];
  const tagRegex = /<[^>]+>/g;
  const trSplitRegex = /<tr[^>]*>/gi;
  const segments: string[] = [];
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  while ((m = trSplitRegex.exec(text)) !== null) {
    if (lastIdx > 0) segments.push(text.slice(lastIdx, m.index));
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx > 0) segments.push(text.slice(lastIdx));

  for (const seg of segments) {
    const cells: string[] = [];
    const tdRe = /<t[dh][^>]*>([\s\S]*?)(?:<\/t[dh]>|$)/gi;
    let tdMatch: RegExpExecArray | null;
    while ((tdMatch = tdRe.exec(seg)) !== null) {
      const raw = tdMatch[1]!.replace(tagRegex, "");
      const cell = decodeHTMLEntities(raw).replace(/\s+/g, " ").trim();
      cells.push(cell);
    }
    if (cells.length > 0) rows.push(cells);
  }
  return { rows };
}

// ─── Gender inference from Arabic name ───────────────────────────────────────
const FEMALE_NAMES = new Set([
  "فاطمة","عائشة","مريم","زينب","سارة","نور","هند","ليلى","أمينة","خديجة",
  "سلمى","رقية","حفصة","أسماء","رحمة","وسام","إيمان","هاجر","آية","نجاة",
  "كوثر","منال","هدى","ندى","شيماء","نهال","ملاك","بشرى","أمال","سهام",
  "إخلاص","اخلاص","سجى","صفاء","وفاء","دلال","ربيعة","حياة","نسرين","لمياء",
  "ياسمين","زهرة","نادية","سميرة","نجمة","جميلة","مليكة","لطيفة","رزيقة","زليخة",
  "حنان","إيناس","رانية","نسيمة","كريمة","حليمة","فريدة","نفيسة","مسعودة",
  "وئام","إيناس","أنيسة","حياة","سعاد","نعيمة","صفية","فضيلة","قمر","بدور",
  "تسنيم","شهد","لجين","غادة","روضة","عبير","بسمة","هيفاء","لبنى","شيماء",
]);
const MALE_NAMES = new Set([
  "محمد","أحمد","علي","عمر","يوسف","إبراهيم","خالد","عبد","عبدالله","حسن",
  "حسين","عبدالرحمن","طارق","كريم","سامي","رامي","أنس","بلال","سعيد","رشيد",
  "مصطفى","إسماعيل","نور","يونس","إلياس","ياسين","أمين","زكريا","هارون","صالح",
  "عمار","رضا","فيصل","أيوب","منصور","سليم","ثابت","حمزة","معاذ","صلاح",
]);

function inferGenderFromName(fullName: string): "M" | "F" | null {
  if (!fullName) return null;
  const words = fullName.trim().split(/\s+/);
  for (const word of words) {
    const w = word.replace(/[\u064B-\u065F\u0670\u0640]/g, "");
    for (const fn of FEMALE_NAMES) if (w === fn || w.includes(fn)) return "F";
    for (const mn of MALE_NAMES) if (w === mn || w.includes(mn)) return "M";
  }
  for (let i = 1; i < words.length; i++) {
    const w = words[i]!.replace(/[\u064B-\u065F\u0670\u0640]/g, "");
    if (w.length > 3 && (w.endsWith("ة") || w.endsWith("ى") || w.endsWith("اء"))) return "F";
  }
  return null;
}

// ─── Column keywords ──────────────────────────────────────────────────────────
const NAME_N   = ["اسم ولقب","اللقب و الاسم","اللقب والاسم","لقب و اسم","لقب واسم","اسم","لقب","الاسم واللقب","nom prenom","nom et prenom","eleve","élève","name","full name","التلميذ","المتعلم"];
const PRENOM_N = ["الاسم","prenom","prénom","first name","fname","الإسم"];
const NOM_N    = ["اللقب","nom de famille","last name","lname","family"];
const BIRTH_N  = ["ميلاد","تاريخ الميلاد","naissance","birth","dob","تاريخ الازدياد","تاريخ"];
const LEVEL_N  = ["مستوى","niveau","level","year","grade","السنة","الصف","المستوى"];
const CLASS_N  = ["فوج","قسم","classe","section","class","division","group","الفوج","القسم"];
const GENDER_N = ["جنس","الجنس","sexe","genre","gender","sex","النوع"];
const STATUS_N = ["الإعادة","اعاده","إعاده","وضعية","حالة","statut","status","situation","انتساب","الوضعية","redoublan"];
const RESULT_N = ["نتيجه","نتيجة","résultat","resultat","result","mention","قرار","النتيجة"];

// ✅ FIX 1: أزلنا "رقم" و"الرقم" لأنهما يلتقطان "رقم التعريف" الوطني (16 خانة)
//    وأضفنا "رقم القيد" بشكل صريح
const RAQM_N  = ["رقم القيد","رقم التلميذ","رقم الفوج","رقم المتعلم","no","n°","numero","numéro","#"];
const PHONE_N = ["رقم هاتف الولي","هاتف الولي","هاتف ولي الأمر","رقم الهاتف","الهاتف","phone","tel","telephone","téléphone","mobile","gsm","portable","contact"];
const FILIERE_N = ["الشعبة","شعبة","filiere","filière","stream","specialite","spécialité"];
const INTERNAT_N = ["نظام التمدرس","نظام","internat","boarder"," pension","داخلي","خارجي"];

// ─── Column detector ──────────────────────────────────────────────────────────
function findCol(headers: string[], needles: string[]): string | null {
  return headers.find(h => contains(h, needles)) ?? null;
}

function cellStr(row: Record<string, unknown>, key: string | null): string {
  if (!key) return "";
  const v = row[key];
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

function isHeaderRow(row: unknown[]): boolean {
  const cells = row.map(c => norm(String(c ?? "")));
  const joined = cells.join(" ");
  return (
    (contains(joined, GENDER_N) && contains(joined, NAME_N.concat(NOM_N))) ||
    (contains(joined, LEVEL_N)  && contains(joined, NAME_N.concat(NOM_N))) ||
    (contains(joined, NAME_N)   && cells.filter(c => c.length > 1).length >= 3) ||
    // ✅ FIX: detect header by presence of رقم التعريف (national ID column)
    joined.includes(norm("رقم التعريف")) ||
    joined.includes(norm("رقم القيد"))
  );
}

// ─── Value normalisers ────────────────────────────────────────────────────────

// ✅ FIX 2: "أنثى" بعد norm() تصبح "انثي" — أضفنا هذه الحالة صراحةً
function normalizeGender(val: string): "M" | "F" | null {
  const raw = String(val ?? "")
    .replace(/[\u0009\u000A\u000D\u0020\u00A0\u200B\u200C\u200D\uFEFF\u3000]/g, "")
    .trim();
  if (!raw) return null;

  // Apply same normalization as norm() for comparison
  const v = raw
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآا]/g, "ا")
    .replace(/[ةه]/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase();

  // Male
  if (/^ذكر$/.test(v) || /^ذ$/.test(v) || /^م$/.test(v)) return "M";
  if (/^(m|male|masculin|garcon|garçon|homme|h|1)$/.test(v)) return "M";

  // Female — "أنثى" normalizes to "انثي", "أنثى" direct also handled
  if (/^انثي$/.test(v) || /^انثى$/.test(v) || /^اناث$/.test(v)) return "F";
  if (/^انثي/.test(v) || /^انثى/.test(v) || /^انوث/.test(v)) return "F";
  if (/^ا$/.test(v) || /^أ$/.test(v)) return "F";
  if (/^(f|female|feminin|féminin|fille|femme|2)$/.test(v)) return "F";

  if (raw.length === 1) {
    if (["m","h","1"].includes(raw.toLowerCase())) return "M";
    if (["f","2"].includes(raw.toLowerCase())) return "F";
  }
  return null;
}

// ✅ FIX 3: "أولى" after norm() = "اولي", "ثانية" = "ثانيه" — regex updated
function normalizeLevel(val: string, stage: SchoolStage): SchoolLevel | null {
  if (!val) return null;
  const v = String(val)
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآا]/g, "ا")
    .replace(/[ةه]/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase()
    .trim();

  const explicitLevel = v.match(/(?:^|\D)([1-4])\s*a\s*([ms])(?:\D|$)/);
  if (explicitLevel) return `${explicitLevel[1]}A${explicitLevel[2]!.toUpperCase()}` as SchoolLevel;

  const levelNumber = /(اول|اولي|اولى|سنه اول|premiere|1ere|1ère|first)/.test(v) ? "1"
    : /(ثان|ثاني|ثانيه|deuxieme|2eme|2ème|second)/.test(v) ? "2"
    : /(ثالث|ثالثه|troisieme|3eme|3ème|third)/.test(v) ? "3"
    : /(رابع|رابعه|quatrieme|4eme|4ème|fourth)/.test(v) ? "4"
    : null;
  if (levelNumber) return `${levelNumber}A${stage === "lycee" ? "S" : "M"}` as SchoolLevel;

  const digits = v
    .replace(/١/g,"1").replace(/٢/g,"2").replace(/٣/g,"3").replace(/٤/g,"4")
    .replace(/[^\d]/g," ").trim();
  const first = digits.split(/\s+/).find(d => d.length > 0);
  if (!first) return null;
  const digitLevel = first[0];
  if (!digitLevel || !["1", "2", "3", "4"].includes(digitLevel)) return null;
  const stageSuffix = stage === "lycee" ? "S" : "M";
  return `${digitLevel}A${stageSuffix}` as SchoolLevel;
}

function normalizeStatut(val: string): "nouveau" | "redoublant" {
  const v = norm(String(val ?? ""));
  if (!v || v === "لا" || v === "no" || v === "non") return "nouveau";
  if (/^(r|redoublan|معيد|اعاده|إعاده|مكرر|تكرار|نعم|yes|oui)/.test(v)) return "redoublant";
  return "nouveau";
}

// نظام التمدرس: داخلي / نصف داخلي / خارجي (internat)
export function normalizeInternat(val: string): "داخلي" | "نصف داخلي" | "خارجي" | null {
  const v = norm(String(val ?? ""));
  if (!v) return null;
  if (/نصف|نص\s*داخلي|demi|semi/.test(v)) return "نصف داخلي";
  if (/داخلي|interne|board|pension/.test(v)) return "داخلي";
  if (/خارجي|externe|day|externe/.test(v)) return "خارجي";
  return null;
}

function normalizeResultat(val: string): "admis" | "non_admis" | "mustarrak" | null {
  if (!val) return null;
  const v = norm(val);
  if (/^(a|admis|ناجح|نجح|recu|reçu|pass|oui)/.test(v)) return "admis";
  if (/^(m|must|استدراك|مستدرك|rattrap|oral)/.test(v)) return "mustarrak";
  if (/^(n|non|راسب|رسب|non_admis|refuse|refusé|fail|la)/.test(v)) return "non_admis";
  return null;
}

const AR_CLASS: Record<string, string> = {
  "أ":"A","ا":"A","ب":"B","ج":"C","د":"D","ه":"E","هـ":"E","و":"F","ز":"G",
};

// ─── Core import ──────────────────────────────────────────────────────────────
function processRows(
  raw: unknown[][],
  userId: string,
  annee: string,
  niveau: SchoolLevel|null,
  classe: string|null,
  stage: SchoolStage,
  logger: { info: (...a: any[]) => void }
): { toInsert: typeof studentsTable.$inferInsert[]; skipped: number; errors: string[] } {
  const errors: string[] = [];
  let skipped = 0;

  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(15, raw.length); i++) {
    if (isHeaderRow(raw[i] as unknown[])) { headerRowIdx = i; break; }
  }

  const headerCells = (raw[headerRowIdx] as unknown[]).map(c => String(c ?? "").trim());
  const dataRows    = raw.slice(headerRowIdx + 1);

  logger.info({ headerRowIdx, headers: headerCells }, "Headers detected");

  let detectedNiveau = niveau;
  if (!detectedNiveau) {
    for (let i = 0; i < headerRowIdx; i++) {
      const titleText = (raw[i] as unknown[]).join(" ");
      detectedNiveau = normalizeLevel(titleText, stage);
      if (detectedNiveau) break;
    }
  }
  if (!detectedNiveau) detectedNiveau = normalizeLevel(headerCells.join(" "), stage);

  let colNom      = findCol(headerCells, NOM_N);
  let colPrenom   = findCol(headerCells, PRENOM_N);
  const colName   = findCol(headerCells, NAME_N);
  const colBirth  = findCol(headerCells, BIRTH_N);
  const colLevel  = findCol(headerCells, LEVEL_N);
  const colClass  = findCol(headerCells, CLASS_N);
  const colGender = findCol(headerCells, GENDER_N);
  const colStatus = findCol(headerCells, STATUS_N);
  const colResult = findCol(headerCells, RESULT_N);
  const colRaqm   = findCol(headerCells, RAQM_N);   // ✅ now correctly picks "رقم القيد"
  const colPhone  = findCol(headerCells, PHONE_N);   // رقم هاتف الولي
  const colFiliere = findCol(headerCells, FILIERE_N);
  const colInternat = findCol(headerCells, INTERNAT_N);

  // A combined "الاسم واللقب" header contains both keywords, so fuzzy
  // detection returns the same column for nom and prenom. Use it as one name.
  if (colNom && colPrenom && colNom === colPrenom) {
    colNom = null;
    colPrenom = null;
  }

  logger.info({ colNom, colPrenom, colName, colLevel, colClass, colGender, colRaqm, colPhone, colFiliere }, "Column map");

  function rowToObj(r: unknown[]): Record<string, unknown> {
    const obj: Record<string, unknown> = {};
    headerCells.forEach((h, i) => { if (h) obj[h] = (r as unknown[])[i] ?? ""; });
    return obj;
  }

  const toInsert: typeof studentsTable.$inferInsert[] = [];

  for (let i = 0; i < dataRows.length; i++) {
    const rawRow = dataRows[i] as unknown[];
    if (!rawRow || rawRow.every(c => !c || String(c).trim() === "")) { skipped++; continue; }
    const row = rowToObj(rawRow);

    // ── رقم القيد ─────────────────────────────────────────────────────────────
    const raqmRaw = cellStr(row, colRaqm);
    // ✅ FIX: only accept raqm values that fit in a safe integer (not national IDs)
    const raqmNum = raqmRaw && !isNaN(Number(raqmRaw)) ? Number(raqmRaw) : null;
    const raqm = raqmNum !== null && raqmNum < 2_147_483_647 && raqmNum > 0 ? raqmNum : null;

    // ── الاسم ─────────────────────────────────────────────────────────────────
    let nomPrenom = "";
    if (colNom && colPrenom) {
      // ✅ File has separate "اللقب" and "الاسم" columns — combine them
      nomPrenom = [cellStr(row, colNom), cellStr(row, colPrenom)].filter(Boolean).join(" ");
    } else if (colNom) {
      nomPrenom = cellStr(row, colNom);
    } else if (colPrenom) {
      nomPrenom = cellStr(row, colPrenom);
    } else if (colName) {
      nomPrenom = cellStr(row, colName);
    }
    if (!nomPrenom) {
      for (const h of headerCells) {
        const v = cellStr(row, h);
        if (v && v.length > 2 && /[\u0600-\u06FFa-zA-Z]/.test(v)) { nomPrenom = v; break; }
      }
    }
    if (!nomPrenom) { skipped++; continue; }

    // ── المستوى ───────────────────────────────────────────────────────────────
    const niveauFinal = detectedNiveau ?? normalizeLevel(cellStr(row, colLevel), stage);
    if (!niveauFinal) {
      if (errors.length < 30) errors.push(`صف ${i + headerRowIdx + 2}: مستوى غير محدد ← "${nomPrenom}"`);
      skipped++; continue;
    }
    if (!SCHOOL_STAGE_LEVELS[stage].some(level => level === niveauFinal)) {
      if (errors.length < 30) errors.push(`صف ${i + headerRowIdx + 2}: المستوى ${niveauFinal} لا يطابق نوع المؤسسة`);
      skipped++; continue;
    }

    // ── القسم ─────────────────────────────────────────────────────────────────
    let classeRaw = classe ?? cellStr(row, colClass);
    if (!classeRaw) classeRaw = "A";
    classeRaw = AR_CLASS[classeRaw] ?? classeRaw.toUpperCase().replace(/\s+/g, "");

    // ── الجنس ─────────────────────────────────────────────────────────────────
    const genderRaw = cellStr(row, colGender);
    let sexe: "M"|"F"|null = normalizeGender(genderRaw);
    if (!sexe) sexe = inferGenderFromName(nomPrenom);
    if (!sexe) {
      sexe = "M";
      if (errors.length < 30) errors.push(`صف ${i+headerRowIdx+2}: جنس غير محدد — افتراضي ذكر ← "${nomPrenom}"`);
    }

    const dateNaissance = cellStr(row, colBirth) || null;
    const statut  = normalizeStatut(cellStr(row, colStatus));
    const resultat = normalizeResultat(cellStr(row, colResult));
    const internat = normalizeInternat(cellStr(row, colInternat));
    const rawFiliere = cellStr(row, colFiliere);
    const filiere = rawFiliere && stage === "lycee"
      ? normalizeLyceeFiliere(rawFiliere, niveauFinal)
      : null;
    if (rawFiliere && stage === "lycee" && !filiere) {
      if (errors.length < 30) errors.push(`صف ${i + headerRowIdx + 2}: الشعبة غير معروفة ← "${rawFiliere}"`);
      skipped++;
      continue;
    }

    // ── رقم هاتف الولي ────────────────────────────────────────────────────────
    const rawPhone = cellStr(row, colPhone).replace(/\s+/g, "");
    // Keep only valid-looking phone strings (digits, +, -, parentheses, min 7 chars)
    const parentPhone = rawPhone && /^[+0-9()\-]{7,20}$/.test(rawPhone) ? rawPhone : null;

    toInsert.push({
      id: crypto.randomBytes(16).toString("hex"),
      userId, nomPrenom, dateNaissance,
      niveau: niveauFinal, classe: classeRaw,
      filiere: stage === "lycee" ? filiere : null,
      sexe, statut, resultat, annee, raqm, parentPhone, internat,
    });
  }

  return { toInsert, skipped, errors };
}

// ─── Routes ───────────────────────────────────────────────────────────────────

router.patch("/students/:id/filiere", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  if (getSchoolStageForRequest(req) !== "lycee") { res.status(403).json({ error: "هذا الإجراء متاح للثانويات فقط" }); return; }
  const { filiere } = req.body as { filiere?: unknown };
  if (filiere !== null && typeof filiere !== "string") {
    res.status(400).json({ error: "الشعبة غير صالحة" });
    return;
  }
  try {
    const [student] = await db.select({ id: studentsTable.id, niveau: studentsTable.niveau })
      .from(studentsTable)
      .where(and(eq(studentsTable.id, req.params.id), eq(studentsTable.userId, tenantId(req))))
      .limit(1);
    if (!student) { res.status(404).json({ error: "التلميذ غير موجود" }); return; }
    const normalized = filiere ? normalizeLyceeFiliere(filiere, student.niveau) : null;
    if (filiere && !normalized) {
      res.status(400).json({ error: "الشعبة لا تطابق مستوى التلميذ" });
      return;
    }
    const [updated] = await db.update(studentsTable).set({ filiere: normalized })
      .where(and(eq(studentsTable.id, student.id), eq(studentsTable.userId, tenantId(req))))
      .returning();
    res.json(updated);
  } catch (error) {
    req.log.error(error, "Failed to update student filiere");
    res.status(500).json({ error: "تعذر حفظ شعبة التلميذ" });
  }
});

// Single student lookup (used by QR scan page)
router.get("/students/:id", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = tenantId(req);
  try {
    const rows = await db.select().from(studentsTable)
      .where(and(eq(studentsTable.id, req.params.id), eq(studentsTable.userId, userId), inArray(studentsTable.niveau, getSchoolLevelsForRequest(req))))
      .limit(1);
    if (!rows.length) {
      res.status(404).json({ error: "التلميذ غير موجود" });
      return;
    }
    res.json(rows[0]);
  } catch {
    res.status(500).json({ error: "خطأ في الخادم" });
  }
});

// GET /students/:id/card — everything for the printable student card
router.get("/students/:id/card", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = tenantId(req);
  try {
    const [student] = await db.select().from(studentsTable)
      .where(and(eq(studentsTable.id, req.params.id), eq(studentsTable.userId, userId), inArray(studentsTable.niveau, getSchoolLevelsForRequest(req))))
      .limit(1);
    if (!student) { res.status(404).json({ error: "التلميذ غير موجود" }); return; }

    const annee = typeof req.query.annee === "string" ? req.query.annee : student.annee;
    const gradeRows = await db.select().from(gradesTable).where(and(
      eq(gradesTable.userId, userId), eq(gradesTable.studentId, student.id), eq(gradesTable.annee, annee),
    ));
    const absenceRows = await db.select().from(absencesTable).where(and(
      eq(absencesTable.userId, userId), eq(absencesTable.studentId, student.id), eq(absencesTable.annee, annee),
    ));

    // Per-trimester weighted averages (stored __avg__ or computed)
    const stored: Record<number, number> = {};
    const byTrim: Record<number, Record<string, number>> = {};
    for (const g of gradeRows) {
      const sc = parseFloat(String(g.score));
      if (!Number.isFinite(sc)) continue;
      if (g.subject === "__avg__") stored[g.trimestre] = sc;
      else { (byTrim[g.trimestre] ??= {})[g.subject] = sc; }
    }
    const subs = getSubjectsForLevel(student.niveau as Niveau, (student.filiere ?? undefined) as LyceeFiliere | undefined);
    const trimAvgs = ([1, 2, 3] as const).map(t => ({
      trimestre: t,
      avg: stored[t] ?? calcWeightedAvg(byTrim[t] ?? {}, subs) ?? null,
    }));
    const vals = trimAvgs.map(x => x.avg).filter((v): v is number => v !== null);
    const annual = vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : null;

    const justified = absenceRows.reduce((s, a) => s + a.justifiedHours, 0);
    const unjustified = absenceRows.reduce((s, a) => s + a.unjustifiedHours, 0);

    res.json({
      student, annee, trimAvgs, annualAvg: annual,
      absences: { justified, unjustified, total: justified + unjustified },
      passed: annual !== null ? annual >= 10 : null,
    });
  } catch (err) {
    req.log.error({ err }, "Student card failed");
    res.status(500).json({ error: "خطأ في الخادم" });
  }
});

// PATCH /students/:id/notes — teacher record / behavior notes
router.patch("/students/:id/notes", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const notes = typeof req.body?.notes === "string" ? req.body.notes.slice(0, 5000) : "";
  const [row] = await db.update(studentsTable)
    .set({ notes })
    .where(and(eq(studentsTable.id, req.params.id), eq(studentsTable.userId, tenantId(req))))
    .returning({ id: studentsTable.id, notes: studentsTable.notes });
  if (!row) { res.status(404).json({ error: "التلميذ غير موجود" }); return; }
  res.json(row);
});

router.get("/students", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = tenantId(req);
  const { annee, niveau, classe, sexe, statut, q, filiere, internat } = req.query as Record<string, string>;
  const conds = [eq(studentsTable.userId, userId), inArray(studentsTable.niveau, getSchoolLevelsForRequest(req))];
  if (annee) conds.push(eq(studentsTable.annee, annee));
  if (niveau && NiveauEnum.safeParse(niveau).success) conds.push(eq(studentsTable.niveau, niveau as any));
  if (classe) conds.push(eq(studentsTable.classe, classe));
  if (sexe && SexeEnum.safeParse(sexe).success) conds.push(eq(studentsTable.sexe, sexe as any));
  if (statut && StatutEnum.safeParse(statut).success) conds.push(eq(studentsTable.statut, statut as any));
  const normalizedInternat = internat ? normalizeInternat(internat) : null;
  if (internat) {
    if (!normalizedInternat) { res.status(400).json({ error: "نظام التمدرس غير صالح" }); return; }
    conds.push(eq(studentsTable.internat, normalizedInternat));
  }
  if (filiere) {
    const normalizedFiliere = niveau
      ? normalizeLyceeFiliere(filiere, niveau as SchoolLevel)
      : normalizeLyceeFiliere(filiere, "2AS") ?? normalizeLyceeFiliere(filiere, "1AS");
    if (!normalizedFiliere || getSchoolStageForRequest(req) !== "lycee") {
      res.status(400).json({ error: "الشعبة غير صالحة" });
      return;
    }
    conds.push(eq(studentsTable.filiere, normalizedFiliere));
  }
  if (q) conds.push(ilike(studentsTable.nomPrenom, `%${q}%`));
  const students = await db.select().from(studentsTable)
    .where(and(...conds))
    .orderBy(studentsTable.niveau, studentsTable.classe, studentsTable.raqm, studentsTable.nomPrenom);
  res.json(ListStudentsResponse.parse({ students, total: students.length }));
});

// ─── GET /export/eleve — official élève list (lycée template, 16 columns) ─────
// Mirrors the Ministry "Eleve.xls" layout: NIN, nom, prénom, sexe, naissance,
// filière, classe, نظام التمدرس, numéro de registre, date d'inscription.
router.get("/export/eleve", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = tenantId(req);
  const { annee, niveau, classe, sexe, statut, q, filiere, internat } = req.query as Record<string, string>;
  const conds = [eq(studentsTable.userId, userId), inArray(studentsTable.niveau, getSchoolLevelsForRequest(req))];
  if (annee) conds.push(eq(studentsTable.annee, annee));
  if (niveau && NiveauEnum.safeParse(niveau).success) conds.push(eq(studentsTable.niveau, niveau as any));
  if (classe) conds.push(eq(studentsTable.classe, classe));
  if (sexe && SexeEnum.safeParse(sexe).success) conds.push(eq(studentsTable.sexe, sexe as any));
  if (statut && StatutEnum.safeParse(statut).success) conds.push(eq(studentsTable.statut, statut as any));
  const normalizedInternat = internat ? normalizeInternat(internat) : null;
  if (internat) {
    if (!normalizedInternat) { res.status(400).json({ error: "نظام التمدرس غير صالح" }); return; }
    conds.push(eq(studentsTable.internat, normalizedInternat));
  }
  if (filiere) {
    const normalizedFiliere = normalizeLyceeFiliere(filiere, (niveau as SchoolLevel) || "2AS") ?? normalizeLyceeFiliere(filiere, "1AS");
    if (normalizedFiliere) conds.push(eq(studentsTable.filiere, normalizedFiliere));
  }
  if (q) conds.push(ilike(studentsTable.nomPrenom, `%${q}%`));

  const students = await db.select().from(studentsTable)
    .where(and(...conds))
    .orderBy(studentsTable.niveau, studentsTable.classe, studentsTable.raqm, studentsTable.nomPrenom);

  const headers = [
    "رقم التعريف", "اللقب", "الاسم", "الجنس", "تاريخ الازدياد",
    "مولود بحكم", "عقد الميلاد", "سنة التسجيل في سجل الولادات", "رقم عقد الميلاد",
    "مكان الازدياد", "السنة", "الشعبة", "القسم", "نظام التمدرس", "رقم القيد", "تاريخ التسجيل",
  ];

  const splitName = (full: string): [string, string] => {
    const parts = String(full ?? "").trim().split(/\s+/).filter(Boolean);
    if (parts.length <= 1) return ["", parts[0] ?? ""];
    return [parts.slice(0, -1).join(" "), parts[parts.length - 1]!];
  };
  const birthYear = (dob: string | null): string => {
    if (!dob) return "";
    const m = dob.match(/(\d{4})/);
    return m ? m[1]! : "";
  };
  const filiereLabel = (f: string | null): string =>
    f ? (LYCEE_FILIERE_LABELS as Record<string, string>)[f] ?? f : "";

  const rows = students.map(s => {
    const [nom, prenom] = splitName(s.nomPrenom);
    return [
      "", nom, prenom,
      s.sexe === "F" ? "أنثى" : "ذكر",
      s.dateNaissance ?? "",
      "", "", birthYear(s.dateNaissance), "",
      "", annee || s.annee, filiereLabel(s.filiere ?? null), s.classe,
      s.internat ?? "", s.raqm ?? "", "",
    ];
  });

  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  worksheet["!sheetViews"] = [{ rightToLeft: true } as any];
  worksheet["!cols"] = headers.map((_, i) => ({ wch: i === 1 || i === 2 ? 22 : i === 0 ? 18 : 16 }));
  worksheet["!autofilter"] = { ref: worksheet["!ref"] ?? "A1" };

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Eleves");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;

  const stage = getSchoolStageForRequest(req);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="eleves-${stage}-${annee || "all"}.xlsx"`);
  res.send(buffer);
});

router.get("/stats", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  try {
    const userId = tenantId(req);
    const { annee } = req.query as Record<string, string>;
    const conds = [eq(studentsTable.userId, userId), inArray(studentsTable.niveau, getSchoolLevelsForRequest(req))];
    if (annee) conds.push(eq(studentsTable.annee, annee));
    const all = await db.select().from(studentsTable).where(and(...conds));
    const studentIds = all.map(student => student.id);
    const gradeRows = studentIds.length
      ? await db.select().from(gradesTable).where(and(
        eq(gradesTable.userId, userId),
        inArray(gradesTable.studentId, studentIds),
        ...(annee ? [eq(gradesTable.annee, annee)] : []),
      ))
      : [];
    const absenceRows = studentIds.length
      ? await db.select().from(absencesTable).where(and(
        eq(absencesTable.userId, userId),
        inArray(absencesTable.studentId, studentIds),
        ...(annee ? [eq(absencesTable.annee, annee)] : []),
      ))
      : [];
    const average = (scores: number[]) => scores.length
      ? Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 100) / 100
      : null;

    // ── Per-student ANNUAL average (same logic as /api/results) ──
    // Per trimester: Ministry __avg__ sentinel wins, else coefficient-weighted
    // subject average. Annual = mean of available trimester averages.
    // The previous flat mean of all grade rows ignored coefficients, mixed
    // trimesters, and double-counted __avg__ sentinel rows.
    const AVG_SUBJECT = "__avg__";
    const gradeMap: Record<string, Record<string, Record<string, number>>> = {};
    const storedAvgMap: Record<string, Record<string, number>> = {};
    for (const g of gradeRows) {
      const score = parseFloat(String(g.score));
      if (!Number.isFinite(score)) continue;
      if (g.subject === AVG_SUBJECT) {
        storedAvgMap[g.studentId] ??= {};
        storedAvgMap[g.studentId]![String(g.trimestre)] = score;
      } else {
        gradeMap[g.studentId] ??= {};
        gradeMap[g.studentId][String(g.trimestre)] ??= {};
        gradeMap[g.studentId][String(g.trimestre)]![g.subject] = score;
      }
    }
    const studentAnnualAvg = new Map<string, number>();
    for (const s of all) {
      const scores = gradeMap[s.id] ?? {};
      const stored = storedAvgMap[s.id] ?? {};
      const subs = getSubjectsForLevel(s.niveau as Niveau, (s.filiere ?? undefined) as LyceeFiliere | undefined);
      const avgs = (["1", "2", "3"] as const)
        .map(t => stored[t] ?? calcWeightedAvg(scores[t] ?? {}, subs))
        .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      if (avgs.length > 0) {
        studentAnnualAvg.set(s.id, Math.round((avgs.reduce((a, b) => a + b, 0) / avgs.length) * 100) / 100);
      }
    }
    const avgOfStudents = (group: typeof all): number | null => {
      const vals = group.map(s => studentAnnualAvg.get(s.id)).filter((v): v is number => v !== undefined);
      return vals.length
        ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100
        : null;
    };
    const currentYear = new Date().getFullYear();
    const calcAge = (dob: string | null): number | null => {
      if (!dob) return null;
      // Accepts formats: YYYY-MM-DD, DD/MM/YYYY
      let year: number | null = null;
      const isoMatch = dob.match(/^(\d{4})-\d{2}-\d{2}/);
      const slashMatch = dob.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
      if (isoMatch) year = parseInt(isoMatch[1]!);
      else if (slashMatch) year = parseInt(slashMatch[3]!);
      if (!year || year < 1990 || year > currentYear) return null;
      return currentYear - year;
    };

    const byLevel = getSchoolLevelsForRequest(req).map(niveau => {
      const g = all.filter(s => s.niveau === niveau);
      const levelStudentIds = new Set(g.map(student => student.id));
      const levelAbsences = absenceRows.filter(absence => levelStudentIds.has(absence.studentId));
      const ages = g.map(s => calcAge(s.dateNaissance)).filter((a): a is number => a !== null);
      const avgAge = ages.length ? Math.round((ages.reduce((s, a) => s + a, 0) / ages.length) * 10) / 10 : null;
      const minAge = ages.length ? Math.min(...ages) : null;
      const maxAge = ages.length ? Math.max(...ages) : null;
      const ageDist: { age: number; count: number }[] = [];
      for (const age of ages) {
        const existing = ageDist.find(a => a.age === age);
        if (existing) existing.count++;
        else ageDist.push({ age, count: 1 });
      }
      ageDist.sort((a, b) => a.age - b.age);
      return {
        niveau, total: g.length,
        boys: g.filter(s => s.sexe === "M").length,
        girls: g.filter(s => s.sexe === "F").length,
        admis: g.filter(s => s.resultat === "admis").length,
        nonAdmis: g.filter(s => s.resultat === "non_admis").length,
        mustarrak: g.filter(s => s.resultat === "mustarrak").length,
        nouveau: g.filter(s => s.statut === "nouveau").length,
        redoublant: g.filter(s => s.statut === "redoublant").length,
        averageGrade: avgOfStudents(g),
        justifiedHours: levelAbsences.reduce((sum, absence) => sum + absence.justifiedHours, 0),
        unjustifiedHours: levelAbsences.reduce((sum, absence) => sum + absence.unjustifiedHours, 0),
        avgAge, minAge, maxAge, ageDist,
      };
    }).filter(l => l.total > 0);
    const gradesBySubject = [...new Set(gradeRows.map(grade => grade.subject))].map(subject => {
      const subjectGrades = gradeRows.filter(grade => grade.subject === subject)
        .map(grade => Number(grade.score)).filter(Number.isFinite);
      return {
        subject,
        average: average(subjectGrades) ?? 0,
        count: subjectGrades.length,
        passed: subjectGrades.filter(score => score >= 10).length,
      };
    });

    // Per-class breakdown (niveau + classe) for analytics
    const classGroups = new Map<string, typeof all>();
    for (const s of all) {
      const key = `${s.niveau}|${s.classe}`;
      const arr = classGroups.get(key) ?? [];
      arr.push(s);
      classGroups.set(key, arr);
    }
    const byClass = [...classGroups.entries()].map(([key, g]) => {
      const [niveau, classe] = key.split("|") as [SchoolLevel, string];
      return {
        niveau, classe,
        total: g.length,
        boys: g.filter(s => s.sexe === "M").length,
        girls: g.filter(s => s.sexe === "F").length,
        admis: g.filter(s => s.resultat === "admis").length,
        nonAdmis: g.filter(s => s.resultat === "non_admis").length,
        mustarrak: g.filter(s => s.resultat === "mustarrak").length,
        nouveau: g.filter(s => s.statut === "nouveau").length,
        redoublant: g.filter(s => s.statut === "redoublant").length,
        averageGrade: avgOfStudents(g),
      };
    }).sort((a, b) => a.niveau.localeCompare(b.niveau) || a.classe.localeCompare(b.classe, "ar"));

    // نظام التمدرس breakdown (داخلي / نصف داخلي / خارجي)
    const internatOrder = ["داخلي", "نصف داخلي", "خارجي"] as const;
    const internatGroups = new Map<string, typeof all>();
    for (const s of all) {
      const key = s.internat || "غير محدد";
      const arr = internatGroups.get(key) ?? [];
      arr.push(s);
      internatGroups.set(key, arr);
    }
    const byInternat = [...internatGroups.entries()].map(([internat, g]) => {
      return {
        internat,
        total: g.length,
        boys: g.filter(s => s.sexe === "M").length,
        girls: g.filter(s => s.sexe === "F").length,
        admis: g.filter(s => s.resultat === "admis").length,
        nonAdmis: g.filter(s => s.resultat === "non_admis").length,
        mustarrak: g.filter(s => s.resultat === "mustarrak").length,
        nouveau: g.filter(s => s.statut === "nouveau").length,
        redoublant: g.filter(s => s.statut === "redoublant").length,
        averageGrade: avgOfStudents(g),
      };
    }).sort((a, b) => {
      const ia = internatOrder.indexOf(a.internat as any);
      const ib = internatOrder.indexOf(b.internat as any);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

    // Average grade per gender — mean of students' annual averages
    const boysAvgGrade = avgOfStudents(all.filter(s => s.sexe === "M"));
    const girlsAvgGrade = avgOfStudents(all.filter(s => s.sexe === "F"));

    // Average grade per trimester (1/2/3)
    const gradesByTrimester = [1, 2, 3].map(trimestre => {
      const rows = gradeRows.filter(gr => gr.trimestre === trimestre)
        .map(gr => Number(gr.score)).filter(Number.isFinite);
      return { trimestre, average: average(rows) ?? 0, count: rows.length };
    }).filter(t => t.count > 0);

    // Top absent students by total recorded hours
    const absenceByStudent = new Map<string, { justified: number; unjustified: number }>();
    for (const ab of absenceRows) {
      const cur = absenceByStudent.get(ab.studentId) ?? { justified: 0, unjustified: 0 };
      cur.justified += ab.justifiedHours;
      cur.unjustified += ab.unjustifiedHours;
      absenceByStudent.set(ab.studentId, cur);
    }
    const studentById = new Map(all.map(s => [s.id, s] as const));
    const topAbsentStudents = [...absenceByStudent.entries()]
      .map(([id, hours]) => {
        const s = studentById.get(id);
        if (!s) return null;
        return {
          id: s.id,
          nomPrenom: s.nomPrenom,
          niveau: s.niveau,
          classe: s.classe,
          justifiedHours: hours.justified,
          unjustifiedHours: hours.unjustified,
          totalHours: hours.justified + hours.unjustified,
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null && s.totalHours > 0)
      .sort((a, b) => b.totalHours - a.totalHours)
      .slice(0, 10);

    // نظام التمدرس × المستوى matrix
    const internatLevelGroups = new Map<string, typeof all>();
    for (const s of all) {
      const key = `${s.internat || "غير محدد"}|${s.niveau}`;
      const arr = internatLevelGroups.get(key) ?? [];
      arr.push(s);
      internatLevelGroups.set(key, arr);
    }
    const internatByLevel = [...internatLevelGroups.entries()].map(([key, g]) => {
      const [internat, niveau] = key.split("|") as [string, SchoolLevel];
      return {
        internat,
        niveau,
        total: g.length,
        boys: g.filter(s => s.sexe === "M").length,
        girls: g.filter(s => s.sexe === "F").length,
        admis: g.filter(s => s.resultat === "admis").length,
        nonAdmis: g.filter(s => s.resultat === "non_admis").length,
        mustarrak: g.filter(s => s.resultat === "mustarrak").length,
        averageGrade: avgOfStudents(g),
      };
    }).filter(i => i.total > 0);

    res.json(DashboardStatsResponse.parse({
      total: all.length,
      boys: all.filter(s => s.sexe === "M").length,
      girls: all.filter(s => s.sexe === "F").length,
      admis: all.filter(s => s.resultat === "admis").length,
      nonAdmis: all.filter(s => s.resultat === "non_admis").length,
      mustarrak: all.filter(s => s.resultat === "mustarrak").length,
      nouveau: all.filter(s => s.statut === "nouveau").length,
      redoublant: all.filter(s => s.statut === "redoublant").length,
      gradeCount: gradeRows.length,
      averageGrade: avgOfStudents(all),
      boysAvgGrade,
      girlsAvgGrade,
      gradesBySubject,
      gradesByTrimester,
      topAbsentStudents,
      internatByLevel,
      justifiedHours: absenceRows.reduce((sum, absence) => sum + absence.justifiedHours, 0),
      unjustifiedHours: absenceRows.reduce((sum, absence) => sum + absence.unjustifiedHours, 0),
      byLevel,
      byClass,
      byInternat,
    }));
  } catch (err) {
    req.log.error({ err }, "Stats query failed");
    res.status(500).json({ error: "Failed to load stats" });
  }
});

router.post("/students/import", upload.single("file"), async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  if (!req.file) { res.status(400).json({ error: "No file uploaded" }); return; }

  const userId = tenantId(req);
  const annee  = (req.query.annee as string) || "2026-2027";
  const stage = getSchoolStageForRequest(req);

  let raw: unknown[][] = [];
  const fileText = req.file.buffer.toString("utf-8").trimStart();
  const isHTML   = fileText.startsWith("<");

  if (isHTML) {
    const { rows, error } = parseHTMLWorkbook(req.file.buffer);
    if (error) { res.status(400).json({ error }); return; }
    raw = rows;
  } else {
    try {
      const wb = XLSX.read(req.file.buffer, { type: "buffer", raw: false });
      const ws = wb.Sheets[wb.SheetNames[0]!];
      raw = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, blankrows: false });
    } catch {
      res.status(400).json({ error: "صيغة الملف غير صالحة. استخدم .xlsx أو ملف .xls من المنظومة." });
      return;
    }
  }

  if (!raw.length) {
    res.status(400).json({ error: "الملف فارغ أو لا يحتوي على بيانات قابلة للقراءة" });
    return;
  }

  // Extract class/level from title rows
  let titleClasse: string|null = null;
  let titleNiveau: SchoolLevel|null = null;
  for (let i = 0; i < Math.min(8, raw.length); i++) {
    const text = (raw[i] as unknown[]).join(" ");
    if (/متوسط|ثانوي|lycee|secondaire/i.test(text)) {
      const classMatch = text.match(/متوسط\s*(\d+)/);
      if (classMatch) titleClasse = classMatch[1]!.replace(/^0+/, "") || "1";
      const secondaryClassMatch = text.match(/(?:ثانوي|lycee|secondaire)\s*(\d+)/i);
      if (!titleClasse && secondaryClassMatch) titleClasse = secondaryClassMatch[1]!.replace(/^0+/, "") || "1";
      titleNiveau = normalizeLevel(text, stage);
      break;
    }
  }

  const { toInsert, skipped, errors } = processRows(raw, userId, annee, titleNiveau, titleClasse, stage, req.log);

  if (!(await ensureFreeStudentLimit(userId, toInsert.length))) {
    res.status(403).json({ error: `الخطة المجانية محدودة بـ ${FREE_STUDENT_LIMIT} تلميذاً`, requiredPlan: "basic" });
    return;
  }

  if (toInsert.length > 0) {
    for (let b = 0; b < toInsert.length; b += 200) {
      await db.insert(studentsTable).values(toInsert.slice(b, b + 200));
    }
  }

  req.log.info({ userId, imported: toInsert.length, skipped, errors: errors.slice(0,5) }, "Students imported");

  logAudit({
    userId,
    actorId:  req.memberContext?.memberId ?? req.user!.id,
    actorName: req.user!.firstName ?? req.user!.email ?? undefined,
    action:      "student_import",
    description: `استيراد ${toInsert.length} تلميذ من ملف Excel (${req.file!.originalname})`,
    entity:      "student",
    details:     { imported: toInsert.length, skipped, file: req.file!.originalname, annee },
    req,
  });

  res.json(ImportStudentsResponse.parse({ imported: toInsert.length, skipped, errors }));
});

router.post("/students/preview", upload.single("file"), async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "No file" }); return; }
  if (!req.file) { res.status(400).json({ error: "No file" }); return; }
  const fileText = req.file.buffer.toString("utf-8").trimStart();
  const isHTML = fileText.startsWith("<");
  let raw: unknown[][] = [];
  if (isHTML) {
    const { rows, error } = parseHTMLWorkbook(req.file.buffer);
    if (error) { res.status(400).json({ error }); return; }
    raw = rows;
  } else {
    try {
      const wb = XLSX.read(req.file.buffer, { type: "buffer", raw: false });
      const ws = wb.Sheets[wb.SheetNames[0]!];
      raw = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, blankrows: false });
    } catch {
      res.status(400).json({ error: "ملف Excel غير صالح" }); return;
    }
  }
  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(15, raw.length); i++) {
    if (isHeaderRow(raw[i] as unknown[])) { headerRowIdx = i; break; }
  }
  const headers = (raw[headerRowIdx] as unknown[]).map(c => String(c ?? "").trim());
  const samples = raw.slice(headerRowIdx+1, headerRowIdx+4).map(r =>
    Object.fromEntries(headers.map((h, i) => [h, String((r as unknown[])[i] ?? "")]))
  );
  res.json({ headerRow: headerRowIdx, headers, samples });
});

router.delete("/students/:id", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = tenantId(req);
  const { id } = req.params;
  const [deleted] = await db.delete(studentsTable)
    .where(and(eq(studentsTable.id, id), eq(studentsTable.userId, userId), inArray(studentsTable.niveau, getSchoolLevelsForRequest(req))))
    .returning({ id: studentsTable.id });

  if (!deleted) { res.status(404).json({ error: "Student not found" }); return; }
  res.json({ success: true, deletedId: deleted.id });
});

router.delete("/students", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = tenantId(req);
  const { annee } = req.query as Record<string, string>;
  const conds = [eq(studentsTable.userId, userId), inArray(studentsTable.niveau, getSchoolLevelsForRequest(req))];
  if (annee) conds.push(eq(studentsTable.annee, annee));
  await db.delete(studentsTable).where(and(...conds));
  res.json({ success: true });
});

/**
 * POST /api/students/auto-detect-repeaters?annee=2026-2027
 *
 * Smart repeater detection: compares the target year's student list with the
 * previous year.  A student who appears in the SAME niveau in the previous
 * year is a repeater (redoublant); one who moved up a niveau (or is brand new)
 * stays "nouveau".
 *
 * Returns { detected, alreadyMarked, total }
 */
router.post("/students/auto-detect-repeaters", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = tenantId(req);
  const { annee } = req.query as Record<string, string>;
  if (!annee) { res.status(400).json({ error: "annee query param required" }); return; }

  // Derive previous year  e.g. "2025-2026" → "2024-2025"
  const parts = annee.split("-");
  if (parts.length !== 2) { res.status(400).json({ error: "invalid annee format" }); return; }
  const prevAnnee = `${parseInt(parts[0]!) - 1}-${parseInt(parts[1]!) - 1}`;

  // Normalize Arabic for robust name matching
  function normAr(s: string): string {
    return String(s ?? "")
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/\u200B|\u200C|\u200D|\uFEFF/g, "")
      .replace(/[أإآا]/g, "ا")
      .replace(/[ةه]/g, "ه")
      .replace(/ى/g, "ي")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  try {
    const [currentStudents, prevStudents] = await Promise.all([
      db.select().from(studentsTable).where(and(eq(studentsTable.userId, userId), eq(studentsTable.annee, annee), inArray(studentsTable.niveau, getSchoolLevelsForRequest(req)))),
      db.select().from(studentsTable).where(and(eq(studentsTable.userId, userId), eq(studentsTable.annee, prevAnnee), inArray(studentsTable.niveau, getSchoolLevelsForRequest(req)))),
    ]);

    if (prevStudents.length === 0) {
      res.json({ detected: 0, alreadyMarked: 0, total: currentStudents.length, prevAnnee, warning: "لا توجد بيانات للسنة السابقة" });
      return;
    }

    // Build a lookup: normalizedName → Set<niveau> for previous year
    const prevMap = new Map<string, Set<string>>();
    for (const s of prevStudents) {
      const key = normAr(s.nomPrenom);
      if (!prevMap.has(key)) prevMap.set(key, new Set());
      prevMap.get(key)!.add(s.niveau);
    }

    let detected = 0;
    let alreadyMarked = 0;

    for (const student of currentStudents) {
      const normName = normAr(student.nomPrenom);
      const prevNiveaux = prevMap.get(normName);
      const wasInSameNiveau = prevNiveaux?.has(student.niveau) ?? false;

      if (wasInSameNiveau) {
        if (student.statut === "redoublant") {
          alreadyMarked++;
        } else {
          await db.update(studentsTable)
            .set({ statut: "redoublant" })
            .where(eq(studentsTable.id, student.id));
          detected++;
        }
      }
    }

    res.json({ detected, alreadyMarked, total: currentStudents.length, prevAnnee });
  } catch (err: any) {
    res.status(500).json({ error: err.message ?? "Server error" });
  }
});

// ─── GET /stats/pptx — PowerPoint export mirroring the councils page design ────
// Palette matches councils.tsx: emerald success / red failure / violet accents.
const PPTX = {
  EMERALD_D: "047857", EMERALD: "059669", EMERALD_L: "10B981",
  RED: "EF4444", ROSE: "F43F5E", VIOLET: "7C3AED", INDIGO: "4F46E5",
  AMBER: "F59E0B", TEAL: "0D9488", SLATE: "334155", MUTED: "64748B",
  LIGHT: "F8FAFC", BORDER: "E2E8F0", WHITE: "FFFFFF",
};

function pptxFooter(slide: any, schoolName: string, label: string) {
  slide.addText(`${schoolName} · ${label}`, {
    x: 0.5, y: 7.05, w: 9, h: 0.3, align: "center", fontSize: 9,
    color: PPTX.MUTED, fontFace: "Arial",
  });
}

function pptxTitle(slide: any, title: string, subtitle: string | undefined, color: string = PPTX.EMERALD) {
  slide.addShape("roundRect" as any, { x: 0.5, y: 0.35, w: 9, h: 0.85, fill: { color }, line: { type: "none" }, rectRadius: 0.12 });
  slide.addText(title, { x: 0.7, y: 0.42, w: 8.6, h: 0.45, fontSize: 22, bold: true, color: PPTX.WHITE, fontFace: "Arial" });
  if (subtitle) slide.addText(subtitle, { x: 0.7, y: 0.78, w: 8.6, h: 0.3, fontSize: 11, color: "E0E7FF", fontFace: "Arial" });
}

function pptxKpi(slide: any, x: number, y: number, w: number, h: number, value: string, label: string, color: string) {
  slide.addShape("roundRect" as any, { x, y, w, h, fill: { color }, line: { type: "none" }, rectRadius: 0.15 });
  slide.addText(value, { x, y: y + 0.25, w, h: 0.7, align: "center", fontSize: 30, bold: true, color: PPTX.WHITE, fontFace: "Arial" });
  slide.addText(label, { x, y: y + h - 0.5, w, h: 0.35, align: "center", fontSize: 12, color: "FFFFFF", fontFace: "Arial" });
}

router.get("/stats/pptx", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  try {
    const userId = tenantId(req);
    const { annee, trimestre, niveau, classe } = req.query as Record<string, string>;
    const period = trimestre && ["1", "2", "3"].includes(trimestre) ? trimestre : "annual";
    const periodLabel = period === "annual" ? "المعدل السنوي" : `الفصل ${period}`;

    const conds = [eq(studentsTable.userId, userId), inArray(studentsTable.niveau, getSchoolLevelsForRequest(req))];
    if (annee) conds.push(eq(studentsTable.annee, annee));
    if (niveau) conds.push(eq(studentsTable.niveau, niveau));
    if (classe) conds.push(eq(studentsTable.classe, classe));
    const all = await db.select().from(studentsTable).where(and(...conds));
    if (all.length === 0) { res.status(404).json({ error: "No students" }); return; }
    const studentIds = all.map(s => s.id);
    const gradeRows = await db.select().from(gradesTable).where(and(
      eq(gradesTable.userId, userId), inArray(gradesTable.studentId, studentIds),
      ...(annee ? [eq(gradesTable.annee, annee)] : []),
    ));
    const absenceRows = await db.select().from(absencesTable).where(and(
      eq(absencesTable.userId, userId), inArray(absencesTable.studentId, studentIds),
      ...(annee ? [eq(absencesTable.annee, annee)] : []),
    ));
    const [school] = await db.select({ nom: schoolInfoTable.nom }).from(schoolInfoTable)
      .where(eq(schoolInfoTable.userId, userId)).limit(1);
    const schoolName = school?.nom ?? "المؤسسة";

    const PptxGenJS = (await import("pptxgenjs")).default;
    const pptx = new PptxGenJS();
    pptx.author = "Dalil Ra9mana";
    pptx.title = `مجالس الأقسام — ${schoolName} — ${annee ?? ""}`;

    const avgOf = (scores: number[]) => scores.length
      ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100 : null;

    // Per-student period average (matches councils page computeStats)
    const gradeMap: Record<string, Record<string, Record<string, number>>> = {};
    const storedAvgMap: Record<string, Record<string, number>> = {};
    for (const g of gradeRows) {
      const sc = parseFloat(String(g.score));
      if (!Number.isFinite(sc)) continue;
      if (g.subject === "__avg__") {
        storedAvgMap[g.studentId] ??= {};
        storedAvgMap[g.studentId]![String(g.trimestre)] = sc;
      } else {
        gradeMap[g.studentId] ??= {};
        gradeMap[g.studentId][String(g.trimestre)] ??= {};
        gradeMap[g.studentId][String(g.trimestre)]![g.subject] = sc;
      }
    }
    const stuAvg = new Map<string, number>();
    const stuTrims = new Map<string, { t1: number | null; t2: number | null; t3: number | null }>();
    for (const s of all) {
      const scores = gradeMap[s.id] ?? {};
      const stored = storedAvgMap[s.id] ?? {};
      const subs = getSubjectsForLevel(s.niveau as Niveau, (s.filiere ?? undefined) as LyceeFiliere | undefined);
      const trimAvg = (t: string) => {
        const v = stored[t] ?? calcWeightedAvg(scores[t] ?? {}, subs);
        return typeof v === "number" && Number.isFinite(v) ? v : null;
      };
      const t1 = trimAvg("1"), t2 = trimAvg("2"), t3 = trimAvg("3");
      stuTrims.set(s.id, { t1, t2, t3 });
      const avgs = [t1, t2, t3].filter((x): x is number => x !== null);
      const v = period === "annual"
        ? (avgs.length ? avgOf(avgs) : null)
        : ([t1, t2, t3][Number(period) - 1] ?? null);
      if (v !== null) stuAvg.set(s.id, v);
    }

    interface PStats { total: number; passed: number; failed: number; rate: number; avg: number | null; avgMap: Map<string, number> }
    const statsOf = (group: typeof all): PStats => {
      const vals = group.map(s => ({ s, v: stuAvg.get(s.id) })).filter((x): x is { s: (typeof all)[number]; v: number } => x.v !== undefined);
      const passed = vals.filter(x => x.v >= 10).length;
      const total = vals.length;
      return {
        total, passed, failed: total - passed,
        rate: total ? (passed / total) * 100 : 0,
        avg: total ? avgOf(vals.map(x => x.v)) : null,
        avgMap: new Map(vals.map(x => [x.s.id, x.v] as const)),
      };
    };
    const global = statsOf(all);

    // ── Slide 1: cover (dark emerald, like the KPI gradient cards) ──
    const s1 = pptx.addSlide();
    s1.background = { color: "064E3B" };
    s1.addShape("roundRect" as any, { x: 2.2, y: 1.5, w: 5.6, h: 4.6, fill: { color: "065F46", transparency: 30 }, line: { color: PPTX.EMERALD_L, width: 1.5 }, rectRadius: 0.2 });
    s1.addText("مجالس الأقسام", { x: 0.6, y: 2.0, w: 8.8, h: 0.9, align: "center", fontSize: 40, bold: true, color: PPTX.WHITE, fontFace: "Arial" });
    s1.addText(schoolName, { x: 0.6, y: 2.9, w: 8.8, h: 0.6, align: "center", fontSize: 22, color: "A7F3D0", fontFace: "Arial" });
    s1.addText(`${annee ?? ""} · ${periodLabel}${niveau ? ` · ${niveau}` : ""}${classe ? ` · ${classe}` : ""}`, { x: 0.6, y: 3.6, w: 8.8, h: 0.5, align: "center", fontSize: 15, color: "6EE7B7", fontFace: "Arial" });
    s1.addText(`صادر يوم ${new Date().toLocaleDateString("ar-DZ")} · دليل الرقمنة`, { x: 0.6, y: 6.4, w: 8.8, h: 0.4, align: "center", fontSize: 11, color: "34D399", fontFace: "Arial" });

    // ── Slide 2: نظرة عامة — KPI cards + توزيع النتائج chart ──
    const s2 = pptx.addSlide();
    pptxTitle(s2, "نظرة عامة على النتائج", `${schoolName} · ${annee ?? ""} · ${periodLabel}`, PPTX.VIOLET);
    const kpis: [string, string, string][] = [
      [String(global.total), "إجمالي التلاميذ", PPTX.EMERALD_D],
      [String(global.passed), "الناجحون", PPTX.EMERALD],
      [String(global.failed), "الراسبون", PPTX.RED],
      [`${global.rate.toFixed(1)}%`, "نسبة النجاح", PPTX.TEAL],
      [global.avg !== null ? global.avg.toFixed(2) : "—", "المعدل العام", PPTX.VIOLET],
    ];
    kpis.forEach(([value, label, color], i) => {
      pptxKpi(s2, 0.5 + i * 1.85, 1.45, 1.7, 1.5, value, label, color);
    });
    // توزيع النتائج — 3 bars like ResultsChart (emerald total/passed, red failed)
    s2.addChart(pptx.ChartType.bar, [{
      name: "النتائج",
      labels: ["إجمالي التلاميذ", "الناجحون", "الراسبون"],
      values: [100, global.rate, global.total ? (global.failed / global.total) * 100 : 0],
    }], {
      x: 0.5, y: 3.3, w: 9, h: 3.3, barDir: "col", showValue: true, dataLabelPosition: "outEnd",
      dataLabelColor: PPTX.SLATE, dataLabelFontSize: 12,
      chartColors: [PPTX.EMERALD_D], catAxisLabelColor: PPTX.SLATE, valAxisLabelColor: PPTX.MUTED,
      valAxisMaxVal: 100, valAxisMinVal: 0, valGridLine: { style: "dash" },
      catAxisLabelFontSize: 12, valAxisLabelFontSize: 10,
    });
    pptxFooter(s2, schoolName, periodLabel);

    // ── Slide 3: حسب المستوى — success-rate bars + table ──
    const levelOrder = getSchoolLevelsForRequest(req);
    const levelStats = levelOrder.map(n => ({ n, s: statsOf(all.filter(x => x.niveau === n)) })).filter(x => x.s.total > 0);
    if (levelStats.length) {
      const s3 = pptx.addSlide();
      pptxTitle(s3, "النتائج حسب المستوى", periodLabel, PPTX.EMERALD);
      s3.addChart(pptx.ChartType.bar, [{
        name: "نسبة النجاح %",
        labels: levelStats.map(x => x.n),
        values: levelStats.map(x => Math.round(x.s.rate * 10) / 10),
      }], {
        x: 0.5, y: 1.5, w: 9, h: 2.8, barDir: "bar", showValue: true, dataLabelPosition: "outEnd",
        dataLabelColor: PPTX.SLATE, dataLabelFontSize: 11,
        chartColors: [PPTX.EMERALD], catAxisLabelColor: PPTX.SLATE, valAxisLabelColor: PPTX.MUTED,
        valAxisMaxVal: 100, valGridLine: { style: "dash" }, catAxisLabelFontSize: 12, valAxisLabelFontSize: 10,
      });
      s3.addTable(
        [["المستوى", "المُقيَّمون", "ناجح", "راسب", "نسبة النجاح", "المعدل"],
         ...levelStats.map(x => [x.n, String(x.s.total), String(x.s.passed), String(x.s.failed), `${x.s.rate.toFixed(1)}%`, x.s.avg?.toFixed(2) ?? "—"])],
        { x: 0.5, y: 4.5, w: 9, fontSize: 12, color: PPTX.SLATE, fontFace: "Arial",
          border: { type: "solid", pt: 0.5, color: PPTX.BORDER }, fill: { color: PPTX.LIGHT },
          headerFill: { color: PPTX.EMERALD }, headerColor: PPTX.WHITE,
          align: "center", valign: "middle", rowH: 0.4 },
      );
      pptxFooter(s3, schoolName, periodLabel);
    }

    // ── Slide 4+: الأقسام — ranked class table(s) ──
    const classMap = new Map<string, typeof all>();
    for (const s of all) {
      const key = `${s.niveau}-${s.classe}`;
      classMap.set(key, [...(classMap.get(key) ?? []), s]);
    }
    const lvlIdx = new Map(levelOrder.map((l, i) => [l, i]));
    const classKeys = [...classMap.keys()].sort((a, b) => {
      const ia = a.indexOf("-"), ib = b.indexOf("-");
      const la = a.slice(0, ia), ca = a.slice(ia + 1), lb = b.slice(0, ib), cb = b.slice(ib + 1);
      const dl = (lvlIdx.get(la) ?? 99) - (lvlIdx.get(lb) ?? 99);
      return dl !== 0 ? dl : ca.localeCompare(cb, "ar", { numeric: true });
    });
    const classRows = classKeys.map(key => {
      const g = classMap.get(key)!;
      const [n, c] = [key.slice(0, key.indexOf("-")), key.slice(key.indexOf("-") + 1)];
      const st = statsOf(g);
      return { name: `${n} · ${c}`, headcount: g.length, boys: g.filter(x => x.sexe === "M").length,
        girls: g.filter(x => x.sexe === "F").length, ...st };
    });
    const CHUNK = 14;
    for (let i = 0; i < Math.max(1, Math.ceil(classRows.length / CHUNK)); i++) {
      const chunk = classRows.slice(i * CHUNK, (i + 1) * CHUNK);
      const sc = pptx.addSlide();
      pptxTitle(sc, i === 0 ? "ملخص الأقسام" : `ملخص الأقسام (${i + 1})`, `${classRows.length} قسماً · ${periodLabel}`, PPTX.INDIGO);
      sc.addTable(
        [["القسم", "الإجمالي", "ذكور", "إناث", "مُقيَّمون", "ناجح", "راسب", "النسبة", "المعدل"],
         ...chunk.map(r => [r.name, String(r.headcount), String(r.boys), String(r.girls), String(r.total),
           String(r.passed), String(r.failed), `${r.rate.toFixed(0)}%`, r.avg?.toFixed(2) ?? "—"])],
        { x: 0.4, y: 1.45, w: 9.2, fontSize: 11, color: PPTX.SLATE, fontFace: "Arial",
          border: { type: "solid", pt: 0.5, color: PPTX.BORDER }, fill: { color: PPTX.LIGHT },
          headerFill: { color: PPTX.INDIGO }, headerColor: PPTX.WHITE,
          align: "center", valign: "middle", rowH: 0.38 },
      );
      pptxFooter(sc, schoolName, periodLabel);
    }

    // ── Slide: المتفوقون — top 10 like HonorsSection ──
    const honors = all.map(s => ({ s, v: stuAvg.get(s.id) })).filter((x): x is { s: (typeof all)[number]; v: number } => x.v !== undefined)
      .sort((a, b) => b.v - a.v).slice(0, 10);
    if (honors.length) {
      const sh = pptx.addSlide();
      pptxTitle(sh, "قائمة المتفوقين", `أعلى 10 معدلات · ${periodLabel}`, PPTX.AMBER);
      sh.addTable(
        [["#", "التلميذ", "المستوى", "القسم", "المعدل"],
         ...honors.map((x, i) => [String(i + 1), x.s.nomPrenom, x.s.niveau, x.s.classe, x.v.toFixed(2)])],
        { x: 0.5, y: 1.5, w: 9, fontSize: 13, color: PPTX.SLATE, fontFace: "Arial",
          border: { type: "solid", pt: 0.5, color: PPTX.BORDER }, fill: { color: PPTX.LIGHT },
          headerFill: { color: PPTX.AMBER }, headerColor: PPTX.WHITE,
          align: "center", valign: "middle", rowH: 0.45 },
      );
      pptxFooter(sh, schoolName, periodLabel);
    }

    // ── Slides: قوائم الأقسام — ranked student lists per class (like the page) ──
    for (const key of classKeys) {
      const members = (classMap.get(key) ?? [])
        .map(s => ({ s, v: stuAvg.get(s.id), trims: stuTrims.get(s.id) }))
        .filter((x): x is { s: (typeof all)[number]; v: number; trims: { t1: number | null; t2: number | null; t3: number | null } } => x.v !== undefined)
        .sort((a, b) => b.v - a.v);
      if (!members.length) continue;
      const [n, c] = [key.slice(0, key.indexOf("-")), key.slice(key.indexOf("-") + 1)];
      const st = statsOf(classMap.get(key)!);
      const LIST_CHUNK = 17;
      for (let i = 0; i < Math.ceil(members.length / LIST_CHUNK); i++) {
        const chunk = members.slice(i * LIST_CHUNK, (i + 1) * LIST_CHUNK);
        const sl = pptx.addSlide();
        pptxTitle(sl,
          `قسم ${c}${n ? ` — ${n}` : ""}${i > 0 ? ` (${i + 1})` : ""}`,
          `${members.length} تلميذاً · ناجح ${st.passed} · راسب ${st.failed} · النسبة ${st.rate.toFixed(0)}% · المعدل ${st.avg?.toFixed(2) ?? "—"} · ${periodLabel}`,
          PPTX.VIOLET);
        const fmt = (v: number | null | undefined) => v != null ? v.toFixed(2) : "—";
        sl.addTable(
          [["#", "التلميذ", "ف1", "ف2", "ف3", periodLabel],
           ...chunk.map((x, j) => {
             const rank = i * LIST_CHUNK + j + 1;
             return [String(rank), x.s.nomPrenom, fmt(x.trims.t1), fmt(x.trims.t2), fmt(x.trims.t3), x.v.toFixed(2)];
           })],
          { x: 0.5, y: 1.5, w: 9, fontSize: 11, color: PPTX.SLATE, fontFace: "Arial",
            border: { type: "solid", pt: 0.5, color: PPTX.BORDER }, fill: { color: PPTX.LIGHT },
            headerFill: { color: PPTX.EMERALD_D }, headerColor: PPTX.WHITE,
            align: "center", valign: "middle", rowH: 0.32 },
        );
        pptxFooter(sl, schoolName, periodLabel);
      }
    }

    // ── Slide: تطور الفصول — mean period averages across students ──
    {
      const trimAvgs = (["1", "2", "3"] as const).map(t => {
        const vals = [...stuTrims.values()].map(x => t === "1" ? x.t1 : t === "2" ? x.t2 : x.t3).filter((v): v is number => v !== null);
        return { t, avg: vals.length ? avgOf(vals) ?? 0 : 0 };
      });
      const annVals = [...stuAvg.values()];
      const annualAvg = annVals.length ? avgOf(annVals) ?? 0 : 0;
      if (trimAvgs.some(x => x.avg > 0) || annualAvg > 0) {
        const st = pptx.addSlide();
        pptxTitle(st, "تطور المعدل عبر الفصول", "متوسط المعدلات الفصلية للمؤسسة", PPTX.INDIGO);
        st.addChart(pptx.ChartType.bar, [{
          name: "المتوسط", labels: ["الفصل الأول", "الفصل الثاني", "الفصل الثالث", "السنوي"],
          values: [...trimAvgs.map(x => Math.round(x.avg * 100) / 100), Math.round(annualAvg * 100) / 100],
        }], { x: 0.5, y: 1.5, w: 9, h: 4.2, barDir: "col", showValue: true, dataLabelPosition: "outEnd",
          dataLabelColor: PPTX.SLATE, dataLabelFontSize: 12, dataLabelFormatCode: "0.00",
          chartColors: [PPTX.INDIGO], catAxisLabelColor: PPTX.SLATE, valAxisLabelColor: PPTX.MUTED,
          valAxisMinVal: 0, catAxisLabelFontSize: 12, valAxisLabelFontSize: 10 });
        const delta = trimAvgs[2]!.avg - trimAvgs[0]!.avg;
        if (Math.abs(delta) > 0.05) {
          st.addText(`${delta >= 0 ? "تحسّن" : "تراجع"} من الفصل الأول إلى الثالث: ${delta >= 0 ? "+" : ""}${delta.toFixed(2)} نقطة`,
            { x: 0.5, y: 6.0, w: 9, h: 0.5, align: "center", fontSize: 14, bold: true, color: delta >= 0 ? PPTX.EMERALD : PPTX.RED, fontFace: "Arial" });
        }
        pptxFooter(st, schoolName, periodLabel);
      }
    }

    // ── Slide: تحليل الغيابات — justified vs unjustified + top absent ──
    {
      let just = 0, unj = 0;
      for (const a of absenceRows) { just += a.justifiedHours; unj += a.unjustifiedHours; }
      if (just + unj > 0) {
        const st = pptx.addSlide();
        pptxTitle(st, "تحليل الغيابات", `${just} ساعة مبررة · ${unj} ساعة غير مبررة`, PPTX.RED);
        st.addChart(pptx.ChartType.bar, [{
          name: "الساعات", labels: ["مبررة", "غير مبررة"], values: [just, unj],
        }], { x: 0.5, y: 1.5, w: 4.5, h: 3.2, barDir: "col", showValue: true, dataLabelPosition: "outEnd",
          chartColors: [PPTX.EMERALD, PPTX.RED], catAxisLabelColor: PPTX.SLATE, valAxisLabelColor: PPTX.MUTED,
          catAxisLabelFontSize: 12, valAxisLabelFontSize: 10 });
        const stuById2 = new Map(all.map(s => [s.id, s] as const));
        const top5 = [...absenceRows.reduce((m, a) => {
          const cur = m.get(a.studentId) ?? { j: 0, u: 0 };
          cur.j += a.justifiedHours; cur.u += a.unjustifiedHours;
          m.set(a.studentId, cur); return m;
        }, new Map<string, { j: number; u: number }>()).entries()]
          .sort((a, b) => (b[1].j + b[1].u) - (a[1].j + a[1].u)).slice(0, 8)
          .map(([id, h]) => {
            const s = stuById2.get(id);
            return [s?.nomPrenom ?? "—", `${s?.niveau ?? ""} ${s?.classe ?? ""}`, String(h.j + h.u), String(h.u)];
          });
        if (top5.length) {
          st.addTable(
            [["التلميذ", "القسم", "الإجمالي", "غير مبرر"], ...top5],
            { x: 5.3, y: 1.5, w: 4.2, fontSize: 10, color: PPTX.SLATE, fontFace: "Arial",
              border: { type: "solid", pt: 0.5, color: PPTX.BORDER }, fill: { color: PPTX.LIGHT },
              headerFill: { color: PPTX.RED }, headerColor: PPTX.WHITE,
              align: "center", valign: "middle", rowH: 0.38 },
          );
        }
        pptxFooter(st, schoolName, periodLabel);
      }
    }

    // ── Slide: ترتيب الأقسام — top classes by success rate ──
    if (classRows.length > 1) {
      const sorted = [...classRows].sort((a, b) => b.rate - a.rate);
      const topClasses = sorted.slice(0, Math.min(10, sorted.length));
      const st = pptx.addSlide();
      pptxTitle(st, "ترتيب الأقسام حسب نسبة النجاح", "الأعلى أداءً", PPTX.EMERALD);
      st.addChart(pptx.ChartType.bar, [{
        name: "نسبة النجاح %",
        labels: topClasses.map(c => c.name),
        values: topClasses.map(c => Math.round(c.rate)),
      }], { x: 0.5, y: 1.5, w: 9, h: 5.2, barDir: "bar", showValue: true, dataLabelPosition: "outEnd",
        dataLabelColor: PPTX.SLATE, dataLabelFontSize: 11,
        chartColors: [PPTX.EMERALD], catAxisLabelColor: PPTX.SLATE, valAxisLabelColor: PPTX.MUTED,
        valAxisMaxVal: 100, valGridLine: { style: "dash" }, catAxisLabelFontSize: 11, valAxisLabelFontSize: 10 });
      pptxFooter(st, schoolName, periodLabel);
    }

    // ── Slide: المتحسنون والمتراجعون (t1 → t3) ──
    {
      const prog = all.map(s => {
        const tr = stuTrims.get(s.id);
        return { s, d: tr && tr.t1 !== null && tr.t3 !== null ? tr.t3 - tr.t1 : null };
      }).filter((x): x is { s: (typeof all)[number]; d: number } => x.d !== null).sort((a, b) => b.d - a.d);
      if (prog.length >= 4) {
        const gainers = prog.slice(0, 5);
        const decliners = prog.slice(-5).reverse();
        const st = pptx.addSlide();
        pptxTitle(st, "أكبر المتحسنين والمتراجعين", "تطور المعدل من الفصل الأول إلى الثالث", PPTX.VIOLET);
        const mkRows = (list: typeof prog, up: boolean) => list.map((x, i) => [
          String(i + 1), x.s.nomPrenom, `${x.s.niveau} ${x.s.classe}`,
          (stuTrims.get(x.s.id)!.t1 ?? 0).toFixed(1), (stuTrims.get(x.s.id)!.t3 ?? 0).toFixed(1),
          `${up ? "+" : ""}${x.d.toFixed(2)}`,
        ]);
        st.addTable(
          [["#", "المتحسنون", "القسم", "ف1", "ف3", "التطور"], ...mkRows(gainers, true)],
          { x: 0.4, y: 1.5, w: 4.6, fontSize: 10, color: PPTX.SLATE, fontFace: "Arial",
            border: { type: "solid", pt: 0.5, color: PPTX.BORDER }, fill: { color: PPTX.LIGHT },
            headerFill: { color: PPTX.EMERALD }, headerColor: PPTX.WHITE,
            align: "center", valign: "middle", rowH: 0.42 },
        );
        st.addTable(
          [["#", "المتراجعون", "القسم", "ف1", "ف3", "التطور"], ...mkRows(decliners, false)],
          { x: 5.2, y: 1.5, w: 4.4, fontSize: 10, color: PPTX.SLATE, fontFace: "Arial",
            border: { type: "solid", pt: 0.5, color: PPTX.BORDER }, fill: { color: PPTX.LIGHT },
            headerFill: { color: PPTX.RED }, headerColor: PPTX.WHITE,
            align: "center", valign: "middle", rowH: 0.42 },
        );
        pptxFooter(st, schoolName, periodLabel);
      }
    }

    // ── Slide: توزيع الشهادات — mention buckets pie ──
    {
      const buckets = [0, 0, 0, 0, 0];
      for (const v of stuAvg.values()) {
        if (v >= 16) buckets[0]!++;
        else if (v >= 14) buckets[1]!++;
        else if (v >= 12) buckets[2]!++;
        else if (v >= 10) buckets[3]!++;
        else buckets[4]!++;
      }
      if (buckets.some(n => n > 0)) {
        const st = pptx.addSlide();
        pptxTitle(st, "توزيع الشهادات", "ممتاز ≥16 · جيد ≥14 · كافٍ ≥12 · مقبول ≥10 · ضعيف <10", PPTX.AMBER);
        st.addChart(pptx.ChartType.doughnut, [{
          name: "الشهادات",
          labels: ["ممتاز", "جيد", "كافٍ", "مقبول", "ضعيف"],
          values: buckets,
        }], { x: 0.5, y: 1.5, w: 5.5, h: 4.8, showPercent: true, showLegend: true, legendPos: "r",
          legendColor: PPTX.SLATE, dataLabelColor: PPTX.WHITE, dataLabelFontSize: 11,
          chartColors: ["10B981", "34D399", "F59E0B", "FB923C", "EF4444"] });
        const totalScored = stuAvg.size;
        const rows2 = buckets.map((n, i) => [
          ["ممتاز", "جيد", "كافٍ", "مقبول", "ضعيف"][i]!, String(n),
          totalScored ? `${((n / totalScored) * 100).toFixed(1)}%` : "0%",
        ]);
        st.addTable([["الشهادة", "العدد", "النسبة"], ...rows2],
          { x: 6.3, y: 1.8, w: 3.2, fontSize: 12, color: PPTX.SLATE, fontFace: "Arial",
            border: { type: "solid", pt: 0.5, color: PPTX.BORDER }, fill: { color: PPTX.LIGHT },
            headerFill: { color: PPTX.AMBER }, headerColor: PPTX.WHITE,
            align: "center", valign: "middle", rowH: 0.5 });
        pptxFooter(st, schoolName, periodLabel);
      }
    }

    // ── Slide: subject averages (emerald bars) ──
    const subjMap = new Map<string, number[]>();
    for (const g of gradeRows) {
      if (g.subject === "__avg__") continue;
      const sc = parseFloat(String(g.score));
      if (Number.isFinite(sc)) subjMap.set(g.subject, [...(subjMap.get(g.subject) ?? []), sc]);
    }
    const subjRows = [...subjMap.entries()].map(([name, scores]) => ({ name, avg: avgOf(scores) ?? 0 })).filter(r => r.avg > 0);
    if (subjRows.length) {
      const s4 = pptx.addSlide();
      pptxTitle(s4, "متوسط الدرجات حسب المادة", periodLabel, PPTX.TEAL);
      s4.addChart(pptx.ChartType.bar, [{
        name: "المتوسط", labels: subjRows.map(r => r.name), values: subjRows.map(r => r.avg),
      }], { x: 0.5, y: 1.5, w: 9, h: 5, barDir: "bar", showValue: true, dataLabelPosition: "outEnd",
        dataLabelColor: PPTX.SLATE, dataLabelFontSize: 11,
        chartColors: [PPTX.EMERALD], catAxisLabelColor: PPTX.SLATE, valAxisLabelColor: PPTX.MUTED,
        catAxisLabelFontSize: 11, valAxisLabelFontSize: 10 });
      pptxFooter(s4, schoolName, periodLabel);
    }

    // ── Slide: top absentees ──
    const absByStudent = new Map<string, number>();
    for (const a of absenceRows) {
      absByStudent.set(a.studentId, (absByStudent.get(a.studentId) ?? 0) + a.unjustifiedHours + a.justifiedHours);
    }
    const stuById = new Map(all.map(s => [s.id, s] as const));
    const topAbsent = [...absByStudent.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
      .map(([id, h]) => [stuById.get(id)?.nomPrenom ?? "—", `${stuById.get(id)?.niveau ?? ""} ${stuById.get(id)?.classe ?? ""}`, String(h)]);
    if (topAbsent.length) {
      const s5 = pptx.addSlide();
      pptxTitle(s5, "أكثر التلاميذ غياباً", "ساعات الغياب · أعلى 10", PPTX.RED);
      s5.addTable(
        [["التلميذ", "القسم", "ساعات الغياب"], ...topAbsent],
        { x: 0.5, y: 1.6, w: 9, fontSize: 13, color: PPTX.SLATE, fontFace: "Arial",
          border: { type: "solid", pt: 0.5, color: PPTX.BORDER }, fill: { color: PPTX.LIGHT },
          headerFill: { color: PPTX.RED }, headerColor: PPTX.WHITE,
          align: "center", valign: "middle", rowH: 0.45 },
      );
      pptxFooter(s5, schoolName, periodLabel);
    }

    // ── Slide: smart insights & recommendations ──
    const insights: string[] = [];
    const weakestSubj = subjRows.length ? [...subjRows].sort((a, b) => a.avg - b.avg)[0]! : null;
    const bestSubj = subjRows.length ? [...subjRows].sort((a, b) => b.avg - a.avg)[0]! : null;
    if (weakestSubj && weakestSubj.avg < 10) {
      insights.push(`المادة الأضعف: ${weakestSubj.name} بمتوسط ${weakestSubj.avg.toFixed(2)} — تستدعي خطة دعم وموارد إضافية`);
    }
    if (bestSubj && bestSubj.avg >= 12) {
      insights.push(`المادة الأقوى: ${bestSubj.name} بمتوسط ${bestSubj.avg.toFixed(2)} — يمكن الاستفادة من أساليبها في المواد الأخرى`);
    }
    if (topAbsent.length && parseFloat(topAbsent[0]![2]) >= 10) {
      insights.push(`أعلى التلاميذ غياباً: ${topAbsent[0]![0]} (${topAbsent[0]![1]}) بـ ${topAbsent[0]![2]} ساعة — يُنصح بمراسلة الولي`);
    }
    if (global.total > 0) {
      const failPct = ((global.total - global.passed) / global.total) * 100;
      if (failPct > 30) insights.push(`${failPct.toFixed(0)}% من المقيَّمين راسبين — إطلاق دعم مدرسي مكثف للفصل القادم`);
      else if (failPct < 10) insights.push(`نسبة رسوب منخفضة (${failPct.toFixed(0)}%) — استمرارية الجهود الحالية`);
    }
    // Gender gap from per-gender averages
    const maleAvgs = all.filter(s => s.sexe === "M").map(s => stuAvg.get(s.id)).filter((x): x is number => x !== undefined);
    const femaleAvgs = all.filter(s => s.sexe === "F").map(s => stuAvg.get(s.id)).filter((x): x is number => x !== undefined);
    if (maleAvgs.length && femaleAvgs.length) {
      const gap = Math.abs(avgOf(maleAvgs)! - avgOf(femaleAvgs)!);
      if (gap >= 1) insights.push(`فارق أداء بين الجنسين ${gap.toFixed(2)} نقطة — مراجعة أساليب التدريس`);
    }
    // Weakest / strongest class
    if (classRows.length > 1) {
      const weakestClass = [...classRows].sort((a, b) => a.rate - b.rate)[0]!;
      const bestClass = [...classRows].sort((a, b) => b.rate - a.rate)[0]!;
      if (weakestClass.rate < bestClass.rate - 15) {
        insights.push(`أضعف قسم: ${weakestClass.name} (${weakestClass.rate.toFixed(0)}%) مقابل أقوى قسم ${bestClass.name} (${bestClass.rate.toFixed(0)}%) — فارق ${(bestClass.rate - weakestClass.rate).toFixed(0)}%`);
      }
    }
    if (honors.length === 0 && global.total > 0) insights.push("لا يوجد متفوقون (معدل ≥ 17) هذه السنة — رفع السقف التحفيزي للدرجات العليا");
    if (insights.length) {
      const si = pptx.addSlide();
      pptxTitle(si, "توصيات ذكية", "رؤى آلية مبنية على بيانات هذا العرض", PPTX.AMBER);
      si.addText(
        insights.slice(0, 6).map(t => ({ text: t, options: { bullet: { code: "25AA" }, breakLine: true } })),
        { x: 0.7, y: 1.7, w: 8.6, h: 4.8, fontSize: 15, color: PPTX.SLATE, fontFace: "Arial", valign: "top", lineSpacingMultiple: 1.5 },
      );
      pptxFooter(si, schoolName, periodLabel);
    }

    const buf = await pptx.write({ outputType: "nodebuffer" }) as Buffer;

    // ── Inject smooth slide transitions (pptxgenjs has no transition API) ──
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(buf);
    const TRANSITIONS = [
      '<p:fade/>',
      '<p:push dir="l"/>',
      '<p:wipe dir="u"/>',
      '<p:split orient="horz" dir="out"/>',
      '<p:circle/>',
      '<p:pull dir="l"/>',
      '<p:fade thruBlk="1"/>',
    ];
    const slideFiles = Object.keys(zip.files)
      .filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f))
      .sort((a, b) => parseInt(a.match(/\d+/)![0]!, 10) - parseInt(b.match(/\d+/)![0]!, 10));
    for (let i = 0; i < slideFiles.length; i++) {
      const name = slideFiles[i]!;
      const file = zip.file(name)!;
      let xml = await file.async("string");
      if (!xml.includes("<p:transition")) {
        const t = TRANSITIONS[i % TRANSITIONS.length]!;
        xml = xml.replace("</p:sld>",
          `<p:transition xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" spd="med" advClick="1">${t}</p:transition></p:sld>`);
        zip.file(name, xml);
      }
    }
    const finalBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });

    const slug = [annee, niveau, classe, period !== "annual" ? `t${period}` : null].filter(Boolean).join("-");
    const asciiName = `councils-${slug || "stats"}.pptx`;
    const utf8Name = encodeURIComponent(`${schoolName}-${slug || "stats"}.pptx`);
    res.set({
      "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`,
      "Cache-Control": "no-store",
    });
    res.send(finalBuf);
  } catch (err) {
    req.log.error({ err }, "PPTX export failed");
    res.status(500).json({ error: "Failed to generate presentation" });
  }
});

export default router;