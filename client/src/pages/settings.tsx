import { useState, useEffect, useCallback } from "react";
import { useLanguage } from "@/contexts/language-provider";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { School, User, Save, KeyRound, Sparkles, ArrowLeftRight, DatabaseBackup, Download, ChevronDown, ExternalLink } from "lucide-react";
import { ReviewForm } from "@/components/review-form";
import { useSchoolStage } from "@/hooks/use-school-stage";
import { SCHOOL_STAGE } from "@/lib/deployment";
import { GEMINI_OCR_MODELS, DEFAULT_GEMINI_OCR_MODEL } from "@shared/ai-models";
import type { AuthUser, SchoolInfo } from "@shared/types";

const BASE = import.meta.env.BASE_URL;

const PLAN_LABELS: Record<string, string> = {
  free: "الباقة المجانية",
  basic: "الأساسية (Basic)",
  pro: "المتقدمة (Pro)",
  staff: "الأستاذ / المشرف",
  parent: "ولي الأمر",
};

const STATUS_LABELS: Record<string, string> = {
  active: "فعّال",
  pending: "قيد الانتظار",
  suspended: "موقوف",
};

function subscriptionInfo(user: AuthUser | null | undefined) {
  if (!user) return null;
  const member = user.memberContext;
  const plan = member?.schoolSubscriptionPlan ?? user.subscriptionPlan ?? "free";
  const status = member ? (member.schoolSubscriptionStatus ?? "pending") : user.subscriptionStatus;
  const expiresAt = member?.schoolSubscriptionExpiresAt ?? user.subscriptionExpiresAt ?? null;
  const expires = expiresAt ? new Date(expiresAt).getTime() : null;
  const daysLeft = expires ? Math.max(0, Math.ceil((expires - Date.now()) / 86400000)) : null;
  const active = status === "active" && (expires === null || expires > Date.now());
  return { plan, status, expiresAt, daysLeft, active, memberRole: member?.role };
}

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.4 } },
  exit: { opacity: 0, y: -8, transition: { duration: 0.2 } },
};

const fieldVariants = {
  initial: { opacity: 0, x: -10 },
  animate: (i: number) => ({ opacity: 1, x: 0, transition: { delay: i * 0.06, duration: 0.35 } }),
};

