"use client";

import { useActionState, useState } from "react";
import { shrink } from "@/app/(fluxo)/ativacao/registro";
import { buttonStyles } from "@/components/ui";
import { formatBRL } from "@/lib/domain/money";
import type { FormState } from "./actions";

type Action = (p: FormState, fd: FormData) => Promise<FormState>;

const input = "mt-1 w-full rounded-xl border border-border bg-white px-4 py-3 outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";

function Msg({ s }: { s: FormState }) {
  if (!s.message) return null;
  return <p role="alert" className={`rounded-xl p-3 text-sm ${s.ok ? "bg-green-50 text-success" : "bg-red-50 text-danger"}`}>{s.message}</p>;
}

export function SetupForm({ action }: { action: Action }) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <form action={a} className="space-y-4">
      <Msg s={s} />
      <label className="block text-sm font-medium">Código de configuração<input name="setupToken" type="password" required className={input} /></label>
      <label className="block text-sm font-medium">Seu nome<input name="name" required className={input} /></label>
      <label className="block text-sm font-medium">E-mail<input name="email" type="email" required className={input} /></label>
      <label className="block text-sm font-medium">Senha (12+ caracteres, letras e números)<input name="password" type="password" autoComplete="new-password" required className={input} /></label>
      <button disabled={pending} className={`${buttonStyles.primary} w-full`}>{pending ? "Criando..." : "Criar acesso de dono"}</button>
    </form>
  );
}

export function NewStaffForm({ action }: { action: Action }) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <form action={a} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><Msg s={s} /></div>
      <label className="text-sm font-medium">Nome<input name="name" required className={input} /></label>
      <label className="text-sm font-medium">E-mail<input name="email" type="email" required className={input} /></label>
      <label className="text-sm font-medium">Senha inicial<input name="password" type="password" autoComplete="new-password" required className={input} /></label>
      <label className="text-sm font-medium">Função
        <select name="role" className={input} defaultValue="ativador">
          <option value="admin">Administrador</option>
          <option value="ativador">Ativador</option>
          <option value="atendente">Atendente</option>
          <option value="financeiro">Financeiro</option>
          <option value="owner">Dono</option>
        </select>
      </label>
      <button disabled={pending} className={`${buttonStyles.primary} sm:col-span-2`}>{pending ? "Salvando..." : "Adicionar à equipe"}</button>
    </form>
  );
}

export function RevealButton({ action, orderId, field, label }: { action: Action; orderId: string; field: string; label: string }) {
  const [s, a, pending] = useActionState(action, {});
  if (s.value) return <span className="font-mono">{s.value}</span>;
  return (
    <form action={a} className="inline">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="field" value={field} />
      <button disabled={pending} className="text-sm font-medium text-brand underline" title="Fica registrado na auditoria">
        {pending ? "..." : label}
      </button>
      {s.message && <span className="ml-2 text-xs text-muted">{s.message}</span>}
    </form>
  );
}

export function IdentityDecisionForm({ action, orderId }: { action: Action; orderId: string }) {
  const [s, a, pending] = useActionState(action, {});
  if (s.ok) return <Msg s={s} />;
  return (
    <form action={a} className="space-y-3">
      <Msg s={s} />
      <input type="hidden" name="orderId" value={orderId} />
      <label className="block text-sm font-medium">
        Motivo (só se for pedir novas fotos — o cliente verá este texto)
        <input name="reason" placeholder="Ex.: foto do documento está desfocada" className={input} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button name="decision" value="aprovar" disabled={pending} className={`${buttonStyles.primary} bg-success hover:bg-green-800`}>Aprovar identidade</button>
        <button name="decision" value="recusar" disabled={pending} className={buttonStyles.secondary}>Pedir novas fotos</button>
      </div>
    </form>
  );
}

/** Botão simples que chama uma ação do painel e mostra o resultado. */
export function ActionButton({ action, orderId, label, variant = "secondary" }: { action: Action; orderId?: string; label: string; variant?: "primary" | "secondary" }) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <form action={a} className="space-y-2">
      {orderId && <input type="hidden" name="orderId" value={orderId} />}
      <button disabled={pending} className={`${buttonStyles[variant]} py-2`}>{pending ? "Aguarde..." : label}</button>
      <Msg s={s} />
      {s.value && <pre className="whitespace-pre-wrap rounded-xl bg-surface p-3 text-xs">{s.value}</pre>}
    </form>
  );
}

