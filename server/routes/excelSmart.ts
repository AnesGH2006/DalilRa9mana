/**
 * Smart Excel import/export routes.
 *
 *  POST /api/excel-smart/analyze   upload .xls/.xlsx → header/column detection (+AI fallback)
 *  GET  /api/excel-smart/mapping   fetch a saved mapping by fingerprint
 *  POST /api/excel-smart/mapping   save/overwrite a mapping (fingerprint → mapping)
 *  POST /api/excel-smart/preview   re-extract records with a user-edited mapping
 *  POST /api/excel-smart/export    fill mark/remark cells in the original workbook
 *
 * Isolation: everything is scoped by tenantId(req); mappings are per-user.
 */
import { Router, type Request, type Response } from "express";
import multer from "multer";
import { and, eq } from "drizzle-orm";
import { db, excelImportMappingsTable, gradesTable, studentsTable } from "../../shared/db.js";
import { tenantId } from "../lib/tenant.js";
import { getUserGroqKey } from "../lib/groq-key.js";
import { logger } from "../lib/logger.js";
import {
  analyzeSheet, anonymizeSample, extractRecords, fillWorkbookCells,
  fingerprintHeaders, parseWorkbook, requestAiMapping, validateMapping,
  type ColumnMapping, type ColumnRole, type ParsedSheet, type SheetAnalysis,
} from "../lib/excelSmart.js";

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ok = /\.(xlsx?|xls)$/i.test(file.originalname) ||
      ["application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"].includes(file.mimetype) ||
      file.mimetype === "application/octet-stream";
    cb(ok ? null : new Error("يجب أن يكون الملف Excel بصيغة .xls أو .xlsx"), ok);
  },
});

function requireAuth(req: Request, res: Response): boolean {
  if (!req.isAuthenticated() || !req.user) { res.status(401).json({ error: "Unauthorized" }); return false; }
  return true;
}

const uploadSingle = (req: Request, res: Response, next: () => void) => {
  upload.single("file")(req, res, (err: any) => {
    if (err) {
      res.status(400).json({ error: err?.code === "LIMIT_FILE_SIZE" ? "الملف كبير جداً (الحد 15MB)" : (err?.message ?? "تعذر رفع الملف") });
      return;
    }
    next();
  });
};

function getFile(req: Request): Buffer | null {
  const f = (req as Request & { file?: Express.Multer.File }).file;
  return f?.buffer ?? null;
}

/** Pick the sheet with the best analysis. */
function bestSheet(sheets: ParsedSheet[]): { sheet: ParsedSheet; analysis: SheetAnalysis } {
  let best: { sheet: ParsedSheet; analysis: SheetAnalysis } | null = null;
  for (const sheet of sheets) {
    const analysis = analyzeSheet(sheet);
    analysis.sheetNames = sheets.map(s => s.name);
    if (!best || analysis.confidence > best.analysis.confidence) best = { sheet, analysis };
  }
  return best!;
}

function applyAiRoles(analysis: SheetAnalysis, ai: { columns: Array<{ index: number; role: ColumnRole }> }) {
  for (const c of analysis.columns) {
    const aiCol = ai.columns[c.index];
    if (aiCol && aiCol.role !== "ignore") {
      c.role = aiCol.role;
      c.confiance = Math.max(c.confiance ?? 0, 0.6);
    }
  }
  // enforce single name column
  const names = analysis.columns.filter(c => c.role === "name");
  names.slice(1).forEach(c => { c.role = "ignore"; });
  const hasName = analysis.columns.some(c => c.role === "name" || c.role === "raqm");
  const hasMark = analysis.columns.some(c => c.role === "mark");
  analysis.confidence = hasName && hasMark ? Math.max(analysis.confidence, 0.6) : analysis.confidence;
  analysis.needsAi = false;
}

