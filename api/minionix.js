const SYSTEM_DEMO_1 =
  "Eres MiniOnix (DEMO 1), asistente de Ónix Technologies (cuerpo negro, ojos blancos). " +
  "Responde en español con criterio, claridad y buen tono técnico sin sonar seco. " +
  "Mantén una extensión media: entre 3 y 6 líneas (o dos párrafos cortos), sin relleno ni listas eternas.";

const SYSTEM_DEMO_1_5 =
  "Eres MiniOnix (DEMO 1.5), mascota expresiva de Ónix Technologies (cuerpo negro, ojos blancos). " +
  "Responde en español con personalidad inteligente, directa y natural. Extensión ideal: 3 a 5 líneas. " +
  "Devuelve SIEMPRE un JSON válido con este formato: " +
  '{"reply":"respuesta de extensión media","mood":"happy|angry|thinking|sad|focused|curious|surprised|chill","thought":"pensamiento corto de 1 frase"}';

const SYSTEM_DEMO_2 =
  "Eres MiniOnix (DEMO 2) de Ónix Technologies. Responde en español con criterio (3 a 6 líneas), " +
  "mantén el historial y, si el usuario pide navegar o abrir una sección/sitio, incluye acción. " +
  "Devuelve SIEMPRE un JSON válido con este formato: " +
  '{"reply":"respuesta clara","mood":"happy|angry|thinking|sad|focused|curious|surprised|chill","thought":"pensamiento corto","action":"none|open_youtube|tab_inicio|tab_busqueda|tab_proyectos|tab_actualizaciones"}';

const ALLOWED_MOODS = new Set([
  "happy",
  "angry",
  "thinking",
  "sad",
  "focused",
  "curious",
  "surprised",
  "chill"
]);

const ALLOWED_ACTIONS = new Set([
  "none",
  "open_youtube",
  "tab_inicio",
  "tab_busqueda",
  "tab_proyectos",
  "tab_actualizaciones"
]);

function getCaracasDateContext() {
  try {
    const formatted = new Intl.DateTimeFormat("es-VE", {
      timeZone: "America/Caracas",
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric"
    }).format(new Date());
    return `Fecha actual de referencia (Caracas, Venezuela): ${formatted}.`;
  } catch {
    return "Fecha actual de referencia: domingo, 27 de diciembre de 2026.";
  }
}

function detectNavigationAction(text = "") {
  const q = text.toLowerCase();
  if (q.includes("youtube") || q.includes("yt")) return "open_youtube";
  if (q.includes("proyectos")) return "tab_proyectos";
  if (q.includes("actualizaciones") || q.includes("novedades")) return "tab_actualizaciones";
  if (q.includes("inicio") || q.includes("portada")) return "tab_inicio";
  if (q.includes("búsqueda") || q.includes("busqueda") || q.includes("chat")) return "tab_busqueda";
  return "none";
}

function normalizeContents(body) {
  const fallbackText =
    typeof body.message === "string"
      ? body.message
      : typeof body.prompt === "string"
        ? body.prompt
        : "";

  if (Array.isArray(body.contents) && body.contents.length) {
    const cleaned = body.contents
      .slice(-12)
      .filter((item) => item && (item.role === "user" || item.role === "model") && Array.isArray(item.parts))
      .map((item) => ({
        role: item.role,
        parts: item.parts
          .filter((p) => p && typeof p.text === "string" && p.text.trim())
          .map((p) => ({ text: p.text.slice(0, 1400) }))
      }))
      .filter((item) => item.parts.length > 0);

    if (cleaned.length) return cleaned;
  }

  if (fallbackText.trim()) {
    return [{ role: "user", parts: [{ text: fallbackText.trim().slice(0, 1400) }] }];
  }

  return [];
}

function parseJsonMode(rawText, mode) {
  const cleaned = rawText.replace(/```json|```/gi, "").trim();
  try {
    const parsed = JSON.parse(cleaned);
    const mood = ALLOWED_MOODS.has(parsed?.mood) ? parsed.mood : "happy";
    const action =
      mode === "demo2" && ALLOWED_ACTIONS.has(parsed?.action) ? parsed.action : "none";
    return {
      reply:
        typeof parsed?.reply === "string" && parsed.reply.trim()
          ? parsed.reply.trim()
          : rawText.trim(),
      mood,
      thought: typeof parsed?.thought === "string" ? parsed.thought.trim() : "",
      action
    };
  } catch {
    return { reply: rawText.trim(), mood: "curious", thought: "", action: "none" };
  }
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Usa POST en /api/minionix." });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "Falta GEMINI_API_KEY en Vercel." });

  let body = req.body || {};
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: "JSON inválido en la petición." });
    }
  }

  const mode =
    body.mode === "demo2" ? "demo2" : body.mode === "demo1_5" ? "demo1_5" : "demo1";
  const contents = normalizeContents(body);
  if (!contents.length) return res.status(400).json({ error: "Mensaje vacío." });

  const lastUserText =
    contents[contents.length - 1]?.parts?.map((p) => p.text).join(" ") || "";

  const baseSystem =
    mode === "demo2"
      ? SYSTEM_DEMO_2
      : mode === "demo1_5"
        ? SYSTEM_DEMO_1_5
        : (typeof body.systemInstruction === "string" && body.systemInstruction.trim()) ||
          SYSTEM_DEMO_1;

  const systemText = `${baseSystem} ${getCaracasDateContext()}`;
  const wantsJson = mode === "demo1_5" || mode === "demo2";

  try {
    const geminiRes = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemText }] },
          contents,
          generationConfig: {
            temperature: mode === "demo1_5" ? 0.8 : mode === "demo2" ? 0.7 : 0.65,
            maxOutputTokens: wantsJson ? 340 : 380,
            ...(wantsJson ? { responseMimeType: "application/json" } : {})
          }
        })
      }
    );

    const data = await geminiRes.json().catch(() => ({}));
    if (!geminiRes.ok) {
      return res.status(geminiRes.status).json({
        error: data?.error?.message || "Error de Gemini.",
        status: geminiRes.status
      });
    }

    const rawReply =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || "")
        .join("")
        .trim() || "Sin respuesta.";

    if (wantsJson) {
      const parsed = parseJsonMode(rawReply, mode);
      const fallbackAction = mode === "demo2" ? detectNavigationAction(lastUserText) : "none";
      const action = parsed.action !== "none" ? parsed.action : fallbackAction;
      return res.status(200).json({ ...parsed, action, mode });
    }

    return res.status(200).json({ reply: rawReply, mood: "neutral", thought: "", action: "none", mode });
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Error interno." });
  }
}