/** Confere no Asaas (Pix) ou no Mercado Pago (cartão); se foi pago com valor diferente, dono/administrador pode aceitar o valor (D86). */
export function CheckPaymentForm({ action, orderId }: { action: Action; orderId: string }) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <form action={a} className="space-y-2">
      <input type="hidden" name="orderId" value={orderId} />
      <button disabled={pending} className={`${buttonStyles.primary} py-2`}>{pending ? "Aguarde..." : "Conferir pagamento"}</button>
      <Msg s={s} />
      {s.acceptCents !== undefined && (
        <>
          <button disabled={pending} name="aceitar" value={s.acceptCents} className={`${buttonStyles.secondary} py-2`}>
            Aceitar {formatBRL(s.acceptCents)} e confirmar o pagamento
          </button>
          <p className="text-xs text-muted">O pedido segue normalmente. A mensalidade do plano no painel não muda.</p>
        </>
      )}
    </form>
  );
}

export function ChangeEmailForm({ action, orderId, current }: { action: Action; orderId: string; current: string }) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <details className="mt-3 rounded-xl border border-border p-3 text-sm">
      <summary className="cursor-pointer font-medium text-brand">Corrigir e-mail do cliente</summary>
      <form action={a} className="mt-3 space-y-2">
        <input type="hidden" name="orderId" value={orderId} />
        <p className="text-xs text-muted">
          Antes de trocar, confirme com o cliente pelo celular cadastrado. Se o contrato ainda não foi assinado, o antigo é
          cancelado e um novo vai para o e-mail correto (usa 1 documento a mais do plano de assinatura).
        </p>
        <input name="email" type="email" required defaultValue={current} className={input} />
        <button disabled={pending} className={`${buttonStyles.primary} py-2`}>{pending ? "Corrigindo..." : "Salvar e reenviar"}</button>
        <Msg s={s} />
      </form>
    </details>
  );
}

export function ActivateLineForm({
  action, orderId, numbers, defaults,
}: {
  action: Action;
  orderId: string;
  numbers: { id: string; label: string }[];
  defaults: { iccid: string; smartDados: string; salePrice: string; cost: string; nextDue: string; customer: string; simType?: "esim" | "physical" };
}) {
  const [s, a, pending] = useActionState(action, {});
  if (s.ok) return <Msg s={s} />;
  return (
    <form action={a} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="orderId" value={orderId} />
      <div className="sm:col-span-2"><Msg s={s} /></div>
      <p className="text-sm sm:col-span-2">Cliente: <strong>{defaults.customer}</strong></p>
      <label className="text-sm font-medium sm:col-span-2">Número disponível (estoque)
        <select name="lineId" required className={input} defaultValue="">
          <option value="" disabled>{numbers.length ? "Escolha o número que foi ativado" : "Nenhum número disponível — cadastre em Linhas"}</option>
          {numbers.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
        </select>
      </label>
      <label className="text-sm font-medium sm:col-span-2">{defaults.simType === "esim" ? "EID do eSIM (vai na coluna ICCID da planilha)" : "ICCID do chip"}
        <input name="iccid" required inputMode="numeric" maxLength={40} defaultValue={defaults.iccid}
          placeholder={defaults.simType === "esim" ? "32 números do EID" : "Digite o ICCID"} className={`${input} font-mono`} />
        <span className="mt-1 block text-xs font-normal text-muted">
          {defaults.iccid ? "Preenchido com o que o cliente enviou — confira antes de confirmar." : defaults.simType === "esim" ? "EID: 32 números, começa com 89." : "ICCID: 18 a 22 números, começa com 89."}
        </span>
      </label>
      <label className="text-sm font-medium">Smart-Dados
        <input name="smartDados" required defaultValue={defaults.smartDados} className={input} />
      </label>
      <label className="text-sm font-medium">Venda final (R$)
        <input name="salePrice" required defaultValue={defaults.salePrice} className={input} />
      </label>
      <label className="text-sm font-medium">Valor do gestor (R$)
        <input name="cost" required defaultValue={defaults.cost} className={input} />
      </label>
      <label className="text-sm font-medium">Próximo vencimento
        <input value={defaults.nextDue} readOnly className={`${input} bg-surface`} />
      </label>
      <p className="text-xs text-muted sm:col-span-2">
        Login Vivo, número, plano PJ e forma de pagamento já cadastrados no número não são alterados. A data de ativação é hoje.
      </p>
      <button disabled={pending} className={`${buttonStyles.primary} bg-success hover:bg-green-800 sm:col-span-2`}>
        {pending ? "Ativando..." : "Confirmar ativação"}
      </button>
    </form>
  );
}

export function AddNumbersForm({ action }: { action: Action }) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <form action={a} className="space-y-3">
      <Msg s={s} />
      <label className="block text-sm font-medium">Login Vivo Gestão (padrão)
        <input name="vivoLogin" className={input} placeholder="Ex.: 471500000" />
      </label>
      <label className="block text-sm font-medium">Números (um por linha)
        <textarea name="numbers" rows={6} required className={`${input} font-mono`}
          placeholder={"11900000001;Internet Móvel 10GB Emp 4G\n11900000002;Smart Empresas 6+200GB"} />
      </label>
      <p className="text-xs text-muted">
        Formatos aceitos: <code>número</code>, <code>número;plano PJ</code> ou <code>login;número;plano PJ</code>. Também dá para
        copiar as colunas Login, Número e Plano PJ da planilha e colar aqui.
      </p>
      <button disabled={pending} className={`${buttonStyles.primary} py-2`}>{pending ? "Salvando..." : "Adicionar ao estoque"}</button>
    </form>
  );
}

