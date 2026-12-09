# Academy — pagamento confirmado e medição de anúncios

Atualização de 09/12/2026. **Não ativar anúncios antes de concluir a configuração live.**

## Estado e âmbito

O ensaio completo Stripe sandbox → registo único → Meta Test Events passou, incluindo reenvio sem duplicação. Evidência resumida em `docs/academy-test-progress.md`. O webhook de teste foi desativado, os interruptores Preview estão em false e a chave temporária Vercel foi revogada.

O titular autorizou reutilizar o projeto GALZV atual no plano Free, sem novos custos. Foram criados dois espaços privados: `academy_measurement` para testes e `academy_live` para pagamentos reais. A verificação na base alojada confirmou dez tabelas com RLS, uma compra fictícia no teste, zero compras em produção e ausência de acesso cruzado entre os dois papéis de aplicação. Os papéis foram criados com NOLOGIN, sem privilégios administrativos; ainda falta configurar credenciais próprias e testar as ligações efetivas na Vercel.

A integração permanece no PR de medição. O código passa 44 testes locais. Produção ainda não está operacional: faltam credenciais live, webhook live, publicação validada e agendamento da minimização de dados. A página Stripe de chaves apresentou erro de serviço nesta sessão. Não foi feita cobrança artificial real, importação retroativa de vendas, alteração de inscrições ou ativação de anúncios.

O V8 completo, voz, fecho, recursos de vídeo e páginas de boas-vindas mantêm-se intactos.
São preservados os dois Payment Links atuais e os seus campos obrigatórios de horário/termos.
O horário escolhido aplica-se às seis aulas. A medição não gere lotação nem envia emails.
O máximo de seis alunos por horário continua a exigir reconciliação e pausa manual dos links.

## Percurso implementado

1. Com medição configurada, aparece uma opção de consentimento desmarcada junto ao checkout.
2. Se aceite, o servidor guarda origem, versão/data do consentimento e identificadores mínimos. Cria uma referência aleatória, sem dados pessoais no URL, e acrescenta-a ao Payment Link existente.
3. Sem consentimento, JavaScript ou servidor disponível, o link original continua a funcionar. A compra pode ficar sem origem; não inventar atribuição.
4. `/api/stripe-webhook` verifica a assinatura sobre os bytes originais e a conta/modo. Consulta novamente a sessão, produto/preço e pagamento no Stripe.
5. Só `checkout.session.completed` ou `checkout.session.async_payment_succeeded` com pagamento confirmado geram compra. Visitar as boas-vindas, clicar, falhar ou ficar pendente não gera compra.
6. Uma transação Postgres cria registo único por sessão **e** PaymentIntent, consome a referência uma vez e prepara uma única conversão.
7. Apenas pagamentos novos, com contexto/consentimento válido, email e navegador seguem para a Meta. O email é normalizado e SHA-256; nome, telefone e cartão não são enviados. Não se recolhe IP para matching.
8. A entrega é aguardada no webhook. `/api/academy-deliver`, protegido por segredo próprio, permite escoar a fila e reconciliar paragens. Não há cron novo nem automação de emails.

## Duplicados e falhas

- Repetir o webhook ou receber dois eventos para o mesmo pagamento deixa uma compra e uma entrada na fila.
- A fila é reclamada atomicamente com `SKIP LOCKED`; dois processos não enviam a mesma entrada.
- `event_id` é estável por conta/modo/PaymentIntent. Não existe Purchase no navegador.
- **Não presumir deduplicação de reenvios exclusivamente servidor→servidor na Meta.** Timeout, 5xx, resposta ambígua ou processo interrompido depois de começar o envio ficam `uncertain`. Não reenviar automaticamente.
- Resposta explícita de rejeição fica `rejected`; resposta com `events_received=1` fica `sent`. Isso confirma receção da API, não atribuição a um anúncio.
- Só uma rejeição comprovada pode voltar a `pending` depois de corrigida. Um envio incerto exige reconciliação no Events Manager; se não for possível comprovar ausência, não reenviar.
- Uma compra com mais de seis dias na fila expira; não alterar a data para forçar aceitação.
- Falha de gravação devolve 503 ao Stripe e faz rollback, permitindo repetição segura.
- `charge.refunded` consulta o estado atual, preserva o maior montante reembolsado e cancela envios ainda pendentes. Se o Purchase já foi entregue, o reembolso fica no registo interno; não é enviada uma compra negativa nem se promete apagar a atribuição Meta.
- Um reembolso que chegue antes do webhook de compra também é preservado.

