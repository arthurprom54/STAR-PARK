# STAR PARK 7.3.0 — ULTRA OPTIMIZATION

## Componentes

- **Firestore Gateway:** instrumenta leituras, gravações e exclusões no adaptador Firestore; aplica orçamento interno conservador e contabiliza cache/single-flight.
- **L1/L2:** cache em memória do processo, compartilhado entre requisições/visitantes da mesma instância. O cache de jogadores usa L1 de 30 s e L2 de 5 min.
- **Intelligent Activity Manager:** Ativo até 3 min sem sinal de interação; Econômico de 3 a 20 min; Repouso após 20 min. A presença é mantida em memória e nunca gera escrita no Firestore.
- **Intelligent Sync Scheduler:** jogadores 15 min/2 h, clubes 4 h/12 h e catálogo 24 h (Ativo/Econômico). Repouso não inicia sincronizações automáticas. Os relógios de sucesso são preservados ao trocar de modo; retentativas usam backoff limitado.
- **Single-flight:** chamadas simultâneas para a mesma tag compartilham uma única operação de API.

## Orçamento interno

Limites internos iniciais: 20.000 leituras, 8.000 gravações e 2.000 exclusões por dia. O controlador usa o dia do fuso America/Los_Angeles, correspondente ao ciclo diário documentado do Firestore. Ao atingir 70% do orçamento interno, novas sincronizações automáticas são suspensas; em 85%, operações não essenciais em andamento são bloqueadas; em 100%, até operações essenciais param no limite interno.

Esses contadores são estimativas locais do Gateway, não medidores oficiais de faturamento nem proteção contra outros serviços que usem o mesmo projeto Firebase. Confirme o uso real no Firebase Console/Google Cloud. O arquivo `data/firestore-gateway-state.json` tem persistência best-effort; sistemas com filesystem efêmero podem perdê-lo em reinicializações/deploys. Não é um contador distribuído entre instâncias.

## Implantação e limites conhecidos

1. A arquitetura atual do Star Park mantém sessão, rate limit, cache, estado do site, presença e orçamento em memória/processo. **Execute uma única instância do servidor.** Escala horizontal exige migrar presença, sessão, rate limit, cache e orçamento para um controlador distribuído durável antes de habilitar mais instâncias.
2. Nenhum Redis/Valkey é provisionado nem exigido por esta atualização, para não introduzir dependência paga. O L2 é compartilhado por visitantes da mesma instância; não é um cache distribuído.
3. O `STAR_PARK_STORE_REVISION_CHECK_INTERVAL_MS` padrão passa a 900.000 ms (15 min). Isso reduz verificações periódicas, mas pode aumentar a defasagem de leitura entre instâncias. A implantação recomendada continua sendo uma instância. As mutações ainda usam a revisão transacional para proteger conflitos.
4. Operações sem alterações de conteúdo não elevam a revisão nem gravam documentos de negócio/metadados. Falhas e sincronizações sem mudança não criam gravações repetitivas de timestamp.
5. A API e as páginas públicas continuam disponíveis a partir da fotografia em memória; a rota `/api/activity` só atualiza o Activity Manager local e não acessa o Firestore.
6. A publicação de mudanças no `main`/serviço de hospedagem fica para depois da revisão e aprovação do Pull Request. Este workflow não faz deploy nem altera dados existentes.

## Verificação

O workflow executa `npm test`, verificações de sintaxe Node.js e `git diff --check` antes de criar uma branch e um Pull Request. Dados, regras, coleções, contas e credenciais não são migrados nem apagados.