export function MinOverdueForm({ action, current }: { action: Action; current: string }) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <form action={a} className="flex flex-wrap items-end gap-3">
      <label className="text-sm font-medium">Valor mínimo da cobrança (R$)
        <input name="minimo" required defaultValue={current} className={input} />
      </label>
      <button disabled={pending} className={`${buttonStyles.primary} py-3`}>{pending ? "Salvando..." : "Salvar"}</button>
      <div className="w-full"><Msg s={s} /></div>
    </form>
  );
}

/** Cartão no site (D94): liga/desliga e quanto custa a mais que o Pix. */
export function CartaoForm({ action, ligado, acrescimo, pode, exemplos }: { action: Action; ligado: boolean; acrescimo: string; pode: boolean; exemplos: string }) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <form action={a} className="flex flex-wrap items-end gap-4">
      <label className="text-sm font-medium">Quanto o cartão custa a mais (%)
        <input name="acrescimo" required defaultValue={acrescimo} inputMode="decimal" className={input} />
      </label>
      <label className="flex items-center gap-2 py-3 text-sm font-medium">
        <input type="checkbox" name="ligado" value="sim" defaultChecked={ligado} disabled={!pode} /> Mostrar o cartão no site
      </label>
      <button disabled={pending} className={`${buttonStyles.primary} py-3`}>{pending ? "Salvando..." : "Salvar"}</button>
      <p className="w-full text-sm text-muted">{exemplos}</p>
      <div className="w-full"><Msg s={s} /></div>
    </form>
  );
}

export function TesteSiteForm({ action, ligado, valor }: { action: Action; ligado: boolean; valor: string }) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <form action={a} className="flex flex-wrap items-end gap-4">
      <label className="text-sm font-medium">Quanto custa o teste (R$)
        <input name="valor" required defaultValue={valor} inputMode="decimal" className={input} />
      </label>
      <label className="flex items-center gap-2 py-3 text-sm font-medium">
        <input key={String(ligado)} type="checkbox" name="ligado" value="sim" defaultChecked={ligado} /> Mostrar o teste no site
      </label>
      <button disabled={pending} className={`${buttonStyles.primary} py-3`}>{pending ? "Salvando..." : "Salvar"}</button>
      <div className="w-full"><Msg s={s} /></div>
    </form>
  );
}

export function CostForm({ action, current }: { action: Action; current: string }) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <form action={a} className="flex flex-wrap items-end gap-3">
      <label className="text-sm font-medium">Valor pago ao gestor por linha (R$)
        <input name="cost" required defaultValue={current} className={input} />
      </label>
      <button disabled={pending} className={`${buttonStyles.primary} py-3`}>{pending ? "Salvando..." : "Salvar"}</button>
      <div className="w-full"><Msg s={s} /></div>
    </form>
  );
}

