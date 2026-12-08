# Catálogo demonstrativo: roupas casuais e cosméticos

A coleção `casual-beauty-v1` acrescenta 19 produtos: dez roupas Hering e Levi’s, quatro perfumes O Boticário e cinco maquiagens Make B. e Maybelline. São 81 variantes e 61 fotos. Cada variante recebe oito unidades de exemplo, acompanhadas de uma movimentação de entrada.

Preços, estoque, peso e dimensões de envio são demonstrativos. A descrição dos produtos informa isso. Os nomes e fotos identificam os produtos de referência; não indicam parceria com as marcas. Os links das páginas e arquivos de origem ficam em `scripts/catalogs/casual-beauty.json` e nas fontes do produto. Os textos de descrição foram escritos para este catálogo.

As imagens ficam versionadas em `public/catalog/casual-beauty-v1/` e são servidas pela própria hospedagem. A navegação da loja não depende dos servidores das marcas. Esses arquivos fazem parte do catálogo inicial; imagens enviadas posteriormente pelo administrativo continuam usando o armazenamento persistente e a limpeza de uploads existente.

Oito roupas têm duas cores. Todas as dez roupas têm duas ou três fotos por cor. Cada foto se vincula ao valor de **Cor** pelo campo `attributeValueId`; assim a seleção de cor muda a imagem e o carrossel continua contendo todas as fotos. Os tamanhos de jeans usam a numeração brasileira informada no catálogo da marca.

## Importação segura

```sh
# Valida o catálogo e todos os arquivos locais, sem acessar o banco.
npm run catalog:casual-beauty

# Gera DML para revisão ou aplicação pelo conector do banco (arquivo novo).
npm run catalog:casual-beauty -- --sql .data/casual-beauty.sql

# Aplica usando DATABASE_URL, sem reset ou migrações de esquema.
npm run catalog:casual-beauty -- --apply
```

Publique os arquivos estáticos antes de importar os produtos ativos. A importação inteira é atômica e usa um bloqueio transacional para impedir duas execuções simultâneas. Produtos com um slug já existente são ignorados, preservando alterações manuais, fotos, estoque, reservas e histórico. Marcas, categorias e atributos existentes também são preservados; apenas registros ausentes são acrescentados. Executar novamente não repõe as oito unidades vendidas.

Não execute `prisma/seed.ts` para atualizar uma loja existente: o seed legado apaga dados. Este importador não exclui nem arquiva os produtos de outras coleções.