// ── POST /excel-smart/analyze ────────────────────────────────────────────────
router.post("/excel-smart/analyze", uploadSingle, async (req, res): Promise<void> => {
  if (!requireAuth(req, res)) return;
  const buf = getFile(req);
  if (!buf) { res.status(400).json({ error: "أرفق ملف Excel" }); return; }

  try {
    const sheets = parseWorkbook(buf);
    if (!sheets.length) { res.status(400).json({ error: "الملف فارغ" }); return; }
    const { sheet, analysis } = bestSheet(sheets);

    // Saved mapping fast-path: same header fingerprint → reuse.
    const fingerprint = fingerprintHeaders(analysis.columns.map(c => c.header));
    const [saved] = await db.select().from(excelImportMappingsTable)
      .where(and(eq(excelImportMappingsTable.userId, tenantId(req)), eq(excelImportMappingsTable.fingerprint, fingerprint)))
      .limit(1);

    let aiUsed = false;
    let aiError: string | undefined;
    if (saved) {
      const savedMapping = saved.mapping as ColumnMapping[];
      analysis.columns = savedMapping.map(m => ({ ...m }));
      analysis.headerRowIndex = saved.headerRowIndex;
      analysis.dataStartRow = saved.headerRowIndex + 1;
      analysis.needsAi = false;
      analysis.confidence = 1;
    } else if (analysis.needsAi) {
      const groqKey = await getUserGroqKey(tenantId(req));
      if (groqKey) {
        const anon = anonymizeSample(sheet, analysis, 5);
        const ai = await requestAiMapping(anon.headers, anon.rows, groqKey);
        if (ai.ok) {
          applyAiRoles(analysis, ai);
          aiUsed = true;
        } else {
          aiError = ai.error;
        }
      }
    }

    // Validate in code — always.
    const records = extractRecords(sheet, analysis);
    const sampleValues = sheet.rows.slice(analysis.dataStartRow, analysis.dataStartRow + 10);
    const problems = validateMapping(analysis.columns, sampleValues);

    res.json({
      success: true,
      fingerprint,
      mappingSource: saved ? "saved" : aiUsed ? "ai" : "rules",
      aiUsed,
      aiError,
      sheetName: sheet.name,
      sheetNames: analysis.sheetNames,
      headerRowIndex: analysis.headerRowIndex,
      totalRows: analysis.totalRows,
      confidence: analysis.confidence,
      needsAi: analysis.needsAi,
      columns: analysis.columns,
      problems,
      preview: records.slice(0, 15),
      totalRecords: records.length,
    });
  } catch (err) {
    logger.error({ err }, "excel-smart analyze failed");
    res.status(400).json({ error: err instanceof Error ? err.message : "تعذر تحليل الملف" });
  }
});

// ── GET /excel-smart/mapping?fingerprint= ────────────────────────────────────
router.get("/excel-smart/mapping", async (req, res): Promise<void> => {
  if (!requireAuth(req, res)) return;
  const fp = String(req.query.fingerprint ?? "");
  if (!fp) { res.status(400).json({ error: "fingerprint required" }); return; }
  const [row] = await db.select().from(excelImportMappingsTable)
    .where(and(eq(excelImportMappingsTable.userId, tenantId(req)), eq(excelImportMappingsTable.fingerprint, fp)))
    .limit(1);
  if (!row) { res.status(404).json({ error: "لا يوجد قالب محفوظ" }); return; }
  res.json({ mapping: row.mapping, sheetName: row.sheetName, headerRowIndex: row.headerRowIndex });
});

// ── POST /excel-smart/mapping — save confirmed mapping ───────────────────────
router.post("/excel-smart/mapping", async (req, res): Promise<void> => {
  if (!requireAuth(req, res)) return;
  const { fingerprint, sheetName, headerRowIndex, mapping } = req.body as {
    fingerprint?: string; sheetName?: string; headerRowIndex?: number; mapping?: ColumnMapping[];
  };
  if (!fingerprint || !Array.isArray(mapping) || !mapping.length) {
    res.status(400).json({ error: "بيانات القالب ناقصة" }); return;
  }
  const userId = tenantId(req);
  await db.insert(excelImportMappingsTable).values({
    userId, fingerprint, sheetName: sheetName ?? null,
    headerRowIndex: headerRowIndex ?? 0, mapping: mapping as unknown[],
  }).onConflictDoUpdate({
    target: [excelImportMappingsTable.userId, excelImportMappingsTable.fingerprint],
    set: { sheetName: sheetName ?? null, headerRowIndex: headerRowIndex ?? 0, mapping: mapping as unknown[], updatedAt: new Date() },
  });
  res.json({ success: true });
});

// ── POST /excel-smart/preview — re-extract with edited mapping ───────────────
router.post("/excel-smart/preview", uploadSingle, async (req, res): Promise<void> => {
  if (!requireAuth(req, res)) return;
  const buf = getFile(req);
  const { sheetName, headerRowIndex, mapping } = req.body as {
    sheetName?: string; headerRowIndex?: number; mapping?: ColumnMapping[];
  };
  if (!buf || !Array.isArray(mapping)) { res.status(400).json({ error: "بيانات ناقصة" }); return; }
  try {
    const sheets = parseWorkbook(buf);
    const sheet = sheets.find(s => s.name === sheetName) ?? sheets[0]!;
    const analysis: SheetAnalysis = {
      ...analyzeSheet(sheet),
      headerRowIndex: Number(headerRowIndex ?? 0),
      columns: mapping,
    };
    analysis.dataStartRow = analysis.headerRowIndex + 1;
    const records = extractRecords(sheet, analysis);
    const problems = validateMapping(mapping, sheet.rows.slice(analysis.dataStartRow, analysis.dataStartRow + 10));
    res.json({ success: true, records, problems, totalRecords: records.length });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "تعذر استخراج البيانات" });
  }
});

