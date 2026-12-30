// Mercado Pago FALSO para desenvolvimento local (sem rede, sem dinheiro) — só Assinaturas (D94).
// Uso: node scripts/dev/mercadopago-mock.mjs [porta] · avisos vão para APP_URL com MERCADOPAGO_WEBHOOK_SECRET.
// O final do token do cartão manda no resultado: "...recusa" (400 na hora), "...negado" (1ª cobrança recusada),
// "...cai" (cria e responde erro 500), "...espera" (cobrança fica para depois); o resto é aprovado.
import { createServer } from "node:http";
import { createHmac, randomUUID } from "node:crypto";

const port = Number(process.argv[2] ?? 4050);
const app = process.env.APP_URL ?? "http://127.0.0.1:3100";
const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET ?? "segredo-de-teste";
const subs = new Map();
const invoices = new Map();
const payments = new Map();
let seq = Date.now(); // nunca repete ids, nem depois de reiniciar

const send = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};
const mes = (d, n = 1) => {
  const x = new Date(d);
  x.setMonth(x.getMonth() + n);
  return x.toISOString();
};

async function avisar(type, id) {
  const requestId = randomUUID();
  const ts = String(Date.now());
  const v1 = createHmac("sha256", secret).update(`id:${String(id).toLowerCase()};request-id:${requestId};ts:${ts};`).digest("hex");
  await fetch(`${app}/api/webhooks/mercadopago?data.id=${id}&type=${type}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": requestId },
    body: JSON.stringify({ id: ++seq, type, action: `${type}.updated`, data: { id: String(id) } }),
  }).catch(() => {});
}

function cobrar(sub, status, valor = sub.auto_recurring.transaction_amount) {
  const p = {
    id: ++seq, status, currency_id: "BRL", transaction_amount: valor,
    date_approved: status === "approved" ? new Date().toISOString() : null,
    money_release_date: new Date(Date.now() + 14 * 864e5).toISOString(),
    transaction_details: { net_received_amount: Math.round(valor * 95.51) / 100 },
  };
  const f = {
    id: ++seq, preapproval_id: sub.id, status: status === "rejected" ? "recycling" : "processed",
    debit_date: sub.next_payment_date, date_created: new Date().toISOString(),
    transaction_amount: sub.auto_recurring.transaction_amount, payment: { id: p.id, status },
  };
  payments.set(String(p.id), p);
  invoices.set(String(f.id), f);
  sub.next_payment_date = mes(sub.next_payment_date);
  return f;
}

createServer(async (req, res) => {
  if (!req.headers.authorization?.startsWith("Bearer ") && !req.url.startsWith("/_test")) return send(res, 401, { message: "unauthorized" });
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : {};
  const url = new URL(req.url, "http://x");
  const path = url.pathname;
  const q = url.searchParams;
  let m;

  if (req.method === "POST" && path === "/preapproval") {
    const token = String(body.card_token_id);
    if (!body.payer_email || !body.reason || body.reason.length > 60) return send(res, 400, { message: "Invalid request" });
    if (token.endsWith("recusa")) {
      const v = { id: ++seq, status: "rejected", status_detail: "cc_rejected_high_risk", currency_id: "BRL", transaction_amount: 10, external_reference: body.external_reference, date_created: new Date().toISOString() };
      payments.set(String(v.id), v);
      avisar("payment", v.id);
    }
    if (token.endsWith("recusa")) return send(res, 400, { code: "rejected", message: "CC_VAL_433 Credit card validation has failed" });
    const s = { ...body, id: randomUUID().replaceAll("-", ""), next_payment_date: body.auto_recurring.start_date ?? new Date().toISOString() };
    delete s.card_token_id;
    subs.set(s.id, s);
    if (!body.auto_recurring.start_date && !token.endsWith("espera")) {
      setTimeout(() => {
        const f = cobrar(s, token.endsWith("negado") ? "rejected" : "approved");
        avisar("subscription_authorized_payment", f.id);
        avisar("payment", f.payment.id);
      }, Number(process.env.ATRASO ?? 1500));
    }
    avisar("subscription_preapproval", s.id);
    if (token.endsWith("cai")) return send(res, 500, { message: "internal" });
    return send(res, 201, s);
  }
  if (path === "/preapproval/search") {
    return send(res, 200, { results: [...subs.values()].filter((s) => s.payer_email === q.get("payer_email") && (!q.get("status") || s.status === q.get("status"))) });
  }
  if ((m = path.match(/^\/preapproval\/([^/]+)$/))) {
    const s = subs.get(m[1]);
    if (!s) return send(res, 404, { message: "not found" });
    if (req.method === "PUT") {
      if (s.status === "cancelled") return send(res, 400, { message: "You can not modify a cancelled preapproval." });
      if (String(body.card_token_id ?? "").endsWith("recusa")) return send(res, 400, { code: "rejected", message: "CC_VAL_433 Credit card validation has failed" });
      if (body.status) s.status = body.status;
      if (body.auto_recurring) Object.assign(s.auto_recurring, body.auto_recurring);
      if (body.card_token_id) s.trocas = (s.trocas ?? 0) + 1;
    }
    return send(res, 200, s);
  }
  if (path === "/authorized_payments/search") {
    return send(res, 200, {
      results: [...invoices.values()].filter((f) =>
        q.get("payment_id") ? String(f.payment.id) === q.get("payment_id") : f.preapproval_id === q.get("preapproval_id")),
    });
  }
  if ((m = path.match(/^\/authorized_payments\/([^/]+)$/))) {
    const f = invoices.get(m[1]);
    return f ? send(res, 200, f) : send(res, 404, { message: "not found" });
  }
  if (path === "/v1/payments/search") {
    return send(res, 200, { results: [...payments.values()].filter((p) => p.external_reference === q.get("external_reference")).reverse() });
  }
  if ((m = path.match(/^\/v1\/payments\/([^/]+)$/))) {
    const p = payments.get(m[1]);
    return p ? send(res, 200, p) : send(res, 404, { message: "not found" });
  }
  // --- atalhos de teste ---
  if (path === "/_test/subs") return send(res, 200, [...subs.values()]);
  if (path === "/_test/cobrar") {
    const f = cobrar(subs.get(q.get("id")), q.get("status") ?? "approved", q.get("valor") ? Number(q.get("valor")) : undefined);
    if (q.get("aviso") !== "nao") await avisar("subscription_authorized_payment", f.id);
    return send(res, 200, f);
  }
  if (path === "/_test/pagamento") {
    payments.get(q.get("id")).status = q.get("status");
    await avisar("payment", q.get("id"));
    return send(res, 200, payments.get(q.get("id")));
  }
  if (path === "/_test/cancelar") {
    subs.get(q.get("id")).status = "cancelled";
    await avisar("subscription_preapproval", q.get("id"));
    return send(res, 200, {});
  }
  return send(res, 404, { message: "not found" });
}).listen(port, "127.0.0.1", () => console.log(`Mercado Pago falso em http://127.0.0.1:${port}`));
