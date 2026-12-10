# Caixa, compras, custos e relacionamento

## Caixa presencial

Abra **Caixa** informando o fundo em dinheiro. Só pode existir uma sessão aberta por loja. Em **Vendas presenciais**, escolha o cliente (opcional), as variantes e as formas recebidas. É possível dividir o total entre dinheiro, Pix, cartão e outro. Informe o dinheiro entregue para calcular o troco. Informe a tarifa do cartão quando conhecida; deixe vazia quando ainda precisar conferir.

Vendas, cancelamentos e acertos presenciais de devoluções/trocas geram lançamentos na mesma transação da baixa ou entrada do estoque. Se faltar caixa aberto ou saldo para devolver dinheiro, a operação inteira é revertida. No fechamento, conte cada forma. Divergências exigem confirmação e justificativa. Suprimento, sangria e despesas avulsas também são registrados. O caixa opera em reais.

## Fornecedores e recebimentos

Em **Entrada de mercadorias**, selecione as variantes (inclusive sem estoque), quantidades, custo unitário e frete. O recebimento funciona sem nenhum fornecedor cadastrado. Se quiser registrar a origem, abra **Vincular fornecedor (opcional)** e escolha um cadastro de **Fornecedores**. Confirme o recebimento físico para atualizar o estoque. O frete é rateado pela quantidade, preservando os centavos, e integra o custo médio ponderado sobre o estoque físico, inclusive reservas e quarentena. O recebimento não efetua pagamento ao fornecedor.

Se houver estoque antigo com custo desconhecido, o recebimento conserva essa indicação. Se quiser acompanhar o lucro, informe o custo atual em **Custos e lucro**, com justificativa. Esse dado é adicional e não bloqueia reposições nem avisos. Vendas guardam o custo na baixa física; entradas futuras não alteram vendas anteriores. Cancelamentos e devoluções recompõem o custo médio usando o custo histórico das peças devolvidas. Corrigir custo histórico exige ação explícita no pedido.

## Resultado e clientes

**Custos e lucro** mostra resultado por venda e margem por variante, em BRL, pela data do pedido e com as devoluções acumuladas. O relatório limita a consulta a 2.000 pedidos e avisa quando é necessário reduzir o período. Custo ou tarifa desconhecido deixa o lucro pendente. No pedido é possível registrar custo do transporte, outras despesas, ajustes justificados e tarifa total confirmada. A tarifa total confirmada substitui a tarifa estimada daquele pedido. Despesa avulsa de caixa não é automaticamente atribuída a um pedido.

**Clientes → Histórico unificado** reúne compras online, presenciais e devoluções, com notas e preferências. O histórico antigo é indexado em lotes pela manutenção ou pelo botão do admin. E-mail é a principal identificação; nomes iguais sozinhos não unificam pessoas. Essa associação administrativa não concede acesso público a pedidos antigos.

## Links de venda

Em **Links de venda**, monte os itens, confira valores e gere uma reserva com prazo de 5 minutos a 24 horas. Copie e compartilhe o link com o cliente. Abrir a página não consome o link; o cliente confirma e entra na conta. Depois do vínculo, outra conta não pode utilizá-lo. O checkout usa os itens fixos, calcula preços e frete atuais e segue o pagamento online existente. A reserva é transferida ao pedido atomicamente, sem duplicar o saldo reservado. Após a criação do pedido passa a valer o prazo de pagamento do pedido. O admin pode cancelar links ativos; o cliente pode desistir da reserva antes de gerar o pedido.

## Reposição e WhatsApp

**Reposição e avisos** mostra o disponível por variante, o mínimo configurável, a sugestão de compra e a conferência de alertas. Disponível exclui reservas e quarentena. Uma nova situação de estoque baixo reabre o alerta.

