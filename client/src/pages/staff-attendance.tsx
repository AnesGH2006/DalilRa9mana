import { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CalendarCheck, ChevronLeft, ChevronRight, UserCheck, UserX, Clock } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const BASE = import.meta.env.BASE_URL;

interface Member { id: string; name: string; role: string; }
interface Record_ { id: string; memberId: string; memberName: string; memberRole: string; date: string; status: string; note: string | null; }

const ROLE_LABELS: Record<string, string> = {
  teacher: "أستاذ", supervisor: "مشرف", counselor: "مستشار", parent: "ولي أمر", admin: "إدارة",
};
const STATUS_META = {
  present: { label: "حاضر", cls: "bg-emerald-100 text-emerald-700", icon: UserCheck },
  late: { label: "متأخر", cls: "bg-amber-100 text-amber-700", icon: Clock },
  absent: { label: "غائب", cls: "bg-red-100 text-red-600", icon: UserX },
} as const;

export default function StaffAttendancePage() {
  const { toast } = useToast();
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [members, setMembers] = useState<Member[]>([]);
  const [records, setRecords] = useState<Record_[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, aRes] = await Promise.all([
        fetch(`${BASE}api/members`, { credentials: "include" }),
        fetch(`${BASE}api/staff-attendance?date=${date}`, { credentials: "include" }),
      ]);
      if (mRes.ok) {
        const rows = await mRes.json();
        setMembers(rows.filter((m: any) => m.role !== "parent").map((m: any) => ({ id: m.id, name: m.name, role: m.role })));
      }
      if (aRes.ok) setRecords(await aRes.json());
    } finally { setLoading(false); }
  }, [date]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const recordFor = (memberId: string) => records.find(r => r.memberId === memberId);

  const setStatus = async (m: Member, status: string) => {
    setSaving(m.id);
    try {
      const res = await fetch(`${BASE}api/staff-attendance`, {
        method: "PUT", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId: m.id, memberName: m.name, memberRole: m.role, date, status }),
      });
      if (!res.ok) throw new Error();
      const row = await res.json();
      setRecords(prev => {
        const idx = prev.findIndex(r => r.memberId === m.id);
        if (idx >= 0) { const next = [...prev]; next[idx] = row; return next; }
        return [...prev, row];
      });
    } catch { toast({ title: "فشل الحفظ", variant: "destructive" }); }
    finally { setSaving(null); }
  };

  const shiftDay = (d: number) => {
    const dt = new Date(date); dt.setDate(dt.getDate() + d);
    setDate(dt.toISOString().slice(0, 10));
  };

  const present = records.filter(r => r.status === "present").length;
  const late = records.filter(r => r.status === "late").length;
  const absent = records.filter(r => r.status === "absent").length;

  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="p-6 space-y-5 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <CalendarCheck className="w-6 h-6 text-emerald-600" /> حضور الطاقم
        </h1>
        <p className="text-sm text-muted-foreground mt-0.5">تسجيل حضور الأساتذة والإداريين يومياً</p>
      </div>

      {/* Date navigator */}
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" onClick={() => shiftDay(-1)}><ChevronRight className="w-4 h-4" /></Button>
        <Input type="date" value={date} onChange={e => setDate(e.target.value)} className="w-44 text-center" />
        <Button variant="outline" size="icon" onClick={() => shiftDay(1)}><ChevronLeft className="w-4 h-4" /></Button>
        <Button variant="ghost" size="sm" onClick={() => setDate(new Date().toISOString().slice(0, 10))}>اليوم</Button>
        <div className="ms-auto flex gap-3 text-xs">
          <span className="text-emerald-600 font-bold">حاضر {present}</span>
          <span className="text-amber-600 font-bold">متأخر {late}</span>
          <span className="text-red-500 font-bold">غائب {absent}</span>
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-16 rounded-xl bg-muted animate-pulse" />)}</div>
      ) : members.length === 0 ? (
        <Card className="border-dashed"><CardContent className="py-14 text-center text-muted-foreground">
          <CalendarCheck className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="font-semibold">لا يوجد طاقم بعد</p>
          <p className="text-xs mt-1">أضف أساتذة وموظفين من صفحة «الأعضاء» أولاً</p>
        </CardContent></Card>
      ) : (
        <div className="space-y-2">
          {members.map((m, i) => {
            const rec = recordFor(m.id);
            const status = rec?.status ?? "present";
            return (
              <motion.div key={m.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.03 }}>
                <Card>
                  <CardContent className="py-3 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white font-bold text-sm shrink-0">
                      {m.name.charAt(0)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm truncate">{m.name}</p>
                      <p className="text-[10px] text-muted-foreground">{ROLE_LABELS[m.role] ?? m.role}</p>
                    </div>
                    <div className="flex gap-1.5">
                      {(["present", "late", "absent"] as const).map(s => {
                        const meta = STATUS_META[s];
                        const active = status === s;
                        return (
                          <button
                            key={s}
                            disabled={saving === m.id}
                            onClick={() => setStatus(m, s)}
                            className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                              active ? meta.cls + " ring-2 ring-offset-1 ring-current" : "bg-muted/50 text-muted-foreground hover:bg-muted"
                            }`}
                          >
                            <meta.icon className="w-3.5 h-3.5" /> {meta.label}
                          </button>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}
