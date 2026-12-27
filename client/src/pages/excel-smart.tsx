import { useMemo, useRef, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Upload, FileSpreadsheet, Loader2, CheckCircle2, AlertTriangle,
  ArrowRight, RefreshCw, Download, Table2, Wand2,
} from "lucide-react";

const BASE = import.meta.env.BASE_URL;
const CURRENT_YEAR = "2026-2027";

type ColumnRole =
  | "ignore" | "name" | "raqm" | "classe" | "niveau" | "sexe"
  | "annee" | "trimestre" | "dateNaissance" | "parentPhone" | "mark" | "remark";

interface ColumnMapping { index: number; header: string; role: ColumnRole; subject?: string; confiance?: number }
interface ExtractedRecord {
  rowIndex: number; name: string; raqm: string; classe: string; niveau: string;
  sexe: string; marks: Record<string, number | null>; remarks: Record<string, string>;
  invalidMarks: string[];
}
interface AnalyzeResponse {
  success: boolean; fingerprint: string; mappingSource: string; aiUsed: boolean;
  sheetName: string; sheetNames: string[]; headerRowIndex: number; totalRows: number;
  confidence: number; needsAi: boolean; columns: ColumnMapping[]; problems: string[];
  preview: ExtractedRecord[]; totalRecords: number;
}

const ROLE_LABELS: Record<ColumnRole, string> = {
  ignore: "تجاهل", name: "اسم التلميذ", raqm: "رقم / راقم", classe: "الفوج / القسم",
  niveau: "المستوى", sexe: "الجنس", annee: "السنة", trimestre: "الفصل",
  dateNaissance: "تاريخ الميلاد", parentPhone: "هاتف الولي", mark: "علامة (مادة)", remark: "ملاحظة",
};
const ROLE_COLORS: Record<ColumnRole, string> = {
  ignore: "bg-slate-100 text-slate-600", name: "bg-emerald-100 text-emerald-700",
  raqm: "bg-teal-100 text-teal-700", classe: "bg-sky-100 text-sky-700",
  niveau: "bg-indigo-100 text-indigo-700", sexe: "bg-pink-100 text-pink-700",
  annee: "bg-amber-100 text-amber-700", trimestre: "bg-orange-100 text-orange-700",
  dateNaissance: "bg-violet-100 text-violet-700", parentPhone: "bg-cyan-100 text-cyan-700",
  mark: "bg-emerald-600 text-white", remark: "bg-amber-500 text-white",
};

