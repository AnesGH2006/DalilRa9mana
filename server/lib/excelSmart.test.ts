/**
 * Smart Excel import/export tests — all files are generated in-memory
 * (no real student data, no external services).
 * Run: npx tsx --test server/lib/excelSmart.test.ts
 */
import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  analyzeSheet, anonymizeSample, extractRecords, fillWorkbookCells,
  fingerprintHeaders, parseWorkbook, validateMapping,
} from "./excelSmart.js";

function makeXlsx(aoa: unknown[][], sheetName = "Feuil1"): Buffer {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

function makeXls(aoa: unknown[][]): Buffer {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  return XLSX.write(wb, { type: "buffer", bookType: "biff8" }) as Buffer;
}

const AR_SHEET = [
  ["كشف نتائج الفصل الأول"],
  [],
  ["الاسم واللقب", "رقم التلميذ", "الفوج", "الرياضيات", "الفيزياء", "ملاحظة"],
  ["محمد بن علي", "1001", "1AM/1", "15.5", "12", "جيد"],
  ["فاطمة الزهراء", "1002", "1AM/1", "18", "", "ممتاز"],
  ["يوسف كريم", "1003", "1AM/2", "9.25", "14.5", ""],
];

const FR_SHEET = [
  ["Bulletin trimestriel"],
  ["Nom et Prénom", "N° élève", "Classe", "Mathématiques", "Français"],
  ["Amine Boudiaf", "2001", "2AS/3", "11", "13.5"],
  ["Sara Mansouri", "2002", "2AS/3", "16", "17"],
];

// ── Parsing ──────────────────────────────────────────────────────────────────

test("parseWorkbook reads .xlsx and .xls", () => {
  const x = parseWorkbook(makeXlsx([["a"], ["b"]]));
  assert.equal(x.length, 1);
  assert.deepEqual(x[0]!.rows[0], ["a"]);

  const legacy = parseWorkbook(makeXls([["a"], ["b"]]));
  assert.equal(legacy.length, 1);
  assert.equal(String(legacy[0]!.rows[0]![0]), "a");
});

// ── Header detection ─────────────────────────────────────────────────────────

test("detects Arabic header row below a title row", () => {
  const sheets = parseWorkbook(makeXlsx(AR_SHEET));
  const a = analyzeSheet(sheets[0]!);
  assert.equal(a.headerRowIndex, 2);
  assert.ok(a.columns.length >= 6);
});

test("detects French headers", () => {
  const sheets = parseWorkbook(makeXlsx(FR_SHEET));
  const a = analyzeSheet(sheets[0]!);
  assert.equal(a.headerRowIndex, 1);
});

test("classifies roles: name, raqm, classe, mark, remark", () => {
  const sheets = parseWorkbook(makeXlsx(AR_SHEET));
  const a = analyzeSheet(sheets[0]!);
  const roles = Object.fromEntries(a.columns.map(c => [c.header, c.role]));
  assert.equal(roles["الاسم واللقب"], "name");
  assert.equal(roles["رقم التلميذ"], "raqm");
  assert.equal(roles["الفوج"], "classe");
  assert.equal(roles["الرياضيات"], "mark");
  assert.equal(roles["الفيزياء"], "mark");
  assert.equal(roles["ملاحظة"], "remark");
});

// ── Extraction + validation ──────────────────────────────────────────────────

test("extractRecords pulls marks and skips empty rows", () => {
  const sheets = parseWorkbook(makeXlsx(AR_SHEET));
  const a = analyzeSheet(sheets[0]!);
  const recs = extractRecords(sheets[0]!, a);
  assert.equal(recs.length, 3);
  assert.equal(recs[0]!.name, "محمد بن علي");
  assert.equal(recs[0]!.marks["الرياضيات"], 15.5);
  assert.equal(recs[1]!.marks["الفيزياء"], null); // empty cell → null
  assert.equal(recs[0]!.remarks["ملاحظة"], "جيد");
});

test("marks outside 0-20 are rejected as invalid", () => {
  const bad = [
    ["الاسم", "رقم", "مادة"],
    ["تلميذ", "1", "25"],   // 25 > 20 → invalid
    ["تلميذ2", "2", "-3"],  // negative → invalid
    ["تلميذ3", "3", ""],    // empty → ok
  ];
  const sheets = parseWorkbook(makeXlsx(bad));
  const a = analyzeSheet(sheets[0]!);
  const recs = extractRecords(sheets[0]!, a);
  assert.ok(recs[0]!.invalidMarks.length > 0, "25 should be flagged");
  assert.equal(recs[0]!.marks["مادة"], null);
  assert.equal(recs[2]!.marks["مادة"], null);
  assert.ok(!recs[2]!.invalidMarks.length);
});

test("validateMapping reports missing name/mark columns", () => {
  const problems = validateMapping([
    { index: 0, header: "foo", role: "ignore" },
    { index: 1, header: "bar", role: "ignore" },
  ]);
  assert.ok(problems.some(p => p.includes("اسم")));
  assert.ok(problems.some(p => p.includes("علامات")));
});

// ── Fingerprint ──────────────────────────────────────────────────────────────

test("fingerprint is stable for same headers, differs for different", () => {
  const fp1 = fingerprintHeaders(["الاسم", "رقم", "مادة"]);
  const fp2 = fingerprintHeaders(["الاسم", "رقم", "مادة"]);
  const fp3 = fingerprintHeaders(["الاسم", "رقم", "مادة", "فصل"]);
  assert.equal(fp1, fp2);
  assert.notEqual(fp1, fp3);
});

// ── Anonymization ────────────────────────────────────────────────────────────

test("anonymizeSample masks names, ids, phones and dates", () => {
  const sheets = parseWorkbook(makeXlsx(AR_SHEET));
  const a = analyzeSheet(sheets[0]!);
  const anon = anonymizeSample(sheets[0]!, a, 5);
  const flat = anon.rows.flat().join(" ");
  assert.ok(!flat.includes("محمد بن علي"), "student name must not leak");
  assert.ok(!flat.includes("1001"), "student id must not leak");
  // headers stay readable, marks stay numeric
  assert.ok(anon.headers.includes("الرياضيات"));
  assert.ok(flat.includes("15.5"), "marks are not PII — kept for context");
});

// ── Export: surgical cell fill ───────────────────────────────────────────────

test("fillWorkbookCells updates only target cells in .xlsx", async () => {
  const buf = makeXlsx(AR_SHEET);
  const out = await fillWorkbookCells(buf, "Feuil1", [
    { rowIndex: 3, colIndex: 3, value: 20 },       // الرياضيات of row 1 → 20
    { rowIndex: 4, colIndex: 5, value: "ممتاز جدًا" }, // ملاحظة of row 2
  ]);
  assert.equal(out.format, "xlsx");
  assert.equal(out.warning, undefined);

  const sheets = parseWorkbook(out.buffer);
  const ws = sheets[0]!;
  assert.equal(Number(ws.rows[3]![3]), 20);
  assert.equal(String(ws.rows[4]![5]), "ممتاز جدًا");
  // untouched cells preserved
  assert.equal(String(ws.rows[3]![0]), "محمد بن علي");
  assert.equal(String(ws.rows[3]![4]), "12");
  assert.equal(String(ws.rows[5]![3]), "9.25");
});

test("fillWorkbookCells converts legacy .xls to .xlsx with warning", async () => {
  const buf = makeXls([["a", "b"], ["1", "2"]]);
  const out = await fillWorkbookCells(buf, "Sheet1", [{ rowIndex: 1, colIndex: 1, value: 7 }]);
  assert.equal(out.format, "xls-converted");
  assert.ok(out.warning?.includes("xlsx"));
  const sheets = parseWorkbook(out.buffer);
  assert.equal(Number(sheets[0]!.rows[1]![1]), 7);
});
