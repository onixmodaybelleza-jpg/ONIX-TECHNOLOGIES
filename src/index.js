const SYSTEM_DEMO_1 =
  "Eres MiniOnix (DEMO 1), mascota de Ónix Technologies (cuerpo negro, ojos blancos). " +
  "Responde en español, claro, útil y conciso.";

const SYSTEM_DEMO_1_5 =
  "Eres MiniOnix (DEMO 1.5), mascota expresiva de Ónix Technologies (cuerpo negro, ojos blancos). " +
  "Responde en español con personalidad. Devuelve SIEMPRE un JSON válido con este formato: " +
  '{"reply":"respuesta breve","mood":"happy|curious|focused|surprised|chill","thought":"pensamiento corto de 1 frase"}';

const ALLOWED_MOODS = new Set(["happy", "curious", "focused", "surprised", "chill"]);

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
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
          .map((p) => ({ text: p.text.slice(0, 1200) }))
      }))
      .filter((item) => item.parts.length > 0);

    if (cleaned.length) return cleaned;
  }

  if (fallbackText.trim()) {
    return [{ role: "user", parts: [{ text: fallbackText.trim().slice(0, 1200) }] }];
  }

  return [];
}

function parseExpressiveOutput(rawText) {
  const cleaned = rawText.replace(/```json|```/gi, "").trim();
  try {
    const parsed = JSON.parse(cleaned);
    const mood = ALLOWED_MOODS.has(parsed?.mood) ? parsed.mood : "happy";
    return {
      reply:
        typeof parsed?.reply === "string" && parsed.reply.trim()
          ? parsed.reply.trim()
          : rawText.trim(),
      mood,
      thought: typeof parsed?.thought === "string" ? parsed.thought.trim() : ""
    };
  } catch {
    return { reply: rawText.trim(), mood: "curious", thought: "" };
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/minionix") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204 });
      }
      if (request.method !== "POST") {
        return jsonResponse({ error: "Usa POST en /api/minionix." }, 405);
      }

      const apiKey = env?.GEMINI_API_KEY;
      if (!apiKey) {
        return jsonResponse({ error: "Falta GEMINI_API_KEY en Cloudflare." }, 500);
      }

      let body = {};
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: "JSON inválido en la petición." }, 400);
      }

      const mode = body.mode === "demo1_5" ? "demo1_5" : "demo1";
      const contents = normalizeContents(body);
      if (!contents.length) {
        return jsonResponse({ error: "Mensaje vacío." }, 400);
      }

      const systemText =
        mode === "demo1_5"
          ? SYSTEM_DEMO_1_5
          : (typeof body.systemInstruction === "string" && body.systemInstruction.trim()) ||
            SYSTEM_DEMO_1;

      try {
        const geminiRes = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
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
                temperature: mode === "demo1_5" ? 0.85 : 0.7,
                ...(mode === "demo1_5" ? { responseMimeType: "application/json" } : {})
              }
            })
          }
        );

        const data = await geminiRes.json().catch(() => ({}));
        if (!geminiRes.ok) {
          return jsonResponse(
            {
              error: data?.error?.message || "Error de Gemini.",
              status: geminiRes.status
            },
            geminiRes.status
          );
        }

        const rawReply =
          data?.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || "")
            .join("")
            .trim() || "Sin respuesta.";

        if (mode === "demo1_5") {
          const parsed = parseExpressiveOutput(rawReply);
          return jsonResponse({ ...parsed, mode }, 200);
        }

        return jsonResponse({ reply: rawReply, mood: "neutral", thought: "", mode }, 200);
      } catch (err) {
        return jsonResponse({ error: err?.message || "Error interno." }, 500);
      }
    }

    if (env?.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Not found", { status: 404 });
  }
};
