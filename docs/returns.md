# Devoluções e trocas

Use **Admin → Devoluções e trocas**, ou o botão **Devolução / troca e histórico**
dentro de uma venda. O fluxo aceita vendas online e presenciais pagas. As peças
de condicional continuam sendo conferidas no módulo Condicionais.

1. Busque o número completo da venda e selecione as quantidades recebidas.
2. Registre o motivo e escolha entre voltar à venda e quarentena.
3. Para trocar, busque os novos produtos e escolha suas características.
4. Confira os valores. Confirme o recebimento físico antes de concluir.
5. Acompanhe no histórico qualquer valor a devolver ao cliente.

## Valores e estoque

A peça devolvida usa o preço líquido da venda original, incluindo os descontos.
Os centavos são distribuídos de forma cumulativa: uma linha de R$ 10 com três
unidades devolve R$ 3,33, R$ 3,34 e R$ 3,33 em três operações separadas. Nunca é
possível devolver uma quantidade maior que a comprada.

Frete, tributos e acréscimos da loja não são devolvidos automaticamente. O campo
**Frete e encargos a devolver** permite ao administrador informar o valor aprovado,
limitado ao saldo desses componentes no pedido. Juros do comprador cobrados pelo
Mercado Pago não fazem parte do valor recebido pela loja.

A troca gera uma nova venda presencial vinculada, com preços e promoções atuais.
Quando as novas peças custam mais, o operador precisa confirmar o recebimento da
diferença antes da entrega. Quando custam menos, o valor restante vira um acerto
pendente ou pode ser registrado como devolvido presencialmente. Este fluxo não
emite vale-crédito para compras futuras nem cobra diferenças online.

Peças em quarentena aumentam o físico e a quarentena simultaneamente; não ficam
disponíveis para venda. A conferência posterior permite aprovar unidades para
revenda ou dar baixa definitiva, com motivo e operador registrados.

## Acerto financeiro

- **Presencial:** o administrador confirma como o dinheiro foi recebido/devolvido.
  A operação não gera uma cobrança ou um estorno bancário automático.
- **Mercado Pago:** disponível quando há pagamento aprovado nessa operadora e
  saldo a devolver. Receba as peças primeiro e depois solicite o estorno no
  histórico. Somente uma confirmação da operadora com o valor esperado conclui
  o acerto. O resultado precisa ter status `approved` na API.

Em caso de timeout ou resposta perdida, tente novamente no **mesmo registro**.
A chave persistida `return-<id>` é reutilizada; não faça um reembolso manual em
paralelo. Estornos parciais diferentes usam chaves diferentes. O recebimento de
estoque nunca é repetido ao consultar ou confirmar um estorno.

A receita do painel considera `grandTotal - returnedTotal` para vendas pagas.
A nova venda de uma troca entra pelo seu valor completo, enquanto o valor das
peças devolvidas é deduzido da venda original. O histórico original de preços e
itens é preservado. O cliente vê o valor registrado em devoluções/trocas no pedido.

## Consistência e implantação

As operações de recebimento e conferência são transacionais e idempotentes. O
pedido original é bloqueado para serializar contagens. As variantes são bloqueadas
em ordem estável, e a retirada das novas peças respeita reservas online e
quarentena. Falhas de preço ou estoque desfazem toda a troca.

Cancelamento de venda e estorno integral antigos são bloqueados quando já há uma
devolução ou troca vinculada. Estorno integral em andamento impede novas
movimentações físicas até sua confirmação. Reembolso parcial deve selecionar as
peças pelo novo módulo, em vez de usar o fluxo antigo de reembolso integral.

A migração `20261206000100_returns_exchanges` cria os registros, as restrições e
os índices. As novas tabelas têm RLS e não concedem acesso a `anon`/`authenticated`;
o acesso é exclusivamente pelo servidor com a autorização administrativa da loja.

Os testes integrados usam PostgreSQL temporário e um simulador HTTP local da
operadora, incluindo resposta perdida, estornos parciais e disputa de estoque.
Não fazem cobranças ou estornos reais.
