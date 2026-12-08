import Link from "next/link";
import { LegalContact, LegalPage, LegalSection } from "@/components/legal/legal-page";
import { getStoreAppearance } from "@/modules/settings/appearance";
import { getPublicStoreContact } from "@/modules/settings/public-contact";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Termos de Serviço",
  description:
    "Consulte as condições de uso da loja, cadastro, compras, pagamentos, entregas, trocas e devoluções.",
  alternates: { canonical: "/termos-de-servico" },
};

export default async function TermsPage() {
  const [appearance, contact] = await Promise.all([
    getStoreAppearance(),
    getPublicStoreContact(),
  ]);
  return (
    <LegalPage title="Termos de Serviço">
      <p>
        Estes Termos estabelecem as condições gerais de uso da loja {appearance.name} e de
        seus serviços de cadastro, atendimento e compra. Leia as condições antes de criar
        uma conta ou concluir um pedido. Aplicam-se a legislação brasileira, o Código de
        Defesa do Consumidor e as demais normas pertinentes.
      </p>

      <LegalSection title="1. Cadastro e acesso à conta">
        <p>
          Informe dados corretos e atualizados para que possamos identificar sua conta,
          atender solicitações e executar suas compras. O uso dos serviços deve respeitar
          as regras de capacidade civil e, quando necessário, contar com a participação de
          responsável legal.
        </p>
        <p>
          O cadastro com senha requer confirmação do e-mail. O acesso também pode ser
          feito com uma conta Google verificada, conforme as opções disponíveis. A
          recuperação e a alteração de senha seguem os mecanismos de segurança
          apresentados no site.
        </p>
        <p>
          Você deve manter suas credenciais em sigilo e comunicar suspeitas de acesso
          indevido. A loja não solicita sua senha nem códigos de acesso por mensagens de
          atendimento.
        </p>
      </LegalSection>

      <LegalSection title="2. Produtos, preços e disponibilidade">
        <p>
          As características dos produtos, tamanhos, cores, preços e condições da oferta
          são apresentados nas páginas e no processo de compra. Imagens podem apresentar
          pequenas diferenças de cor conforme a tela utilizada, sem afastar o dever de
          cumprir a oferta e os direitos relacionados à adequação do produto.
        </p>
        <p>
          A disponibilidade depende do estoque. Caso haja indisponibilidade ou divergência
          que impeça o atendimento de um pedido, a loja informará a situação e as
          alternativas cabíveis, respeitando os direitos do consumidor, inclusive quanto à
          restituição de valores, quando aplicável.
        </p>
      </LegalSection>

      <LegalSection title="3. Pedidos e pagamentos">
        <p>
          Confira os itens, as características escolhidas, os dados de contato, o endereço
          e o valor total antes de concluir a compra. O pedido segue as condições de
          confirmação de pagamento e reserva de estoque apresentadas no atendimento ou no
          checkout.
        </p>
        <p>
          Os meios de pagamento disponíveis, descontos, parcelas, juros, acréscimos e
          valor total são informados antes da conclusão. Pagamentos eletrônicos podem
          depender de aprovação do processador responsável. Compras presenciais e acordos
          de pagamento seguem as condições informadas pela loja no momento da venda.
        </p>
      </LegalSection>

      <LegalSection title="4. Entrega e retirada">
        <p>
          As opções, custos e prazos estimados de entrega ou retirada são apresentados
          durante a compra. Informe um endereço correto e dados suficientes para localizar
          o destinatário. A retirada na loja deve observar as orientações de identificação
          e disponibilidade comunicadas no pedido.
        </p>
        <p>
          Em caso de dificuldade ou atraso, procure o atendimento para obter informações e
          exercer as alternativas previstas na legislação aplicável.
        </p>
      </LegalSection>

      <LegalSection title="5. Cancelamentos, trocas e devoluções">
        <p>
          Nas compras realizadas fora do estabelecimento comercial, inclusive pela
          internet, o consumidor pode exercer o direito de arrependimento no prazo legal
          de sete dias, contado da assinatura ou do recebimento do produto, conforme o
          caso. O atendimento deve observar a restituição de valores e a devolução sem
          ônus nas hipóteses previstas em lei.
        </p>
        <p>
          Produtos com vício ou em desacordo com a oferta seguem as garantias e os
          procedimentos previstos no Código de Defesa do Consumidor. Trocas por
          preferência, tamanho ou cor, fora das hipóteses legais obrigatórias, seguem as
          condições informadas pela loja.
        </p>
        <p>
          Para solicitar atendimento, informe o pedido e descreva a situação. Orientaremos
          sobre os próximos passos de devolução, troca, cancelamento ou reembolso. Estes
          Termos não reduzem prazos, garantias ou outros direitos assegurados por lei.
        </p>
      </LegalSection>

      <LegalSection title="6. Uso adequado do site">
        <p>
          Utilize a loja de forma lícita e respeitosa. Não são permitidos fraudes,
          informações falsas, tentativa de acesso a contas de terceiros, exploração de
          falhas ou ações que prejudiquem o funcionamento do serviço.
        </p>
        <p>
          Medidas de proteção e restrições de acesso podem ser adotadas diante de indícios
          de abuso, observadas a proporcionalidade, a possibilidade de atendimento e as
          obrigações relacionadas a pedidos existentes.
        </p>
      </LegalSection>

      <LegalSection title="7. Privacidade e serviços de terceiros">
        <p>
          O tratamento de dados pessoais está descrito na{" "}
          <Link href="/politica-de-privacidade">Política de Privacidade</Link>. A
          autenticação, os pagamentos, a comunicação e as entregas podem utilizar
          prestadores de serviço e seguir também as condições aplicáveis a cada operação.
        </p>
        <p>
          O site pode passar por manutenção ou apresentar indisponibilidades temporárias.
          Em caso de dificuldades, utilize o atendimento da loja. Nenhuma disposição
          destes Termos exclui responsabilidades ou direitos que não possam ser afastados
          pela legislação.
        </p>
      </LegalSection>

      <LegalSection title="8. Atendimento e alterações">
        <LegalContact contact={contact} />
        <p>
          Estes Termos podem ser atualizados para refletir mudanças nos serviços e na
          legislação. As compras já realizadas permanecem sujeitas às condições aplicáveis
          no momento da contratação e aos direitos previstos em lei. A data da versão
          atual aparece no início desta página.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
