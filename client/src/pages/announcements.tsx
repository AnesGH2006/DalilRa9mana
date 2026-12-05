import { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Megaphone, Plus, Trash2, Pin, AlertTriangle, Send, Users, GraduationCap, Heart } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";

const BASE = import.meta.env.BASE_URL;

interface Announcement {
  id: string; title: string; body: string;
  priority: "pinned" | "urgent" | "normal";
  audience: string; authorName: string | null; createdAt: string;
}

const PRIORITY_STYLE: Record<string, { label: string; cls: string; icon: React.ElementType }> = {
  pinned: { label: "مثبت", cls: "bg-violet-100 text-violet-700", icon: Pin },
  urgent: { label: "عاجل", cls: "bg-red-100 text-red-600", icon: AlertTriangle },
  normal: { label: "عام", cls: "bg-slate-100 text-slate-600", icon: Megaphone },
};

const AUDIENCE_LABELS: Record<string, { label: string; icon: React.ElementType }> = {
  all: { label: "الكل", icon: Users },
  students: { label: "التلاميذ", icon: GraduationCap },
  parents: { label: "الأولياء", icon: Heart },
  staff: { label: "الطاقم", icon: Users },
};

export default function AnnouncementsPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const canPost = !user?.memberContext || ["owner", "admin", "director"].includes(user.memberContext.role ?? "");
  const [items, setItems] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [priority, setPriority] = useState("normal");
  const [audience, setAudience] = useState("all");
  const [saving, setSaving] = useState(false);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${BASE}api/announcements`, { credentials: "include" });
      if (res.ok) setItems(await res.json());
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const post = async () => {
    if (!title.trim()) { toast({ title: "العنوان مطلوب", variant: "destructive" }); return; }
    setSaving(true);
    try {
      const res = await fetch(`${BASE}api/announcements`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, body, priority, audience }),
      });
      if (!res.ok) throw new Error();
      setTitle(""); setBody(""); setPriority("normal"); setAudience("all"); setShowForm(false);
      toast({ title: "تم نشر الإعلان" });
      fetchAll();
    } catch { toast({ title: "فشل النشر", variant: "destructive" }); }
    finally { setSaving(false); }
  };

  const remove = async (id: string) => {
    const res = await fetch(`${BASE}api/announcements/${id}`, { method: "DELETE", credentials: "include" });
    if (res.ok) { setItems(v => v.filter(i => i.id !== id)); toast({ title: "تم الحذف" }); }
  };

  const sorted = [...items].sort((a, b) => {
    const rank = { pinned: 0, urgent: 1, normal: 2 };
    return (rank[a.priority as keyof typeof rank] ?? 2) - (rank[b.priority as keyof typeof rank] ?? 2);
  });

  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="p-6 space-y-5 max-w-4xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Megaphone className="w-6 h-6 text-violet-500" /> لوحة الإعلانات
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">إعلانات المؤسسة — تظهر للجميع</p>
        </div>
        {canPost && (
          <Button onClick={() => setShowForm(v => !v)} className="gap-2 bg-violet-600 hover:bg-violet-700">
            <Plus className="w-4 h-4" /> إعلان جديد
          </Button>
        )}
      </div>

      {showForm && canPost && (
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="border-violet-200">
            <CardContent className="pt-5 space-y-3">
              <Input placeholder="عنوان الإعلان *" value={title} onChange={e => setTitle(e.target.value)} className="font-bold" />
              <Textarea placeholder="نص الإعلان..." value={body} onChange={e => setBody(e.target.value)} rows={3} />
              <div className="flex gap-2 flex-wrap">
                <Select value={priority} onValueChange={setPriority}>
                  <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="normal">عام</SelectItem>
                    <SelectItem value="pinned">مثبت</SelectItem>
                    <SelectItem value="urgent">عاجل</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={audience} onValueChange={setAudience}>
                  <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(AUDIENCE_LABELS).map(([k, v]) => (
                      <SelectItem key={k} value={k}>{v.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button onClick={post} disabled={saving} className="gap-2 ms-auto bg-violet-600 hover:bg-violet-700">
                  <Send className="w-4 h-4" /> {saving ? "جارٍ النشر..." : "نشر"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {loading ? (
        <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-24 rounded-2xl bg-muted animate-pulse" />)}</div>
      ) : sorted.length === 0 ? (
        <Card className="border-dashed"><CardContent className="py-14 text-center text-muted-foreground">
          <Megaphone className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="font-semibold">لا توجد إعلانات بعد</p>
          <p className="text-xs mt-1">كن أول من ينشر إعلاناً للمؤسسة</p>
        </CardContent></Card>
      ) : (
        <div className="space-y-3">
          {sorted.map((a, i) => {
            const p = PRIORITY_STYLE[a.priority] ?? PRIORITY_STYLE.normal!;
            const au = AUDIENCE_LABELS[a.audience] ?? AUDIENCE_LABELS.all!;
            return (
              <motion.div key={a.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <Card className={`overflow-hidden ${a.priority === "urgent" ? "border-red-300" : a.priority === "pinned" ? "border-violet-300" : ""}`}>
                  <CardContent className="py-4">
                    <div className="flex items-start gap-3">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${p.cls}`}>
                        <p.icon className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-bold">{a.title}</h3>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${p.cls}`}>{p.label}</span>
                          <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                            <au.icon className="w-3 h-3" />{au.label}
                          </span>
                        </div>
                        {a.body && <p className="text-sm text-muted-foreground mt-1 whitespace-pre-wrap">{a.body}</p>}
                        <p className="text-[10px] text-muted-foreground mt-2">
                          {a.authorName ?? "الإدارة"} · {new Date(a.createdAt).toLocaleDateString("ar-DZ")} {new Date(a.createdAt).toLocaleTimeString("ar-DZ", { hour: "2-digit", minute: "2-digit" })}
                        </p>
                      </div>
                      {canPost && (
                        <button onClick={() => remove(a.id)} className="text-muted-foreground hover:text-red-500 p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors shrink-0">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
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
