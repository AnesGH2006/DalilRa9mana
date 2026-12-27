/**
 * Smart Excel import/export engine.
 *
 * - Parses .xls/.xlsx via SheetJS (read) — handles legacy binary .xls.
 * - Detects the header row and classifies columns into roles using
 *   Arabic/French keyword rules.
 * - Falls back to an AI (Groq) mapping when keyword confidence is low —
 *   only anonymized headers + ≤5 sample rows are sent out.
 * - Validates AI output and mark values (0-20 or empty) in code.
 * - Exports by editing ONLY the mapped mark/remark cells:
 *     .xlsx → exceljs round-trip (styles/merged cells preserved)
 *     .xls  → SheetJS → .xlsx (legacy binary format cannot be edited;
 *             caller must warn the user the format changes)
 */
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import crypto from "node:crypto";

// ── Types ────────────────────────────────────────────────────────────────────

export type ColumnRole =
  | "ignore" | "name" | "raqm" | "classe" | "niveau" | "sexe"
  | "annee" | "trimestre" | "dateNaissance" | "parentPhone"
  | "mark" | "remark";

export interface ColumnMapping {
  index: number;          // 0-based column index in the sheet
  header: string;         // raw header text
  role: ColumnRole;
  subject?: string;       // for mark/remark: subject/trimester label
  confiance?: number;     // 0..1 detection confidence
}

export interface SheetAnalysis {
  sheetName: string;
  sheetNames: string[];
  headerRowIndex: number; // 0-based row index containing headers
  dataStartRow: number;   // first data row (headerRowIndex + 1)
  totalRows: number;
  columns: ColumnMapping[];
  confidence: number;     // overall 0..1
  needsAi: boolean;
}

export interface ExtractedRecord {
  rowIndex: number;       // absolute sheet row index (0-based)
  name: string;
  raqm: string;
  classe: string;
  niveau: string;
  sexe: string;
  annee: string;
  trimestre: string;
  dateNaissance: string;
  parentPhone: string;
  marks: Record<string, number | null>;   // subject -> score (validated 0-20)
  remarks: Record<string, string>;        // subject -> remark text
  invalidMarks: string[];                 // mark cells that failed 0-20 validation
}

// ── Keyword rules (AR + FR) ──────────────────────────────────────────────────

const norm = (s: unknown) => String(s ?? "").toLowerCase()
  .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();

// NOTE: JS \b does not work next to Arabic letters — use (?=$|\W) instead.
const ROLE_KEYWORDS: Record<ColumnRole, RegExp[]> = {
  name: [/^ال?اسم/, /^لقب/, /nom.*prenom|prenom.*nom|^nom(?=$|\W)|^الاسم واللقب/, /^ال?تلميذ/, /^eleve|^student/, /^nom et prenom/],
  raqm: [/^raqm(?=$|\W)/, /^رقم(?=\s|$)/, /numero.*(eleve|student|inscription|matricule)/, /^num(?=$|\W)/, /^n[°o](?=$|\W)/, /matricule/],
  classe: [/^classe(?=$|\W)/, /^section(?=$|\W)/, /^ال?(فوج|قسم|شعبة|مجموعة)(?=\s|$)/],
  niveau: [/^niveau(?=$|\W)/, /^مستوى(?=\s|$)/, /^السنة(?=\s|$)/, /^annee.*scolaire|^year(?=$|\W)/, /^classe.*(1|2|3|4)/],
  sexe: [/^sexe(?=$|\W)|^genre(?=$|\W)|^جنس(?=\s|$)|^ذكر.*انثى/, /^sex(?=$|\W)/],
  annee: [/annee.*(scolaire|study)|^annee(?=$|\W)|^السنة الدراسية/],
  trimestre: [/trimestre|^tri(?=$|\W)|^الفصل(?=\s|$)|^فصول/],
  dateNaissance: [/naissance|ميلاد|تاريخ.*ازدياد|date.*naissance/],
  parentPhone: [/telif|هاتف|phone|portable|هاتف.*ولي|parent.*phone|téléphone/],
  remark: [/^remarque|^ملاحظ|^ملاحظات|^note(?=$|\W)|^notes(?=$|\W)|^تعليق|appreciation|^ملاحظه/],
  mark: [/^note/, /^علامة/, /^علامات/, /^معدل/, /^resultat|^res(?=$|\W)/, /^moyenne|^moy(?=$|\W)/, /^mark(?=$|\W)/, /^score(?=$|\W)/, /^deg/],
  ignore: [],
};

const HEADER_HINTS = Object.values(ROLE_KEYWORDS).flat();

// ── Workbook parsing ─────────────────────────────────────────────────────────

export interface ParsedSheet {
  name: string;
  rows: unknown[][];   // raw cell values, rows may be ragged
}

