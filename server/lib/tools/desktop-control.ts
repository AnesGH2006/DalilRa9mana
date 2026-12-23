/**
 * Desktop Control Tool
 * ─────────────────────
 * Allows the ReAct agent to control the user's local PC via the connected
 * Desktop Agent (Electron app in agent/).
 *
 * Protocol (uses the existing agent event contract):
 *   Server → Agent : socket.emit("agent:command", { action, payload })
 *   Agent  → Server: socket.emit("agent:taskResult", { action, status, details })
 *   Agent  → Server: socket.emit("agent:screenFrame", base64)  ← for screenshots
 *
 * The agent must be connected at /agent-socket with a valid token.
 */
import { sendDesktopCommand, waitForScreenFrame, waitForShellResult } from "../../socket/agentHandler.js";
import { getUserGeminiKey } from "../groq-key.js";
import { logger } from "../logger.js";

export interface DesktopControlInput {
  action: "click" | "type" | "press" | "hotkey" | "screenshot" | "shell" | "open_path" | "see_screen";
  x?: number;
  y?: number;
  text?: string;
  key?: string;
  keys?: string[];
  command?: string;
  path?: string;
  query?: string;
}

export async function desktopControlTool(
  input: DesktopControlInput,
  userId: string,
): Promise<unknown> {
  const { action } = input;
  logger.info({ userId, action }, "desktop_control_tool invoked");

  try {
    switch (action) {
      // ── Screenshot ──────────────────────────────────────────────────────────
      // Send screenCapture command, then wait for agent:screenFrame response.
      // The agent emits agent:screenFrame (not agent:taskResult) for captures,
      // so we use waitForScreenFrame() instead of waiting for taskResult.
      case "screenshot": {
        // Set up frame waiter BEFORE sending command to avoid race condition
        const framePromise = waitForScreenFrame(userId, 30_000);
        await sendDesktopCommand(userId, "screenCapture", {}, 30_000).catch(() => {
          // screenCapture may not emit taskResult before screenFrame — ignore taskResult timeout
        });
        const base64 = await framePromise;
        return {
          ok: true,
          action: "screenshot",
          base64_length: base64.length,
          message: "تم أخذ لقطة الشاشة بنجاح",
          // Include first 200 chars so LLM knows capture succeeded
          preview_hint: base64.slice(0, 200),
        };
      }

      // ── Mouse click ─────────────────────────────────────────────────────────
      case "click": {
        if (input.x === undefined || input.y === undefined) {
          throw new Error("يجب تحديد إحداثيات x و y للنقر");
        }
        const result = await sendDesktopCommand(
          userId, "mouseClick", { x: input.x, y: input.y, button: "left" }, 15_000,
        );
        return { ok: true, action: "click", x: input.x, y: input.y, result, message: `تم النقر على (${input.x}, ${input.y})` };
      }

      // ── Type text ───────────────────────────────────────────────────────────
      case "type": {
        if (!input.text) throw new Error("يجب تحديد النص للكتابة");
        const result = await sendDesktopCommand(userId, "typeText", { text: input.text }, 15_000);
        return { ok: true, action: "type", text: input.text, result, message: `تمت الكتابة: "${input.text}"` };
      }

      // ── Press single key ────────────────────────────────────────────────────
      case "press": {
        if (!input.key) throw new Error("يجب تحديد المفتاح للضغط");
        const result = await sendDesktopCommand(userId, "pressKey", { key: input.key }, 15_000);
        return { ok: true, action: "press", key: input.key, result, message: `تم ضغط المفتاح: ${input.key}` };
      }

      // ── Hotkey (key combination) ─────────────────────────────────────────────
      // The agent's pressKey handler calls api.robotKey(payload.key) with a
      // single string. We join the keys array with "+" so the underlying
      // robotjs / pyautogui layer can parse it as a combo (e.g. "ctrl+s").
      case "hotkey": {
        if (!input.keys?.length) throw new Error("يجب تحديد مفاتيح الاختصار");
        const comboKey = input.keys.join("+");
        const result = await sendDesktopCommand(userId, "pressKey", { key: comboKey }, 15_000);
        return { ok: true, action: "hotkey", keys: input.keys, combo: comboKey, result, message: `تم تنفيذ الاختصار: ${comboKey}` };
      }

      // ── Shell command (PowerShell/cmd) — runs ON the user's PC ──────────────
      // Used for real file/system tasks: organizing Excel files, computing
      // totals, compressing folders, etc. stdout/stderr come back via
      // agent:shellResult (the taskResult only carries an ok flag).
      case "shell": {
        const command = input.command?.trim();
        if (!command) throw new Error("يجب تحديد command لتنفيذ أمر على الجهاز");
        const shellPromise = waitForShellResult(userId, 120_000);
        await sendDesktopCommand(userId, "shellExec", { command }, 120_000);
        const res = (await shellPromise) as {
          stdout?: string; stderr?: string; exitCode?: number; ok?: boolean;
        } | null;
        const exitCode = res?.exitCode ?? (res?.ok ? 0 : 1);
        const stdout = (res?.stdout ?? "").slice(0, 8000);
        const stderr = (res?.stderr ?? "").slice(0, 4000);
        return {
          ok: exitCode === 0,
          action: "shell",
          command,
          exitCode,
          stdout,
          stderr,
          message: exitCode === 0
            ? `تم تنفيذ الأمر بنجاح. المخرجات: ${stdout.slice(0, 500) || "(لا يوجد)"}`
            : `فشل الأمر (exit ${exitCode}): ${stderr.slice(0, 500) || stdout.slice(0, 500)}`,
        };
      }

      // ── See screen — REAL VISION via Gemini ─────────────────────────────────
      // Captures the screen, sends the actual image to Gemini vision, and
      // returns an Arabic description + pixel coordinates of a target element.
      // This is what makes UI automation actually work — the LLM finally
      // "sees" the desktop instead of guessing coordinates blindly.
      case "see_screen": {
        const query = (input.query ?? "").trim();
        const framePromise = waitForScreenFrame(userId, 30_000);
        await sendDesktopCommand(userId, "screenCapture", {}, 30_000).catch(() => {
          // screenCapture may not emit taskResult before screenFrame — ignore
        });
        const raw = await framePromise;
        const frame = parseScreenFrame(raw);
        if (!frame.dataUrl) {
          return { ok: false, action: "see_screen", error: "لم تصل صورة الشاشة من الوكيل" };
        }
        const vision = await analyzeScreenWithGemini(userId, frame.dataUrl, frame.screenWidth, frame.screenHeight, query);
        if (!vision.ok) {
          return { ok: false, action: "see_screen", error: vision.error };
        }
        const t = vision.target;
        return {
          ok: true,
          action: "see_screen",
          query: query || null,
          description: vision.description,
          screen: { width: frame.screenWidth, height: frame.screenHeight },
          target: t
            ? {
                label: t.label,
                // Pixel coordinates on the real screen (normalized 0-1000 → px)
                x: Math.round((t.x / 1000) * frame.screenWidth),
                y: Math.round((t.y / 1000) * frame.screenHeight),
                confidence: t.confidence,
              }
            : null,
          message: t
            ? `الوصف: ${vision.description} — الهدف "${t.label}" عند (${Math.round((t.x / 1000) * frame.screenWidth)}, ${Math.round((t.y / 1000) * frame.screenHeight)}) بثقة ${Math.round(t.confidence * 100)}%`
            : `الوصف: ${vision.description}`,
        };
      }

      // ── Open a file/folder/app path on the user's PC ────────────────────────
      case "open_path": {
        const p = input.path?.trim();
        if (!p) throw new Error("يجب تحديد path لفتحه");
        const result = await sendDesktopCommand(userId, "openFile", { path: p }, 15_000);
        return { ok: true, action: "open_path", path: p, result, message: `تم فتح: ${p}` };
      }

      default:
        throw new Error(`إجراء غير معروف: ${action}`);
    }
  } catch (err: any) {
    logger.error(err, `desktop_control_tool failed: ${action}`);
    return { ok: false, action, error: err.message || "فشل تنفيذ الإجراء" };
  }
}

