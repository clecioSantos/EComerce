# E-commerce Core

Plataforma de e-commerce **modular e extensível**. O domínio principal é genérico:
catálogo, variantes, estoque, carrinho, checkout, pedidos, pagamentos e promoções
funcionam para **qualquer segmento** (roupas, calçados, eletrônicos, alimentos,
móveis, cosméticos, acessórios...).

> A loja de roupas é apenas a **primeira implementação** do catálogo. Não existe
> `if (product.type === "clothing")` espalhado pelo código.

---

## Stack

| Camada       | Tecnologia                                  |
| ------------ | ------------------------------------------- |
| Framework    | Next.js 16 (App Router, Turbopack)          |
| Linguagem    | TypeScript (strict)                         |
| UI           | Tailwind CSS v4 + shadcn/ui (Base UI)       |
| Banco        | PostgreSQL                                  |
| ORM          | Prisma 7 (`prisma-client` + driver adapter) |
| Autenticação | Auth.js (NextAuth v5) — Credentials + JWT   |
| Validação    | Zod                                         |
| Formulários  | React Hook Form                             |
| Qualidade    | ESLint, Prettier                            |
| Testes       | Vitest (unidade) + Playwright (e2e)         |
| Infra local  | Docker Compose (PostgreSQL)                 |

---

## Arquitetura

O sistema é dividido em **Core** (reutilizável) e **Domain Extensions**
(configuração por tipo de produto). Nada no Core conhece "cor" ou "tamanho".

```
CORE                                  DOMAIN EXTENSIONS
├── Catalog                           ├── Product Types
├── Products                          ├── Attributes
├── Inventory                         ├── Variants
├── Cart                              └── Regras de negócio customizadas
├── Checkout
├── Orders
├── Customers
├── Payments        (PaymentProvider)
├── Shipping        (ShippingProvider)
├── Promotions      (motor de preços)
├── Reviews
└── Authentication
```

Um **Product** não tem `size`/`color`. Ele tem `attributes` (descritivos) e
`variants`. O **ProductType** define quais atributos existem:

```
ProductType "Clothing"     -> Color, Size, Gender, Material
ProductType "Electronics"  -> RAM, Storage, Voltage, Color
ProductType "Food"         -> Weight, Flavor, Packaging
```

### Estrutura de pastas

```
src/
  app/
    (store)/                 # vitrine (home, produtos, categorias, busca, carrinho,
                             # checkout, conta, login, registro)
    admin/                   # painel (dashboard, produtos, categorias, tipos,
                             # atributos, estoque, pedidos, clientes, cupons)
    api/
      auth/[...nextauth]/    # Auth.js
      webhooks/payments/[provider]/
    sitemap.ts, robots.ts
  modules/                   # o domínio, por coesão
    pricing/                 # motor de preços puro
    promotions/              # promoções + cupons
    catalog/                 # busca, facetas, tipos de produto
    products/                # schemas, variantes, serviço de produto
    categories/              # árvore e serviço
    inventory/               # regras puras + serviço
    cart/                    # regras puras + serviço + server actions
    checkout/                # orquestração de checkout
    orders/                  # máquina de estados + serviço
    customers/               # clientes + endereços + auth actions
    payments/                # PaymentProvider + registry + mock
    shipping/                # ShippingProvider + registry + fixed/pickup/melhor-envio
    reviews/
    admin/                   # server actions do painel
  components/
    ui/                      # shadcn/ui
    layout/, product/, cart/, checkout/, catalog/, auth/, admin/, shared/
  lib/
    db/prisma.ts, auth/, env.ts, format.ts, slug.ts, utils.ts
  types/
  proxy.ts                   # "middleware" do Next 16 (otimista)
prisma/
  schema.prisma, seed.ts, migrations/
tests/unit/                  # Vitest
e2e/                         # Playwright
```

### Abstrações plugáveis

**Pagamento** — `PaymentProvider` (`createPayment`, `getPaymentStatus`, `refund`,
`handleWebhook`). Implementação atual: `MockPaymentProvider`. Para adicionar um
provider real, crie uma classe que implemente a interface e registre em
`src/modules/payments/registry.ts`. O `Order` nunca fala com SDKs externos.

