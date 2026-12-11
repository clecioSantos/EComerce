# Cartões de presente

O administrador configura a venda em `/admin/cartoes-presente`: valores fixos em reais, permissão para personalizar e limites mínimo/máximo. A venda começa desativada. Os valores são armazenados em centavos inteiros. Quando desativada, a compra não aparece no cabeçalho, menu móvel ou rodapé. Cartões comprados anteriormente continuam válidos para uso.

O cliente escolhe o valor em `/cartoes-presente` e adiciona ao carrinho, inclusive como convidado. Pode ajustar a quantidade, remover cartões e comprar junto com produtos físicos. O pagamento ocorre no checkout comum, usando os métodos disponíveis na loja, inclusive cartão de crédito e parcelamento. A adição ao carrinho não gera pedido nem cobrança.

Pedidos só de cartões têm entrega digital, sem endereço de entrega, frete ou movimentação de estoque. Em pedidos mistos, apenas os produtos físicos participam do frete e do estoque. Cada unidade comprada gera um cartão independente, pelo valor escolhido, sem descontos promocionais sobre o valor de face. A configuração é validada novamente ao criar o pedido, impedindo a compra de cartões de um carrinho antigo se a venda tiver sido desativada.

Os cartões comprados no checkout permanecem pendentes até a confirmação do pagamento, tanto pelo retorno síncrono quanto por webhook ou reconciliação. Só então são liberados para uso e download. Os links de todos os PDFs ficam na confirmação da compra e nos detalhes do pedido na conta. O envio repetido da mesma tentativa não duplica a adição ao carrinho nem a emissão dos cartões no pedido.

Quando o cartão está ativo, o PDF contém nome da loja, logotipo configurado na identidade visual, valor, código e QR code. Se não houver logo configurado, utiliza a identidade pelo nome da loja. Se um logo configurado não puder ser carregado, o download informa erro para não entregar um cartão com a marca faltando. A imagem deve estar disponível por HTTPS público, sem redirecionamento, e ter até 2 MB. O QR usa `NEXT_PUBLIC_SITE_URL`, que precisa apontar para o endereço público definitivo da loja.

O PDF usa a cor principal da loja como fundo e a cor de destaque nos detalhes, com contraste automático para fundos claros ou escuros. O layout exibe apenas marca, título, valor, código curto, QR de consulta e endereço da loja. As instruções de uso ficam nas telas de compra e checkout.

O botão clicável **Usar na loja online** abre `/cartao-presente/[token]/usar`, valida a situação do cartão e redireciona para a vitrine. A seleção fica em cookie HttpOnly por até sete dias no mesmo navegador, permitindo escolher produtos antes de finalizar. O checkout consulta novamente a disponibilidade e aplica o valor automaticamente; a reserva e o consumo continuam ocorrendo apenas no fluxo de pedido e pagamento. Remover o cartão no checkout apaga a seleção. O QR code mantém sua função de consulta e validação presencial.

## Emissão presencial pelo administrador

O botão **Criar cartão de presente**, no topo de `/admin/cartoes-presente`, abre um formulário de emissão presencial. O administrador pode usar um valor sugerido ou informar um valor entre R$ 1,00 e R$ 100.000,00, além de uma referência opcional do recebimento presencial.

Essa emissão não passa pelo carrinho, não gera pedido nem faz cobrança online. O cartão é criado ativo e a tela de detalhes permite baixar o PDF imediatamente. O recebimento é feito pessoalmente pelo lojista. A emissão presencial continua disponível quando a venda no site está desativada e permite um valor livre, independentemente da configuração de valores personalizados da vitrine.

O cartão emitido presencialmente pode ser usado uma única vez no checkout ou na loja física. A lista e a tela de detalhes identificam sua origem presencial. A operação exige autenticação de administrador e registra o responsável na auditoria, na mesma transação de criação. Repetir a mesma tentativa devolve o cartão existente, sem duplicar crédito. Essa funcionalidade usa campos já existentes no banco e não exige nova migração.

## Uso único em dois canais