export function parseWorkbook(buffer: Buffer): ParsedSheet[] {
  const wb = XLSX.read(buffer, { type: "buffer", cellDates: false });
  return wb.SheetNames.map(name => {
    const ws = wb.Sheets[name]!;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1, defval: "", raw: true, blankrows: true,
    });
    return { name, rows: rows as unknown[][] };
  });
}

// ── Header row detection ─────────────────────────────────────────────────────

export function detectHeaderRow(rows: unknown[][], maxScan = 15): number {
  let best = 0, bestScore = -1;
  const limit = Math.min(rows.length, maxScan);
  for (let i = 0; i < limit; i++) {
    const cells = rows[i]!.map(c => String(c ?? "").trim()).filter(Boolean);
    if (cells.length < 2) continue;
    const score = cells.reduce((acc, c) => acc + (HEADER_HINTS.some(re => re.test(norm(c))) ? 1 : 0), 0);
    // Prefer rows that are mostly non-empty text and have >=2 keyword hits
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return best;
}

// ── Column classification ────────────────────────────────────────────────────

function classifyColumn(header: string, samples: string[]): { role: ColumnRole; confiance: number } {
  const h = norm(header);
  if (!h) return { role: "ignore", confiance: 0 };

  // Score each role by keyword hits on the header + a couple of samples.
  let bestRole: ColumnRole = "ignore";
  let bestScore = 0;
  for (const [role, patterns] of Object.entries(ROLE_KEYWORDS) as [ColumnRole, RegExp[]][]) {
    if (role === "ignore") continue;
    let score = 0;
    for (const re of patterns) if (re.test(h)) score += 3;
    // sample-based hints: mark columns are mostly numeric 0-20
    if (role === "mark" || role === "remark") {
      const vals = samples.filter(Boolean);
      if (vals.length) {
        const numeric = vals.filter(v => v !== "" && !isNaN(Number(v.replace(",", ".")))).length;
        if (role === "mark" && numeric / vals.length > 0.6) score += 2;
        if (role === "remark" && numeric / vals.length < 0.4) score += 1;
      }
    }
    if (score > bestScore) { bestScore = score; bestRole = role; }
  }
  const confiance = Math.min(1, bestScore / 4);
  return { role: bestRole, confiance };
}

// ── Full sheet analysis ──────────────────────────────────────────────────────

export function analyzeSheet(sheet: ParsedSheet): SheetAnalysis {
  const { rows } = sheet;
  const headerRowIndex = detectHeaderRow(rows);
  const headerRow = rows[headerRowIndex] ?? [];
  const width = Math.max(headerRow.length, ...rows.slice(headerRowIndex + 1, headerRowIndex + 6).map(r => r.length), 0);

  const columns: ColumnMapping[] = [];
  for (let c = 0; c < width; c++) {
    const header = String(headerRow[c] ?? "").trim();
    const samples = rows.slice(headerRowIndex + 1, headerRowIndex + 6)
      .map(r => String(r[c] ?? "").trim()).filter(Boolean).slice(0, 3);
    const { role, confiance } = classifyColumn(header, samples);
    // mark/remark get a stable subject label = header text (or fallback)
    const subject = (role === "mark" || role === "remark")
      ? (header || `col_${c + 1}`) : undefined;
    columns.push({ index: c, header, role, subject, confiance });
  }

  // Uniqueness: only one name-ish column keeps "name"; extras → ignore
  const nameCols = columns.filter(c => c.role === "name");
  if (nameCols.length > 1) {
    nameCols.slice(1).forEach(c => { c.role = "ignore"; c.confiance = 0; });
  }

  const totalRows = rows.length - headerRowIndex - 1;
  const avgConf = columns.length
    ? columns.reduce((a, c) => a + (c.role === "ignore" ? 0.5 : c.confiance ?? 0), 0) / columns.length
    : 0;
  const hasNameOrRaqm = columns.some(c => c.role === "name" || c.role === "raqm");
  const hasMark = columns.some(c => c.role === "mark");
  const confidence = Math.min(1, avgConf * (hasNameOrRaqm ? 1 : 0.4) * (hasMark ? 1 : 0.7));

  return {
    sheetName: sheet.name,
    sheetNames: [],
    headerRowIndex,
    dataStartRow: headerRowIndex + 1,
    totalRows: Math.max(0, totalRows),
    columns,
    confidence,
    needsAi: confidence < 0.45 || !hasNameOrRaqm,
  };
}

// ── Fingerprint ──────────────────────────────────────────────────────────────

export function fingerprintHeaders(headers: string[]): string {
  const normed = headers.map(h => norm(h)).join("|");
  return crypto.createHash("sha256").update(normed).digest("hex").slice(0, 24);
}

// ── Anonymization (before sending anything to the AI) ────────────────────────

const PII_ROLES = new Set<ColumnRole>(["name", "raqm", "dateNaissance", "parentPhone"]);

export function anonymizeCell(value: unknown, role: ColumnRole, rowNum: number): string {
  const v = String(value ?? "").trim();
  if (!v) return "";
  if (PII_ROLES.has(role)) return `•••${rowNum}`;
  // Generic PII patterns for columns we couldn't classify
  if (/\d{10,}/.test(v)) return "•••phone";
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(v)) return "•••date";
  return v.slice(0, 40);
}