**Frete** — `ShippingProvider` (`quote`). Providers atuais: `fixed`, `pickup` e
`melhor-envio` (cálculo real via API, por produtos). Registre novos em
`src/modules/shipping/registry.ts`.

O provider ativo vem das variáveis `PAYMENT_PROVIDER` e `SHIPPING_PROVIDER`.

---

## Modelo de dados

Relacional e normalizado. Principais entidades:

- **Identidade**: `User`, `Address`, `Account`, `Session`, `VerificationToken`
- **Catálogo**: `Brand`, `Category` (hierárquica via `parentId`), `ProductType`,
  `ProductAttribute`, `ProductAttributeValue`, `ProductAttributeAssignment`,
  `Product`, `ProductImage`, `ProductVariant`, `ProductVariantAttribute`
- **Estoque**: `Inventory` (por variante), `InventoryMovement` (histórico com motivo)
- **Carrinho**: `Cart`, `CartItem`
- **Pedidos**: `Order`, `OrderItem` (com snapshot do produto no momento da compra)
- **Pagamentos**: `Payment`, `PaymentTransaction`
- **Promoções**: `Promotion`, `Coupon`, `CouponUsage`
- **Avaliações**: `Review`
- **Configurações**: `StoreSettings` (singleton com endereço de origem e
  serviços de frete habilitados)

Pontos-chave:

- O preço base fica em `Product`; preço/estoque/atributos ficam na **variante**.
- A variante guarda os **dados logísticos genéricos** (`weight`, `width`,
  `height`, `length`) usados na cotação de frete.
- `ProductVariantAttribute` liga variante ↔ valor de atributo (genérico).
- `ProductAttributeAssignment` guarda atributos descritivos (não-variante).
- `OrderItem.attributesSnapshot` congela os atributos comprados.
- `Order` guarda um **snapshot do frete** (`shippingProvider`, `shippingMethod`,
  `shippingServiceId`, `shippingCompany`, `shippingEstimatedDaysMin/Max`,
  `shippingSnapshot`) e o valor cobrado em `shippingTotal` — sem depender de nova
  cotação após o pedido ser criado.
- `Inventory` nunca está em `Product`.

A migração inicial está em `prisma/migrations/0_init/migration.sql` (gerada com
`prisma migrate diff`, sem necessidade de banco).

---

## Como executar

### 1. Pré-requisitos

- Node.js 20.9+ (recomendado 22+)
- Docker (para o PostgreSQL de desenvolvimento)

### 2. Instalar dependências

```bash
npm install
```

### 3. Subir o PostgreSQL

```bash
docker compose up -d
```

O `docker-compose.yml` já cria o banco `ecommerce` e o banco `ecommerce_shadow`
(usado pelo `prisma migrate dev`).

> O projeto usa Prisma 7 com **driver adapter** (`@prisma/adapter-pg`).

### 4. Configurar ambiente

```bash
cp .env.example .env
```

Ajuste as variáveis se necessário. Gere um segredo forte para `AUTH_SECRET`:

```bash
openssl rand -base64 32
```

### 5. Prisma

```bash
npm run db:generate     # gera o client em src/generated/prisma
npm run db:migrate      # aplica as migrations (dev)
npm run db:seed         # popula dados de exemplo
```

Alternativas:

```bash
npm run db:deploy       # migrations em produção (CI)
npm run db:push         # sincroniza schema sem criar migration
npm run db:studio       # Prisma Studio
npm run db:reset        # recria o banco e roda o seed
```

### 6. Desenvolvimento

```bash
npm run dev
```

Acesse <http://localhost:3000>.

**Credenciais do seed**

| Perfil  | E-mail                  | Senha        |
| ------- | ----------------------- | ------------ |
| Admin   | admin@ecommerce.local   | admin12345   |
| Cliente | cliente@ecommerce.local | cliente12345 |

### 7. Qualidade e testes

