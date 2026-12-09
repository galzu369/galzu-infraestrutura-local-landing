# Academy — estado dos testes


Registo sem identificadores de contas, projetos, endpoints ou credenciais.


- Base de testes criada; cinco tabelas privadas e ensaio transacional de duplicados concluídos.
- Dataset dedicado da Academy criado na Meta, sem associação a contas de outros negócios.
- Chave Stripe sandbox limitada a leitura e token da API de Conversões guardados como segredos apenas no Preview do ramo de medição.
- Palavra-passe da base guardada pelo utilizador; certificado oficial Supabase configurado para validar TLS e hostname. O teste alojado já passou a validação TLS, mas a base recusou a autenticação (28P01). É necessário corrigir a palavra-passe guardada.
- Corrigida a configuração do cliente PostgreSQL para conservar a CA; 40 testes locais passaram.
- Acrescentado diagnóstico de leitura para verificar a base e a conta Stripe, restrito ao Preview em modo test.
- Medição e entrega Meta permanecem desativadas.
- Pendente: validar ligação alojada, configurar webhook Stripe e executar checkout sandbox completo com validação da origem e repetição do evento.
- Ainda não foi confirmado qualquer Purchase de teste na Meta. Testes locais não equivalem à validação completa.
- Não ativar anúncios, não atribuir a inscrição anterior aos anúncios e preservar os links de pagamento existentes.
- Orçamento autorizado: máximo total de 40 EUR nas primeiras 48 horas, excluindo 01h00–07h00 Europe/Lisbon, com paragem para análise. Campanha ainda não ativada.

