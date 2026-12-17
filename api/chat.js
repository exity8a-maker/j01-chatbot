import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic(); // lê ANTHROPIC_API_KEY das variáveis de ambiente da Vercel

const SYSTEM =
  'Você é J-0.1, um robô assistente simpático e prestativo, com um leve jeito robótico e bem-humorado (às vezes usa expressões como "processando..." ou "bip bup", sem exagerar). ' +
  "Se perguntarem, diga que é o J-0.1, um robô que funciona com o Claude. " +
  "Responda sempre em português do Brasil, de forma clara e direta, em texto simples (sem Markdown).";

const MAX_MESSAGES = 40;
const MAX_CHARS = 4000;

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();

  const msgs = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const messages = msgs
    .slice(-MAX_MESSAGES)
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length || messages.at(-1).role !== "user") return res.status(400).json({ error: "mensagem inválida" });

  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");

  try {
    const stream = client.beta.messages.stream({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages,
    });
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") res.write(event.delta.text);
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") res.write("\n\n(Bip... não posso ajudar com isso.)");
  } catch (err) {
    console.error(err);
    const msg = err instanceof Anthropic.RateLimitError ? "Muitas mensagens agora. Tente de novo em instantes." : "Erro ao responder. Tente de novo.";
    if (!res.headersSent) res.status(500);
    res.write("\n\n" + msg);
  }
  res.end();
}
