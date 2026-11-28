import { useEffect, useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, UserX, CheckCircle2 } from "lucide-react";

const BASE = import.meta.env.BASE_URL;

interface MissingStudent { id: string; nomPrenom: string; sexe?: string | null; }
interface MissingResponse { total: number; graded: number; missing: number; students: MissingStudent[]; }

export default function MissingGradesPage() {
  const [classes, setClasses] = useState<string[]>([]);
  const [classe, setClasse] = useState("");
  const [trimestre, setTrimestre] = useState("1");
  const [annee, setAnnee] = useState("");
  const [data, setData] = useState<MissingResponse | null>(null);
  const [loading, setLoading] = useState(false);

  // Load distinct classes from the students list.
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${BASE}api/students?limit=500`, { credentials: "include" });
        if (!res.ok) return;
        const body = await res.json();
        const list: any[] = body.students ?? body ?? [];
        const set = new Set<string>();
        for (const s of list) if (s.classe) set.add(String(s.classe));
        const sorted = [...set].sort((a, b) => a.localeCompare(b, "ar"));
        setClasses(sorted);
        setClasse(prev => prev || sorted[0] || "");
      } catch { /* ignore */ }
    })();
  }, []);

  useEffect(() => {
    if (!classe) return;
    setLoading(true);
    const params = new URLSearchParams({ classe, trimestre });
    if (annee) params.set("annee", annee);
    fetch(`${BASE}api/grades/missing?${params}`, { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [classe, trimestre, annee]);

  const pct = useMemo(() => {
    if (!data || !data.total) return 0;
    return Math.round((data.graded / data.total) * 100);
  }, [data]);

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-4" dir="rtl">
      <div>
        <h1 className="text-xl font-extrabold flex items-center gap-2">
          <UserX className="w-5 h-5 text-amber-500" /> تتبع الدرجات الناقصة
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          اعرف أي تلاميذ القسم لم تُسجّل لهم أي درجة بعد في الفصل المحدد.
        </p>
      </div>

      <Card>
        <CardContent className="pt-4 flex flex-wrap gap-3 items-center">
          <Select value={classe} onValueChange={setClasse}>
            <SelectTrigger className="w-40"><SelectValue placeholder="القسم" /></SelectTrigger>
            <SelectContent>
              {classes.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={trimestre} onValueChange={setTrimestre}>
            <SelectTrigger className="w-36"><SelectValue placeholder="الفصل" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="1">الفصل الأول</SelectItem>
              <SelectItem value="2">الفصل الثاني</SelectItem>
              <SelectItem value="3">الفصل الثالث</SelectItem>
            </SelectContent>
          </Select>
          {data && (
            <div className="ms-auto text-sm font-bold flex items-center gap-2">
              {data.missing === 0
                ? <><CheckCircle2 className="w-4 h-4 text-emerald-500" /> كل التلاميذ مُقيّمون ({pct}%)</>
                : <><UserX className="w-4 h-4 text-amber-500" /> {data.missing} من {data.total} بدون درجة ({pct}% مكتمل)</>}
            </div>
          )}
        </CardContent>
      </Card>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : data && data.students.length > 0 ? (
        <Card>
          <CardContent className="pt-4">
            <div className="divide-y">
              {data.students.map(s => (
                <div key={s.id} className="py-2.5 flex items-center gap-3">
                  <span className="w-8 h-8 rounded-full bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center text-xs font-bold">
                    {(s.nomPrenom || "؟")[0]}
                  </span>
                  <span className="font-semibold text-sm">{s.nomPrenom}</span>
                  <span className="text-[11px] text-muted-foreground ms-auto">لا توجد درجة هذا الفصل</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : data ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">
          <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
          لا تلاميذ ناقصين في هذا القسم والفصل.
        </CardContent></Card>
      ) : null}
    </div>
  );
}
