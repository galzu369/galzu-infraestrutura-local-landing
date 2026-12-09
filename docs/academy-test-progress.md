# Academy — estado dos testes

Este registo atualiza o estado operacional descrito no runbook, sem incluir identificadores de contas, projetos, endpoints ou credenciais.

- Base de testes criada; cinco tabelas privadas e ensaio transacional de duplicados concluídos anteriormente.
- Dataset dedicado da Academy criado na Meta. Não foi associado à conta de anúncios de outro negócio.
- Chave Stripe sandbox limitada a leitura criada com autorização.
- Token da API de Conversões criado com autorização.
- Segredos Stripe e Meta guardados como Sensitive apenas no Preview do ramo de medição; produção inalterada.
- Identificação do dataset e código Test Events configurados nesse ambiente.
- Os interruptores de medição e entrega Meta permanecem desativados.
- Pendente: restabelecer login Supabase, configurar ligação à base e webhook Stripe, publicar Preview atualizado e executar checkout sandbox completo com validação de origem e repetição do evento.
- Ainda não foi confirmado qualquer Purchase de teste na Meta. Testes locais e transacionais não equivalem à validação completa.
- Não ativar anúncios, não importar a inscrição anterior para atribuição e não alterar os links de pagamento existentes.
- Orçamento comercial autorizado: máximo total de 40 EUR nas primeiras 48 horas, excluindo 01h00–07h00 Europe/Lisbon, com paragem para análise. Campanha ainda não ativada.

O registo detalhado com metadados de infraestrutura não foi republicado; este resumo contém apenas o progresso necessário para retomar o trabalho.