// ── POST /excel-smart/export — write marks back into the workbook ────────────
router.post("/excel-smart/export", uploadSingle, async (req, res): Promise<void> => {
  if (!requireAuth(req, res)) return;
  const buf = getFile(req);
  const { sheetName, headerRowIndex, mapping, annee, trimestre } = req.body as {
    sheetName?: string; headerRowIndex?: number; mapping?: ColumnMapping[];
    annee?: string; trimestre?: string;
  };
  if (!buf || !Array.isArray(mapping)) { res.status(400).json({ error: "بيانات ناقصة" }); return; }

  try {
    const userId = tenantId(req);
    const sheets = parseWorkbook(buf);
    const sheet = sheets.find(s => s.name === sheetName) ?? sheets[0]!;
    const analysis: SheetAnalysis = {
      ...analyzeSheet(sheet),
      headerRowIndex: Number(headerRowIndex ?? 0),
      columns: mapping,
    };
    analysis.dataStartRow = analysis.headerRowIndex + 1;
    const records = extractRecords(sheet, analysis);

    // Load this school's students + grades for matching.
    const [students, grades] = await Promise.all([
      db.select().from(studentsTable).where(eq(studentsTable.userId, userId)),
      db.select().from(gradesTable).where(
        annee ? and(eq(gradesTable.userId, userId), eq(gradesTable.annee, annee)) : eq(gradesTable.userId, userId),
      ),
    ]);
    const normName = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
    const studentByName = new Map(students.map(s => [normName(s.nomPrenom), s]));
    const studentByRaqm = new Map(students.filter(s => s.raqm != null).map(s => [String(s.raqm), s]));

    // grade lookup: studentId|subject|trimestre -> score/appreciation
    const gradeMap = new Map<string, { score: string; appreciation: string | null }>();
    for (const g of grades) {
      const tri = String(g.trimestre ?? "1");
      gradeMap.set(`${g.studentId}|${g.subject}|${tri}`, { score: g.score, appreciation: g.appreciation ?? null });
    }

    const markCols = mapping.filter(c => c.role === "mark");
    const remarkCols = mapping.filter(c => c.role === "remark");
    const updates: { rowIndex: number; colIndex: number; value: string | number | null }[] = [];
    let matched = 0;

    for (const rec of records) {
      const student = studentByRaqm.get(rec.raqm) ?? studentByName.get(normName(rec.name));
      if (!student) continue;
      matched++;
      for (const col of markCols) {
        const subject = col.subject ?? col.header;
        const tri = rec.trimestre && /^[123]$/.test(rec.trimestre) ? rec.trimestre : String(trimestre ?? "1");
        const g = gradeMap.get(`${student.id}|${subject}|${tri}`)
          ?? gradeMap.get(`${student.id}|${subject}|1`);
        if (g) updates.push({ rowIndex: rec.rowIndex, colIndex: col.index, value: Number(g.score) });
      }
      for (const col of remarkCols) {
        const subject = col.subject ?? col.header;
        const tri = rec.trimestre && /^[123]$/.test(rec.trimestre) ? rec.trimestre : String(trimestre ?? "1");
        const g = gradeMap.get(`${student.id}|${subject}|${tri}`)
          ?? gradeMap.get(`${student.id}|${subject}|1`);
        if (g?.appreciation) updates.push({ rowIndex: rec.rowIndex, colIndex: col.index, value: g.appreciation });
      }
    }

    if (!updates.length) {
      res.status(404).json({ error: `لا توجد علامات مطابقة — طابق ${records.length} صفاً، وُجد ${matched} تلميذاً` });
      return;
    }

    const result = await fillWorkbookCells(buf, sheet.name, updates);
    const filename = `export_${sheet.name}_${Date.now()}.${result.format === "xlsx" ? "xlsx" : "xlsx"}`;
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
    if (result.warning) res.setHeader("X-Export-Warning", encodeURIComponent(result.warning));
    res.json({
      success: true,
      matchedStudents: matched,
      totalRecords: records.length,
      updatedCells: updates.length,
      warning: result.warning ?? null,
      // base64 so the client can trigger download for both formats
      dataBase64: result.buffer.toString("base64"),
      filename,
    });
  } catch (err) {
    logger.error({ err }, "excel-smart export failed");
    res.status(400).json({ error: err instanceof Error ? err.message : "تعذر تصدير الملف" });
  }
});

export default router;