## Configuração protegida

Usar o projeto GALZV atual, separado dos projetos BUCO. Testes usam `academy_measurement` e o papel `academy_test_app`; produção usa `academy_live` e `academy_live_app`. As chaves Stripe, segredos webhook e palavras-passe são próprios de cada ambiente. Não há novo projeto nem subscrição paga.
As dez tabelas privadas têm RLS. Cada papel acede apenas ao seu schema, sem privilégios administrativos ou de proprietário. A restrição `mode_boundary` impede gravar compras live no teste e vice-versa. A configuração Vercel recusa credenciais administrativas, live em Preview e teste em Production. Manter TLS com CA verificada; segredos nunca vão para o navegador.
Antes do arranque, substituir a credencial administrativa do Preview pelo papel de teste e retirar o acesso de deployments antigos que ainda tenham capturado essa credencial. Criar os acessos de produção apenas com o âmbito necessário.

| Variável | Finalidade |
| --- | --- |
| `ACADEMY_MEASUREMENT_ENABLED` | `false` por defeito; ativa serviço e opção de consentimento |
| `META_DELIVERY_ENABLED` | `false` por defeito; interruptor separado de envio |
| `DATABASE_URL` | Ligação Postgres do papel do ambiente, com pool adequado a serverless |
| `PGPASSWORD`, `DATABASE_CA_CERT` | Palavra-passe sensível do papel e certificado CA público para TLS verificado |
| `STRIPE_MODE` | `test` ou `live`; nunca chave live em Preview |
| `STRIPE_ACCOUNT_ID` | Conta exata do ambiente; validada pela API |
| `STRIPE_API_KEY` | Chave restrita, só leitura de conta, sessões/line items, PaymentIntents e Charges |
| `STRIPE_WEBHOOK_SECRET` | Segredo do endpoint daquele ambiente |
| `APP_ORIGIN` | Origem HTTPS exata, sem barra final; produção `https://www.galzu.pro` |
| `ACADEMY_MEASUREMENT_START_AT` | Data UTC do arranque validado; impede reenvio de compras anteriores |
| `ACADEMY_PAYMENT_LINKS_JSON` | Mapeamento de idioma, turma, link, preço e chave do horário |
| `META_DATASET_ID`, `META_API_VERSION` | Dataset correto e versão suportada da Graph API |
| `META_ACCESS_TOKEN` | Token CAPI privado, no servidor |
| `META_TEST_EVENT_CODE` | Obrigatório em teste, proibido em live |
| `CONVERSION_WORKER_SECRET` | Segredo exclusivo do endpoint de entrega/reconciliação |

Valores sensíveis devem ser configurados como **Sensitive** na Vercel, sem logs nem commits.
Aplicar `npm run db:migrate` apenas na base selecionada, com `ACADEMY_DB_MIGRATION_CONFIRMED=true`. A migração não é executada automaticamente pelo build.
A criação de contextos tem limite transacional de 100 por minuto, serializado na base para impedir ultrapassagem por concorrência. Proteções do alojamento continuam úteis contra abuso antes de chegar à base; não contratar opções pagas sem autorização.

### Links reais verificados, a preservar

```json
{
  "pt": {
    "language": "pt",
    "cohort": "academy_pt_20270102",
    "linkId": "plink_1Uj18jGp3W2OM0LKIKpovaw7",
    "priceId": "price_1Uj0uGGp3W2OM0LKofBFuKbX",
    "url": "https://buy.stripe.com/bJe00jbjc2DndEEbwefYY00",
    "scheduleKey": "horriopreferidohoradelisboa"
  },
  "en": {
    "language": "en",
    "cohort": "academy_en_20270103",
    "linkId": "plink_1Uj4JJGp3W2OM0LKA5YuTFeU",
    "priceId": "price_1Uj1w8Gp3W2OM0LKlri3jHuN",
    "url": "https://buy.stripe.com/14A8wPcng5Pz588asafYY01",
    "scheduleKey": "preferredsessiontimelisbontime"
  }
}
```

No sandbox, criar equivalentes de teste e usar os respetivos IDs, preços, links e domínio de teste. Nunca usar os valores live acima para simular uma compra.

## Aceitação antes de publicar/ativar