```bash
npm run lint
npm run typecheck
npm test                 # Vitest (unitário, sem banco)
npm run test:integration # Vitest + PostgreSQL real (requer banco migrado e populado)
npx playwright install   # uma vez: baixa os navegadores
npm run test:e2e         # Playwright (requer app + banco)
npm run build
```

---

## Como criar um novo Product Type

1. Acesse **Admin → Tipos de produto**.
2. Informe o nome (ex.: "Calçados").
3. Adicione atributos, definindo para cada um:
   - nome e tipo (`TEXT`, `NUMBER`, `BOOLEAN`, `SELECT`, `MULTI_SELECT`, ...);
   - **Define variante** (gera variantes);
   - **Filtrável** (aparece como filtro na loja);
   - **Obrigatório**;
   - valores (ex.: `37, 38, 39, 40`) para tipos de seleção.
4. Salve. O tipo aparece na criação de produtos.

Alternativa via código/seed: use `createProductType` de
`src/modules/catalog/product-type.service.ts`.

## Como adicionar um novo PaymentProvider

1. Crie `src/modules/payments/providers/<nome>.provider.ts` implementando
   `PaymentProvider` (`src/modules/payments/types.ts`).
2. Registre-o em `src/modules/payments/registry.ts`:

```ts
registerPaymentProvider(new StripePaymentProvider());
```

3. Aponte `PAYMENT_PROVIDER` no `.env` para o id do provider.

Nenhuma lógica de pedido precisa mudar.

---

## Mercado Pago (PIX e cartão)

O gateway `mercadopago` está registrado em
`src/modules/payments/registry.ts`. Para ativá-lo, defina
`PAYMENT_PROVIDER=mercadopago` e configure as variáveis `MERCADOPAGO_*` (ver
`.env.example`). Conecte a conta da loja em **Admin → Pagamentos** (OAuth).

- **Webhook**: `POST /api/webhooks/mercadopago` (assinatura `x-signature` obrigatória).
- **Reconciliação**: `GET/POST /api/internal/reconcile-payments` (protegido por `CRON_SECRET`).
- **Transições**: centralizadas em `applyPaymentStatus`
  (`src/modules/payments/payment.service.ts`), idempotentes e reutilizadas por
  webhook, reconciliação e polling.

Documentação completa: [`docs/mercadopago.md`](docs/mercadopago.md).

### Parcelamento configurável

Em **Admin → Pagamentos → Parcelamento no cartão**, configure o limite de parcelas,
o mínimo por parcela, as opções habilitadas e a política de juros. Desativar
parcelamento mantém somente 1x. O limite administrativo pode chegar a 24, mas o
checkout oferece apenas as opções realmente disponíveis para a conta e o cartão.

- **Juros do Mercado Pago:** consulta os valores reais da operadora, sem acréscimo
  da loja. O total financiado e os juros aparecem ao comprador; esses juros não
  são incorporados à receita da loja.
- **Percentuais da loja:** permite definir parcelas sem juros e um percentual
  total para cada quantidade de parcelas. Por exemplo, 5% em 3x transforma uma
  compra de R$ 100 em R$ 105, divididos em 3 parcelas. O percentual incide sobre o
  total com descontos e frete, uma única vez; não é uma taxa mensal. Configure
  também os planos sem juros na conta Mercado Pago: opções com juros adicionais
  para o comprador são excluídas para evitar cobrança duplicada. As tarifas da
  operadora continuam a cargo da loja.

As consultas usam preços recalculados no servidor. Antes de criar o pedido ou
reservar estoque, o servidor consulta o cartão tokenizado e confirma as condições
selecionadas. Alterações de valor exigem nova seleção. O pedido registra as
condições em `paymentTerms` e o acréscimo da loja em `financingTotal`, incluído uma
única vez em `grandTotal` e no valor enviado ao gateway. Pedidos antigos mantêm
seus snapshots. Pix, vendas presenciais e pagamentos de condicionais via Pix não
recebem acréscimos de parcelamento.

O deploy requer a migração `20261205000100_installment_settings`. Os testes de
integração de parcelamento usam PostgreSQL e um simulador HTTP local; não fazem
cobranças reais.

---

## Devoluções e trocas

