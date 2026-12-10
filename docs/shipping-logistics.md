# Herança de peso e dimensões no frete

Cada campo é resolvido separadamente: variante → produto (se houver campo no modelo) → categoria principal → ancestrais → padrão do sistema. Os padrões únicos ficam em `src/modules/shipping/logistics.ts`: 0,3 kg, 5 cm de altura, 20 cm de largura e 30 cm de comprimento. Valores nulos, não finitos, negativos e zerados são ignorados na resolução.

O modelo atual tem uma única categoria por produto e medidas somente na variante. O resolvedor puro também aceita medidas de produto e uma lista de categorias para futuras integrações: a categoria principal tem prioridade; sem ela, escolhe a mais profunda e desempata por ID. Não é necessário alterar o catálogo para utilizar os padrões.

## Administração e isolamento

Em **Administração → Categorias**, criação e edição oferecem **Peso e dimensões para frete**. Os campos são opcionais, aceitam vírgula ou ponto decimal e podem ser apagados para voltar à herança. O auxílio de cada campo mostra seu valor efetivo e a origem. Peso admite até três casas decimais; dimensões, duas, conforme os tipos persistidos.

As categorias existentes recebem `storeId = legacy-store`, a loja original do catálogo. As quatro medidas permanecem nulas. A navegação/administração usa o contexto fixo atual da loja (`CURRENT_STORE_ID`); não há seleção de loja pelo formulário. A resolução server-side consulta somente categorias das lojas dos produtos e interrompe a cadeia ao encontrar outra loja ou um ciclo. Não altera medidas dos produtos ou variantes.

## Fluxos e cache

`buildResolvedShippingItems` faz uma única leitura atualizada de categorias por carrinho, sem consultas por item/nível. Ele é usado na API de cotação, no contexto compartilhado pelo resumo e finalização do checkout, e na compra condicional. Checkout assistido e transferências do agente usam o mesmo carrinho/contexto. Os arquivos existentes `mappers.ts`, `quote.service.ts`, `melhor-envio/request.ts`, `melhor-envio/provider-core.ts`, `quote-cache.ts`, `registry.ts`, a rota de cotação e os serviços/actions de checkout continuam em uso.

O cache recebe medidas já resolvidas, IDs de variantes, quantidades, preços, subtotal, origem, destino e serviços. Alterar/remover medidas de categorias ou mudar a hierarquia altera a chave quando muda o pacote efetivo, sem esperar o TTL. Variantes têm IDs globais únicos, evitando compartilhamento de cotações entre produtos de lojas distintas. Se o valor efetivo não muda, reutilizar a cotação é correto.

A validação final do Melhor Envio permanece ativa. Falhas externas/configuração do Melhor Envio retornam apenas a retirada, que já era sempre habilitada pelas regras da loja. Não há alternativa automática de frete fixo. Falhas não são gravadas no cache; a próxima solicitação tenta o provedor novamente. As demais modalidades conservam seu comportamento.

## Implantação na Hostinger

Migração aditiva: `prisma/migrations/20261209120000_category_logistics/migration.sql`. Adiciona medidas opcionais, vínculo com a loja, índice e restrições de medidas positivas. Foi aplicada em PostgreSQL 17 local com o histórico completo; um teste separado aplica a migração sobre registros anteriores e verifica preservação e valores nulos.

Com as variáveis de ambiente já configuradas conforme o README, executar na aplicação:

```sh
git pull --ff-only origin main
npm ci
npm run db:deploy
npm run build
```

Reiniciar a aplicação Node no hPanel com o comando de inicialização já existente (`npm start`). O schema precisa estar migrado antes de servir o novo código. Não usar `db:push` ou `db:reset` em produção. Nenhuma nova variável é necessária. Permanecem as credenciais do Melhor Envio, o provedor configurado e o endereço de origem já utilizados pela loja.

Os testes de integração desta funcionalidade exigem banco local descartável chamado `pos_test`, com as migrações aplicadas, `DATABASE_URL`, `AUTH_SECRET`, `SHIPPING_PROVIDER=melhor-envio` e `PAYMENT_PROVIDER=mock`. O teste usa calculadora de frete e pagamento simulados e não chama APIs externas.

## Arquivos

- Banco: `prisma/schema.prisma` e a migração acima.
- Resolução: `src/modules/shipping/logistics.ts`, `logistics.service.ts`, `mappers.ts`, `quote.service.ts`.
- Administração: `src/modules/categories/category.service.ts`, `logistics-schema.ts`, `tree.ts`, `src/lib/store-context.ts`, `src/components/admin/category-form.tsx`, `category-logistics-fields.tsx`, `src/app/admin/categorias/page.tsx`.
- Integrações: `src/app/api/shipping/quote/route.ts`, `src/modules/checkout/checkout.service.ts`, `src/modules/conditional/service.ts`.
- Testes: `tests/unit/shipping-logistics.test.ts`, `shipping-logistics-service.test.ts`, `shipping-quote-service.test.ts`, `shipping-mappers.test.ts`, `shipping-quote-route.test.ts`, `category-logistics-form.test.tsx`, `category-logistics-tree.test.ts`, `conditional-rules.test.ts`; `tests/integration/shipping-logistics.test.ts`, `category-logistics-migration.test.ts`, `conditional.test.ts`.
- Os testes de condicional foram ajustados para escolher explicitamente limites próprios quando essa é a intenção, acompanhando a opção existente `useStoreLimits`.

## Validação desta entrega

- Suíte unitária completa: 508 testes aprovados (71 arquivos).
- Suíte de integração completa: 103 testes aprovados (13 arquivos), usando PostgreSQL 17 local descartável.
- Build de produção (`npm run build`), checagem de tipos, validação do Prisma e lint dos arquivos alterados: aprovados.
- Verificação no navegador com a build de produção: criação com vírgula decimal, persistência, edição e limpeza aprovadas; telas de 1280, 390 e 320 px sem overflow horizontal nem erros no navegador.
- Histórico completo de 32 migrações aplicado localmente, incluindo teste da migração nova sobre dados preexistentes.
- O lint global ainda aponta problemas preexistentes em `agent-service/src/gemini.test.ts`, `agent-service/src/meta-signup.ts` e `src/components/admin/agent-manager.tsx`, além de avisos fora desta alteração.
- Não foram alterados dados de produção. A migração e o reinício na Hostinger precisam ser executados durante a implantação.