export default function ExcelSmartPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState<"import" | "export">("import");
  const [file, setFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [columns, setColumns] = useState<ColumnMapping[]>([]);
  const [records, setRecords] = useState<ExtractedRecord[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState<"analyze" | "preview" | "import" | "export" | null>(null);
  const [annee, setAnnee] = useState(CURRENT_YEAR);
  const [trimestre, setTrimestre] = useState("1");
  const [done, setDone] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const markCols = useMemo(() => columns.filter(c => c.role === "mark"), [columns]);
  const remarkCols = useMemo(() => columns.filter(c => c.role === "remark"), [columns]);

  async function postForm(endpoint: string, extra?: Record<string, string>): Promise<any> {
    const fd = new FormData();
    fd.append("file", file!);
    if (extra) for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const res = await fetch(`${BASE}api/excel-smart/${endpoint}`, { method: "POST", body: fd, credentials: "include" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data as any).error ?? "طلب فاشل");
    return data;
  }

  async function analyze() {
    if (!file) return;
    setBusy("analyze"); setDone(null);
    try {
      const data = (await postForm("analyze")) as AnalyzeResponse;
      setAnalysis(data);
      setColumns(data.columns.map(c => ({ ...c })));
      setRecords(data.preview);
      setProblems(data.problems);
    } catch (e: any) {
      toast({ variant: "destructive", title: "فشل التحليل", description: e.message });
    } finally { setBusy(null); }
  }

  function setRole(i: number, role: ColumnRole) {
    setColumns(prev => prev.map((c, idx) => idx === i ? { ...c, role } : c));
  }

  async function repreview() {
    if (!file || !analysis) return;
    setBusy("preview");
    try {
      const data = await postForm("preview", {
        sheetName: analysis.sheetName,
        headerRowIndex: String(analysis.headerRowIndex),
        mapping: JSON.stringify(columns),
      });
      setRecords(data.records ?? []);
      setProblems(data.problems ?? []);
    } catch (e: any) {
      toast({ variant: "destructive", title: "فشل المعاينة", description: e.message });
    } finally { setBusy(null); }
  }

  async function saveMapping() {
    if (!analysis) return;
    try {
      await fetch(`${BASE}api/excel-smart/mapping`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fingerprint: analysis.fingerprint,
          sheetName: analysis.sheetName,
          headerRowIndex: analysis.headerRowIndex,
          mapping: columns,
        }),
      });
    } catch { /* non-fatal */ }
  }

  async function confirmImport() {
    if (!file || !analysis) return;
    setBusy("import"); setDone(null);
    try {
      const freshRecords = await repreviewQuiet();
      // Build batch-import payload: group records by student
      const byStudent = new Map<string, any>();
      for (const r of freshRecords) {
        const key = r.name || r.raqm;
        if (!key) continue;
        const tri = r.trimestre && /^[123]$/.test(r.trimestre) ? r.trimestre : trimestre;
        const entry = byStudent.get(key) ?? {
          studentName: r.name || key,
          raqm: r.raqm ? Number(r.raqm) : undefined,
          niveau: r.niveau || undefined,
          classe: r.classe || undefined,
          sexe: r.sexe === "M" || r.sexe === "F" ? r.sexe : undefined,
          trimesters: {} as Record<string, Record<string, number>>,
        };
        const marks: Record<string, number> = {};
        for (const [subject, score] of Object.entries(r.marks)) {
          if (score !== null) marks[subject] = score;
        }
        if (Object.keys(marks).length) {
          entry.trimesters[tri] = { ...(entry.trimesters[tri] ?? {}), ...marks };
        }
        byStudent.set(key, entry);
      }
      const students = [...byStudent.values()].filter(s => Object.keys(s.trimesters).length > 0);
      if (!students.length) throw new Error("لا توجد علامات صالحة للاستيراد");

      const res = await fetch(`${BASE}api/grades/batch-import`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ annee, students }),
      });
      const result = await res.json() as any;
      if (!res.ok) throw new Error(result.error ?? "فشل الاستيراد");
      await saveMapping();
      emitTaskComplete();
      setDone(`تم استيراد ${result.saved ?? students.length} تلميذ${result.autoCreated ? ` (${result.autoCreated} جديد)` : ""}`);
      toast({ title: "✓ تم الاستيراد", description: done ?? undefined });
    } catch (e: any) {
      toast({ variant: "destructive", title: "فشل الاستيراد", description: e.message });
    } finally { setBusy(null); }
  }

  async function repreviewQuiet(): Promise<ExtractedRecord[]> {
    if (!file || !analysis) return records;
    const data = await postForm("preview", {
      sheetName: analysis.sheetName,
      headerRowIndex: String(analysis.headerRowIndex),
      mapping: JSON.stringify(columns),
    });
    const recs = (data.records ?? []) as ExtractedRecord[];
    setRecords(recs);
    setProblems(data.problems ?? []);
    return recs;
  }

  async function confirmExport() {
    if (!file || !analysis) return;
    setBusy("export"); setDone(null);
    try {
      const data = await postForm("export", {
        sheetName: analysis.sheetName,
        headerRowIndex: String(analysis.headerRowIndex),
        mapping: JSON.stringify(columns),
        annee,
        trimestre,
      });
      if (!data.success) throw new Error(data.error ?? "فشل التصدير");
      const bin = Uint8Array.from(atob(data.dataBase64), c => c.charCodeAt(0));
      const blob = new Blob([bin], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = data.filename; a.click();
      URL.revokeObjectURL(url);
      emitTaskComplete();
      setDone(`تم التصدير: ${data.updatedCells} خلية في ${data.matchedStudents}/${data.totalRecords} تلميذ${data.warning ? " — " + data.warning : ""}`);
      if (data.warning) toast({ title: "تنبيه", description: data.warning });
    } catch (e: any) {
      toast({ variant: "destructive", title: "فشل التصدير", description: e.message });
    } finally { setBusy(null); }
  }

  const sourceBadge = analysis?.mappingSource === "saved" ? "قالب محفوظ" : analysis?.aiUsed ? "كشف بالذكاء الاصطناعي" : "قواعد ذكية";

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6" dir="rtl">
      <div className="flex items-center gap-3">
        <div className="rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 p-3 text-white">
          <FileSpreadsheet className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-2xl font-black">استيراد Excel الذكي</h1>
          <p className="text-sm text-muted-foreground">كشف تلقائي للأعمدة بالعربية والفرنسية — استورد العلامات أو عبّئ قالبك الأصلي</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        {([["import", "استيراد علامات"], ["export", "تصدير لقالب Excel"]] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`rounded-xl px-4 py-2 text-sm font-bold transition ${tab === k ? "bg-emerald-600 text-white" : "bg-muted text-muted-foreground hover:bg-muted/70"}`}>
            {label}
          </button>
        ))}
      </div>

      {/* Upload */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-4 p-5">
          <input ref={fileRef} type="file" accept=".xls,.xlsx" className="hidden"
            onChange={e => { setFile(e.target.files?.[0] ?? null); setAnalysis(null); setRecords([]); setDone(null); }} />
          <Button variant="outline" onClick={() => fileRef.current?.click()}>
            <Upload className="ml-2 h-4 w-4" /> {file ? file.name : "اختر ملف .xls / .xlsx"}
          </Button>
          <Button onClick={analyze} disabled={!file || busy !== null} className="bg-emerald-600 hover:bg-emerald-700">
            {busy === "analyze" ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Wand2 className="ml-2 h-4 w-4" />}
            تحليل الملف
          </Button>
          {analysis && <Badge className="bg-emerald-100 text-emerald-700">{sourceBadge} — ثقة {Math.round(analysis.confidence * 100)}%</Badge>}
          {analysis && <span className="text-xs text-muted-foreground">{analysis.sheetName} • {analysis.totalRecords} صف بيانات</span>}
        </CardContent>
      </Card>

      {analysis && (
        <>
          {/* Column mapping editor */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base"><Table2 className="h-4 w-4" /> تعيين الأعمدة</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {columns.map((c, i) => (
                <div key={i} className="flex items-center gap-3 rounded-lg border p-2">
                  <span className="w-8 text-center font-mono text-xs text-muted-foreground">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold" title={c.header}>{c.header || "(فارغ)"}</span>
                  <Badge className={`${ROLE_COLORS[c.role]} text-[10px]`}>{ROLE_LABELS[c.role]}</Badge>
                  <Select value={c.role} onValueChange={v => setRole(i, v as ColumnRole)}>
                    <SelectTrigger className="h-8 w-40 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {(Object.keys(ROLE_LABELS) as ColumnRole[]).map(r => (
                        <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button size="sm" variant="outline" onClick={repreview} disabled={busy !== null}>
                  {busy === "preview" ? <Loader2 className="ml-1 h-3 w-3 animate-spin" /> : <RefreshCw className="ml-1 h-3 w-3" />}
                  تحديث المعاينة
                </Button>
                {tab === "import" && (
                  <div className="flex items-center gap-2 text-sm">
                    <span>السنة:</span>
                    <input value={annee} onChange={e => setAnnee(e.target.value)} className="h-8 w-28 rounded-md border bg-background px-2 text-xs" />
                    <span>الفصل الافتراضي:</span>
                    <Select value={trimestre} onValueChange={setTrimestre}>
                      <SelectTrigger className="h-8 w-20 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">الفصل 1</SelectItem>
                        <SelectItem value="2">الفصل 2</SelectItem>
                        <SelectItem value="3">الفصل 3</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
                {tab === "export" && (
                  <div className="flex items-center gap-2 text-sm">
                    <span>السنة:</span>
                    <input value={annee} onChange={e => setAnnee(e.target.value)} className="h-8 w-28 rounded-md border bg-background px-2 text-xs" />
                    <span>الفصل:</span>
                    <Select value={trimestre} onValueChange={setTrimestre}>
                      <SelectTrigger className="h-8 w-20 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">الفصل 1</SelectItem>
                        <SelectItem value="2">الفصل 2</SelectItem>
                        <SelectItem value="3">الفصل 3</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Problems */}
          {problems.length > 0 && (
            <Card className="border-amber-300 bg-amber-50 dark:bg-amber-950/30">
              <CardContent className="space-y-1 p-4">
                {problems.slice(0, 6).map((p, i) => (
                  <p key={i} className="flex items-center gap-2 text-sm text-amber-800 dark:text-amber-200">
                    <AlertTriangle className="h-4 w-4 shrink-0" /> {p}
                  </p>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Preview */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">معاينة ({records.length} صف){markCols.length > 0 && ` — ${markCols.length} عمود علامات`}</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="p-2 text-right">#</th>
                    <th className="p-2 text-right">الاسم</th>
                    <th className="p-2 text-right">رقم</th>
                    <th className="p-2 text-right">فوج</th>
                    {markCols.map(c => <th key={c.index} className="p-2 text-center text-emerald-700">{c.subject ?? c.header}</th>)}
                    {remarkCols.map(c => <th key={c.index} className="p-2 text-center text-amber-700">ملاحظة</th>)}
                  </tr>
                </thead>
                <tbody>
                  {records.slice(0, 30).map(r => (
                    <tr key={r.rowIndex} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="p-2 text-muted-foreground">{r.rowIndex + 1}</td>
                      <td className="p-2 font-semibold">{r.name || "—"}</td>
                      <td className="p-2">{r.raqm || "—"}</td>
                      <td className="p-2">{[r.niveau, r.classe].filter(Boolean).join(" / ") || "—"}</td>
                      {markCols.map(c => {
                        const key = c.subject ?? c.header;
                        const v = r.marks[key];
                        return <td key={c.index} className={`p-2 text-center font-bold ${v === null ? "text-muted-foreground/40" : v !== undefined ? "text-emerald-700" : ""}`}>{v ?? "—"}</td>;
                      })}
                      {remarkCols.map(c => (
                        <td key={c.index} className="max-w-32 truncate p-2 text-center text-amber-700" title={Object.values(r.remarks)[0]}>
                          {Object.values(r.remarks)[0] ?? "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {records.length > 30 && <p className="p-3 text-center text-xs text-muted-foreground">…و {records.length - 30} صف آخر</p>}
            </CardContent>
          </Card>

          {/* Actions */}
          <div className="flex items-center gap-3">
            {tab === "import" ? (
              <Button onClick={confirmImport} disabled={busy !== null || problems.length > 0 || records.length === 0}
                className="bg-emerald-600 hover:bg-emerald-700">
                {busy === "import" ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="ml-2 h-4 w-4" />}
                تأكيد الاستيراد ({records.length} تلميذ)
              </Button>
            ) : (
              <Button onClick={confirmExport} disabled={busy !== null || markCols.length === 0}
                className="bg-emerald-600 hover:bg-emerald-700">
                {busy === "export" ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Download className="ml-2 h-4 w-4" />}
                تصدير العلامات إلى الملف
              </Button>
            )}
            {done && <span className="flex items-center gap-1 text-sm font-semibold text-emerald-600"><CheckCircle2 className="h-4 w-4" />{done}</span>}
          </div>
        </>
      )}
    </div>
  );
}
