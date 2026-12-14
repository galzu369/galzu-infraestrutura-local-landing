# Recuperar um aviso do GALZV Creative Studio

Consulta o Stripe no ambiente correto. Para confirmar uma encomenda, verifica a sessão completa e paga, a ligação de pagamento do pacote, a moeda e o montante. O estado do email só descreve o aviso.

Na base própria do Studio, lista as pendências com uma conta de leitura. A consulta devolve referências operacionais sem nomes nem endereços de compradores.

```sql
SELECT mode, session_id, package, created_at
FROM studio_orders.notice
WHERE state = 'sending'
ORDER BY created_at;
```

Aguarda que o pedido em curso termine. Procura a referência completa da sessão no corpo da mensagem em Enviados e na Caixa de entrada GALZV. Confirma o destinatário, o pacote e a referência. Um resultado em Enviados demonstra envio, mas a receção exige a mensagem na Caixa de entrada ou prova de entrega do fornecedor. Guarda a evidência privada e o identificador da mensagem.

Se a mensagem já foi aceite e há correspondência inequívoca, regista o identificador do fornecedor com uma conta autorizada usando parâmetros vinculados. O estado accepted regista aceitação. A prova de receção fica separada. Confirma que a consulta devolve exatamente uma linha.

```sql
UPDATE studio_orders.notice
SET state = 'accepted', provider_id = $3
WHERE mode = $1 AND session_id = $2 AND state = 'sending'
RETURNING session_id;
```

Se o resultado for zero, volta a ler o registo. Se a entrega for incerta, mantém a pendência até existir evidência. A ausência de uma mensagem na pesquisa não prova que o fornecedor rejeitou o envio. Quando o fornecedor confirmar definitivamente que não aceitou o pedido, atribui a recuperação a um único operador. Esse operador confirma novamente o pagamento e o histórico, envia manualmente um único aviso interno com a mesma referência, verifica Enviados e Caixa de entrada e regista o identificador pela transição acima. Mantém os registos originais. Um replay de Stripe por si só não recupera uma pendência.

## Associação do brief

Para cada brief, obtém a referência única do pagamento ou do recibo do comprador e resolve-a no Stripe até à sessão paga do Studio no ambiente correto. Compara o pacote e o contacto de compra em privado. Guarda a associação pela sessão e pelo identificador da mensagem. Se o comprador indicar apenas pacote, nome e email e existir ambiguidade, deixa o brief por associar e pede a referência do recibo. Não escolhas por ordem de chegada. Uma referência identifica uma encomenda, mas não autentica o remetente.

O teste isolado usa referências de ensaios locais. No sandbox Stripe observado existe uma compra Start e uma Premium. O percurso comprador atual requer validação de uma referência acessível ao comprador antes do lançamento.

## Dois envios

A chave do envio interno está em studio_orders.notice. O email do comprador usa studio_orders.buyer_notice com a mesma chave de ambiente e sessão. Concilia cada tipo de envio separadamente. Se o transporte garantir que a mensagem não foi submetida, o marcador retry:not-submitted autoriza nova tentativa apenas dessa mensagem. Um timeout ou falha depois da aceitação exige verificar Enviados e Caixa de entrada antes de atualizar a linha correspondente. Uma mensagem aceite não constitui prova de entrega. Não registes códigos de acesso.

A migração da tabela buyer_notice e os respetivos privilégios de SELECT, INSERT das colunas de criação e UPDATE apenas de state e provider_id devem ser aplicados exclusivamente na base sandbox antes do ensaio alojado. O transporte externo permanece desligado nesta revisão. Para gerar os emails de teste são necessários uma origem HTTPS fixa do brief e um segredo exclusivo do Studio com pelo menos 32 bytes.