// ── Screen-frame parsing ──────────────────────────────────────────────────────
// The Electron agent emits { dataUrl, screenWidth, screenHeight }; the Python
// agent may emit a raw base64 string. Normalize both into { dataUrl, w, h }.
function parseScreenFrame(raw: unknown): { dataUrl: string; screenWidth: number; screenHeight: number } {
  const fallback = { dataUrl: "", screenWidth: 1920, screenHeight: 1080 };
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    const obj = JSON.parse(raw);
    if (obj && typeof obj === "object") {
      const dataUrl = String(obj.dataUrl ?? obj.image ?? obj.frame ?? "");
      const screenWidth = Number(obj.screenWidth ?? obj.width ?? 0) || fallback.screenWidth;
      const screenHeight = Number(obj.screenHeight ?? obj.height ?? 0) || fallback.screenHeight;
      return { dataUrl, screenWidth, screenHeight };
    }
  } catch { /* not JSON — treat as raw base64/dataUrl */ }
  // raw may be "data:image/...;base64,..." or plain base64
  const dataUrl = raw.startsWith("data:") ? raw : `data:image/jpeg;base64,${raw}`;
  return { dataUrl, ...fallback };
}

// ── Gemini vision analysis ────────────────────────────────────────────────────
// Sends the actual screenshot to Gemini and asks for an Arabic description
// plus normalized (0-1000) coordinates of a target element.
async function analyzeScreenWithGemini(
  userId: string,
  dataUrl: string,
  screenWidth: number,
  screenHeight: number,
  query: string,
): Promise<
  | { ok: true; description: string; target: { label: string; x: number; y: number; confidence: number } | null }
  | { ok: false; error: string }
