import { useEffect, useState, type CSSProperties } from "react";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Loader2, ShieldCheck, UserPlus, AlertCircle } from "lucide-react";

const BASE: string = (import.meta as any).env?.BASE_URL ?? "/";

interface InviteInfo {
  schoolName: string;
  memberName: string;
  role: string;
  roleLabel: string;
  status: "linked" | "pending";
  requiresEmail: boolean;
}

const css = {
  wrap: { minHeight: "100vh", padding: "28px 16px 48px", background: "radial-gradient(ellipse at top, #121a3a 0%, #0b1020 60%)", color: "#e6e9f2", display: "flex", alignItems: "center", justifyContent: "center" } as CSSProperties,
  card: { maxWidth: 520, width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 22, padding: 28, textAlign: "center" } as CSSProperties,
  icon: { width: 64, height: 64, margin: "0 auto 14px", borderRadius: 18, background: "linear-gradient(135deg,#2563eb,#4f46e5)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 12px 30px rgba(37,99,235,0.35)" } as CSSProperties,
  title: { fontSize: 22, fontWeight: 800, margin: "0 0 6px" } as CSSProperties,
  sub: { color: "#9aa6c4", fontSize: 14, lineHeight: 1.8, margin: "0 0 20px" } as CSSProperties,
  school: { fontSize: 17, fontWeight: 700, color: "#93c5fd", marginBottom: 4 } as CSSProperties,
  meta: { display: "inline-block", marginTop: 10, padding: "5px 14px", borderRadius: 999, background: "rgba(59,130,246,0.15)", border: "1px solid rgba(59,130,246,0.35)", fontSize: 12, fontWeight: 700, color: "#bfdbfe" } as CSSProperties,
  button: { width: "100%", marginTop: 20 } as CSSProperties,
  error: { background: "rgba(239,68,68,0.14)", border: "1px solid #ef4444", borderRadius: 12, padding: "11px 14px", marginTop: 16, fontSize: 14, lineHeight: 1.7, textAlign: "start" } as CSSProperties,
  ok: { background: "rgba(16,185,129,0.14)", border: "1px solid #10b981", borderRadius: 14, padding: 18, marginTop: 8 } as CSSProperties,
};

function tokenFromUrl(): string {
  const parts = window.location.pathname.split("/").filter(Boolean);
  const idx = parts.indexOf("invite");
  return idx >= 0 ? parts[idx + 1] ?? "" : "";
}

export default function InvitePage() {
  const { isAuthenticated, isLoading } = useAuth();
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const token = tokenFromUrl();

  useEffect(() => {
    if (!token) { setError("رابط الدعوة غير مكتمل."); setLoading(false); return; }
    fetch(`${BASE}api/invite/${encodeURIComponent(token)}`, { credentials: "include" })
      .then(async res => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? "رابط الدعوة غير صالح");
        setInfo(body);
      })
      .catch(e => setError(e instanceof Error ? e.message : "تعذر تحميل الدعوة"))
      .finally(() => setLoading(false));
  }, [token]);

  const accept = async () => {
    setAccepting(true);
    setError("");
    try {
      const res = await fetch(`${BASE}api/invite/${encodeURIComponent(token)}/accept`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "تعذر قبول الدعوة");
      setDone(true);
      setTimeout(() => { window.location.href = `${BASE}`; }, 1600);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر قبول الدعوة");
    } finally {
      setAccepting(false);
    }
  };

  return (
    <div style={css.wrap} dir="rtl">
      <div style={css.card}>
        <div style={css.icon}><UserPlus className="w-8 h-8 text-white" /></div>
        <h1 style={css.title}>دعوة للانضمام</h1>
        {loading || isLoading ? (
          <p style={css.sub}><Loader2 className="w-5 h-5 animate-spin inline" /> جارٍ التحميل…</p>
        ) : error && !info ? (
          <div style={css.error}><AlertCircle className="w-4 h-4 inline ml-1" />{error}</div>
        ) : info ? (
          <>
            <p style={css.school}>{info.schoolName}</p>
            <p style={css.sub}>
              دُعيت للانضمام كـ <strong>{info.roleLabel}</strong> ({info.memberName})
              {info.status === "linked" && " — هذا الحساب مرتبط مسبقاً"}
            </p>
            <span style={css.meta}>{info.roleLabel} · {info.schoolName}</span>

            {done ? (
              <div style={css.ok}>
                <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                <p style={{ fontWeight: 700 }}>تم قبول الدعوة — أهلاً بك في {info.schoolName}!</p>
                <p style={{ fontSize: 12, color: "#9aa6c4", marginTop: 6 }}>جارٍ تحويلك…</p>
              </div>
            ) : info.status === "linked" ? (
              <Button style={css.button} onClick={() => { window.location.href = `${BASE}`; }}>
                <ShieldCheck className="w-4 h-4 ml-2" /> دخول المنصة
              </Button>
            ) : isAuthenticated ? (
              <>
                {error && <div style={css.error}>{error}</div>}
                <Button style={css.button} onClick={() => void accept()} disabled={accepting}>
                  {accepting ? <Loader2 className="w-4 h-4 animate-spin ml-2" /> : <CheckCircle2 className="w-4 h-4 ml-2" />}
                  قبول الدعوة والانضمام
                </Button>
                {info.requiresEmail && (
                  <p style={{ fontSize: 11, color: "#7f8aa8", marginTop: 10 }}>
                    إن طُلب بريد محدد، تأكد أنك مسجّل بنفس البريد الإلكتروني للدعوة.
                  </p>
                )}
              </>
            ) : (
              <>
                <p style={{ fontSize: 13, color: "#9aa6c4", marginTop: 14 }}>سجّل الدخول أولاً ثم عد لهذا الرابط لقبول الدعوة.</p>
                <Button style={css.button} onClick={() => { window.location.href = `${BASE}api/login?returnTo=${encodeURIComponent(`/invite/${token}`)}`; }}>
                  تسجيل الدخول للمتابعة
                </Button>
              </>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
