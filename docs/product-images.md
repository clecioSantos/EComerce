# Imagens de produtos na hospedagem

O cadastro e a edição permitem selecionar até 12 fotos por produto, visualizar,
reordenar, escolher a principal e remover fotos individualmente. O envio só ocorre ao salvar. Sem foto, o produto aparece
como “Sem imagem”; não são criadas fotos aleatórias.

São aceitos JPG, PNG, WebP e AVIF de até 5 MB e 16 megapixels. O servidor valida o
conteúdo, remove metadados, corrige a orientação e converte a imagem para WebP com
até 1600 × 1600 pixels. O banco guarda apenas o caminho público.
Essas fotos já otimizadas são exibidas diretamente, sem gerar cópias adicionais
no cache de imagens do Next.js.

O limite total de novas fotos é de 20 MB por salvamento. Para adicionar mais,
salve um primeiro lote e depois abra a edição novamente.

## Fotos por característica e carrossel

Depois de gerar as variantes no cadastro, escolha em cada foto uma opção de
característica (por exemplo, **Cor: Azul**) ou **Sem vínculo (foto geral)**.
Na edição, são oferecidos os valores das variantes daquele produto.
Uma foto vinculada à cor serve para todos os tamanhos dessa cor.
É possível vincular várias fotos à mesma cor: a primeira na ordem da galeria é
selecionada automaticamente. A seleção inicial acompanha a primeira variante disponível.

Ao escolher uma característica na loja, a foto correspondente é exibida; ao
escolher outra característica sem foto própria, como tamanho, o vínculo da cor
selecionada continua valendo. Se não houver vínculo correspondente, é usada a
foto principal. O carrossel mantém todas as fotos acessíveis por setas e miniaturas,
inclusive fotos de outras cores. Navegar nas fotos não altera a variante de compra.
O carrinho também usa a foto vinculada à variante/cor, quando disponível.

A migração `20261203000100_product_image_attribute` adiciona o vínculo opcional
em `product_images`, com chave estrangeira e índice. A exclusão de um valor de
característica desfaz o vínculo sem excluir a foto. Fotos existentes continuam
disponíveis sem vínculo até serem editadas.

## Configurar na Hostinger

Defina `PRODUCT_IMAGES_DIR` no ambiente da aplicação com o **caminho absoluto de
uma pasta persistente e gravável**, fora do diretório substituído pelo deploy.
Use o caminho real da sua conta; não copie o exemplo abaixo literalmente:

```env
PRODUCT_IMAGES_DIR=/home/SEU_USUARIO/domains/SEU_DOMINIO/product-images
```

Confirme no hPanel ou com o suporte que essa pasta fica acessível ao processo Node
e permanece entre deploys. Não use `.next`, `node_modules` ou a pasta de checkout
descartável. Em produção, o upload exige essa configuração para evitar perda de
fotos em atualizações. Inclua a pasta no backup junto com o banco de dados. Todos
os processos/réplicas da loja precisam acessar a mesma pasta.

As fotos são entregues pela rota `/uploads/products/<identificador>.webp`, sem
expor o caminho físico. Em desenvolvimento, o padrão é `.data/product-images`,
ignorado pelo Git. Em novos ambientes, aplique as migrações com `npm run db:deploy`
antes de publicar a versão que usa vínculos por característica.

## Exclusão de imagens sem uso

- Ao substituir/remover a foto e salvar, ou excluir um produto, o arquivo antigo
  é excluído se nenhuma referência permanecer no banco.
- Fotos compartilhadas com outro produto, categoria, marca, loja, pedido ou venda
  condicional são preservadas. Fotos de produtos arquivados continuam em uso.
- Se o salvamento falhar, a nova foto é removida quando não estiver referenciada.
- Uma limpeza executada ao iniciar o servidor e a cada hora recolhe arquivos
  órfãos com mais de 24 horas, incluindo sobras de uma interrupção inesperada.
  Essa margem protege os uploads em andamento. Falhas de limpeza são registradas
  no log e tentadas novamente na próxima execução.

A limpeza atua somente nos arquivos WebP identificados pelo sistema nessa pasta;
não exclui arquivos de outros diretórios nem imagens externas. URLs antigas
continuam funcionando como antes; para armazenar uma foto antiga na hospedagem,
abra o produto, selecione o arquivo e salve.
