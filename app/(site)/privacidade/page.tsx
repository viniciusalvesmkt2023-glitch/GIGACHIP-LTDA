import type { Metadata } from "next";
import { Container } from "@/components/ui";
import { formatWhatsapp } from "@/lib/contract/settings";
import { WHATSAPP_DEFAULT } from "@/lib/site";

export const metadata: Metadata = {
  title: "Política de Privacidade",
  description: "Como a Gigachip Ltda trata os seus dados pessoais (LGPD): o que coletamos, para quê, com quem compartilhamos e como exercer seus direitos.",
};

const ATUALIZADA = "30 de novembro de 2026";
const EMAIL = "contato@gigachip.com.br";

function S({ id, titulo, children }: { id?: string; titulo: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-10 scroll-mt-24">
      <h2 className="text-xl font-bold">{titulo}</h2>
      <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-ink/90">{children}</div>
    </section>
  );
}

/**
 * Política de Privacidade (LGPD). Exigida pela Meta para publicar o app do WhatsApp oficial (D47).
 * Sem link no rodapé, a pedido dos sócios; o endereço é informado na Meta e a quem pedir.
 */
export default function PrivacidadePage() {
  const whatsapp = formatWhatsapp(WHATSAPP_DEFAULT) ?? "";
  return (
    <Container className="max-w-3xl py-16">
      <h1 className="text-3xl font-bold">Política de Privacidade</h1>
      <p className="mt-2 text-sm text-muted">Atualizada em {ATUALIZADA}</p>

      <S titulo="1. Quem somos">
        <p>
          <strong>Gigachip Ltda.</strong>, CNPJ 51.968.628/0001-16, Rua Santana Soares, 102 — Jardim Gonzaga, Juazeiro do Norte – CE,
          CEP 63046-530 (“Gigachip”, “nós”). Somos a <strong>controladora</strong> dos dados pessoais tratados no site
          gigachip.com.br, na contratação das linhas, no atendimento e no nosso WhatsApp oficial, nos termos da Lei Geral de
          Proteção de Dados (Lei 13.709/2018 — LGPD).
        </p>
        <p>
          Contato para assuntos de privacidade (encarregado): <strong>{EMAIL}</strong>
          {whatsapp ? <> ou WhatsApp <strong>{whatsapp}</strong></> : null}.
        </p>
      </S>

      <S titulo="2. Quais dados coletamos">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Cadastro:</strong> nome completo, CPF, data de nascimento, e-mail e celular/WhatsApp, informados por você na
            contratação ou no pedido de teste (no teste, do CPF guardamos só um código que não permite ler o número).
          </li>
          <li>
            <strong>Aparelho e chip:</strong> IMEI, EID (eSIM) ou ICCID (chip físico) e a imagem que você envia para comprová-los
            (print do registro do eSIM ou foto da embalagem do chip).
          </li>
          <li>
            <strong>Contrato e identificação:</strong> na assinatura eletrônica, a plataforma de assinatura (Clicksign; contratos
            mais antigos, D4Sign) coleta foto do documento, selfie/biometria facial, código de confirmação, data, hora e endereço
            IP. Guardamos o contrato assinado com o relatório de assinaturas.
          </li>
          <li>
            <strong>Pagamento:</strong> forma de pagamento, valores, vencimentos e situação das cobranças. Os dados do cartão são
            digitados em campos do Mercado Pago (ou do Asaas, nas compras antigas) — a Gigachip <strong>não recebe nem guarda</strong> o número do cartão.
          </li>
          <li>
            <strong>Atendimento pelo WhatsApp:</strong> número, nome do perfil e o conteúdo das mensagens trocadas com o nosso
            WhatsApp oficial (incluindo a confirmação de entrega e leitura).
          </li>
          <li>
            <strong>Uso do site:</strong> endereço IP, navegador e registros de acesso e segurança; cookies essenciais para manter
            você conectado à Área do Cliente e ao formulário de ativação. Não usamos cookies de publicidade de terceiros.
          </li>
        </ul>
      </S>

      <S titulo="3. Para que usamos e com qual base legal">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Contratar, ativar e manter a sua linha</strong>, emitir as cobranças mensais, bloquear/desbloquear a linha por
            atraso e prestar suporte — <em>execução de contrato</em> (art. 7º, V).
          </li>
          <li>
            <strong>Confirmar a sua identidade e prevenir fraudes</strong> (documento, selfie/biometria na assinatura) —{" "}
            <em>prevenção à fraude e segurança do titular</em> (art. 11, II, “g”) e <em>execução de contrato</em>.
          </li>
          <li>
            <strong>Cumprir obrigações legais e fiscais</strong> e guardar registros de acesso — <em>obrigação legal</em> (art. 7º,
            II; Marco Civil da Internet).
          </li>
          <li>
            <strong>Avisos sobre o seu pedido pelo WhatsApp</strong> (pagamento pendente, registro do chip, contrato, ativação) —
            com o seu <em>consentimento</em>, dado na contratação ao marcar a opção de avisos (art. 7º, I). Você pode cancelar a
            qualquer momento respondendo <strong>SAIR</strong>.
          </li>
          <li>
            <strong>Responder quando você nos procura</strong> e melhorar o atendimento — <em>legítimo interesse</em> (art. 7º, IX).
          </li>
          <li>
            <strong>Defender direitos</strong> em processos administrativos ou judiciais — <em>exercício regular de direitos</em>{" "}
            (art. 7º, VI).
          </li>
        </ul>
      </S>

      <S titulo="4. Com quem compartilhamos">
        <p>Não vendemos dados pessoais. Compartilhamos apenas o necessário com empresas que prestam serviços para a Gigachip:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li><strong>Asaas</strong> — cobranças (PIX e boleto) — e <strong>Mercado Pago</strong> — cobranças no cartão de crédito.</li>
          <li><strong>Clicksign</strong> e <strong>D4Sign</strong> — assinatura eletrônica do contrato e identificação.</li>
          <li><strong>Meta (WhatsApp Business)</strong> — envio e recebimento de mensagens no WhatsApp oficial.</li>
          <li><strong>Resend</strong> — envio de e-mails do pedido.</li>
          <li><strong>Vercel</strong> e <strong>Supabase</strong> — hospedagem do site e do banco de dados.</li>
          <li><strong>Google</strong> — planilha interna de controle das linhas (nome do titular e dados da linha).</li>
          <li><strong>Operadora Vivo</strong> — quando necessário para ativar, manter ou bloquear a linha.</li>
          <li><strong>Autoridades</strong> — quando exigido por lei ou ordem judicial.</li>
        </ul>
        <p>
          Alguns desses fornecedores podem armazenar dados em servidores fora do Brasil, com as garantias previstas na LGPD
          (art. 33).
        </p>
      </S>

      <S titulo="5. Por quanto tempo guardamos">
        <p>
          Enquanto a linha estiver ativa e, depois do fim do contrato, pelo prazo necessário para cumprir obrigações legais e
          fiscais e para a defesa em eventuais processos (em regra, até 5 anos). Registros de acesso ao site são guardados por 6
          meses (Marco Civil da Internet). Pedidos não pagos e não concluídos são apagados ou anonimizados quando deixam de ser
          necessários.
        </p>
      </S>

      <S titulo="6. Como protegemos">
        <p>
          CPF, IMEI, EID e ICCID ficam <strong>cifrados</strong> no nosso banco de dados; as imagens enviadas e os contratos
          assinados também ficam cifrados. O acesso da equipe é individual, com senha e verificação em duas etapas, e cada
          visualização de dado sensível fica registrada. Não pedimos documentos por WhatsApp ou e-mail.
        </p>
      </S>

      <S titulo="7. Seus direitos">
        <p>
          Você pode pedir, a qualquer momento: confirmação e acesso aos seus dados, correção, anonimização, bloqueio ou eliminação
          de dados desnecessários, portabilidade, informação sobre com quem compartilhamos, revogação do consentimento e revisão de
          decisões automatizadas (art. 18 da LGPD). Também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).
        </p>
        <p>
          Para isso, escreva para <strong>{EMAIL}</strong>
          {whatsapp ? <> ou chame no WhatsApp <strong>{whatsapp}</strong></> : null}. Para sua segurança, podemos pedir a
          confirmação da sua identidade antes de atender. Respondemos em até 15 dias.
        </p>
      </S>

      <S id="exclusao" titulo="8. Como pedir a exclusão dos seus dados">
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Envie um e-mail para <strong>{EMAIL}</strong> com o assunto <strong>“Excluir meus dados”</strong>, informando o seu
            nome completo e o número do pedido ou o celular usado na compra.
          </li>
          <li>Confirmaremos que o pedido é seu pelo e-mail ou celular cadastrado.</li>
          <li>
            Em até 15 dias, apagamos ou anonimizamos os seus dados, inclusive as conversas do WhatsApp oficial, e confirmamos por
            e-mail. Ficam guardados apenas os dados que a lei nos obriga a manter (por exemplo, o contrato e as cobranças, pelo
            prazo legal) — e só para essa finalidade.
          </li>
        </ol>
        <p>
          Para parar de receber mensagens no WhatsApp sem excluir a conta, basta responder <strong>SAIR</strong>.
        </p>
      </S>

      <S titulo="9. Menores de idade">
        <p>Os nossos serviços são contratados apenas por maiores de 18 anos. Não coletamos dados de crianças de propósito.</p>
      </S>

      <S titulo="10. Mudanças nesta política">
        <p>
          Podemos atualizar esta política. A versão em vigor fica sempre nesta página, com a data da última atualização. Mudanças
          importantes serão avisadas aos clientes por e-mail ou WhatsApp.
        </p>
      </S>
    </Container>
  );
}
