# Cartões de presente

O administrador configura a venda em `/admin/cartoes-presente`: valores fixos em reais, permissão para personalizar e limites mínimo/máximo. A venda começa desativada. Os valores são armazenados em centavos inteiros. Quando desativada, a compra não aparece no cabeçalho, menu móvel ou rodapé. Cartões comprados anteriormente continuam válidos para uso.

O cliente escolhe o valor em `/cartoes-presente` e adiciona ao carrinho, inclusive como convidado. Pode ajustar a quantidade, remover cartões e comprar junto com produtos físicos. O pagamento ocorre no checkout comum, usando os métodos disponíveis na loja, inclusive cartão de crédito e parcelamento. A adição ao carrinho não gera pedido nem cobrança.

Pedidos só de cartões têm entrega digital, sem endereço de entrega, frete ou movimentação de estoque. Em pedidos mistos, apenas os produtos físicos participam do frete e do estoque. Cada unidade comprada gera um cartão independente, pelo valor escolhido, sem descontos promocionais sobre o valor de face. A configuração é validada novamente ao criar o pedido, impedindo a compra de cartões de um carrinho antigo se a venda tiver sido desativada.

Os cartões permanecem pendentes até a confirmação do pagamento, tanto pelo retorno síncrono quanto por webhook ou reconciliação. Só então são liberados para uso e download. Os links de todos os PDFs ficam na confirmação da compra e nos detalhes do pedido na conta. O envio repetido da mesma tentativa não duplica a adição ao carrinho nem a emissão dos cartões no pedido.

Após aprovação, o PDF contém nome da loja, logotipo configurado na identidade visual, valor, código e QR code. Se não houver logo configurado, utiliza a identidade pelo nome da loja. Se um logo configurado não puder ser carregado, o download informa erro para não entregar um cartão com a marca faltando. A imagem deve estar disponível por HTTPS público, sem redirecionamento, e ter até 2 MB. O QR usa `NEXT_PUBLIC_SITE_URL`, que precisa apontar para o endereço público definitivo da loja.

## Uso único em dois canais

- **Loja física:** o QR abre a consulta pública do cartão. Quando a pessoa está autenticada como administradora, abre a tela administrativa com o valor e situação atual. O lojista escolhe “Registrar uso na loja física” e confirma. Consultar ou baixar o PDF não consome o cartão.
- **Site:** o cliente cola o código ou link no checkout e aplica. O desconto é calculado no servidor após promoções, cupom e frete. Cartões não podem pagar a compra de outros cartões: em carrinhos mistos, seu desconto se limita aos produtos físicos e frete; os novos cartões são cobrados integralmente. Se o cartão cobrir o valor elegível e não houver nova compra de cartões, o pedido é confirmado sem chamar o provedor de pagamento; caso contrário, cobra-se a diferença.
- O cartão é usado uma única vez. O valor excedente não gera saldo; essa regra aparece na compra, PDF e checkout.
- Durante um pedido online pendente, o cartão fica reservado e não pode ser resgatado no balcão nem em outra compra. A confirmação do pagamento consome o cartão na mesma transação que confirma o pedido. Falha, cancelamento ou expiração liberam uma reserva ainda não utilizada.
- A expiração segue a rotina existente `/api/internal/expire-reservations` e seu agendamento. É necessário manter essa rotina ativa para liberar pedidos abandonados após o prazo de reserva de estoque.
- Cartões utilizados não são reativados automaticamente por cancelamentos ou reembolsos de mercadorias. O lojista deve tratar devoluções conforme sua política. O reembolso da **compra do cartão** só é permitido antes de seu uso ou reserva, pelo valor integral, e bloqueia o cartão antes da chamada ao provedor. Se essa chamada falhar, o cartão permanece bloqueado para revisão do lojista, evitando um resgate durante um reembolso incerto.

## Banco e implantação

1. Gere o cliente Prisma: `npm run db:generate`.
2. Revise/aplique as migrações `20261210000100_gift_cards` e `20261210000200_gift_cards_checkout` pelo fluxo Prisma do ambiente de implantação. A segunda adiciona os itens de cartão ao carrinho e permite vários cartões por pedido, preservando os cartões já existentes. Não use `db push` nem reinicie o banco.
3. Faça build e publique a aplicação.
4. Confirme nome, logo e `NEXT_PUBLIC_SITE_URL`. No painel, configure os valores e habilite a venda.

As duas migrações desta funcionalidade foram aplicadas ao banco configurado no workspace pelo Prisma, preservando o histórico anterior e os cartões já emitidos. A atualização do carrinho foi aplicada isoladamente para manter outras migrações pendentes fora desta alteração. A configuração de venda existente foi preservada; o administrador controla sua habilitação no painel. Para outros ambientes, siga os passos acima.

As tabelas novas têm RLS habilitado e não dão acesso aos papéis públicos, `anon` ou `authenticated`. O acesso ocorre pelas funções de servidor, com os controles de sessão e administrador existentes. Os códigos são aleatórios, com 256 bits de entropia, e os PDFs não são armazenados em pasta pública. Downloads usam `Cache-Control: private, no-store`. Eventos de uso registram o canal e o responsável.

## Validação

Os testes específicos cobrem configuração e limites, valores em centavos, uso integral/parcial até zerar o pedido, autorização administrativa, transições condicionais que bloqueiam reutilização, liberação de reserva, repetição idempotente do mesmo checkout e geração de PDF com o endereço exato do QR code.

Validação da atualização do carrinho: 552 testes aprovados e build de produção concluído. Os novos casos cobrem visibilidade dos links, carrinho de convidado, adição idempotente, pedido digital sem endereço/frete, pedido misto, emissão de um cartão pendente por unidade e ativação somente ao confirmar o pagamento. TypeScript não apresentou erros; lint não apresentou erros e manteve dois avisos existentes sobre as imagens de logo no cabeçalho/rodapé.

Uma checagem com navegador real adicionou o cartão ao carrinho de convidado, alterou a quantidade e abriu o checkout digital, conferindo a ausência de endereço e cálculo de frete. Nenhum pagamento foi efetuado; o carrinho temporário foi removido ao terminar.