> {
  const apiKey = await getUserGeminiKey(userId);
  if (!apiKey) {
    return { ok: false, error: "لا يوجد مفتاح Gemini — أضفه من إعدادات المساعد أو مفاتيح OCR" };
  }

  const mimeMatch = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
  const mimeType = mimeMatch?.[1] ?? "image/png";
  const base64 = dataUrl.replace(/^data:[^;]+;base64,/, "");
  if (!base64) return { ok: false, error: "صورة الشاشة فارغة" };

  const prompt = [
    "You are analyzing a screenshot of a Windows desktop.",
    `The screenshot is a scaled capture; the real screen is ${screenWidth}x${screenHeight} pixels.`,
    "Describe what is visible in Arabic (1-3 short sentences).",
    query
      ? `The user wants to: "${query}". Locate the UI element needed for this task (button, field, menu item, icon).`
      : "No specific target — just describe the screen.",
    "Return ONLY valid JSON with this shape:",
    '{"description":"...","target":{"label":"short Arabic label","x":0-1000,"y":0-1000,"confidence":0.0-1.0}|null}',
    "Coordinates must be normalized: x and y between 0 and 1000 relative to the FULL screenshot image (0,0 = top-left corner, 1000,1000 = bottom-right). Give the CENTER point of the target element. If no clear target exists, set target to null.",
  ].join("\n");

  try {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              { inline_data: { mime_type: mimeType, data: base64 } },
            ],
          }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.1 },
        }),
      },
    );
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = body?.error?.message ?? `Gemini HTTP ${res.status}`;
      return { ok: false, error: `فشل تحليل الصورة: ${msg}` };
    }
    const text = body?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    let parsed: any = {};
    try { parsed = JSON.parse(text); } catch { parsed = { description: text }; }

    const target = parsed?.target && typeof parsed.target === "object"
      ? {
          label: String(parsed.target.label ?? "هدف"),
          x: Math.max(0, Math.min(1000, Number(parsed.target.x) || 0)),
          y: Math.max(0, Math.min(1000, Number(parsed.target.y) || 0)),
          confidence: Math.max(0, Math.min(1, Number(parsed.target.confidence ?? 0.5))),
        }
      : null;

    return {
      ok: true,
      description: String(parsed?.description ?? text ?? "تم تحليل الشاشة"),
      target,
    };
  } catch (err: any) {
    logger.error(err, "analyzeScreenWithGemini failed");
    return { ok: false, error: `خطأ في الاتصال بـ Gemini: ${err.message}` };
  }
}