Em **Admin → Devoluções e trocas**, registre devoluções totais/parciais e trocas
de vendas online ou presenciais. O fluxo confere quantidades, descontos, destino
das peças e diferenças de valor, com histórico e acerto presencial ou estorno
pelo Mercado Pago. Veja o [guia de devoluções e trocas](docs/returns.md).

## Promoções e cupons

- **Admin → Promoções**: descontos **automáticos** (não exigem cupom), com tipo
  (`PERCENTAGE`, `FIXED_AMOUNT`, `FREE_SHIPPING`), escopo (`CART`, `CATEGORY`,
  `PRODUCT`), mínimo de subtotal/quantidade, período, prioridade e
  acumulabilidade. É aqui que se encontra, por exemplo, a promoção de
  **frete grátis** criada pelo seed ("Frete grátis acima de R$ 199") — desative-a
  ou edite o mínimo para alterar a regra.
- **Admin → Cupons**: descontos aplicados por código no checkout.

Promoções são avaliadas por preços puros em `src/modules/pricing/engine.ts`; as
regras ativas vêm de `getActivePromotionRules()`.

## Como adicionar um novo ShippingProvider

1. Crie `src/modules/shipping/providers/<nome>.provider.ts` implementando
   `ShippingProvider` (`src/modules/shipping/types.ts`).
2. Registre em `src/modules/shipping/registry.ts`:

```ts
registerShippingProvider(new CorreiosShippingProvider());
```

3. Aponte `SHIPPING_PROVIDER` no `.env`. Valor `melhor-envio` habilita a
   integração real com o Melhor Envio.

---

## Cálculo de frete (Melhor Envio)

A cotação é server-side: `Frontend → POST /api/shipping/quote → ShippingService
→ Melhor Envio`. O token **nunca** vai ao navegador e o frontend **nunca** chama
a API do Melhor Envio diretamente.

### Como funciona

1. No checkout, o cliente informa o CEP de entrega e clica em **Calcular frete**.
2. O frontend chama `POST /api/shipping/quote` enviando **apenas** o CEP.
3. O backend carrega o carrinho no banco, o endereço de origem da loja e os
   dados logísticos (peso/dimensões) de cada variante. Peso, dimensões, preço e
   quantidade **nunca** são confiados ao cliente.
4. O backend monta a requisição por **produtos** (`/api/v2/me/shipment/calculate`)
   e normaliza a resposta para um DTO interno (`ShippingOption`).
5. O cliente escolhe uma opção; ao finalizar, o servidor **recota e valida** a
   opção escolhida pelo id antes de gravar o pedido (o preço vem sempre do
   servidor). A seleção é **obrigatória** — sem escolher uma opção não é possível
   finalizar.
6. A opção **Retirar na loja** (frete grátis) é sempre acrescentada às demais,
   sem depender da cotação externa.

### Variáveis de ambiente

| Variável                        | Descrição                                                                                           |
| ------------------------------- | --------------------------------------------------------------------------------------------------- |
| `SHIPPING_PROVIDER`             | `melhor-envio` para ativar a integração (ou `fixed`/`pickup`).                                      |
| `TOKEN_MELHOR_ENVIO`            | Token da API. **Somente no servidor**; nunca use `NEXT_PUBLIC_*`.                                   |
| `MELHOR_ENVIO_API_URL`          | Base da API. Sandbox: `https://sandbox.melhorenvio.com.br`; produção: `https://melhorenvio.com.br`. |
| `MELHOR_ENVIO_USER_AGENT`       | Nome da aplicação enviado no `User-Agent` (exigido pela API).                                       |
| `MELHOR_ENVIO_USER_AGENT_EMAIL` | E-mail de contato técnico incluído no `User-Agent`.                                                 |

Nunca comite o token real: `.env` é ignorado pelo Git; o `.env.example` fica só
com placeholders.

### Sandbox vs. produção

- **Sandbox** (`https://sandbox.melhorenvio.com.br`): testes, valores simulados.
- **Produção** (`https://melhorenvio.com.br`): valores reais de contrato.

