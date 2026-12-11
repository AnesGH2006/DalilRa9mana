import { useState, useEffect, useCallback } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { X, ChevronRight, ChevronLeft, Play, Sparkles } from "lucide-react";

const TOUR_KEY = "dalil.app_tour_done";

interface TourStep {
  href: string;
  title: string;
  desc: string;
  tips?: string[];
}

const STEPS: TourStep[] = [
  {
    href: "/",
    title: "لوحة التحكم",
    desc: "نقطة انطلاقك — إحصائيات سريعة، روابط مختصرة، قائمة البداية، وآخر الإعلانات.",
    tips: ["اختر صفحاتك المفضلة كروابط سريعة من زر «تخصيص»", "حمّل بيانات تجريبية من هنا لو حسابك جديد"],
  },
  {
    href: "/students",
    title: "التلاميذ",
    desc: "قائمة كل تلاميذك — بحث، إضافة يدوية، وبيانات كل تلميذ (مستوى، قسم، ولي الأمر).",
    tips: ["من هنا تقدر تفتح بطاقة التلميذ القابلة للطباعة"],
  },
  {
    href: "/import",
    title: "الاستيراد",
    desc: "ارفع ملفات Excel جاهزة — حمّل القالب أولاً، املأه، ثم اسحبه هنا.",
    tips: ["زر «حمّل قالب Excel» يعطيك ملف جاهز بالأعمدة الصحيحة"],
  },
  {
    href: "/upload-grades-ocr",
    title: "OCR — استخراج بالذكاء الاصطناعي",
    desc: "صوّر كشف الدرجات أو الغيابات — الذكاء الاصطناعي يقرأه ويعبي الجدول، وأنت تراجع قبل الحفظ.",
    tips: ["اتبع نصائح التصوير لنتائج أدق", "عمود «التقدير» يتعبى تلقائياً من الدرجة أو تعدّله يدوياً"],
  },
  {
    href: "/results",
    title: "النتائج",
    desc: "الدرجات والمعدلات لكل الفصول — اضغط على معدل أي تلميذ لتفصيل مواده وتقديراته.",
  },
  {
    href: "/councils",
    title: "مجالس الأقسام",
    desc: "تحليل شامل لكل قسم: التوزيع، المتفوقون، أغلى المغainers — مع تصدير PowerPoint.",
  },
  {
    href: "/absences",
    title: "الغيابات",
    desc: "سجّل الغيابات مبررة/غير مبررة وتابع الإحصائيات لكل تلميذ وقسم.",
  },
  {
    href: "/timetable",
    title: "جدول الأقسام",
    desc: "أنشئ جدول الحصص الأسبوعي لكل قسم — يظهر للتلاميذ والأساتذة.",
  },
  {
    href: "/announcements",
    title: "الإعلانات",
    desc: "انشر إعلانات للكل أو للأولياء أو الأساتذة — مع إمكانية التثبيت.",
  },
  {
    href: "/whatsapp",
    title: "واتساب وأولياء الأمور",
    desc: "أرسل إشعارات للأولياء: غياب ابنهم، درجات جديدة، إعلانات.",
  },
  {
    href: "/settings",
    title: "الإعدادات",
    desc: "بيانات المؤسسة، مفاتيح API (Gemini/Groq)، واختيار نموذج OCR.",
  },
  {
    href: "/",
    title: "أنت جاهز! 🎓",
    desc: "استكشف القائمة الجانبية — كل قسم له صفحاته الفرعية. بالتوفيق!",
  },
];

export function AppTour({ autoStart = true }: { autoStart?: boolean }) {
  const [, navigate] = useLocation();
  const [step, setStep] = useState(-1);

  useEffect(() => {
    if (!autoStart) return;
    try {
      if (!localStorage.getItem(TOUR_KEY)) {
        const t = setTimeout(() => setStep(0), 1200);
        return () => clearTimeout(t);
      }
    } catch { /* ignore */ }
  }, [autoStart]);

  const go = useCallback((i: number) => {
    if (i < 0 || i >= STEPS.length) { finish(); return; }
    const s = STEPS[i]!;
    setStep(i);
    navigate(s.href);
    window.scrollTo({ top: 0 });
  }, [navigate]);

  const finish = useCallback(() => {
    try { localStorage.setItem(TOUR_KEY, "1"); } catch { /* ignore */ }
    setStep(-1);
  }, []);

  // expose restart
  useEffect(() => {
    (window as any).__startAppTour = () => setStep(0);
    return () => { delete (window as any).__startAppTour; };
  }, []);

  if (step < 0) return null;
  const s = STEPS[step]!;
  const isLast = step === STEPS.length - 1;

  return (
    <AnimatePresence>
      <motion.div
        key={step}
        initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }}
        transition={{ duration: 0.25 }}
        className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[130] w-[min(92vw,480px)]"
        dir="rtl"
      >
        <div className="rounded-2xl bg-slate-900 text-white shadow-2xl border border-slate-700 overflow-hidden">
          {/* Progress */}
          <div className="h-1 bg-slate-700">
            <div className="h-full bg-gradient-to-l from-blue-400 to-violet-500 transition-all duration-300"
              style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
          </div>
          <div className="p-5">
            <div className="flex items-start justify-between gap-3 mb-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span className="text-[11px] text-slate-400 font-mono">{step + 1} / {STEPS.length}</span>
              </div>
              <button onClick={finish} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <h3 className="text-lg font-extrabold mb-1.5">{s.title}</h3>
            <p className="text-sm text-slate-300 leading-6 mb-3">{s.desc}</p>
            {s.tips && s.tips.length > 0 && (
              <ul className="space-y-1 mb-4">
                {s.tips.map((t, i) => (
                  <li key={i} className="text-xs text-slate-400 flex gap-1.5">
                    <span className="text-blue-400">•</span>{t}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" className="text-slate-300 hover:text-white hover:bg-slate-800"
                onClick={() => go(step - 1)} disabled={step === 0}>
                <ChevronRight className="w-4 h-4 ml-1" /> السابق
              </Button>
              <div className="flex-1" />
              <Button size="sm" variant="ghost" className="text-slate-400 hover:text-white hover:bg-slate-800" onClick={finish}>
                تخطي الجولة
              </Button>
              <Button size="sm" onClick={() => go(step + 1)} className="bg-blue-600 hover:bg-blue-500 gap-1">
                {isLast ? "ابدأ الاستكشاف" : "التالي"} <ChevronLeft className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

// Small button to restart the tour — drop anywhere
export function TourRestartButton() {
  return (
    <button
      onClick={() => (window as any).__startAppTour?.()}
      className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition"
    >
      <Play className="w-3.5 h-3.5" /> أعد الجولة التعريفية
    </button>
  );
}
