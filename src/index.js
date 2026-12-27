const SYSTEM_DEMO_1 =
  "Eres MiniOnix, mascota de Ónix Technologies (cuerpo negro, ojos blancos). " +
  "Responde en español, alegre, breve y claro (2 a 4 oraciones).";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/minionix") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204 });
      }
      if (request.method !== "POST") {
        return Response.json({ error: "Usa POST en /api/minionix" }, { status: 405 });
      }

      const apiKey = env.GEMINI_API_KEY;
      if (!apiKey) {
        return Response.json(
          { error: "Falta GEMINI_API_KEY en el Worker.", fallback: true },
          { status: 500 }
        );
      }

      let body = {};
      try {
        body = await request.json();
      } catch {
        return Response.json({ error: "JSON inválido." }, { status: 400 });
      }

      const rawInput =
        typeof body.message === "string"
          ? body.message
          : typeof body.prompt === "string"
            ? body.prompt
            : "";
      const prompt = rawInput.trim();

      if (!prompt) {
        return Response.json({ error: "Mensaje vacío." }, { status: 400 });
      }

      try {
        const res = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: SYSTEM_DEMO_1 }] },
              contents: [{ role: "user", parts: [{ text: prompt.slice(0, 800) }] }],
              generationConfig: { temperature: 0.7 }
            })
          }
        );

        if (!res.ok) {
          const detail = (await res.text().catch(() => "")).slice(0, 180);
          return Response.json(
            {
              error: res.status === 429 ? "Cuota agotada (429)." : "Error de Gemini.",
              status: res.status,
              detail,
              fallback: true
            },
            { status: 502 }
          );
        }

        const data = await res.json();
        const reply =
          data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
          "¡Estoy por aquí! Intenta enviar tu mensaje de nuevo.";

        return Response.json({ reply, fallback: false });
      } catch {
        return Response.json(
          { error: "Fallo de red hacia Gemini.", fallback: true },
          { status: 502 }
        );
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("Not found", { status: 404 });
  }
};
