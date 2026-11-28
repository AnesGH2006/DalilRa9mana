import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Sparkles, BookOpen, Printer } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const BASE = import.meta.env.BASE_URL;

export default function LessonPlanPage() {
  const { toast } = useToast();
  const [subject, setSubject] = useState("");
  const [classe, setClasse] = useState("");
  const [lesson, setLesson] = useState("");
  const [duration, setDuration] = useState("55");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState("");

  const generate = async () => {
    if (!subject.trim() || !classe.trim() || !lesson.trim()) {
      toast({ title: "أكمل الحقول المطلوبة", variant: "destructive" });
      return;
    }
    setBusy(true);
    setPlan("");
    try {
      const res = await fetch(`${BASE}api/lesson-plan`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject, classe, lesson,
          durationMinutes: Number(duration) || 55,
          objectives: notes || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "تعذر توليد الخطة");
      setPlan(data.plan ?? "");
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "تعذر توليد الخطة", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-4" dir="rtl">
      <div>
        <h1 className="text-xl font-extrabold flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-violet-500" /> مساعد تحضير الدرس
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          ولّد خطة درس كاملة بالذكاء الاصطناعي — أهداف، أنشطة، تقويم، وواجب — جاهزة للتطبيق في القسم.
        </p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-sm">بيانات الدرس</CardTitle></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>المادة</Label>
            <Input value={subject} onChange={e => setSubject(e.target.value)} placeholder="مثال: الرياضيات" />
          </div>
          <div className="space-y-1">
            <Label>القسم</Label>
            <Input value={classe} onChange={e => setClasse(e.target.value)} placeholder="مثال: 2AS" />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label>الدرس / الوحدة</Label>
            <Input value={lesson} onChange={e => setLesson(e.target.value)} placeholder="مثال: المعادلات من الدرجة الأولى" />
          </div>
          <div className="space-y-1">
            <Label>المدة (دقيقة)</Label>
            <Input type="number" value={duration} onChange={e => setDuration(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>ملاحظات أو أهداف خاصة (اختياري)</Label>
            <Input value={notes} onChange={e => setNotes(e.target.value)} placeholder="مثال: التركيز على التمارين التطبيقية" />
          </div>
          <div className="sm:col-span-2">
            <Button onClick={() => void generate()} disabled={busy} className="w-full gap-2">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {busy ? "جارٍ التوليد…" : "ولّد خطة الدرس"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {plan && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm flex items-center gap-2"><BookOpen className="w-4 h-4" /> الخطة المولّدة</CardTitle>
            <Button size="sm" variant="outline" onClick={() => window.print()} className="gap-1.5">
              <Printer className="w-3.5 h-3.5" /> طباعة
            </Button>
          </CardHeader>
          <CardContent>
            <div className="prose prose-sm max-w-none whitespace-pre-wrap leading-8 text-sm" dir="rtl">
              {plan}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
