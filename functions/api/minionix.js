export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    const apiKey = env.GEMINI_API_KEY;

    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "Falta GEMINI_API_KEY en Cloudflare." }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    const body = await request.json().catch(() => ({}));
    const prompt = typeof body.message === "string" ? body.message.trim() : "";

    if (!prompt) {
      return new Response(
        JSON.stringify({ error: "Mensaje vacío." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const endpoint =
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" +
      encodeURIComponent(apiKey);

    const geminiRes = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text: "Eres MiniOnix (DEMO 1), asistente de Ónix Technologies. Responde breve, claro y en español."
            }
          ]
        },
        contents: [{ role: "user", parts: [{ text: prompt }] }]
      })
    });

    const data = await geminiRes.json();
    if (!geminiRes.ok) {
      return new Response(
        JSON.stringify({ error: data?.error?.message || "Error de Gemini." }),
        { status: geminiRes.status, headers: { "Content-Type": "application/json" } }
      );
    }

    const reply =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || "")
        .join("")
        .trim() || "Sin respuesta.";

    return new Response(JSON.stringify({ reply }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err?.message || "Error interno." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
