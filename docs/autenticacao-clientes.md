# Cadastro, Google e recuperação de senha

## Ativação na Hostinger

Configure os serviços antes de publicar esta versão, pois novos cadastros com
senha exigem o envio de confirmação. Sem SMTP, a aplicação não cria cadastros
que ficariam impossíveis de confirmar. Contas anteriores continuam com acesso.

### Google

No Google Cloud Console, crie um cliente OAuth do tipo **Aplicativo da Web** e
configure o consentimento para o nome e o domínio da loja. Use somente os escopos
de identidade padrão (`openid`, `email`, `profile`).

- Origem: `https://loja.boradedelivery.com`
- URI de redirecionamento: `https://loja.boradedelivery.com/api/auth/callback/google`
- Variáveis na aplicação Node da Hostinger: `AUTH_GOOGLE_ID` e `AUTH_GOOGLE_SECRET`.
- Mantenha `AUTH_URL` e `NEXT_PUBLIC_SITE_URL` com `https://loja.boradedelivery.com`.

O botão aparece quando as duas credenciais estão configuradas. Enquanto o aplicativo
Google estiver em teste, cadastre os usuários de teste no consentimento. Publique o
aplicativo no Google para disponibilizar o acesso aos demais clientes.

Não compartilhe o client secret no código, em prints ou no repositório.

Uma conta Google nova é criada como **cliente**, nunca como administrador. Para um
e-mail já cadastrado com senha, o titular entra com a senha e usa **Minha conta →
Conectar conta Google**, escolhendo o mesmo e-mail. Não há união automática de
contas pelo endereço de e-mail.

### E-mails

Crie uma caixa de envio no provedor de e-mail do domínio. Por exemplo, se a caixa
estiver no Hostinger Email:

```dotenv
SMTP_HOST=smtp.hostinger.com
SMTP_PORT=465
SMTP_USER=contato@seu-dominio.com
SMTP_PASS=senha-da-caixa
EMAIL_FROM="Nome da Loja <contato@seu-dominio.com>"
SMTP_REQUIRE_TLS=true
```

Use os dados reais fornecidos pelo provedor. A porta 465 usa TLS desde a conexão;
outras portas usam STARTTLS obrigatório por padrão. Não desative a validação do
certificado. Verifique também SPF e DKIM do domínio no provedor e teste o recebimento
em uma caixa real após a configuração.

O remetente SMTP é independente das credenciais de login do Google. Os e-mails são
em português e não incluem senhas. Valores secretos só são lidos no servidor.

## Fluxos

- Cadastro com senha: cria conta pendente, envia link de 24 horas e impede login
  até a confirmação. A tela permite reenviar. Abrir a URL não consome o link:
  o cliente confirma pelo botão, evitando consumo por scanners de e-mail.
- Google: o Google precisa informar `email_verified=true`. Não há senha local
  para contas criadas assim; a recuperação por e-mail permite definir uma depois.
- Esqueci minha senha: resposta genérica para contas existentes e inexistentes,
  link de 30 minutos, confirmação da senha nova e invalidação das sessões antigas.
- Links são aleatórios, armazenados somente como hash, de uso único e vinculados
  ao usuário, e-mail, senha atual e finalidade. Trocar e-mail ou senha invalida os
  links anteriores. Confirmar e-mail não concede permissão administrativa.
- Os reenvios têm intervalo mínimo de um minuto e há limite compartilhado de
  cinco solicitações por origem a cada dez minutos. Não são registrados IPs em
  texto puro nem links completos na auditoria.

## Banco e validação

A migration `20261208000100_customer_email_auth` adiciona a versão de sessão e
preserva o acesso dos usuários existentes. Deve ser aplicada antes do código novo
com `npm run db:deploy`. Não altera a senha nem o papel de contas existentes.

Os testes de integração usam PostgreSQL isolado e envio de e-mails simulado.
O login Google real exige as credenciais e a configuração do callback no Google.

Referências: [Google OAuth no Auth.js](https://authjs.dev/getting-started/providers/google),
[OpenID Connect do Google](https://developers.google.com/identity/openid-connect/openid-connect),
[SMTP no Nodemailer](https://nodemailer.com/smtp).
