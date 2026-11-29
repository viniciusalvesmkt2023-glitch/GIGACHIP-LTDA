// Meta (WhatsApp Cloud API) FALSA para desenvolvimento local e testes — sem número de verdade.
// Uso: node scripts/dev/meta-whatsapp-mock.mjs [porta] [url-do-webhook] [app-secret]
// Atalhos de teste:
//   POST /_test/inbound {from, name, text}  → simula o cliente mandando mensagem (aviso assinado)
//   GET  /_test/sent                         → mensagens que o sistema mandou
import { createServer } from "node:http";
import { createHmac, randomUUID } from "node:crypto";

const port = Number(process.argv[2] ?? 4060);
const webhookUrl = process.argv[3] ?? "http://127.0.0.1:3100/api/webhooks/whatsapp";
const secret = process.argv[4] ?? "segredo-do-app-teste";
const PHONE_ID = "1234567890";
const sent = [];

const templates = [
  { name: "lembrete_pix", language: "pt_BR", status: "APPROVED", category: "UTILITY",
    components: [{ type: "BODY", text: "Oi {{1}}! Seu PIX do pedido {{2}} ainda está aguardando pagamento. Precisa de ajuda?" }] },
  { name: "retomar_conversa", language: "pt_BR", status: "APPROVED", category: "UTILITY",
    components: [{ type: "BODY", text: "Olá! Aqui é a Gigachip. Podemos continuar o seu atendimento?" }] },
  { name: "promo_rejeitada", language: "pt_BR", status: "REJECTED", components: [{ type: "BODY", text: "x" }] },
];

const send = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};
async function deliver(payload) {
  const body = JSON.stringify(payload);
  const sig = createHmac("sha256", secret).update(body).digest("hex");
  const r = await fetch(webhookUrl, { method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": `sha256=${sig}` }, body });
  return { status: r.status, body: await r.text() };
}
const envelope = (value) => ({ object: "whatsapp_business_account", entry: [{ id: "WABA", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: PHONE_ID }, ...value } }] }] });

createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  const url = new URL(req.url, "http://x");
  const path = url.pathname.replace(/^\/v\d+\.\d+/, "");
  const body = raw ? JSON.parse(raw) : {};

  if (req.method === "POST" && path === "/_test/inbound") {
    const r = await deliver(envelope({
      contacts: [{ wa_id: body.from, profile: { name: body.name ?? "Cliente" } }],
      messages: [{ id: `wamid.${randomUUID()}`, from: body.from, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: body.text } }],
    }));
    return send(res, 200, r);
  }
  if (req.method === "GET" && path === "/_test/sent") return send(res, 200, sent);

  if (!/^Bearer \S+/.test(req.headers.authorization ?? "")) return send(res, 401, { error: { code: 190, message: "Invalid OAuth access token" } });

  if (req.method === "GET" && path === `/${PHONE_ID}`) return send(res, 200, { display_phone_number: "+55 88 9238-6878", verified_name: "Gigachip", quality_rating: "GREEN" });
  if (req.method === "GET" && /^\/\d+\/message_templates$/.test(path)) return send(res, 200, { data: templates });
  if (req.method === "POST" && path === `/${PHONE_ID}/messages`) {
    if (body.status === "read") return send(res, 200, { success: true });
    if (body.to?.endsWith("0000")) return send(res, 400, { error: { code: 131026, message: "Message undeliverable" } });
    const id = `wamid.${randomUUID()}`;
    sent.push({ id, ...body });
    // tiques: entregue e lida logo depois
    setTimeout(() => deliver(envelope({ statuses: [{ id, status: "delivered", timestamp: String(Math.floor(Date.now() / 1000)), recipient_id: body.to }] })).catch(() => {}), 500);
    setTimeout(() => deliver(envelope({ statuses: [{ id, status: "read", timestamp: String(Math.floor(Date.now() / 1000)), recipient_id: body.to }] })).catch(() => {}), 1200);
    return send(res, 200, { messaging_product: "whatsapp", contacts: [{ input: body.to, wa_id: body.to }], messages: [{ id }] });
  }
  return send(res, 404, { error: { message: `sem rota ${req.method} ${path}` } });
}).listen(port, () => console.log(`Meta falsa em http://127.0.0.1:${port}/v21.0 (phone_number_id ${PHONE_ID})`));