A troca é apenas a variável `MELHOR_ENVIO_API_URL`. Use tokens de cada ambiente.

### Configurar o endereço de origem

**Admin → Configurações**: informe CEP, logradouro, número, complemento, bairro,
cidade e estado. O CEP de origem é obrigatório para a cotação. Nesse mesmo
formulário, marque em uma **lista de checkboxes** os serviços de frete que a loja
oferece (nome + transportadora, carregados do Melhor Envio em tempo real; há uma
lista padrão de contingência se a API estiver indisponível). Sem configuração, a
cotação responde indisponível.

### Cadastrar peso e dimensões dos produtos

**Admin → Produtos → Novo produto → Variantes → Dados para envio**: para cada
variante informe **Peso (kg)**, **Largura (cm)**, **Altura (cm)** e
**Comprimento (cm)** (valores positivos). Os dados vivem na variante, pois
variantes do mesmo produto podem ter pesos/dimensões diferentes — o mecanismo é
100% genérico (roupas, eletrônicos, livros, cosméticos...).

Se uma variante do carrinho estiver sem esses dados, a cotação falha com
`MISSING_LOGISTICS`: o cliente vê uma mensagem amigável e o servidor registra em
log **quais variantes** estão incompletas (SKU + campos faltantes). **Não** são
enviados valores fictícios. Para completar variantes já existentes, use
**Admin → Estoque → Envio** em cada linha.

### Testar a integração

1. Configure o endereço de origem e os serviços em **Admin → Configurações**.
2. Cadastre peso/dimensões das variantes (acima).
3. Adicione produtos ao carrinho e, no checkout, informe o CEP e clique em
   **Calcular frete**.
4. Para testes automatizados sem rede, rode `npm test` (os testes mockam a API).

### Endpoint interno

```
POST /api/shipping/quote
Content-Type: application/json

{ "postalCode": "01018-020" }
```

Resposta de sucesso: `{ ok: true, postalCode, options: ShippingOption[] }`.
Erros seguem `{ ok: false, code, error }` com status adequado (`400`, `422`,
`502`, `503`, `504`). O token nunca aparece nas respostas nem nos logs.

Ao calcular, o servidor registra o **pacote enviado** ao Melhor Envio no log
estruturado com o evento `SHIPPING_QUOTE_REQUEST` (CEPs, produtos, pesos,
dimensões, valor segurado, quantidades e serviços — sem credenciais).

### Endereços do cliente

O cliente autenticado gerencia seus endereços em **Minha conta → Endereços**
(`/conta`): criar, editar, excluir e definir o padrão. No checkout, um seletor
lista os endereços salvos (o padrão vem pré-selecionado) e preenche o formulário;
ao optar por **Novo endereço**, é possível marcar **"Salvar este endereço na minha
conta"** para guardá-lo (não bloqueia a finalização se falhar).

### Escopo desta etapa

Somente **cotação**. Compra/impressão de etiqueta, pagamento do frete, rastreio,
webhooks, cancelamento e logística reversa ficam para etapas futuras — a
abstração (`ShippingProvider` + service + cliente isolado) já está preparada.

## Decisões arquiteturais

- **Core genérico**: atributos/valores/variantes substituem campos específicos.
  O tipo de produto é dado, não código.
- **Preço centralizado**: `modules/pricing` é puro e testável; o carrinho só
  exibe o resultado. Nunca se confia em preço/estoque do frontend — o checkout
  recalcula tudo no servidor.
- **Estoque na variante**: com reservas, disponibilidade e histórico de
  movimentos com motivo.
- **Snapshots em pedidos**: `OrderItem` guarda nome, SKU, preço e atributos do
  momento da compra.
- **Providers plugáveis** para pagamento e frete, com providers de
  desenvolvimento (mock) e registro aberto para extensão.
- **Autorização perto dos dados**: `lib/auth/dal.ts` centraliza verificação de
  sessão/papel; o `proxy.ts` faz apenas checagem otimista de cookie.
- **Prisma 7** com `prisma-client` gerado em `src/generated/prisma` e driver
  adapter do PostgreSQL; URLs de conexão vivem em `prisma.config.ts`.
