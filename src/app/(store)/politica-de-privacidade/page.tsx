import Link from "next/link";
import { LegalContact, LegalPage, LegalSection } from "@/components/legal/legal-page";
import { getStoreAppearance } from "@/modules/settings/appearance";
import { getPublicStoreContact } from "@/modules/settings/public-contact";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Política de Privacidade",
  description:
    "Saiba como a loja utiliza e protege seus dados pessoais e como exercer seus direitos.",
  alternates: { canonical: "/politica-de-privacidade" },
};

export default async function PrivacyPage() {
  const [appearance, contact] = await Promise.all([
    getStoreAppearance(),
    getPublicStoreContact(),
  ]);
  return (
    <LegalPage title="Política de Privacidade">
      <p>
        Esta Política explica como {appearance.name}, responsável pela operação desta
        loja, trata dados pessoais durante o acesso ao site, o cadastro, o atendimento e a
        realização de compras. O tratamento observa a Lei Geral de Proteção de Dados
        Pessoais (LGPD) e as demais normas aplicáveis.
      </p>

      <LegalSection title="1. Dados que utilizamos">
        <ul>
          <li>
            <strong>Cadastro e identificação:</strong> nome, e-mail, telefone e
            informações fornecidas para criar e manter sua conta.
          </li>
          <li>
            <strong>Compras e entregas:</strong> produtos, características escolhidas,
            endereço, destinatário, histórico de pedidos, pagamentos, trocas e devoluções.
          </li>
          <li>
            <strong>Pagamento:</strong> valor, meio de pagamento, status da operação e
            dados necessários ao processamento e à prevenção de fraudes. Não armazenamos o
            número completo do cartão nem o código de segurança (CVV).
          </li>
          <li>
            <strong>Atendimento:</strong> mensagens e informações que você envia à loja,
            inclusive por WhatsApp.
          </li>
          <li>
            <strong>Dados técnicos:</strong> cookies de sessão e carrinho e registros
            necessários ao funcionamento e à segurança, que podem incluir endereço IP e
            informações do navegador.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="2. Login com Google">
        <p>
          Se você escolher entrar com Google, recebemos os dados básicos autorizados para
          identificação e autenticação, como nome, e-mail, confirmação do e-mail e foto de
          perfil. Não recebemos sua senha do Google nem solicitamos acesso às suas
          mensagens do Gmail, arquivos do Drive ou lista de contatos.
        </p>
        <p>
          Esses dados são utilizados para criar, conectar e autenticar sua conta na loja.
          Não utilizamos os dados recebidos do login Google para publicidade
          personalizada. Você pode gerenciar ou revogar essa conexão nas configurações da
          sua Conta Google; isso não exclui automaticamente o histórico de compras que a
          loja precise conservar.
        </p>
      </LegalSection>

      <LegalSection title="3. Finalidades e bases do tratamento">
        <p>
          Utilizamos dados para criar e autenticar contas, confirmar e-mails, recuperar
          senhas, manter o carrinho, processar compras e pagamentos, organizar entregas ou
          retiradas, prestar atendimento, tratar trocas e devoluções e proteger a loja
          contra fraudes.
        </p>
        <p>
          Conforme a finalidade, o tratamento se fundamenta na execução de contratos e
          procedimentos preliminares solicitados por você, no cumprimento de obrigações
          legais, no exercício regular de direitos e no legítimo interesse, quando cabível
          e respeitados seus direitos. Quando o consentimento for necessário, ele será
          solicitado de forma específica e poderá ser revogado.
        </p>
        <p>
          Avisos opcionais, como notificações de reposição pelo WhatsApp, dependem da sua
          solicitação. Você pode cancelar esses avisos pelo meio indicado na mensagem ou
          pelo atendimento da loja.
        </p>
      </LegalSection>

      <LegalSection title="4. Compartilhamento e prestadores de serviço">
        <p>
          Compartilhamos somente as informações necessárias às finalidades informadas com
          prestadores que apoiam a operação: autenticação com Google, processamento de
          pagamentos, envio de e-mails, hospedagem e banco de dados, serviços de entrega e
          atendimento por WhatsApp.
        </p>
        <p>
          Esses serviços podem incluir Google, Mercado Pago, Resend, Hostinger, Supabase,
          Meta e fornecedores de logística. O atendimento pode utilizar ferramentas
          automatizadas e assistentes virtuais para responder solicitações e apoiar
          compras. Também poderemos fornecer dados para cumprir determinação legal ou
          exercer direitos.
        </p>
        <p>
          Não vendemos seus dados pessoais. Alguns prestadores podem utilizar
          infraestrutura fora do Brasil; nesses casos, devem ser observadas as regras
          aplicáveis à transferência internacional de dados e à sua proteção.
        </p>
      </LegalSection>

      <LegalSection title="5. Cookies e sessão">
        <p>
          Utilizamos cookies e tecnologias necessárias para reconhecer sua sessão, manter
          o carrinho e permitir o funcionamento seguro da loja. Você pode gerenciar
          cookies nas configurações do navegador. Bloqueá-los pode impedir recursos como
          login e continuidade da compra.
        </p>
        <p>
          Tecnologias opcionais de análise ou publicidade, se adotadas, deverão ser
          informadas com seus controles e bases legais correspondentes.
        </p>
      </LegalSection>

      <LegalSection title="6. Conservação e segurança">
        <p>
          Os dados são conservados pelo período necessário às finalidades descritas e ao
          cumprimento de obrigações legais, fiscais e regulatórias, à resolução de
          solicitações e ao exercício de direitos. O encerramento da conta não implica a
          exclusão de registros cuja conservação seja necessária ou obrigatória.
        </p>
        <p>
          Adotamos medidas de proteção compatíveis com a operação, incluindo controle de
          acesso e proteção das credenciais. Mantenha sua senha em sigilo e procure o
          atendimento se identificar uso indevido da sua conta.
        </p>
      </LegalSection>

      <LegalSection title="7. Seus direitos">
        <p>
          Nos termos da LGPD, você pode solicitar confirmação do tratamento, acesso e
          correção dos dados, informações sobre compartilhamento, portabilidade quando
          aplicável e anonimização, bloqueio ou eliminação de dados nas hipóteses legais.
          Também pode revogar consentimentos e solicitar a revisão de decisões
          exclusivamente automatizadas que afetem seus interesses, quando houver.
        </p>
        <p>
          Para proteger sua privacidade, poderemos solicitar informações proporcionais
          para confirmar sua identidade. Solicitações de exclusão serão avaliadas
          considerando as obrigações legais de conservação. Você também pode apresentar
          uma petição à Autoridade Nacional de Proteção de Dados (ANPD).
        </p>
      </LegalSection>

      <LegalSection title="8. Contato e atualizações">
        <LegalContact contact={contact} />
        <p>
          Esta Política poderá ser atualizada para refletir alterações nos serviços ou nas
          normas aplicáveis. A versão vigente e a data de atualização ficam disponíveis
          nesta página. Consulte também nossos{" "}
          <Link href="/termos-de-servico">Termos de Serviço</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
