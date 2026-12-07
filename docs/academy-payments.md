# GALZV Academy — inscrições e confirmação

Atualizado em 4 de dezembro de 2026. A confirmação de inscrição por email é manual; este site não tem webhook Stripe nem envia emails de confirmação de pagamento.

| Turma | Página | Pagamento único | Início |
| --- | --- | --- | --- |
| Português | https://www.galzu.pro/formacao.html | [180 EUR na Stripe](https://buy.stripe.com/bJe00jbjc2DndEEbwefYY00) | Sábado, 2 de janeiro de 2027 |
| English | https://www.galzu.pro/training.html | [180 EUR on Stripe](https://buy.stripe.com/14A8wPcng5Pz588asafYY01) | Sunday, 3 January 2027 |

Cada turma tem seis sessões online de duas horas. A maioria dos alunos escolhe entre 10h–12h, 16h–18h e 20h–22h, hora de Lisboa. Uma preferência não garante esse horário. Se o horário final for incompatível, há contacto individual para avaliar a situação antes de decidir os próximos passos. Esta descrição operacional não substitui os direitos legais aplicáveis nem define uma recusa de reembolso.

## Depois de um pagamento

1. Abrir o pagamento no Dashboard Stripe. Confirmar que foi efetivamente concluído, a turma/produto, o valor e a moeda. Um email, captura de ecrã, clique no botão ou visita à página de confirmação não substitui esta validação. Um pagamento pendente continua pendente. Se houver conversão de moeda, confirmar o preço base de 180 EUR e os detalhes da transação.
2. No registo privado de inscrições, guardar nome, email, turma, preferência de horário, referência do pagamento e estado. Não guardar dados de cartão. Usar a referência para evitar registar ou confirmar duas vezes a mesma inscrição.
3. Só depois de validar o pagamento e associar o participante à turma, contar a inscrição como paga e enviar a mensagem abaixo. O formulário de informações do site não é obrigatório para quem já pagou.
4. Tratar os dados necessários à faturação através do processo de faturação existente. O recibo de pagamento e a confirmação de inscrição são documentos distintos da fatura.
5. Antes do início, apurar as preferências dos alunos inscritos, contactar individualmente quem não consegue participar no horário escolhido e enviar a todos o horário final e o acesso às aulas. Não enviar um horário ou link de sala ainda não confirmados.
6. Se houver reembolso, atualizar o registo privado e a contagem de inscrições pagas. Tratar dúvidas e incompatibilidades por contacto individual, sem prometer uma decisão que ainda não foi tomada.

Não adicionar dados reais de alunos a este repositório público. Não foram efetuados pagamentos reais de teste nesta alteração.

## Modelo PT — enviar só após validação

Assunto: GALZV Academy — inscrição confirmada | Iniciantes PT

Olá, [nome].

Confirmámos o teu pagamento de [valor e moeda verificados] e a tua inscrição na turma de Iniciantes em português da GALZV Academy.

A formação começa no sábado, 2 de janeiro de 2027, e inclui seis sessões online de duas horas.

Registámos a tua preferência: [horário], hora de Lisboa. O horário da turma será escolhido pela maioria dos alunos; enviaremos o horário definitivo e as instruções de acesso antes do início.

Se o horário final não te servir, responde a este email para avaliarmos a situação contigo.

Até breve,
Filipe Catalão
GALZV Academy
galzuconsult@gmail.com

## EN template — send only after verification

Subject: GALZV Academy — enrolment confirmed | Beginners EN

Hi [name],

We have verified your payment of [verified amount and currency] and confirmed your enrolment in the English-language Beginners group at GALZV Academy.

The course starts on Sunday, 3 January 2027, and includes six two-hour live online sessions.

Your preferred time is [time], Lisbon time. The majority of students will choose the group's session time. We will send the final time and joining instructions before the course starts.

If the final time does not work for you, reply to this email so we can review your situation together.

See you soon,
Filipe Catalão
GALZV Academy
galzuconsult@gmail.com

## Medição e manutenção