/** E-mail que recebe os avisos do sistema (D76), com botão de teste. */
export function AlertEmailForm({ action, testAction, current }: { action: Action; testAction: Action; current: string }) {
  const [s, a, pending] = useActionState(action, {});
  const [t, ta, testing] = useActionState(testAction, {});
  return (
    <div className="space-y-3">
      <form action={a} className="flex flex-wrap items-end gap-3">
        <label className="min-w-64 flex-1 text-sm font-medium">E-mail para avisos
          <input name="email" type="email" defaultValue={current} placeholder="Em branco = sem avisos" className={input} />
        </label>
        <button disabled={pending} className={`${buttonStyles.primary} py-3`}>{pending ? "Salvando..." : "Salvar"}</button>
      </form>
      <Msg s={s} />
      <form action={ta}>
        <button disabled={testing} className={`${buttonStyles.secondary} py-2`}>{testing ? "Enviando..." : "Mandar e-mail de teste"}</button>
      </form>
      <Msg s={t} />
    </div>
  );
}

/** Botão de ação com campos escondidos (ex.: desbloquear). */
export function HiddenFieldsButton({ action, fields, label, variant = "secondary", confirm }: {
  action: Action; fields: Record<string, string>; label: string; variant?: "primary" | "secondary"; confirm?: string;
}) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <form action={a} className="space-y-2" onSubmit={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button disabled={pending} className={`${buttonStyles[variant]} py-2`}>{pending ? "Aguarde..." : label}</button>
      <Msg s={s} />
    </form>
  );
}

/** "Bloqueei na Vivo" — com a opção de ligar a linha da planilha ao cliente do Asaas. */
export function BlockForm({ action, customerId, name, lines, suggestedLineId }: {
  action: Action; customerId: string; name: string; lines: { id: string; label: string }[] | null; suggestedLineId: string | null;
}) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <form action={a} className="space-y-2" onSubmit={(e) => { if (!window.confirm(`Confirma que você BLOQUEOU a linha de ${name} na Vivo?`)) e.preventDefault(); }}>
      <input type="hidden" name="customerId" value={customerId} />
      {lines && lines.length > 0 && (
        <label className="block text-xs text-muted">
          Qual número é? (opcional)
          <select name="lineId" defaultValue={suggestedLineId ?? ""} className="mt-1 w-full rounded-lg border border-border bg-white px-2 py-2 text-sm text-foreground">
            <option value="">Não sei qual é</option>
            {lines.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </label>
      )}
      <button disabled={pending} className={`${buttonStyles.primary} w-full py-2`}>{pending ? "Aguarde..." : "Bloqueei na Vivo"}</button>
      <Msg s={s} />
    </form>
  );
}

export function SheetConfigForm({ action, url, tab }: { action: Action; url: string; tab: string }) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <form action={a} className="space-y-3">
      <label className="block text-sm font-medium">Link da planilha (copie da barra do navegador)
        <input name="url" required defaultValue={url} className={input} placeholder="https://docs.google.com/spreadsheets/d/..." />
      </label>
      <label className="block text-sm font-medium">Nome da aba (opcional — em branco, o sistema procura em todas)
        <input name="tab" defaultValue={tab} className={input} />
      </label>
      <button disabled={pending} className={`${buttonStyles.primary} py-2`}>{pending ? "Salvando..." : "Salvar"}</button>
      <Msg s={s} />
    </form>
  );
}

export function LineEditForm({ action, line, legacy }: {
  action: Action;
  legacy: boolean;
  line: { id: string; customer: string; iccid: string; smartDados: string; activatedOn: string; salePrice: string; cost: string; dueDate: string; notes: string };
}) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <form action={a} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="lineId" value={line.id} />
      <div className="sm:col-span-2"><Msg s={s} /></div>
      {legacy && (
        <label className="text-sm font-medium sm:col-span-2">Cliente
          <input name="customer" required defaultValue={line.customer} className={input} />
        </label>
      )}
      <label className="text-sm font-medium sm:col-span-2">ICCID atual
        <input name="iccid" inputMode="numeric" defaultValue={line.iccid} className={`${input} font-mono`} />
      </label>
      <label className="text-sm font-medium">Smart-Dados
        <input name="smartDados" defaultValue={line.smartDados} className={input} placeholder="Franquia de 100+100GB" />
      </label>
      <label className="text-sm font-medium">Ativação
        <input name="activatedOn" type="date" defaultValue={line.activatedOn} className={input} />
      </label>
      <label className="text-sm font-medium">Venda final (R$)
        <input name="salePrice" defaultValue={line.salePrice} className={input} placeholder="124,99" />
      </label>
      <label className="text-sm font-medium">Valor do gestor (R$)
        <input name="cost" defaultValue={line.cost} className={input} placeholder="30,00" />
      </label>
      {legacy && (
        <label className="text-sm font-medium">Vencimento
          <input name="dueDate" type="date" defaultValue={line.dueDate} className={input} />
        </label>
      )}
      <label className="text-sm font-medium sm:col-span-2">Observações (só no painel, não vai para a planilha)
        <textarea name="notes" rows={3} defaultValue={line.notes} className={input} />
      </label>
      <button disabled={pending} className={`${buttonStyles.primary} py-3 sm:col-span-2`}>{pending ? "Salvando..." : "Salvar correção"}</button>
    </form>
  );
}