- **Next 16**: `params`/`searchParams` assíncronos, `proxy` no lugar de
  `middleware`, Turbopack por padrão.

## Segurança

- TypeScript strict + Zod em todas as entradas.
- Sessão/segredo apenas no servidor (`AUTH_SECRET`, `DATABASE_URL`).
- `.env.example` versionado; `.env` ignorado; nenhuma credencial real.
- Rotas admin protegidas por `requireAdmin()`; conta por `requireUser()`.
- Server Actions validam autorização e revalidam dados.

## Núcleo transacional (consistência, concorrência e idempotência)

Implementado em etapas pequenas, validando a cada passo:

- **Máquinas de estado centralizadas** (`modules/orders/order.ts`, `modules/payments/state.ts`):
  transições válidas explícitas; `CANCELED/EXPIRED → PAID` é proibido; um pagamento
  `FAILED` **não** cancela o pedido.
- **`StockReservation`**: reserva explícita por pedido/variante, estados
  `ACTIVE/CONSUMED/RELEASED/EXPIRED` e `expiresAt`.
- **Estoque concorrente**: `applyInventoryMovement` usa
  `UPDATE ... WHERE (quantityOnHand - quantityReserved) >= q` (SQL guardado),
  eliminando race conditions. `Inventory` continua sendo a fonte da verdade.
- **Checkout atômico**: `createOrder` cria pedido + itens + reserva de estoque +
  consumo de cupom + limpeza de carrinho em uma única transação.
- **Idempotência do checkout**: `Order.idempotencyKey` (UNIQUE) + `requestHash`.
  Retry/duplo clique/concorrência devolvem o mesmo pedido; chave com payload
  diferente é rejeitada.
- **Webhook idempotente**: `PaymentEvent` com `@@unique([provider, externalEventId])`
  processado na mesma transação das alterações; duplicatas são ignoradas.
- **Pagamento após cancelamento**: não reabre o pedido nem consome reserva
  liberada; o pagamento fica registrado para revisão/reembolso.
- **RELEASE / CONSUME / RESTOCK** separados: cancelar `PENDING` libera reserva;
  pagar consome; reembolsar devolve ao físico.
- **Expiração**: `expireOverdueReservations` (idempotente), pronta para um
  cron/job externo.
- **Variant Signature**: `ProductVariant.signature` determinística +
  `@@unique([productId, signature])` impede variantes duplicadas.
- **Pricing com Decimal**: aritmética monetária em `decimal.js` (sem float).
- **Observabilidade**: logs estruturados com `pino`, `x-request-id` propagado
  pelo `proxy.ts` e eventos de negócio (`ORDER_CREATED`, `STOCK_RESERVED`,
  `WEBHOOK_DUPLICATE`, ...).

### Verificação de integração (contra o banco real)

```bash
# Windows (cmd)
set NODE_OPTIONS=--conditions=react-server && npx tsx scripts/verify-transactional.ts

# Linux/macOS
NODE_OPTIONS=--conditions=react-server npx tsx scripts/verify-transactional.ts
```

Cobre 14 verificações: concorrência da última unidade, idempotência simultânea,
webhook recebido 10x, pagamento aprovado após cancelamento e expiração idempotente.

## Configuração do PostgreSQL com Supabase

Este projeto usa o **Supabase apenas como PostgreSQL gerenciado**, através do
Prisma. **Não** usamos a Supabase Data API (`supabase-js`) nem RLS: o fluxo
continua `Frontend → Next.js → Services/DAL → Prisma → PostgreSQL`. O schema
Prisma (`prisma/schema.prisma`) é a fonte da verdade da estrutura do banco.

### 1. Criar o projeto

1. Crie um projeto em <https://supabase.com>.
2. Guarde a senha do banco definida na criação (não vai para o Git).

### 2. Onde encontrar as connection strings

Painel do projeto → **Project Settings → Database → Connection string**:

- **Direct connection** — `db.<ref>.supabase.co:5432`
- **Session Pooler** — `aws-0-<região>.pooler.supabase.com:5432`
- **Transaction Pooler** — `...pooler.supabase.com:6543`

