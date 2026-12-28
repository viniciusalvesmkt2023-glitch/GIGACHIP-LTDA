import { Check, FileSignature, MessageCircle, PhoneCall, Signal, Smartphone, Unlock, Wallet } from "lucide-react";
import { TituloFaixa } from "./efeitos-codigos";
import { AoEntrar, TempoLigacao } from "./efeitos-home";

/**
 * "Por que a Gigachip" (D88): quatro quadros de tamanhos e cores diferentes (azul, branco e
 * escuro), cada um com a própria cena em movimento. Os textos são os mesmos de antes.
 */
export function Destaques() {
  return (
    <section className="gc-destaques t-dark">
      <div className="container-site">
        <div className="text-center">
          <TituloFaixa
            linhas={["Internet de verdade.", <span key="p" className="gc-text-gradient">Sem pegadinha.</span>]}
          />
        </div>
        <AoEntrar className="px-bento" limite={0.15}>
          <article className="px-bloco px-bloco-azul">
            <div className="px-torre" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <span>
                <Signal size={42} strokeWidth={2.6} />
              </span>
            </div>
            <div>
              <h3>Linha oficial Vivo</h3>
              <p>Chip e plano de verdade, na rede Vivo. Sem gambiarra, sem VPN, sem app estranho.</p>
            </div>
          </article>

          <article className="px-bloco px-bloco-claro">
            <div className="px-lig" aria-hidden="true">
              <span className="px-lig-ico">
                <PhoneCall size={22} />
              </span>
              <span>
                <small>Em ligação</small>
                <TempoLigacao />
              </span>
              <span className="px-lig-ondas">
                {Array.from({ length: 14 }, (_, i) => (
                  <i key={i} style={{ ["--n" as string]: i }} />
                ))}
              </span>
            </div>
            <div>
              <h3>Ligações ilimitadas</h3>
              <p>Fale à vontade para todo o Brasil, sem ficar contando minuto.</p>
            </div>
          </article>

          <article className="px-bloco px-bloco-escuro">
            <div className="px-livre" aria-hidden="true">
              <span className="px-livre-papel">
                <s>Fidelidade</s>
                <s>Multa</s>
                <s>Letra miúda</s>
              </span>
              <span className="px-livre-cad">
                <Unlock size={34} />
              </span>
            </div>
            <div>
              <h3>Zero fidelidade</h3>
              <p>Sem multa e sem letra miúda. Quer cancelar? É só pedir.</p>
            </div>
          </article>

          <article className="px-bloco px-bloco-claro">
            <ol className="px-online" aria-hidden="true">
              {[
                { Icone: Smartphone, t: "Escolheu" },
                { Icone: Wallet, t: "Pagou" },
                { Icone: FileSignature, t: "Assinou" },
                { Icone: MessageCircle, t: "Ativou" },
              ].map(({ Icone, t }, i) => (
                <li key={t} style={{ ["--n" as string]: i }}>
                  <span>
                    <Icone size={22} />
                    <b>
                      <Check size={12} strokeWidth={4} />
                    </b>
                  </span>
                  {t}
                </li>
              ))}
            </ol>
            <div>
              <h3>100% online</h3>
              <p>Do pagamento à ativação, tudo pelo celular. Sem loja e sem fila.</p>
            </div>
          </article>
        </AoEntrar>
      </div>
    </section>
  );
}