/** Cancelar só a Watch TV (pede confirmação: muda o valor da assinatura no Asaas). */
export function CancelWatchTvForm({ action, orderId, novoValor }: { action: Action; orderId: string; novoValor: string }) {
  const [s, a, pending] = useActionState(action, {});
  if (s.ok) return <Msg s={s} />;
  return (
    <details className="rounded-xl border border-border p-3 text-sm">
      <summary className="cursor-pointer font-medium text-danger">Cancelar só a Watch TV</summary>
      <form action={a} className="mt-3 space-y-2">
        <input type="hidden" name="orderId" value={orderId} />
        <p className="text-xs text-muted">
          A linha continua. A assinatura passa a cobrar só a linha ({novoValor}/mês), inclusive as cobranças já geradas
          e ainda não pagas. Depois, cancele o acesso no sistema da Watch.
        </p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="confirmo" value="sim" required /> Confirmei com o cliente
        </label>
        <button disabled={pending} className={`${buttonStyles.secondary} py-2`}>{pending ? "Cancelando..." : "Cancelar a Watch TV"}</button>
        <Msg s={s} />
      </form>
    </details>
  );
}

/** Como o cliente se identifica ao assinar o contrato na Clicksign (D45). */
export function ClicksignAuthForm({ action, current, options }: { action: Action; current: string; options: { value: string; label: string }[] }) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <form action={a} className="space-y-3">
      {options.map((o) => (
        <label key={o.value} className="flex items-start gap-2 text-sm">
          <input type="radio" name="auth" value={o.value} defaultChecked={current === o.value} className="mt-1" />
          <span>{o.label}</span>
        </label>
      ))}
      <button disabled={pending} className={`${buttonStyles.primary} py-3`}>{pending ? "Salvando..." : "Salvar"}</button>
      <Msg s={s} />
    </form>
  );
}

/** Campo de foto que reduz a imagem no navegador antes de enviar (cabe no limite do servidor). */
function FotoCampo({ name, label }: { name: string; label: string }) {
  const [estado, setEstado] = useState<{ previa: string | null; erro: string | null; ocupado: boolean }>({ previa: null, erro: null, ocupado: false });
  return (
    <label className="block rounded-lg border border-dashed border-border p-2 text-xs font-medium">
      {label}
      <input
        name={name}
        type="file"
        accept="image/*"
        className="mt-1 block w-full text-xs"
        onChange={async (e) => {
          const input = e.currentTarget;
          const f = input.files?.[0];
          if (!f) return setEstado({ previa: null, erro: null, ocupado: false });
          setEstado({ previa: null, erro: null, ocupado: true });
          let blob: Blob | null = null;
          try {
            blob = await shrink(f, 1400, 0.82);
          } catch {
            blob = f.size <= 1_400_000 ? f : null;
          }
          if (!blob || blob.size > 1_400_000) {
            input.value = "";
            return setEstado({ previa: null, erro: "Não consegui abrir esta foto. Salve como JPG (ou tire um print) e tente de novo.", ocupado: false });
          }
          const pronto = new File([blob], `${name}.jpg`, { type: blob.type || "image/jpeg" });
          const dt = new DataTransfer();
          dt.items.add(pronto);
          input.files = dt.files;
          setEstado({ previa: URL.createObjectURL(pronto), erro: null, ocupado: false });
        }}
      />
      {estado.ocupado && <span className="mt-1 block text-muted">Preparando a foto...</span>}
      {/* eslint-disable-next-line @next/next/no-img-element -- prévia local da foto escolhida */}
      {estado.previa && <img src={estado.previa} alt="" className="mt-2 h-24 w-full rounded-md object-cover" />}
      {estado.erro && <span className="mt-1 block text-danger">{estado.erro}</span>}
    </label>
  );
}

