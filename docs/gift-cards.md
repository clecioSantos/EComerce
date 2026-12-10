# Cartões de presente

O administrador configura a venda em `/admin/cartoes-presente`: valores fixos em reais, permissão para personalizar e limites mínimo/máximo. A venda começa desativada. Os valores são armazenados em centavos inteiros.

O cliente compra em `/cartoes-presente`, autenticado, e paga via PIX usando o provedor de pagamentos configurado. O pedido é digital, sem frete e sem movimentar estoque. O cartão permanece pendente até a confirmação do pagamento, tanto pelo retorno síncrono quanto por webhook ou reconciliação. A mesma tentativa de compra não cria outra cobrança. O comprador recupera o cartão pelos detalhes do pedido na sua conta.

Após aprovação, o PDF contém nome da loja, logotipo configurado na identidade visual, valor, código e QR code. Se não houver logo configurado, utiliza a identidade pelo nome da loja. Se um logo configurado não puder ser carregado, o download informa erro para não entregar um cartão com a marca faltando. A imagem deve estar disponível por HTTPS público, sem redirecionamento, e ter até 2 MB. O QR usa `NEXT_PUBLIC_SITE_URL`, que precisa apontar para o endereço público definitivo da loja.

## Uso único em dois canais

- **Loja física:** o QR abre a consulta pública do cartão. Quando a pessoa está autenticada como administradora, abre a tela administrativa com o valor e situação atual. O lojista escolhe “Registrar uso na loja física” e confirma. Consultar ou baixar o PDF não consome o cartão.
- **Site:** o cliente cola o código ou link no checkout e aplica. O desconto é calculado no servidor após promoções, cupom e frete. O desconto nunca excede o total do pedido. Se o cartão cobrir o total, o pedido é confirmado sem chamar o provedor de pagamento; caso contrário, cobra-se apenas a diferença.
- O cartão é usado uma única vez. O valor excedente não gera saldo; essa regra aparece na compra, PDF e checkout.
- Durante um pedido online pendente, o cartão fica reservado e não pode ser resgatado no balcão nem em outra compra. A confirmação do pagamento consome o cartão na mesma transação que confirma o pedido. Falha, cancelamento ou expiração liberam uma reserva ainda não utilizada.
- A expiração segue a rotina existente `/api/internal/expire-reservations` e seu agendamento. É necessário manter essa rotina ativa para liberar pedidos abandonados após o prazo de reserva de estoque.
- Cartões utilizados não são reativados automaticamente por cancelamentos ou reembolsos de mercadorias. O lojista deve tratar devoluções conforme sua política. O reembolso da **compra do cartão** só é permitido antes de seu uso ou reserva, pelo valor integral, e bloqueia o cartão antes da chamada ao provedor. Se essa chamada falhar, o cartão permanece bloqueado para revisão do lojista, evitando um resgate durante um reembolso incerto.

## Banco e implantação

1. Gere o cliente Prisma: `npm run db:generate`.
2. Revise/aplique a migração `prisma/migrations/20261210000100_gift_cards/migration.sql` pelo fluxo Prisma do ambiente de implantação. Não use `db push` nem reinicie o banco para aplicar esta funcionalidade.
3. Faça build e publique a aplicação.
4. Confirme nome, logo e `NEXT_PUBLIC_SITE_URL`. No painel, configure os valores e habilite a venda.

A migração desta funcionalidade foi aplicada ao banco configurado no workspace pelo `prisma migrate deploy`. A conferência prévia confirmou que todas as migrações existentes deste checkout já estavam aplicadas; somente a migração de cartões de presente foi executada, sem reset ou alteração do histórico anterior. A venda permanece desativada até a configuração pelo administrador. Para outros ambientes, siga os passos acima.

As tabelas novas têm RLS habilitado e não dão acesso aos papéis públicos, `anon` ou `authenticated`. O acesso ocorre pelas funções de servidor, com os controles de sessão e administrador existentes. Os códigos são aleatórios, com 256 bits de entropia, e os PDFs não são armazenados em pasta pública. Downloads usam `Cache-Control: private, no-store`. Eventos de uso registram o canal e o responsável.

## Validação

Os testes específicos cobrem configuração e limites, valores em centavos, uso integral/parcial até zerar o pedido, autorização administrativa, transições condicionais que bloqueiam reutilização, liberação de reserva, repetição idempotente do mesmo checkout e geração de PDF com o endereço exato do QR code.

Validação realizada após integrar a main: 537 testes aprovados, TypeScript sem erros e lint dos arquivos da funcionalidade sem erros. O PDF foi renderizado e conferido visualmente. Após aplicar a migração, consultas confirmaram RLS ativo e ausência de acesso pelos papéis públicos às tabelas novas. A checagem HTTP local confirmou a página pública (200, venda desativada), proteção do painel (redirecionamento para login) e rejeição de download de cartão inexistente (404). O parcelamento considera somente o valor restante após o cartão de presente; quando este cobre o pedido, não exige dados de cartão de crédito nem faz cobrança adicional.
