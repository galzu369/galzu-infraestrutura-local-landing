# Academy — validação sandbox

Ensaio concluído em 9 de dezembro de 2026. Registo sem credenciais, identificadores internos ou endpoints.

## Resultado confirmado

- Checkout Stripe sandbox concluído: 180 EUR fictícios, turma PT de 2 de janeiro de 2027, horário 10h–12h. Nenhuma cobrança real ou inscrição real criada.
- Webhook assinado recebido no Preview protegido: HTTP 200, recorded=true.
- Base: exatamente uma compra e uma entrada de entrega; modo test confirmado. Origem preservada: utm_source=integration_test, utm_medium=qa, utm_campaign=academy_purchase_validation, classificada como observed_source. Isto não é atribuição a anúncios.
- API de Conversões da Meta: events_received=1; estado sent; uma tentativa. Gestor de Eventos / Testar eventos mostrou Compra processada, servidor, value=180 e currency=EUR.
- Reenvio manual do mesmo evento Stripe: HTTP 200, duplicate=true. Nova consulta confirmou uma compra, uma entrada de entrega e uma única tentativa Meta.
- Ligação à base com TLS e CA verificados. Chave Stripe sandbox limitada a leitura; credenciais guardadas apenas no Preview do ramo de medição. 40 testes locais passaram.

## Encerramento do ensaio

- Webhook sandbox desativado após a validação.
- Chave temporária de bypass Vercel revogada; autenticação do Preview mantida.
- Flags de medição e entrega Meta repostas em false no Preview; redeploy de encerramento concluído com estado READY e alias Preview atualizado.
- Evidência de teste preservada, sem apagar registos.

## Antes de produção e publicidade

A integração permanece no PR de medição, sem integração em produção. Preparar e validar configuração live e publicação antes de contar pagamentos reais. Preservar inscrições, links existentes e Builder V8. Visitas às boas-vindas não são vendas; a inscrição anterior não é atribuída a anúncios.

Nenhum anúncio foi ativado. Orçamento autorizado para futuro arranque: máximo total de 40 EUR nas primeiras 48 horas, excluindo 01h00–07h00 Europe/Lisbon, com paragem para análise. Sem prolongamento automático.

## Separação para produção — 9 de dezembro

- Reutilização do projeto GALZV atual autorizada, sem subscrição ou novo projeto.
- Schema live criado com cinco tabelas, RLS e restrição de modo. Schema de teste e respetiva evidência preservados.
- Papéis distintos de aplicação criados com NOLOGIN; sem privilégios administrativos e sem acesso cruzado. Credenciais ainda por configurar.
- Consulta na base alojada: 10 tabelas protegidas; live=0 compras; test=1 compra; acessos cruzados=false; login/privilégios administrativos=false.
- 44 testes locais passaram, incluindo separação por papel, rejeição de modo errado, minimização de dados e limite de contextos.
- Funções de minimização criadas, ainda sem agendamento. Configuração e publicação live permanecem pendentes.

## Configuração Vercel preparada

Oito variáveis não secretas foram guardadas exclusivamente em Production: modo live, conta real, origem, links existentes, dataset e versão Meta. Medição e entrega permanecem em false. A configuração ainda não recebe pagamentos reais; faltam os segredos e a validação do webhook live.
