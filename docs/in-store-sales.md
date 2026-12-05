# Vendas presenciais

O menu **Vendas presenciais** (`/admin/vendas`) permite buscar produtos por nome,
SKU ou característica. Cada produto aparece uma única vez na busca. Ao clicar
em **Adicionar**, uma janela permite escolher as características (cor, tamanho
etc.) e a quantidade antes de adicionar à venda. Opções sem saldo livre ficam
desativadas; as unidades já presentes na venda são descontadas desse limite.
Mesmo que a busca encontre apenas um SKU ou cor, o seletor recebe todas as
variantes ativas daquele produto. O limite da busca é de 40 produtos, não de
40 variantes.

Depois da validação do servidor, uma notificação mostra quantidade, produto e
características adicionadas, com atalho **Ver venda**. Uma barra fixa no topo do
formulário mantém visíveis a quantidade de itens e o total, também no celular.
Se a validação falhar, a adição é desfeita e o motivo é exibido, sem indicar
sucesso. A venda continua sem
gateway de pagamento, frete ou endereço. O cliente é opcional. A confirmação
declara que o recebimento e a entrega dos produtos aconteceram presencialmente.

Preços e promoções são recalculados no servidor, tanto na atualização do resumo
quanto na conclusão. Se o total mudar entre as duas etapas, a venda não é gravada
até que o operador atualize e confira os valores. O formulário não aceita preços
arbitrários enviados pelo navegador.

## Estoque e concorrência

A conclusão é uma transação única: pedido, itens, baixa física, movimentos de
estoque e auditoria são gravados juntos. Qualquer falha desfaz toda a venda,
inclusive as baixas de itens anteriores.

A baixa usa um `UPDATE` condicional sobre a mesma linha de `inventory` usada
pelas reservas do checkout online. Ela só acontece se:

```text
quantityOnHand - quantityReserved - quantityQuarantined >= quantidade vendida
```

O bloqueio de linha e a reavaliação do predicado pelo PostgreSQL resolvem a
disputa pela última unidade. A leitura exibida na busca não autoriza a baixa;
o saldo é conferido novamente no banco ao concluir. As linhas são processadas
na mesma ordem por identificador de variante nos dois canais para reduzir
deadlocks em pedidos com vários itens.

O saldo físico já exclui itens enviados no condicional; não se subtrai
`quantityOnConditional` novamente. A venda presencial sempre exige saldo livre,
mesmo se a variante permitir encomendas. A política de encomendas do checkout
online permanece configurável como antes. Acrescentar um item ao formulário
presencial ainda não reserva o produto; a disputa é resolvida na conclusão.

## Pedidos e totais

As vendas presenciais são pedidos `NORMAL` com `salesChannel = IN_STORE`,
`status = DELIVERED` e `paymentStatus = PAID`. Não são criados registros de
`Payment` nem reservas temporárias; frete e imposto são zero, e o endereço de
entrega fica nulo. Os pedidos online continuam com `salesChannel = ONLINE`.

O mesmo agregado de receita paga e a mesma contagem de pedidos do dashboard
incluem as vendas presenciais. Os detalhes do pedido identificam a origem e não
exibem etapas de frete ou cobrança online para esse canal.

A chave idempotente é vinculada ao operador e ao conteúdo da venda. Cliques ou
reenvios concorrentes com a mesma chave devolvem o pedido já gravado, com uma
única baixa. Alterar o conteúdo de uma chave que já gerou venda é rejeitado.
O operador e os itens são registrados em `audit_events` e nos movimentos de
estoque.

## Cancelamento

Nos detalhes da venda concluída, o administrador pode informar o motivo e
confirmar a devolução física dos itens e o acerto presencial. O cancelamento
bloqueia a linha do pedido, devolve as unidades ao estoque, muda ambos os status
para `CANCELED` e registra auditoria na mesma transação. Reenvios não devolvem
estoque novamente. O dinheiro é acertado presencialmente, sem integração com o
provedor online.

## Migração e validação

`20261204000100_in_store_sales` adiciona o canal e permite cliente/endereço
ausentes nas vendas presenciais. Restrições de banco preservam a exigência de
e-mail/endereço para pedidos online e impedem frete ou status de pagamento online
em vendas presenciais. A migração não altera saldos nem totais históricos.

Os testes de integração em `tests/integration/in-store-sales.test.ts` exigem um
PostgreSQL descartável em `localhost`/`127.0.0.1`, com banco chamado `pos_test`.
Eles recusam conexões de produção. Cobrem disputa online/presencial, prioridade
da baixa presencial, rollback após reserva online no segundo item, reenvios,
reservas/quarentena, preço alterado, receita, cancelamento concorrente e acesso.