Os avisos usam sempre o mesmo WhatsApp do agente de vendas, sem seleção ou cadastro de uma conexão separada. O agente integrado deve estar vinculado à loja e conectado em **Admin → Agente de vendas**. O número e o token cifrado são consultados diretamente no cadastro vinculado; não são copiados nem enviados ao navegador. O webhook reutiliza `META_APP_SECRET` e `META_VERIFY_TOKEN`; os envios seguem `META_GRAPH_VERSION` do agente. Renovação do token ou reconexão no agente vale para os próximos envios. Desconectar o WhatsApp do agente interrompe novos envios da reposição até reconectar, sem consumir os trabalhos pendentes. Desativar apenas a IA, mantendo o WhatsApp conectado, não desativa os avisos.

Na tela, basta ligar **Habilitar avisos de reposição**. O idioma é sempre português do Brasil. Não há campos de modelo, idioma, token ou webhook nessa tela.

O servidor localiza a conta vinculada ao número, cria automaticamente a mensagem `bora_reposicao_pt_br_v1` em `pt_BR` e acompanha a aprovação da Meta. O token do agente precisa permitir gerenciamento da conta WhatsApp. Conexões anteriores ao Embedded Signup são localizadas pelos escopos do token e o número é verificado antes da criação. Enquanto a liberação estiver pendente, as inscrições e a fila ficam guardadas, sem consumir tentativas nem enviar uma mensagem sem aprovação. O sistema consulta novamente de forma automática. Uma falha da conexão ou rejeição aparece como status curto, sem pedir que o lojista preencha nomes técnicos.

O texto preparado é: “Você pediu para ser avisado: {{1}} voltou ao estoque. Confira o produto: {{2}}. Para cancelar este aviso: {{3}}.” As variáveis são preenchidas pelo servidor com o produto/variante, o link do produto e o cancelamento do aviso. Somente o texto e idioma esperados podem ser usados; um modelo com o mesmo nome mas conteúdo incompatível não é enviado.

O webhook permanece o mesmo do agente: `https://SEU_DOMINIO/api/webhooks/whatsapp`. Mantenha `MASTER_ENCRYPTION_KEY` estável entre deploys. Configurações separadas antigas são ignoradas e limpas ao salvar; o idioma e a mensagem não podem ser alterados pelo formulário.

Ative os avisos após configurar a conta. O cliente autenticado escolhe a variante esgotada, informa seu WhatsApp e dá aceite. Pode gerenciar até 20 avisos ativos em **Minha conta → Meus avisos de reposição**, ou cancelar pelo link da mensagem. A inscrição é específica da combinação escolhida e não reserva produtos.

Ao repor estoque por recebimento, movimento de entrada ou ajuste manual, a operação cria um único trabalho por inscrição/ciclo. A rotina automática também identifica reposições feitas pela edição do produto. Não é necessário abrir a tela de reposição, aprovar envios ou informar um fornecedor. O envio usa bloqueio entre processos e revalida a disponibilidade. HTTP 429 permite novas tentativas limitadas. Resposta perdida ou falha ambígua fica **UNKNOWN**, sem reenvio automático. Confirmações da Meta são validadas com HMAC e atualizam entrega/leitura. Para reprocessar um trabalho com falha, confira primeiro na Meta e registre justificativa no admin, pois um reenvio pode duplicar mensagem.

A rotina inicia com o servidor e executa a cada minuto. Falhas na indexação de clientes ou na manutenção de links não impedem os envios de reposição. Também pode ser acionada em `GET/POST /api/internal/operations`, usando a mesma autenticação `CRON_SECRET` dos outros endpoints internos. Em runtimes sem processo persistente, agende esse endpoint. `OPERATIONS_WORKER_DISABLED=true` desativa somente a rotina automática. Não configure credenciais reais nos testes: os testes de WhatsApp usam transporte simulado.

## Validação

Os testes de operações usam apenas PostgreSQL local descartável (`pos_test`) e transporte WhatsApp simulado. Cobrem pagamentos divididos, caixa fechado, custo médio e centavos, idempotência, concorrência pela última peça, transferência/expiração de reservas, histórico e fila de avisos, incluindo confirmação de entrega anterior à resposta HTTP e resposta perdida.