export default function Settings() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);

  const [groqKey, setGroqKey] = useState("");
  const [hasGroqKey, setHasGroqKey] = useState(false);
  const [groqSource, setGroqSource] = useState<"personal" | "platform" | "none">("none");
  const [savingGroqKey, setSavingGroqKey] = useState(false);

  const [geminiKey, setGeminiKey] = useState("");
  const [hasGeminiKey, setHasGeminiKey] = useState(false);
  const [geminiSource, setGeminiSource] = useState<"personal" | "platform" | "none">("none");
  const [savingGeminiKey, setSavingGeminiKey] = useState(false);
  const [geminiModel, setGeminiModel] = useState(DEFAULT_GEMINI_OCR_MODEL);
  const [savingGeminiModel, setSavingGeminiModel] = useState(false);
  const [showKeyGuide, setShowKeyGuide] = useState(false);

  const [form, setForm] = useState({ nom: "", wilaya: "", commune: "", annee: "2026-2027", directeur: "", phone: "", supportPhone: "" });

  const [snapshots, setSnapshots] = useState<{ id: string; rowCount: number; createdAt: string }[]>([]);

  const { stage, stageConfigured, stageLoading, stageSaving, stageError, chooseStage } = useSchoolStage();
  const isSchoolOwner = Boolean(user && !user.memberContext && user.role !== "admin");

  const fetchSnapshots = useCallback(async () => {
    if (!isSchoolOwner) return;
    try {
      const res = await fetch(`${BASE}api/backup/snapshots`, { credentials: "include" });
      if (res.ok) {
        const d = await res.json();
        setSnapshots(d.snapshots ?? []);
      }
    } catch { /* ignore */ }
  }, [isSchoolOwner]);

  useEffect(() => { void fetchSnapshots(); }, [fetchSnapshots]);

  const downloadBackup = (url: string, fallbackName: string) => {
    fetch(`${BASE}${url}`, { credentials: "include" })
      .then(res => {
        if (!res.ok) throw new Error("download failed");
        return res.blob();
      })
      .then(blob => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = fallbackName;
        a.click();
        URL.revokeObjectURL(a.href);
      })
      .catch(() => toast({ title: "فشل تنزيل النسخة", variant: "destructive" }));
  };

  const fetchSchool = useCallback(async () => {
    const res = await fetch(`${BASE}api/school`, { credentials: "include" });
    if (res.ok) {
      const d: SchoolInfo = await res.json();
      if (d) setForm({ nom: d.nom, wilaya: d.wilaya, commune: d.commune, annee: d.annee, directeur: d.directeur ?? "", phone: d.phone ?? "", supportPhone: d.supportPhone ?? "" });
    }
  }, []);

  useEffect(() => { fetchSchool(); }, [fetchSchool]);

  useEffect(() => {
    if (user?.memberContext || user?.subscriptionPlan === "free" || (user?.role !== "admin" && user?.subscriptionStatus !== "active")) return;
    fetch(`${BASE}api/assistant/settings`, { credentials: "include" })
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data) {
          setHasGroqKey(Boolean(data.hasGroqApiKey));
          setHasGeminiKey(Boolean(data.hasGeminiApiKey));
          if (data.groqKeySource) setGroqSource(data.groqKeySource);
          if (data.geminiKeySource) setGeminiSource(data.geminiKeySource);
        }
      });
    fetch(`${BASE}api/assistant/gemini-model`, { credentials: "include" })
      .then(res => res.ok ? res.json() : null)
      .then(data => { if (data?.model) setGeminiModel(data.model); });
  }, [user]);

  const handleSave = async () => {
    if (!form.nom.trim() || !form.wilaya.trim() || !form.commune.trim() || !form.annee.trim()) {
      toast({ title: "يرجى ملء اسم المؤسسة والولاية والبلدية والسنة الدراسية", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${BASE}api/school`, {
        method: "PUT", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "تعذر حفظ معلومات المؤسسة");
      }
      toast({ title: t("settings.saved") });
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : "تعذر حفظ معلومات المؤسسة",
        variant: "destructive",
      });
    } finally { setSaving(false); }
  };

  const handleStageSwitch = async (next: "moyen" | "lycee") => {
    if (next === stage && stageConfigured) return;
    const ok = await chooseStage(next);
    if (ok) {
      toast({ title: next === "lycee" ? "تم التحويل إلى ثانوية" : "تم التحويل إلى متوسطة" });
      // Stage affects levels/filters app-wide — reload for a clean state.
      setTimeout(() => window.location.reload(), 900);
    } else {
      toast({ title: stageError || "تعذر تغيير المرحلة", variant: "destructive" });
    }
  };

  const schoolFields = [
    { key: "nom",      label: t("dashboard.schoolName"), placeholder: SCHOOL_STAGE === "lycee" ? "ثانوية..." : "متوسطة..." },
    { key: "wilaya",   label: t("dashboard.wilaya"),     placeholder: "ولاية..." },
    { key: "commune",  label: t("dashboard.commune"),    placeholder: "بلدية..." },
    { key: "annee",    label: t("dashboard.year"),       placeholder: "2026-2027" },
    { key: "directeur",label: t("settings.director"),   placeholder: "اسم المدير..." },
    { key: "phone",        label: t("settings.phone"),           placeholder: "0xxx..." },
    { key: "supportPhone", label: "رقم واتساب للدعم التقني",     placeholder: "213XXXXXXXXX (بدون +)" },
  ];

  const saveGroqKey = async () => {
    setSavingGroqKey(true);
    try {
      const res = await fetch(`${BASE}api/assistant/settings`, {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groqApiKey: groqKey }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر حفظ المفتاح");
      setHasGroqKey(Boolean(data.hasGroqApiKey));
      setGroqKey("");
      toast({ title: "تم حفظ مفتاح Groq بأمان" });
    } catch (error) { toast({ title: error instanceof Error ? error.message : "تعذر حفظ المفتاح", variant: "destructive" }); }
    finally { setSavingGroqKey(false); }
  };

  const saveGeminiKey = async () => {
    setSavingGeminiKey(true);
    try {
      const res = await fetch(`${BASE}api/assistant/settings`, {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ geminiApiKey: geminiKey }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر حفظ المفتاح");
      setHasGeminiKey(Boolean(data.hasGeminiApiKey));
      setGeminiKey("");
      toast({ title: "تم حفظ مفتاح Gemini بأمان" });
    } catch (error) { toast({ title: error instanceof Error ? error.message : "تعذر حفظ المفتاح", variant: "destructive" }); }
    finally { setSavingGeminiKey(false); }
  };

  const saveGeminiModel = async (model: string) => {
    setSavingGeminiModel(true);
    try {
      const res = await fetch(`${BASE}api/assistant/gemini-model`, {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر حفظ النموذج");
      setGeminiModel(model);
      toast({ title: "تم حفظ نموذج OCR" });
    } catch (error) { toast({ title: error instanceof Error ? error.message : "تعذر حفظ النموذج", variant: "destructive" }); }
    finally { setSavingGeminiModel(false); }
  };

  const canManageKeys = !user?.memberContext
    && (user?.role === "admin" || (user?.subscriptionPlan !== "free" && user?.subscriptionStatus === "active"));

  return (
    <motion.div variants={pageVariants} initial="initial" animate="animate" exit="exit"
      className="p-6 space-y-6 max-w-2xl mx-auto">

      <motion.h1 className="text-2xl font-bold" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}>
        {t("settings.title")}
      </motion.h1>

      {canManageKeys && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Groq key card */}
          <Card className="shadow-sm">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <KeyRound className="w-5 h-5" /> مفتاح Groq
                {groqSource === "platform" && (
                  <span className="ms-auto text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">مفعّل تلقائياً</span>
                )}
                {groqSource === "personal" && (
                  <span className="ms-auto text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">مفتاحك الخاص</span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">
                {groqSource === "platform"
                  ? "يعمل الآن بمفتاح المنصة — أضف مفتاحك الخاص من console.groq.com لتستخدم حصتك المستقلة."
                  : "من console.groq.com. يُحفظ مشفراً ولا يظهر لأي مستخدم آخر."}
              </p>
              <Label htmlFor="groq-api-key">مفتاح Groq {hasGroqKey ? "(محفوظ — أدخل مفتاحاً جديداً لتغييره)" : ""}</Label>
              <Input id="groq-api-key" type="password" autoComplete="off" placeholder="gsk_..." value={groqKey} onChange={e => setGroqKey(e.target.value)} dir="ltr" />
              <Button onClick={saveGroqKey} disabled={savingGroqKey || !groqKey.trim()} className="gap-2 w-full">
                <KeyRound className="w-4 h-4" /> {savingGroqKey ? "جارٍ الحفظ..." : "حفظ مفتاح Groq"}
              </Button>
            </CardContent>
          </Card>

          {/* Gemini key card */}
          <Card className="shadow-sm">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="w-5 h-5" /> مفتاح Gemini
                {geminiSource === "platform" && (
                  <span className="ms-auto text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">مفعّل تلقائياً</span>
                )}
                {geminiSource === "personal" && (
                  <span className="ms-auto text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">مفتاحك الخاص</span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">
                {geminiSource === "platform"
                  ? "يعمل الآن بمفتاح المنصة — أضف مفتاحك الخاص من Google AI Studio لتستخدم حصتك المستقلة."
                  : "من aistudio.google.com. يُستخدم لتحسين دقة استخراج البيانات بالـ OCR."}
              </p>
              <Label htmlFor="gemini-api-key">مفتاح Gemini {hasGeminiKey ? "(محفوظ — أدخل مفتاحاً جديداً لتغييره)" : ""}</Label>
              <Input id="gemini-api-key" type="password" autoComplete="off" placeholder="AIza..." value={geminiKey} onChange={e => setGeminiKey(e.target.value)} dir="ltr" />
              <Button onClick={saveGeminiKey} disabled={savingGeminiKey || !geminiKey.trim()} className="gap-2 w-full">
                <Sparkles className="w-4 h-4" /> {savingGeminiKey ? "جارٍ الحفظ..." : "حفظ مفتاح Gemini"}
              </Button>
              <div className="pt-2 border-t space-y-1.5">
                <Label className="text-xs">نموذج OCR (Gemini Vision)</Label>
                <Select
                  value={geminiModel}
                  onValueChange={v => { void saveGeminiModel(v); }}
                  disabled={savingGeminiModel || user?.role !== "admin"}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GEMINI_OCR_MODELS.map(m => (
                      <SelectItem key={m.id} value={m.id}>
                        <span className="flex flex-col">
                          <span className="font-semibold">{m.label}</span>
                          <span className="text-[10px] text-muted-foreground">{m.hint}</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {user?.role !== "admin" && (
                  <p className="text-[10px] text-muted-foreground">تغيير النموذج متاح للمشرف فقط — يُطبَّق على كل المستخدمين.</p>
                )}
                {savingGeminiModel && <p className="text-[10px] text-muted-foreground">جارٍ الحفظ…</p>}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {canManageKeys && (
        <Card className="shadow-sm">
          <button
            type="button"
            onClick={() => setShowKeyGuide(v => !v)}
            className="w-full flex items-center justify-between px-6 py-4 text-start"
          >
            <span className="font-bold text-sm flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-500" /> كيف أحصل على مفاتيح API الخاصة بي؟
            </span>
            <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${showKeyGuide ? "rotate-180" : ""}`} />
          </button>
          {showKeyGuide && (
            <CardContent className="pt-0 space-y-5 text-sm">
              <div className="rounded-xl border p-4 space-y-2">
                <p className="font-bold text-emerald-700 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" /> مفتاح Gemini (للاستخدام المستقل)
                </p>
                <ol className="list-decimal ps-5 space-y-1.5 text-xs text-muted-foreground">
                  <li>افتح <a href="https://aistudio.google.com" target="_blank" rel="noreferrer" className="text-blue-600 underline inline-flex items-center gap-0.5">aistudio.google.com <ExternalLink className="w-3 h-3" /></a> — سجّل دخولك بحساب Google (أنشئ حساب Gmail مجاناً إن لم يكن لديك).</li>
                  <li>اضغط على <b>Get API key</b> في القائمة ثم <b>Create API key</b>.</li>
                  <li>اختر مشروع Google Cloud أو اتركه الافتراضي.</li>
                  <li>انسخ المفتاح (يبدأ بـ <code dir="ltr">AIza...</code>) والصقه في حقل «مفتاح Gemini» أعلاه.</li>
                </ol>
                <p className="text-[10px] text-muted-foreground">مجاني — الحد اليومي ~1500 طلب للمشاريع الجديدة. يُستخدم لقراءة صور كشوف الدرجات (OCR).</p>
              </div>
              <div className="rounded-xl border p-4 space-y-2">
                <p className="font-bold text-sky-700 flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4" /> مفتاح Groq (للمساعد الذكي)</p>
                <ol className="list-decimal ps-5 space-y-1.5 text-xs text-muted-foreground">
                  <li>افتح <a href="https://console.groq.com" target="_blank" rel="noreferrer" className="text-blue-600 underline inline-flex items-center gap-0.5">console.groq.com <ExternalLink className="w-3 h-3" /></a> وسجّل الدخول (Google أو email).</li>
                  <li>من القائمة اختر <b>API Keys</b> ثم <b>Create API Key</b>.</li>
                  <li>انسخ المفتاح (يبدأ بـ <code dir="ltr">gsk_...</code>) والصقه في حقل «مفتاح Groq» أعلاه.</li>
                </ol>
                <p className="text-[10px] text-muted-foreground">مجاني بسخاء — مستخدم في مساعد الدروس الذكي والدردشة.</p>
              </div>
              <p className="text-[10px] text-muted-foreground border-t pt-3">
                ملاحظة: حسابك الجديد يعمل فوراً بمفاتيح المنصة (شارة «مفعّل تلقائياً») — المفاتيح الخاصة اختيارية وتعطيك حصة مستقلة عن باقي المستخدمين.
              </p>
            </CardContent>
          )}
        </Card>
      )}

      {/* Backup card — school owners only */}
      {isSchoolOwner && (
        <motion.div initial={{ opacity: 0, y: 20, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.08 }}>
          <Card className="shadow-sm">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <DatabaseBackup className="w-5 h-5 text-emerald-600" /> النسخ الاحتياطي
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">
                نسخة احتياطية تلقائية تُنشأ أسبوعياً (تحتفظ بآخر 4 لقطات) تشمل التلاميذ والدرجات والغيابات وبيانات المؤسسة.
              </p>
              <Button
                variant="outline"
                className="gap-2 w-full"
                onClick={() => downloadBackup("api/backup/export", `backup-${new Date().toISOString().slice(0, 10)}.json`)}
              >
                <Download className="w-4 h-4" /> تحميل نسخة احتياطية كاملة الآن (JSON)
              </Button>
              {snapshots.length > 0 && (
                <div className="border-t pt-3 space-y-1.5">
                  <p className="text-xs font-bold text-muted-foreground">اللقطات التلقائية</p>
                  {snapshots.map(s => (
                    <div key={s.id} className="flex items-center justify-between text-xs rounded-lg px-2 py-1.5 hover:bg-muted/50">
                      <span>{new Date(s.createdAt).toLocaleDateString("ar-DZ")} · {new Date(s.createdAt).toLocaleTimeString("ar-DZ", { hour: "2-digit", minute: "2-digit" })}</span>
                      <button
                        className="text-blue-600 hover:underline font-semibold"
                        onClick={() => downloadBackup(`api/backup/snapshots/${s.id}`, `auto-backup-${s.createdAt.slice(0, 10)}.json`)}
                      >
                        تنزيل
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* School info card */}
      <motion.div initial={{ opacity: 0, y: 20, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.1 }}>
        <Card className="shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <motion.div className="w-8 h-8 rounded-lg bg-blue-500 flex items-center justify-center"
                whileHover={{ rotate: 8, scale: 1.1 }}>
                <School className="w-4 h-4 text-white" />
              </motion.div>
              {t("settings.title")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {schoolFields.map((f, i) => (
                <motion.div key={f.key} className="space-y-1.5" custom={i} variants={fieldVariants} initial="initial" animate="animate">
                  <Label htmlFor={f.key}>{f.label}</Label>
                  <Input id={f.key} placeholder={f.placeholder}
                    value={(form as any)[f.key]}
                    onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))}
                    className="transition-shadow focus:shadow-md"
                  />
                </motion.div>
              ))}
            </div>
            <motion.div className="mt-6" whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }}>
              <Button onClick={handleSave} disabled={saving} className="w-full gap-2">
                {saving ? (
                  <motion.div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full"
                    animate={{ rotate: 360 }} transition={{ duration: 0.8, repeat: Infinity, ease: "linear" }} />
                ) : <Save className="w-4 h-4" />}
                {saving ? "جارٍ الحفظ..." : t("dashboard.save")}
              </Button>
            </motion.div>
          </CardContent>
        </Card>
      </motion.div>

      {/* School stage switcher — owners only */}
      {isSchoolOwner && (
        <motion.div initial={{ opacity: 0, y: 20, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.15 }}>
          <Card className="shadow-sm">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <div className="w-8 h-8 rounded-lg bg-teal-500 flex items-center justify-center">
                  <ArrowLeftRight className="w-4 h-4 text-white" />
                </div>
                مرحلة المؤسسة
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">
                حوّل بين <b>متوسطة (CEM)</b> — المستويات 1AM إلى 4AM — و<b>ثانوي (Lycée)</b> — المستويات 1AS إلى 3AS.
                {stageConfigured && stage && <> المرحلة الحالية: <b>{stage === "lycee" ? "ثانوي" : "متوسطة"}</b>.</>}
              </p>
              <div className="grid grid-cols-2 gap-3">
                {([
                  { key: "moyen" as const, label: "متوسطة", sub: "CEM · 1AM–4AM" },
                  { key: "lycee" as const, label: "ثانوي", sub: "Lycée · 1AS–3AS" },
                ]).map(opt => {
                  const active = stageConfigured && stage === opt.key;
                  return (
                    <motion.button
                      key={opt.key}
                      type="button"
                      whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }}
                      disabled={stageLoading || stageSaving}
                      onClick={() => void handleStageSwitch(opt.key)}
                      className={`rounded-xl border-2 p-4 text-center transition-colors ${
                        active
                          ? "border-teal-500 bg-teal-50 dark:bg-teal-950/40"
                          : "border-border hover:border-teal-400/60 bg-muted/30"
                      } ${stageSaving || stageLoading ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
                    >
                      <p className={`font-extrabold ${active ? "text-teal-600 dark:text-teal-400" : "text-foreground"}`}>{opt.label}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5" dir="ltr">{opt.sub}</p>
                      {active && <p className="text-[10px] font-bold text-teal-600 dark:text-teal-400 mt-1">✓ المرحلة الحالية</p>}
                    </motion.button>
                  );
                })}
              </div>
              {stageSaving && <p className="text-xs text-muted-foreground text-center">جارٍ حفظ المرحلة…</p>}
              <p className="text-[10px] text-muted-foreground text-center leading-relaxed">
                لا يمكن تغيير المرحلة بعد إضافة التلاميذ — يجب أن يكون التبديل قبل استيراد قائمة التلاميذ.
              </p>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Account card */}
      <motion.div initial={{ opacity: 0, y: 20, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.2 }}>
        <Card className="shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <div className="w-8 h-8 rounded-lg bg-violet-500 flex items-center justify-center">
                <User className="w-4 h-4 text-white" />
              </div>
              {t("settings.account")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {user && (() => {
              const sub = subscriptionInfo(user);
              return (
                <>
                  <div className="flex items-center gap-4 p-4 rounded-xl bg-muted/50">
                    {user.profileImageUrl ? (
                      <img src={user.profileImageUrl} className="w-12 h-12 rounded-full" alt="" />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-violet-500 flex items-center justify-center text-xl font-bold text-white">
                        {(user.firstName?.[0] || user.email?.[0] || "?").toUpperCase()}
                      </div>
                    )}
                    <div>
                      <p className="font-semibold">
                        {user.firstName ? `${user.firstName} ${user.lastName ?? ""}`.trim() : "—"}
                      </p>
                      <p className="text-sm text-muted-foreground">{user.email}</p>
                    </div>
                  </div>
                  {sub && (
                    <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                      <div className="p-3 rounded-xl bg-muted/40">
                        <p className="text-[11px] text-muted-foreground">نوع الاشتراك</p>
                        <p className="text-sm font-bold">{PLAN_LABELS[sub.plan] ?? sub.plan}</p>
                      </div>
                      <div className="p-3 rounded-xl bg-muted/40">
                        <p className="text-[11px] text-muted-foreground">الحالة</p>
                        <p className={`text-sm font-bold ${sub.active ? "text-green-600" : "text-amber-600"}`}>
                          {sub.active ? "فعّال" : STATUS_LABELS[sub.status] ?? sub.status}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-muted/40">
                        <p className="text-[11px] text-muted-foreground">الأيام المتبقية</p>
                        <p className="text-sm font-bold" dir="ltr">
                          {sub.daysLeft === null ? "—" : sub.daysLeft > 0 ? `${sub.daysLeft} يوم` : "منتهي"}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-muted/40">
                        <p className="text-[11px] text-muted-foreground">تاريخ الانتهاء</p>
                        <p className="text-sm font-bold" dir="ltr">
                          {sub.expiresAt ? new Date(sub.expiresAt).toLocaleDateString("ar-DZ") : "—"}
                        </p>
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
            <p className="text-xs text-muted-foreground mt-3">
              تسجيل الدخول عبر Google. لتغيير البيانات الشخصية، قم بتعديل ملفك الشخصي على Google.
            </p>
          </CardContent>
        </Card>
      </motion.div>

      {/* Platform review */}
      <motion.div initial={{ opacity: 0, y: 20, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.3 }}>
        <ReviewForm />
      </motion.div>
    </motion.div>
  );
}