/**
 * "Assinou fora do sistema ou mandou os documentos pelo WhatsApp? Avançar etapa" (D46/D76):
 * contrato + identidade concluídos à mão, com o PDF do contrato e as fotos do documento/selfie
 * (opcionais), guardados cifrados.
 */
export function ManualSignForm({ action, orderId }: { action: Action; orderId: string }) {
  const [s, a, pending] = useActionState(action, {});
  if (s.ok) return <Msg s={s} />;
  return (
    <details className="rounded-xl border border-border p-3 text-sm">
      <summary className="cursor-pointer font-medium text-brand">Cliente mandou os documentos pelo WhatsApp ou assinou fora? Anexar e avançar</summary>
      <form action={a} className="mt-3 space-y-3">
        <input type="hidden" name="orderId" value={orderId} />
        <p className="text-xs text-muted">
          Use quando o cliente não conseguiu assinar pelo sistema e mandou os documentos por outro caminho (WhatsApp, D4Sign à mão…).
          Anexe as fotos e/ou o PDF: ficam guardados protegidos neste pedido. O contrato e a identidade ficam como concluídos e o
          pedido vai para “Pronto para ativar”. O envio pendente na Clicksign é cancelado. Fica registrado na auditoria com o seu nome.
        </p>
        <label className="block font-medium">
          Motivo
          <textarea name="motivo" required rows={2} className={input} placeholder="Ex.: biometria falhou; cliente mandou documento e selfie pelo WhatsApp em 19/12" />
        </label>
        <div className="grid gap-2 sm:grid-cols-3">
          <FotoCampo name="doc_front" label="Documento (frente)" />
          <FotoCampo name="doc_back" label="Documento (verso)" />
          <FotoCampo name="selfie" label="Selfie do cliente" />
        </div>
        <label className="block font-medium">
          PDF do contrato assinado (opcional)
          <input name="pdf" type="file" accept="application/pdf" className="mt-1 block w-full text-sm" />
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="conferi" value="sim" required className="mt-1" />
          <span>Conferi o documento e o rosto do cliente (e o contrato, se tiver).</span>
        </label>
        <button disabled={pending} className={`${buttonStyles.primary} py-2`}>{pending ? "Salvando..." : "Anexar e avançar para ativação"}</button>
        <Msg s={s} />
      </form>
    </details>
  );
}

/** Funil 4 (D52): envia o PDF da Vivo (ou imagem) com o QR code do eSIM para o WhatsApp do cliente. */
export function EsimQrForm({ action, orderId, resend }: { action: Action; orderId: string; resend: boolean }) {
  const [s, a, pending] = useActionState(action, {});
  return (
    <form action={a} className="space-y-3 text-sm">
      <input type="hidden" name="orderId" value={orderId} />
      <label className="block font-medium">
        {resend ? "Trocar e reenviar o QR code" : "PDF da Vivo com o QR code do eSIM (ou uma imagem)"}
        <input name="qr" type="file" required accept="application/pdf,image/png,image/jpeg" className="mt-1 block w-full text-sm" />
      </label>
      <button disabled={pending} className={`${resend ? buttonStyles.secondary : buttonStyles.primary} py-2`}>
        {pending ? "Enviando..." : resend ? "Reenviar QR code" : "Enviar QR code no WhatsApp"}
      </button>
      <Msg s={s} />
    </form>
  );
}

/** Indicação (D54): vincular na mão quem indicou (código do link ou celular). */
export function ReferralForm({ action, orderId }: { action: Action; orderId: string }) {
  const [s, a, pending] = useActionState(action, {});
  if (s.ok) return <Msg s={s} />;
  return (
    <details className="rounded-xl border border-border p-3 text-sm">
      <summary className="cursor-pointer font-medium text-brand">Veio por indicação? Vincular quem indicou</summary>
      <form action={a} className="mt-3 space-y-3">
        <input type="hidden" name="orderId" value={orderId} />
        <label className="block font-medium">
          Código do link (ex.: ana7k2) ou celular de quem indicou
          <input name="quem" required className={input} placeholder="ana7k2 ou (88) 99999-0000" />
        </label>
        <button disabled={pending} className={`${buttonStyles.primary} py-2`}>{pending ? "Salvando..." : "Vincular indicação"}</button>
        <Msg s={s} />
      </form>
    </details>
  );
}
