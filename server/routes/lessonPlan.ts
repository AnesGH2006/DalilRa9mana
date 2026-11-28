/**
 * POST /api/lesson-plan — AI lesson-plan generator for teachers.
 * Body: { subject, classe, lesson, durationMinutes?, objectives? }
 * Uses the user's Groq key (same as the assistant).
 */
import { Router, type Request, type Response } from "express";
import OpenAI from "openai";
import { getUserGroqKey } from "../lib/groq-key.js";
import { getSchoolStageForRequest } from "../config/school-stage.js";

const router = Router();

const SYSTEM = `أنت خبير في الإعداد البيداغوجي للمؤسسات الجزائرية. أنشئ خطة درس احترافية ومنظمة باللغة العربية الفصحى المبسطة.
التزم بالهيكل التالي بالضبط مع عناوين واضحة:
## الأهداف السلوكية
## الدرس التمهيدي (5 دقائق)
## أنشطة التعلم (مع توزيع الدقائق)
## التقويم والتثبيت
## واجب الدرس / التقييم
استخدم أسلوباً تفاعلياً (أسئلة، عمل جماعي، أمثلة من الواقع الجزائري) مناسباً للمرحلة الدراسية المذكورة.`;

router.post("/lesson-plan", async (req: Request, res: Response): Promise<void> => {
  if (!req.isAuthenticated() || !req.user) { res.status(401).json({ error: "غير مصرح" }); return; }

  const { subject, classe, lesson, durationMinutes, objectives } = req.body ?? {};
  if (typeof subject !== "string" || !subject.trim() || typeof classe !== "string" || !classe.trim() || typeof lesson !== "string" || !lesson.trim()) {
    res.status(400).json({ error: "المادة والقسم والدرس مطلوبة" });
    return;
  }

  let groqApiKey: string | null;
  try {
    groqApiKey = await getUserGroqKey(req.user.id);
  } catch {
    res.status(503).json({ error: "تعذر قراءة مفتاح Groq" });
    return;
  }
  if (!groqApiKey) {
    res.status(400).json({ error: "أضف مفتاح Groq من إعدادات المساعد أولاً" });
    return;
  }

  const stage = getSchoolStageForRequest(req) === "lycee" ? "ثانوية" : "متوسطة";
  const minutes = Number(durationMinutes) > 0 ? Number(durationMinutes) : 55;
  const prompt = `أنشئ خطة درس كاملة للتالي:
- المرحلة: ${stage}
- المادة: ${subject.trim()}
- القسم: ${classe.trim()}
- الدرس: ${lesson.trim()}
- المدة: ${minutes} دقيقة
${objectives && String(objectives).trim() ? `- ملاحظات/أهداف خاصة: ${String(objectives).trim()}` : ""}`;

  try {
    const client = new OpenAI({ apiKey: groqApiKey, baseURL: "https://api.groq.com/openai/v1" });
    const completion = await client.chat.completions.create({
      model: "openai/gpt-oss-120b",
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: prompt },
      ],
      temperature: 0.6,
      max_tokens: 2000,
    });
    const text = completion.choices[0]?.message?.content ?? "";
    res.json({ plan: text });
  } catch (error) {
    req.log.error({ error }, "Lesson plan generation failed");
    res.status(502).json({ error: "تعذر توليد الخطة — تحقق من مفتاح Groq وحاول مجدداً" });
  }
});

export default router;
