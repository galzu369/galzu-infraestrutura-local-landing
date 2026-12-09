# Academy — estado dos testes


Registo sem identificadores de contas, projetos, endpoints ou credenciais.


- Base de testes criada; cinco tabelas privadas e ensaio transacional de duplicados concluídos.
- Dataset dedicado da Academy criado na Meta, sem associação a contas de outros negócios.
- Chave Stripe sandbox limitada a leitura e token da API de Conversões guardados como segredos apenas no Preview do ramo de medição.
- Palavra-passe corrigida pelo utilizador. Teste alojado concluído: ligação TLS à base válida, zero compras e zero eventos pendentes; chave Stripe válida e conta sandbox confirmada.
- Corrigida a configuração do cliente PostgreSQL para conservar a CA; 40 testes locais passaram.
- Acrescentado diagnóstico de leitura para verificar a base e a conta Stripe, restrito ao Preview em modo test.
- Medição e entrega Meta permanecem desativadas.
- Webhook preparado no dashboard para checkout confirmado, sucesso assíncrono e reembolso, ainda não criado. Código Meta Test Events confirmado. Pendente autorização específica para acesso temporário da Stripe ao Preview protegido, seguida da criação do webhook e checkout completo com validação de origem e repetição do evento. Revogar o acesso temporário após os testes.
- Ainda não foi confirmado qualquer Purchase de teste na Meta. Testes locais não equivalem à validação completa.
- Não ativar anúncios, não atribuir a inscrição anterior aos anúncios e preservar os links de pagamento existentes.
- Orçamento autorizado: máximo total de 40 EUR nas primeiras 48 horas, excluindo 01h00–07h00 Europe/Lisbon, com paragem para análise. Campanha ainda não ativada.