1. Preparar base isolada, segredos e dataset Meta correto; o sandbox Stripe já existe.
2. Publicar Preview assinado e protegido, com teste separado. Para o webhook Stripe, escolher uma rota de teste acessível que preserve as proteções do projeto; não desativar globalmente a proteção Vercel ou a exigência de assinatura.
3. Configurar endpoint de teste para `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `charge.refunded`. Validar chave/conta e assinatura real do endpoint.
4. Fazer checkout sandbox pela página de teste com UTM do V8 e consentimento. Confirmar: cobrança teste concluída, uma linha na base, horário e origem corretos, um `Purchase` no separador **Test Events** da Meta com o mesmo ID, valor 180 e EUR.
5. Reenviar o evento Stripe; confirmar que continuam a existir uma compra e uma entrega. Testar pendência, falha, recusa de consentimento, link antigo, reembolso antes/depois e assinatura inválida. Nunca usar um aluno ou cobrança real para este ensaio.
6. Testes locais com PGlite usam o motor Postgres WASM e serviços externos simulados. Não substituem checkout sandbox, entrega real, teste concorrente na base alojada ou inspeção no Events Manager.
7. Só depois de aprovação técnica, configurar produção, data de corte futura/atual e os IDs live existentes. Rever a diferença até ao HEAD atual para não sobrepor trabalho de outro agente. Validar assinatura do commit e publicação READY.
8. Criar/ligar webhook live apenas depois de a rota estar pronta. Não importar a compra antiga para publicidade. A observação da primeira compra futura completa a verificação de produção; não efetuar cobrança real artificial.
9. Não ativar a campanha enquanto o teste Stripe→base→Meta, a decisão de orçamento e as prévias do V8 não estiverem validados.

## Operação e dados

Rever diariamente `pending`, `rejected`, `uncertain`, `expired` e pagamentos sem origem. Monitorizar entregas Stripe falhadas. O endpoint de entrega só envia uma entrada por chamada autenticada, para limitar o tempo de execução.
Separar nos relatórios: pagamentos confirmados únicos, origem observada por UTM, atribuição reportada pelo Ads Manager, origem desconhecida e reembolsos. Receção CAPI não comprova que um anúncio gerou a venda.
O inscrito anterior não é automaticamente atribuído aos anúncios nem é importado por esta alteração.

A referência de consentimento expira após 30 dias. A função `minimize_data()` foi criada em cada schema e testada localmente: apaga contextos expirados, classifica envios interrompidos e pendentes antigos, remove `user_data` da fila resolvida após 30 dias e conserva IDs, recibos técnicos e valores de reconciliação. Ainda falta agendar a sua execução diária antes do arranque. O SQL reproduzível, sem palavras-passe, está em `server/conversions/provisioning.cjs`. Pedidos de retirada/eliminação recebidos por email exigem suspender a entrada pendente e tratar os dados já enviados conforme as ferramentas Meta disponíveis. Não declarar implementada uma rotina automática de retenção que ainda não foi configurada.

## Orçamento do teste V8

Decisão atualizada do titular em 08/12: **primeira fase com teto total de 40 € nas primeiras 48 horas**, entrega apenas das **07h00 à 01h00, Europe/Lisbon**, e paragem para análise ao esgotar os 40 € ou terminar a janela. A segunda fase não está autorizada automaticamente.
Configuração a preparar: orçamento vitalício de 40 €, início/fim exatos com 48 horas de calendário (não 48 horas de entrega), grelha de entrega excluindo 01h00–07h00. Confirmar timezone da conta e suporte do agendamento no Gestor antes de guardar. Se o orçamento não for totalmente gasto nas 48 horas, parar na mesma e analisar o gasto real; não prolongar automaticamente.
A Meta define orçamento diário como média e pode gastar até 75% mais num dia. Esta proposta usa um teto total, com distribuição variável dentro das horas autorizadas. Não criar renovação automática, regra de reposição de orçamento ou ativação automática da segunda fase.
Campanha de Vendas, um conjunto, um anúncio com Builder V8 completo, Portugal, Instagram/Facebook; prévias e alterações automáticas de criativo a rever. Não alterar campanha de Tráfego existente nem promover 26 de janeiro.

## Referências

- https://docs.stripe.com/payment-links/url-parameters
- https://docs.stripe.com/checkout/fulfillment
- https://docs.stripe.com/webhooks
- https://developers.facebook.com/documentation/ads-commerce/conversions-api/deduplicate-pixel-and-server-events
- https://developers.facebook.com/documentation/ads-commerce/conversions-api/using-the-api
- https://vercel.com/docs/functions/runtimes/node-js
- https://en-gb.facebook.com/business/m/small-business/am-advertiser-success-center/ad-creation/budget-and-schedule
