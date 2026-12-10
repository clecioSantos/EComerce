# Imagens de produtos na hospedagem

O cadastro e a edição de produtos permitem selecionar uma foto local, visualizá-la,
substituí-la ou removê-la. O envio só ocorre ao salvar. Sem foto, o produto aparece
como “Sem imagem”; não são criadas fotos aleatórias.

São aceitos JPG, PNG, WebP e AVIF de até 5 MB e 16 megapixels. O servidor valida o
conteúdo, remove metadados, corrige a orientação e converte a imagem para WebP com
até 1600 × 1600 pixels. O banco guarda apenas o caminho público.
Essas fotos já otimizadas são exibidas diretamente, sem gerar cópias adicionais
no cache de imagens do Next.js.

## Configurar na Hostinger

Defina `PRODUCT_IMAGES_DIR` no ambiente da aplicação com o **caminho absoluto de
uma pasta persistente e gravável**, fora do diretório substituído pelo deploy.
Exemplo ilustrativo (ajuste ao caminho real da sua conta):

```env
PRODUCT_IMAGES_DIR=/home/usuario/product-images
```

Confirme no hPanel ou com o suporte que essa pasta fica acessível ao processo Node
e permanece entre deploys. Não use `.next`, `node_modules` ou a pasta de checkout
descartável. Em produção, o upload exige essa configuração para evitar perda de
fotos em atualizações. Inclua a pasta no backup junto com o banco de dados. Todos
os processos/réplicas da loja precisam acessar a mesma pasta.

As fotos são entregues pela rota `/uploads/products/<identificador>.webp`, sem
expor o caminho físico. Em desenvolvimento, o padrão é `.data/product-images`,
ignorado pelo Git. Não é necessário alterar o schema ou executar migrações.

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