- **Loja física:** o QR abre a consulta pública do cartão. Quando a pessoa está autenticada como administradora, abre a tela administrativa com o valor e situação atual. O lojista escolhe “Registrar uso na loja física” e confirma. Consultar ou baixar o PDF não consome o cartão.
- **Site:** o cliente digita o código de 10 letras e números exibido no PDF e aplica no checkout. Letras minúsculas, espaços e hífens são aceitos; os códigos longos e links antigos continuam funcionando. O desconto é calculado no servidor após promoções, cupom e frete. Cartões não podem pagar a compra de outros cartões: em carrinhos mistos, seu desconto se limita aos produtos físicos e frete; os novos cartões são cobrados integralmente. Se o cartão cobrir o valor elegível e não houver nova compra de cartões, o pedido é confirmado sem chamar o provedor de pagamento; caso contrário, cobra-se a diferença.
- O cartão é usado uma única vez. O valor excedente não gera saldo; essa regra aparece na compra e no checkout.
- Durante um pedido online pendente, o cartão fica reservado e não pode ser resgatado no balcão nem em outra compra. A confirmação do pagamento consome o cartão na mesma transação que confirma o pedido. Falha, cancelamento ou expiração liberam uma reserva ainda não utilizada.
- A expiração segue a rotina existente `/api/internal/expire-reservations` e seu agendamento. É necessário manter essa rotina ativa para liberar pedidos abandonados após o prazo de reserva de estoque.
- Cartões utilizados não são reativados automaticamente por cancelamentos ou reembolsos de mercadorias. O lojista deve tratar devoluções conforme sua política. O reembolso da **compra do cartão** só é permitido antes de seu uso ou reserva, pelo valor integral, e bloqueia o cartão antes da chamada ao provedor. Se essa chamada falhar, o cartão permanece bloqueado para revisão do lojista, evitando um resgate durante um reembolso incerto.

## Banco e implantação

1. Gere o cliente Prisma: `npm run db:generate`.
2. Revise/aplique as migrações `20261210000100_gift_cards`, `20261210000200_gift_cards_checkout` e `20261210000300_gift_card_short_codes` pelo fluxo Prisma do ambiente de implantação. A segunda adiciona os itens de cartão ao carrinho e permite vários cartões por pedido. A terceira atribui códigos curtos únicos aos cartões existentes e futuros, preservando seus valores, situação, links e QR codes. Não use `db push` nem reinicie o banco.
3. Faça build e publique a aplicação.
4. Confirme nome, logo e `NEXT_PUBLIC_SITE_URL`. No painel, configure os valores e habilite a venda.

As três migrações desta funcionalidade foram aplicadas ao banco configurado no workspace pelo Prisma, preservando o histórico anterior e os cartões já emitidos. As atualizações foram aplicadas isoladamente para manter outras migrações pendentes fora desta alteração. A configuração de venda existente foi preservada; o administrador controla sua habilitação no painel. Para outros ambientes, siga os passos acima.

As tabelas novas têm RLS habilitado e não dão acesso aos papéis públicos, `anon` ou `authenticated`. O acesso ocorre pelas funções de servidor, com os controles de sessão e administrador existentes. Os links e QR codes usam tokens aleatórios de 256 bits. O código digitável usa 10 caracteres aleatórios de um alfabeto de 32 símbolos, evitando I, O, 0 e 1, e tem índice único no banco. Consultas por código curto são limitadas a 30 por minuto por IP e instância da aplicação, com limite de memória; esse contador não é distribuído entre instâncias. Os PDFs não são armazenados em pasta pública. Downloads usam `Cache-Control: private, no-store`. Eventos de uso registram o canal e o responsável.

## Validação

Os testes específicos cobrem configuração e limites, valores em centavos, uso integral/parcial até zerar o pedido, autorização administrativa, transições condicionais que bloqueiam reutilização, liberação de reserva, repetição idempotente do mesmo checkout e geração de PDF com o endereço exato do QR code.

Validação atual: 580 testes aprovados e build de produção concluído. Os casos cobrem visibilidade dos links, carrinho de convidado, adição idempotente, pedido digital sem endereço/frete, pedido misto, emissão de um cartão pendente por unidade e ativação somente ao confirmar o pagamento. A emissão presencial tem testes de autorização administrativa, valores inválidos, criação ativa sem pagamento online, auditoria, repetição idempotente e resgate online/PDF sem pedido de compra. Os códigos curtos têm testes de normalização, consulta, resolução para reserva e limitação de tentativas. TypeScript e lint dos arquivos alterados não apresentaram erros. O PDF com código curto foi renderizado e inspecionado visualmente.

Uma checagem com navegador real adicionou o cartão ao carrinho de convidado, alterou a quantidade e abriu o checkout digital, conferindo a ausência de endereço e cálculo de frete. Nenhum pagamento foi efetuado; o carrinho temporário foi removido ao terminar.
