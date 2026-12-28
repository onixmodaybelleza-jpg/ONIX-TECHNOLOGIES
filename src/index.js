if (!apiKey) {
  return jsonResponse(
    { error: "Falta GEMINI_API_KEY en Cloudflare.", envKeys: Object.keys(env || {}) },
    500
  );
}