- `formacao_checkout`: intenção de abrir o checkout; nunca uma venda.
- `formacao_enviada`, tipo `informacoes`: formulário entregue; nunca uma inscrição paga.
- A origem da campanha continua associada ao pedido de informações. Os eventos de checkout não incluem nome, email ou dados do formulário.
- A contagem de vendas vem dos pagamentos verificados e do registo de inscrições. Não existe confirmação de pagamento no JavaScript do navegador.
- Validação local: `node --test tests/academy-checkout.test.cjs` e `node --check formacao.js`.
- Os botões de pagamento são links HTML normais e funcionam sem JavaScript.



## Termos e reembolsos — atualização de 07/12/2026

- Condições públicas: https://www.galzu.pro/termos.html (PT) e #en (EN). Política de reembolsos: #reembolsos / #refunds.
- Versão 1.0 para novas contratações após publicação: anexar ao email de confirmação o ficheiro `legal/galzv-academy-termos-2026-12-07.txt`. Um link para uma página editável não substitui o envio da cópia. Guardar a versão aceite e evidência da aceitação Stripe.
- Máximo real de 6 alunos por turma; horários PT/EN possíveis 10–12, 16–18 e 20–22, Lisboa. Agrupar preferencialmente pelo voto maioritário; resolver a distribuição individualmente. As turmas realizam-se mesmo com um aluno. Manter dois links e pausar manualmente; não há limite automático por horário.
- Política final adaptada à instrução do titular de cumprir a lei: reembolso comercial mínimo de 50% com pelo menos 120 horas antes da primeira sessão acordada; depois, apuramento individual, sem recusa absoluta nem retenção automática. Direitos legais prevalecem. Toda a retenção deve ser fundamentada, proporcional e justificada; devolver mais quando legalmente devido. A cláusula inicial de ausência de reembolso foi substituída.
- A inscrição anterior à publicação não recebe retroativamente estas condições mais restritivas. Fornecer a informação legal em falta e avaliar o prazo legal aplicável; não presumir que começou a contar antes de informação adequada.
- Cancelamentos por email: acusar a receção sem demora, até 24h, com conteúdo e data/hora do pedido. Classificar primeiro os direitos legais, só depois a política comercial. Não reembolsar automaticamente sem verificar a inscrição e a base aplicável.
- Analisar separadamente a obrigação e o registo no Livro de Reclamações Eletrónico: titular confirmou que ainda não está registado. Não declarar no site que está registado.
- A legislação europeia prevê uma função de retratação online desde 19/06/2026; não foi confirmada nesta revisão a transposição portuguesa. O botão de email não deve ser apresentado como uma função online completa com confirmação automática. Verificação jurídica e implementação dedicadas ficam em aberto.

### Início durante os 14 dias de livre resolução

Não confundir aceitação genérica dos termos com pedido expresso de início antecipado. Se o prazo ainda estiver a decorrer, obter resposta escrita antes da primeira sessão e arquivá-la, sem consentimento pré-selecionado.

PT: «Solicito expressamente que a prestação da formação [identificação] comece em [data/hora], durante o meu prazo legal de livre resolução. Compreendo que, se exercer esse direito depois do início validamente solicitado, poderá ser devido o valor proporcional ao serviço efetivamente prestado, e que o direito se perde apenas após execução integral nas condições legais.»

EN: “I expressly request that [course identification] begin on [date/time] during my statutory withdrawal period. I understand that withdrawal after a validly requested start may entail a proportionate charge for services actually supplied, and that the right is lost only after full performance under the legal conditions.”

Sem este pedido válido e a informação necessária, não cobrar uma parcela por serviço prestado dentro do prazo de livre resolução. Não usar a aceitação dos termos como renúncia geral aos direitos do consumidor.

### Mensagem a acrescentar à confirmação de novas inscrições

PT: «Em anexo seguem as condições da tua inscrição, versão 1.0 de 07/12/2026. A política comercial de cancelamento não limita os teus direitos legais. Para pedidos ou esclarecimentos: galzuconsult@gmail.com.»

EN: “Attached are the terms of your enrolment, version 1.0 dated 7 December 2026. The commercial cancellation policy does not limit your statutory rights. Requests and questions: galzuconsult@gmail.com.”