### 3. `DATABASE_URL` vs `DIRECT_URL`

- `DATABASE_URL` → usada pela **aplicação** em runtime (driver `pg`).
- `DIRECT_URL` → usada pelo **Prisma CLI** (migrations). Se ausente, o CLI usa
  `DATABASE_URL`.

No **Hostinger** (Node como processo persistente), prefira o **Session Pooler
(5432)** ou a conexão **direta** para a aplicação. Se usar o **Transaction
Pooler (6543)**, inclua `?pgbouncer=true&connection_limit=1` e defina
`DATABASE_POOL_MAX=1`. Mantenha sempre `sslmode=require`.

> **IPv6:** a conexão **direta** (`db.<ref>.supabase.co`) é **IPv6-only**.
> Ambientes sem IPv6 — comum no Hostinger — devem usar o **pooler**
> (`...pooler.supabase.com`, que é IPv4) tanto para `DATABASE_URL` quanto para
> `DIRECT_URL`.

### 4. Variáveis necessárias

Obrigatórias: `DATABASE_URL`, `AUTH_SECRET`.
Recomendadas: `DIRECT_URL`, `AUTH_URL`, `NEXT_PUBLIC_SITE_URL`,
`NEXT_PUBLIC_SITE_NAME`, `CRON_SECRET`, `PAYMENT_PROVIDER`,
`SHIPPING_PROVIDER`. Nunca comite o `.env` (já está no `.gitignore`).

### 5. Migrations

```bash
npm run db:status     # verifica o estado das migrations
npm run db:deploy     # aplica as migrations (Supabase/produção)
npm run db:migrate    # cria novas migrations (desenvolvimento)
```

Nunca use `prisma migrate reset` no Supabase.

### 6. Gerar o Prisma Client

```bash
npm run db:generate
```

### 7. Hostinger

Para configurar o upload e a exclusão automática de fotos de produtos, veja
[Imagens de produtos na hospedagem](docs/product-images.md). Em produção, defina
`PRODUCT_IMAGES_DIR` com uma pasta persistente fora do diretório substituído pelo deploy.

Defina as mesmas variáveis em **hPanel → Node.js → Environment Variables** e
rode `npm install` (o `postinstall` gera o Prisma Client) + `npm run build`.
Aplique as migrations apontando para o Supabase com `npm run db:deploy`
(localmente ou em um passo de deploy).

## Expiração automática de reservas (cron)

Endpoint interno protegido que executa a expiração idempotente de reservas
vencidas (reutiliza `expireOverdueReservations`; seguro sob concorrência):

```
GET/POST /api/internal/expire-reservations
Header: x-cron-secret: <CRON_SECRET>   (ou Authorization: Bearer <CRON_SECRET>)
```

Sem `CRON_SECRET` configurado (ou com segredo inválido) a rota responde `401`.

Agendamento (ex.: a cada 5 minutos):

```bash
# Linux (crontab)
*/5 * * * * curl -fsS -X POST -H "x-cron-secret: $CRON_SECRET" https://SEU_HOST/api/internal/expire-reservations
```

```powershell
# Windows (Agendador de Tarefas)
Invoke-RestMethod -Method Post -Uri https://SEU_HOST/api/internal/expire-reservations -Headers @{ "x-cron-secret" = $env:CRON_SECRET }
```

```json
// Vercel (vercel.json) — usa Authorization: Bearer <CRON_SECRET> automaticamente
{ "crons": [{ "path": "/api/internal/expire-reservations", "schedule": "*/5 * * * *" }] }
```

## Próximos passos

- Providers reais de pagamento (Mercado Pago, Stripe, PagBank).
- Melhor Envio: compra/impressão de etiqueta, rastreio, cancelamento e webhooks
  (a cotação já está implementada).
- Upload de imagens (S3/Cloudinary) no lugar de URLs.
- Cupons de frete grátis e descontos por quantidade no motor de preços.
- Busca full-text e facetas com contagem.
- Agendador (cron) chamando `expireOverdueReservations`.
- Rate limiting e verificação de assinatura dos webhooks.