export function anonymizeSample(
  sheet: ParsedSheet, analysis: SheetAnalysis, maxRows = 5,
): { headers: string[]; rows: string[][] } {
  const { rows } = sheet;
  const { headerRowIndex, columns } = analysis;
  const width = columns.length;
  const headers = columns.map(c => c.header || `col_${c.index + 1}`);
  const sample: string[][] = [];
  for (let i = analysis.dataStartRow; i < Math.min(rows.length, analysis.dataStartRow + maxRows); i++) {
    const row = rows[i]!;
    const out: string[] = [];
    for (let c = 0; c < width; c++) {
      const col = columns[c]!;
      out.push(anonymizeCell(row[col.index], col.role, i - analysis.dataStartRow + 1));
    }
    sample.push(out);
  }
  return { headers, rows: sample };
}

// ── AI mapping (Groq) ────────────────────────────────────────────────────────

export interface AiMappingResult {
  columns: Array<{ index: number; role: ColumnRole }>;
  ok: boolean;
  error?: string;
}

const AI_ROLES = new Set<ColumnRole>([
  "ignore", "name", "raqm", "classe", "niveau", "sexe",
  "annee", "trimestre", "dateNaissance", "parentPhone", "mark", "remark",
]);

export async function requestAiMapping(
  headers: string[], sampleRows: string[][], groqApiKey: string,
): Promise<AiMappingResult> {
  const prompt = [
    "You are mapping columns of a school grade Excel sheet (Algerian school).",
    "Given the header texts and up to 5 ANONYMIZED sample rows, assign each column a role.",
    "Roles: name (student full name), raqm (student ID/registration number), classe (class/group),",
    "niveau (level/year like 1AM/2AS), sexe (gender), annee (school year), trimestre (trimester 1/2/3),",
    "dateNaissance (birth date), parentPhone (guardian phone), mark (a grade/score column — its header is the subject name),",
    "remark (comment/remark column), ignore (anything else).",
    "Rules: exactly one column may be 'name' (pick the best); a mark column contains numbers 0-20;",
    "a remark column contains short Arabic/French text; empty/merged title columns are 'ignore'.",
    "Return ONLY JSON: {\"columns\":[{\"index\":0,\"role\":\"name\"}, ...]} with one entry per header, same order.",
    "",
    `HEADERS: ${JSON.stringify(headers)}`,
    `SAMPLE ROWS: ${JSON.stringify(sampleRows)}`,
  ].join("\n");

  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${groqApiKey}` },
    body: JSON.stringify({
      model: "llama-3.3-70b-versatile",
      messages: [{ role: "user", content: prompt }],
      temperature: 0,
      max_tokens: 1024,
      response_format: { type: "json_object" },
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    return { columns: [], ok: false, error: `Groq ${res.status}: ${t.slice(0, 200)}` };
  }
  const data = await res.json() as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content ?? "";
  try {
    const parsed = JSON.parse(text) as { columns?: Array<{ index?: number; role?: string }> };
    const cols = (parsed.columns ?? []).map(c => ({
      index: Number(c.index),
      role: (AI_ROLES.has(c.role as ColumnRole) ? c.role : "ignore") as ColumnRole,
    }));
    return { columns: cols, ok: cols.length > 0 };
  } catch {
    return { columns: [], ok: false, error: "AI returned invalid JSON" };
  }
}

// ── Mapping validation (code-side, always runs) ─────────────────────────────

export function validateMapping(mapping: ColumnMapping[], sampleValues?: unknown[][]): string[] {
  const problems: string[] = [];
  const names = mapping.filter(c => c.role === "name").length;
  const marks = mapping.filter(c => c.role === "mark");
  if (names === 0) problems.push("لا يوجد عمود اسم التلميذ");
  if (names > 1) problems.push("أكثر من عمود اسم — اختر واحداً فقط");
  if (marks.length === 0) problems.push("لا يوجد عمود علامات");

  // Validate sample mark values are numeric 0-20 or empty
  if (sampleValues?.length && marks.length) {
    for (const row of sampleValues.slice(0, 10)) {
      for (const m of marks) {
        const raw = row[m.index];
        if (raw === "" || raw === null || raw === undefined) continue;
        const n = Number(String(raw).replace(",", "."));
        if (isNaN(n) || n < 0 || n > 20) {
          problems.push(`قيمة "${String(raw).slice(0, 20)}" في عمود «${m.header || m.subject}» ليست علامة صحيحة (0-20)`);
        }
      }
    }
  }
  return problems;
}

// ── Record extraction ────────────────────────────────────────────────────────

const toNum = (v: unknown): number | null => {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(String(v).replace(",", ".").replace(/\s/g, ""));
  if (isNaN(n)) return null;
  return n >= 0 && n <= 20 ? n : null;
};

export function extractRecords(sheet: ParsedSheet, analysis: SheetAnalysis): ExtractedRecord[] {
  const { rows } = sheet;
  const { headerRowIndex, dataStartRow, columns } = analysis;
  const byRole = (role: ColumnRole) => columns.filter(c => c.role === role);
  const first = (role: ColumnRole) => byRole(role)[0];
  const marks = byRole("mark");
  const remarks = byRole("remark");

  const out: ExtractedRecord[] = [];
  for (let i = dataStartRow; i < rows.length; i++) {
    const row = rows[i]!;
    const cell = (c?: ColumnMapping) => c ? String(row[c.index] ?? "").trim() : "";
    const name = cell(first("name")) || cell(first("raqm"));
    // skip fully empty rows
    if (!name && !row.some(v => String(v ?? "").trim())) continue;

    const rec: ExtractedRecord = {
      rowIndex: i,
      name,
      raqm: cell(first("raqm")),
      classe: cell(first("classe")),
      niveau: cell(first("niveau")),
      sexe: cell(first("sexe")),
      annee: cell(first("annee")),
      trimestre: cell(first("trimestre")),
      dateNaissance: cell(first("dateNaissance")),
      parentPhone: cell(first("parentPhone")),
      marks: {},
      remarks: {},
      invalidMarks: [],
    };
    for (const m of marks) {
      const raw = row[m.index];
      const n = toNum(raw);
      const key = m.subject ?? m.header;
      if (n === null && String(raw ?? "").trim() !== "") rec.invalidMarks.push(key);
      rec.marks[key] = n;
    }
    for (const r of remarks) {
      const v = String(row[r.index] ?? "").trim();
      if (v) rec.remarks[r.subject ?? r.header] = v.slice(0, 500);
    }
    out.push(rec);
  }
  return out;
}

// ── Export: fill ONLY mark/remark cells ──────────────────────────────────────

export interface ExportUpdate {
  rowIndex: number;   // absolute sheet row index (0-based)
  colIndex: number;   // 0-based column index
  value: string | number | null;
}

export interface ExportResult {
  buffer: Buffer;
  format: "xlsx" | "xls-converted";
  warning?: string;
}

const isXlsx = (buf: Buffer) =>
  buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b; // PK zip

/**
 * Write values into specific cells of an uploaded workbook.
 * .xlsx → exceljs (keeps styles, merged cells, sheet structure).
 * .xls  → SheetJS reads it, we emit .xlsx and warn about the format change.
 */
export async function fillWorkbookCells(
  buffer: Buffer, sheetName: string, updates: ExportUpdate[],
): Promise<ExportResult> {
  if (isXlsx(buffer)) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = wb.getWorksheet(sheetName) ?? wb.worksheets[0];
    if (!ws) throw new Error("الورقة غير موجودة في الملف");
    for (const u of updates) {
      // exceljs rows/cols are 1-based
      const cell = ws.getCell(u.rowIndex + 1, u.colIndex + 1);
      cell.value = u.value === null || u.value === "" ? null : u.value;
    }
    const out = await wb.xlsx.writeBuffer();
    return { buffer: Buffer.from(out as ArrayBuffer), format: "xlsx" };
  }

  // Legacy .xls — SheetJS path, output becomes .xlsx
  const wb = XLSX.read(buffer, { type: "buffer", cellDates: false });
  const ws = wb.Sheets[sheetName] ?? wb.Sheets[wb.SheetNames[0]!];
  if (!ws) throw new Error("الورقة غير موجودة في الملف");
  for (const u of updates) {
    const addr = XLSX.utils.encode_cell({ r: u.rowIndex, c: u.colIndex });
    const existing = ws[addr] as XLSX.CellObject | undefined;
    ws[addr] = {
      ...(existing ?? {}),
      v: u.value === null || u.value === "" ? undefined : u.value,
      t: typeof u.value === "number" ? "n" : "s",
    } as XLSX.CellObject;
    if (u.value === null || u.value === "") delete ws[addr];
  }
  const out = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return {
    buffer: out,
    format: "xls-converted",
    warning: "صيغة .xls القديمة لا يمكن تعديلها مع الحفاظ على التنسيق — تم تصدير الملف بصيغة .xlsx",
  };
}
