# STAR PARK 7.7.9

## Gênero na candidatura (7.7.8)

A candidatura nova passa a exigir gênero (Feminino, Masculino, Não binário,
Outro ou Prefiro não informar), igual à cópia Cloudflare. O dado é privado:
só a administração com permissão de dados privados vê, não aparece no perfil
público nem para quem não tem permissão. Cadastro feito pela administração
também pede e guarda. Quem já estava dentro sem gênero registrado não fica
travado: em **Membros e candidaturas** aparece a lista **★ Regularizar
gênero**, só com quem falta, para os ADMs escolherem e salvarem rapidinho,
com registro de quem regulou. Nenhum gênero é inventado. Quando a última
pessoa da lista for regulada, a lista some e nunca mais aparece. A 7.7.7 continua
sendo só uma candidata local não publicada, por isso o gênero foi a 7.7.8 e o Recrutador é a 7.7.9.

## Banco de imagens completo da House (7.7.6)

- Integração completa do mega pack: 6.025 imagens de 111 Brawlers (principais 1.007, skins 1.209, pins 2.440, habilidades 925, prestígio 444). Cards, detalhe, home, rankings, perfis e pódio preferem as principais do banco nosso (corpo inteiro ou moldura conforme o uso), com fallback honesto para as URLs externas atuais. O detalhe de cada Brawler ganha FORMAS, HABILIDADES, PRESTÍGIO, SKINS e PINS com contadores exatos, busca nas skins e toque para ampliar. O catálogo compacto (`public/banco-imagens.json`, gerado por `scripts/build-banco-imagens-catalog.mjs`) só carrega ao abrir o detalhe: zero peso na carga inicial e zero cota do Firestore. As imagens ficam fora do repositório; a base fica no campo `base` do catálogo e em `PACK_IMAGE_BASE` no app.js, apontando para a hospedagem externa publicada e conferida em https://star-park-imagens.pages.dev/ (Cloudflare Pages gratuito), com esse host no img-src da CSP; localmente, `/mega-pack/` continua servido só com `STAR_PARK_PACK_DIR` definido, para prévia e testes. Buzz Lightyear fora permanentemente.

## Auditoria total de precisão (7.7.5)

- Todos os dados conferidos: Analítica, home, Jogadores, Brawlers, Meu Espaço, painéis, arquivo de partidas, sincronização, cache e Gateway. Ausente nunca vira zero, totais reconciliam entre telas, arquivo permanente protegido contra sobrescrita e testes de reconciliação novos.

## Analítica da House pública (7.7.4)

- A Analítica saiu da área de membros para a parte pública (menu A COMUNIDADE, sem login) e concentrou Ranking, Duelo de perfis e Estatísticas antigos, que foram removidos como áreas separadas; atalhos antigos caem na aba certa da Analítica. Os indicadores das áreas antigas entraram nela: totais da House (troféus, média, recorde, vitórias oficiais 3x3/Solo/Duo, nível médio de XP, Brawlers desbloqueados, partidas observadas desde a coleta, cobertura de perfis), ranking de evolução desde a entrada e categorias do duelo antigo. Soma da House inteira só aparece com todos os perfis; faltando perfil, fica — com a cobertura ao lado.
- Área em abas (Grupo, Dia a dia, Rankings e Duelo) com gráficos grandes em arena à noite: o grupo inteiro somado (taxa de vitória com a conta do lado, modos e mapas fortes/fracos, Brawlers mais usados em partida, ritmo e coleção), o dia a dia com quantos troféus a House ganhou, perdeu e o saldo de cada dia (cada dia das 00:00 às 23:59 em America/Belem, pelo horário jogado), rankings da House e duelo de perfil entre dois membros no mesmo período. em abas (Grupo, Dia a dia, Rankings e Duelo) com gráficos grandes em arena à noite: o grupo inteiro somado (taxa de vitória com a conta do lado, modos e mapas fortes/fracos, Brawlers mais usados em partida, ritmo e coleção), o dia a dia com quantos troféus a House ganhou, perdeu e o saldo de cada dia (cada dia das 00:00 às 23:59 em America/Belem, pelo horário jogado), rankings da House e duelo de perfil entre dois membros no mesmo período.
- Bem precisa e sem gastar cota inutilmente: nenhuma consulta nova à API oficial e nenhuma escrita extra — calcula só dos dados que a sincronização já guarda, com resultado em cache de memória no servidor. Partida jogada por 2+ membros juntos conta uma vez no total do grupo; porcentagem sempre com numerador e denominador; período e tamanho da amostra escritos na tela. A API oficial só expõe batalhas recentes e o site guarda as últimas 100 por membro, então "tudo observado" é o que continua guardado, com aviso na tela. Sem telefone nem tag na resposta.

## Desatualizado de verdade e clubes oficiais (7.6.12)

- O selo DESATUALIZADO parou de mentir: ele só aparece quando nunca houve captura ou a última conferência falhou (pendente, erro ou limite da API). Data antiga da última mudança, sozinha, não marca mais ninguém — quando nada muda, a casa não grava de novo para economizar a cota. Quem veio parcial (perfil conferido, histórico de batalhas faltando) ganha o selo PARCIAL, sem contar como desatualizado. O cartão mostra "ÚLTIMA MUDANÇA REGISTRADA" e a última rodada de conferência fica guardada no cofre local, sem escrita nova no banco.
- O gráfico "No clube × fora" (que contava qualquer clube do perfil) virou "Clubes oficiais da STAR PARK": os clubes cadastrados da casa, com jogadores x/30, vagas, troféus do clube e quantos membros da casa estão em cada um, mais o total dentro × fora dos clubes oficiais.
- Testes serializados (`npm test` com `--test-concurrency=1`): vários arquivos de teste sobem um servidor de verdade numa porta livre sorteada; em paralelo, dois arquivos podiam sortear a mesma porta antes de o primeiro servidor terminar de subir, e o segundo acabava falando com o servidor do outro teste (login 401 no CI). Um arquivo por vez elimina a corrida sem afrouxar nenhuma asserção.


## Fusão: Membros e candidaturas numa lista só (7.6.11)

- Gestão de membros, Candidaturas e Monitoramento fundidos de verdade numa lista só de pessoas, sem seções trocáveis: quem espera vem primeiro, filtros Todos/Esperando/Membros/Desatualizados sobre a mesma lista, busca única e monitoramento dentro do cartão de cada membro. Contador grande de candidaturas esperando no topo e atalhos antigos caindo na lista já filtrada. Nenhuma regra de negócio muda.

## Pacote Mestre da Conta principal (7.6.10)

- Área "Conta principal" no painel, invisível para Propriedade/Administração/Membro e recusada pelo servidor: congelar a casa, backup/restauração, transferir a Conta principal (3 dias de espera), derrubar sessões, auditoria completa com desfazer, limites do Gateway e emergência, exportar/apagar dados antigos, aviso supremo, modo fantasma somente leitura, alertas silenciosos, mapa de acessos e botão de pânico.

## Botão CORRIGIR por membro (7.6.9)

- Na Gestão de membros, o botão CORRIGIR (que substitui o antigo CORRIGIR TAG) abre a página do membro com tudo corrigível num lugar só: nome, nickname, telefone, faixa etária, Brawler representante, observação e tag.
- Telefone e faixa etária são corrigidos na candidatura vinculada; sem vínculo, a página avisa e oferece regularizar.
- Cada correção fica na auditoria (telefone mascarado). A correção de tag continua com confirmação pela API e sincroniza a candidatura.

## Vínculo membro-candidatura corrigido (7.6.8)

- Corrigir a tag de um membro sincroniza também a tag da candidatura vinculada, na mesma operação e com registro na auditoria.
- A Gestão de membros reconhece o vínculo pelo cadastro apontado ou pela mesma tag, mesmo se a candidatura ainda estiver com a tag antiga; nesse caso aparece o botão SINCRONIZAR TAG DA CANDIDATURA.
- REGULARIZAR CANDIDATURA ficou inteligente: se já existe candidatura da pessoa (mesma tag, cadastro apontado ou tag antiga do histórico de correções), vincula essa mesma candidatura, preservando idade, telefone e nickname dela, sem criar duplicada. Só cria candidatura nova quando não existe nenhuma, pedindo a faixa etária e o telefone reais.
- Mesmo Brawler sozinho não vincula ninguém, e candidatura já vinculada a outro membro nunca é tomada.


## Promoção da administração a Propriedade (7.6.7)

- Qualquer conta de Propriedade pode iniciar a promoção de alguém da administração a Propriedade (tudo da conta de Propriedade), com pré-requisitos (administração há pelo menos 7 dias e ativo), confirmação forte (frase PROMOVER A PROPRIEDADE + senha) e espera de 3 dias com cronômetro ao vivo segundo a segundo na Equipe. Cargos em português neutro: Conta principal, Propriedade, Administração e Membro, sem selos novos.
- Só a conta principal pode pular a espera. Quem iniciou a promoção ou a conta principal pode cancelar.
- A conta principal é protegida: nenhuma conta promovida pode rebaixá-la, bloqueá-la ou trocar sua senha. A principal pode rebaixar uma conta promovida de volta à administração (frase REBAIXAR PROPRIEDADE).
- Tudo fica na auditoria: início, cancelamento, pulo de espera, efetivação e rebaixamento.


## Reativar membro sem beco sem saída (7.6.6)

- Restaurar um membro encerrado volta como suspenso; ao reativar, se o Brawler representante foi tomado ou reservado enquanto a pessoa estava fora, a Gestão de membros mostra o aviso e um seletor só com Brawlers livres, e reativa já com o novo representante (troca registrada na auditoria). Se o Brawler estiver livre, reativa direto como antes.

## PDF bonito, com caracteres completos e todas as informações (7.6.5)

- A relação completa em PDF foi refeita com a identidade da STAR PARK
  (Lilita One + DM Sans, cores do site), capa com resumo e um cartão por
  membro: Brawler, nickname, tag, telefone, faixa etária, clube da casa
  (✅/❌ com nome), troféus, baseline, entrada, candidatura, conta e cargo.
- Fontes Unicode embutidas (subconjuntos livres em `lib/fonts`, licenças em
  `lib/fonts/LICENCAS.md`) e imagens dos emoji comuns: nomes decorados com
  letras estilizadas, símbolos e emoji aparecem certos, sem sumir.

## PDF que baixa de verdade e cache sem misturar versão (7.6.4)

- **BAIXAR RELAÇÃO COMPLETA (PDF)** virou link direto de download: o navegador baixa o arquivo sozinho, sem depender de código na tela. O botão **COPIAR RELAÇÃO EM TEXTO** saiu; ficam o PDF e a **COPIAR LISTA (ADMINISTRADORES)**.
- O cache do celular não mistura mais tela nova com código velho (era isso que fazia o PDF não baixar e a lista do candidato sair no formato antigo): os arquivos da tela buscam primeiro na rede, o cache antigo é apagado na troca de versão e arquivo sem número de versão nunca fica guardado por horas.

## Auditoria completa e lista dos administradores no lugar certo (7.6.3)

- O botão **COPIAR LISTA (ADMINISTRADORES)** saiu da Gestão de Brawlers e foi para a **Gestão de membros**, junto da conferência do grupo. Na Gestão de Brawlers ficou só o **COPIAR LISTA (CANDIDATO)**. Os formatos das listas não mudaram.
- Auditoria de todo o código (servidor, telas e testes) com correção dos erros encontrados; a lista completa está no relatório da 7.6.3.

## Listas de Brawlers e senha temporária (7.6.2)

- Gestão de Brawlers (admin) ganha dois botões de copiar lista: **administradores** (numerada, com telefone como cadastrado, nickname e Clube ✅/❌, para o grupo dos ADMs) e **candidato** (só nomes dos Brawlers, sem telefone/nickname/clube).
- Equipe & permissões ganha, só para a conta dona (OWNER), a seção **Senhas das contas**: gera senha temporária fácil de ditar (palavra + 4 dígitos) para membros e administradores. A senha atual para de funcionar, as sessões da pessoa são encerradas e, ao entrar com a temporária, o site obriga a trocar por uma senha nova antes de liberar qualquer área.
- A temporária aparece uma única vez para a dona enviar; no banco fica só o hash. A conta dona não pode ser resetada por essa tela.

## Jornal revogado, Replay continua (7.6.0)

- O Jornal da Arena saiu da plataforma: sem cartão na home, sem página pública, sem editor admin e sem compartilhamento do Jornal. Link antigo cai numa página limpa: “O Jornal saiu do site; seu Replay continua.”
- `/api/public/journal` e `/api/admin/journal` respondem 410 (encerrado). `/api/member/journal` (Meu Replay) e a Temporada continuam no mesmo palco.
- O Replay não herda mais a trilha da última edição do Jornal: sem promessa de som e sem depender dos dados arquivados.
- As edições NÃO são apagadas nesta versão: `weeklyJournal` e o espelho `settings.journalIssues` ficam guardados para backup/reversão. Limpar dados e código morto é etapa separada, depois de provado em produção.

## Prévia que não mente (7.5.6)

- Mesmo palco lógico 390×693 na prévia do editor e no Jornal público, só escalado; botão de tela inteira usa o mesmo palco.
- Arte honesta: corpo inteiro só com URL de modelo validada; sem isso, o mesmo Brawler aparece como medalhão assumido, sem troca silenciosa nem retrato ampliado.
- Título, nome, número e descrição essencial se ajustam e são medidos; overflow vira sinal visível, não corte silencioso.
- Salvar rascunho nunca despublica a edição no ar: se o id for o da publicada, o rascunho ganha cópia própria.
- Checklist curto antes de publicar: música, arte da capa/destaque, medalhões, parcial nomeado, edição atual e aceite visual no celular real.
- Harness local: `node scripts/journal-stage-harness.mjs` reproduz capa + capítulo 4 e estima overflow/overlap; `measureStageDom` mede retângulos reais no navegador.

## Jornal apresentação story 9:16 (7.5.5)

- Story 9:16 em tela real: progresso e toolbar no topo, controles na base, conteúdo na zona segura e nenhuma cena com rolagem.
- Brawler principal sempre de corpo inteiro, inteiro dentro do palco e atrás das informações, posicionado por cena sem cabeça ou pés cortados.
- Uma ideia e um número por cena; detalhe completo continua no modo Texto.
- Índice, recibo, texto e compartilhar cabem sem rolagem; prévia do editor escala o palco inteiro proporcionalmente.

## Jornal simples, música no toque e abertura leve (7.5.0)

- **Editor guiado em quatro passos:** conferir a edição pronta, colocar/trocar a música, ver a prévia no celular ou computador e publicar. Título, período, capa, capítulos, edições anteriores e ajustes finos da música ficam recolhidos em opções avançadas, sem apagar capacidades nem dados.
- **Música respeitando o navegador:** o botão principal é “Abrir com música”; esse toque abre a retrospectiva e pede o som ao tocador oficial do YouTube. A política do site permite autoplay para o YouTube incorporado, o tocador carrega sem preguiça abaixo da tela e, se o som não começar, aparece estado claro com botão Tocar sem travar a leitura.
- **Celular primeiro:** controles com área de toque maior, tocador dentro da tela sem cobrir a navegação, prévia em moldura de celular e ações de publicar alcançáveis.
- **Abertura leve:** arquivos de texto usam Brotli ou gzip, cache correto por versão e o Jornal/Replay só é baixado quando alguém entra no Jornal, no Meu Replay ou na redação. Edições, rascunhos, replay pessoal e permissões são preservados.


## Painel completo e previsão honesta (7.4.1)

- **Previsão de fechamento honesta:** o painel passou a projetar o fechamento do dia pelo ritmo desde a meia-noite no fuso do Firestore, sem deixar o pico de leitura da abertura do deploy inflar a previsão. A abertura continua contando no total usado; só fica fora do ritmo projetado para o resto do dia.
- **Painel único em API & sincronização:** a Central de monitoramento, a grade antiga de status e o painel separado viraram um só painel, sem métrica repetida. Botões de sincronizar jogadores/Brawlers e controles do Gateway aparecem uma única vez.
- **Gráficos próprios (SVG/CSS, sem biblioteca externa):** medidores de cota com previsão e degraus 50/70/85/100, consumo por hora, origens com participação, histórico de 7/30 dias, economia de cache, saúde das sincronizações, cofre/fila/sobrevivência, deploys, alertas e pendências nomeadas — com tabelas de números exatos e layout responsivo para celular.
- **Telemetria por hora verdadeira:** o Gateway registra buckets por hora (leituras, gravações, exclusões, origem e economia) no mesmo estado persistido, sem gastar leitura/gravação extra no Firestore só para medir. Horas anteriores à ativação da coleta aparecem como “sem coleta detalhada”, nunca como zero inventado; o restante anterior à coleta é mostrado separado.

## Firestore Gateway poderoso (7.4.0)

- **Cofre de inicialização** (`lib/vault.mjs`): cópia completa e íntegra dos dados no disco do servidor (`STAR_PARK_DATA_DIR`), duas cópias boas, escrita atômica. No boot, o servidor pergunta só a revisão ao Firestore: igual à do cofre, abre com ~1 leitura; diferente, carrega em ondas dentro do orçamento por deploy (`STAR_PARK_DEPLOY_READ_BUDGET`, padrão 2000 leituras).
- **Importante:** sem volume persistente montado em `STAR_PARK_DATA_DIR` (Railway), o cofre pode sumir num redeploy em container novo. Nesse caso o boot faz a carga completa uma vez, avisa no painel e reconstrói o cofre. Para o deploy típico abrir com ~1 leitura, monte um volume persistente nesse diretório.
- **Modo sobrevivência:** se o banco parar, o site continua funcionando pelo cofre com contagem regressiva automática de **12 horas** (tempo de funcionamento sem o banco, não é contagem de cota). Escrita vai para fila persistente e é entregue na volta; ao fim da carga, manutenção elegante para o visitante e retomada automática quando o banco voltar.
- **Contador verdadeiro:** não zera no deploy, só conta após confirmação, com origem etiquetada, histórico de 30 dias, alertas e previsão no painel admin **Cota e Gateway** (`/api/admin/gateway`). `/api/health` público é enxuto (ok, versão, status).
- **Sessões sobrevivem a deploy** (guardadas no cofre, sem senha). Membro novo tem baseline capturada automaticamente. Trava de atualização conta deploys do dia e avisa a partir do terceiro.
- **Workflows antigos arquivados** em `docs/workflows-arquivados/` (25 arquivos): nenhum workflow ativo é necessário para o site funcionar; atualizações seguem o formato arquivo único → um commit → um PR → um deploy aprovado.

Plataforma comunitária independente para organizar a House STAR PARK de Brawl Stars. Não é produto oficial, não possui vínculo, patrocínio nem aprovação da Supercell.

## Organização dos arquivos

- `public/`: interface e arquivos que o navegador pode receber.
- `server.mjs` e `lib/`: backend e acesso ao armazenamento; não são publicados como arquivos estáticos.
- `scripts/`: migração e exportação administrativa; executar apenas em ambiente confiável.
- `tests/`: testes automatizados.
- `docs/`: documentação de operação e publicação.
- `firestore.rules`: regras a publicar no console Firebase, não é uma página do site.

O Render recebe o repositório completo para executar o Node.js, mas o servidor só disponibiliza explicitamente os arquivos da pasta `public/` listados na allowlist.

## Experiência do produto

A aplicação possui três áreas separadas:

### 1. Área pública
- Página inicial da House com indicadores reais e estados vazios honestos.
- Diretório de membros ativos com somente os campos marcados como públicos.
- Enciclopédia de Brawlers com imagens, pesquisa, filtros por raridade/classe/estado e ficha de detalhes.
- Rankings de troféus e evolução desde o baseline.
- Estatísticas agregadas, eventos, comunicados e recrutamento.
- Atualização visual automática de perfis e indicadores a cada 5 minutos por padrão.
- Histórico próprio deduplicado das batalhas que a API forneceu durante a coleta.
- Aviso de privacidade e aviso de independência da Supercell.

### 2. Área dos membros
- Cadastro próprio de primeiro acesso, com senha protegida e aprovação administrativa obrigatória.
- Login individual e sessão protegida.
- Painel pessoal com troféus atuais, baseline e evolução, quando disponíveis.
- Edição limitada do próprio perfil e das preferências de visibilidade.
- Eventos, inscrições e mural interno.
- Solicitações de acesso, correção ou exclusão de dados.

### 3. Área administrativa
- Login administrativo e dashboard operacional.
- Fila de candidaturas, notas privadas e transições de estado.
- Cadastro manual de membros por tag.
- Gestão de membros, suspensão, reativação e encerramento.
- Confirmação manual de entrada no WhatsApp antes da ativação.
- Reserva exclusiva de Brawlers, com validação serializada no servidor.
- Captura de baseline de troféus no momento da ativação e correção excepcional auditada.
- Gestão de eventos, comunicados, modelos e central de mensagens WhatsApp.
- Criação de contas de membro/equipe, auditoria, solicitações de privacidade e configurações.
- Status da API oficial e atualização manual do catálogo visual.

## Catálogo de Brawlers e imagens

### Lista incluída

O snapshot local deste pacote contém **111 personagens únicos**: 108 Brawlers no arquivo principal `public/brawlers.json` e os três lançamentos do conjunto de novembro de 2026 — **Thunder Frogs, Rey e Ruby** — em `public/brawlers-supplement.json`. A lista exclui Buzz Lightyear da seleção atual porque a fonte consultada o marcava como temporário/não disponível (`released: false`). A contagem não é tratada como permanente: quando a BrawlAPI incluir novos lançamentos, a galeria atualiza dinamicamente e remove duplicatas pelas chaves dos personagens.

### Como as imagens aparecem

- Para os 108 personagens do snapshot principal, o site já inclui ID e URL de modelo de corpo inteiro no CDN Brawlify (`https://cdn.brawlify.com/brawlers/model/{id}.png`).
- Para Thunder Frogs, Rey e Ruby, o pacote inclui retratos de personagem hospedados no CDN BrawlHub.
- Caso o modelo principal falhe, a interface tenta as imagens do catálogo e um retrato BrawlHub montado a partir da chave do Brawler. As iniciais só aparecem se as fontes de imagem falharem.
- A lista do catálogo público é enriquecida em tempo real com dados da BrawlAPI (`https://api.brawlapi.com/v1/brawlers`): raridade, classe, descrição, acessórios, poderes e imagens.
- O catálogo visual **não precisa da chave privada da API da Supercell**. O navegador também tenta consultar a BrawlAPI diretamente; a galeria começa a renderizar usando o snapshot enquanto essa consulta acontece.

A cobertura de catálogo consultada em 22/11/2026 era de 109 entradas BrawlAPI, incluindo Buzz Lightyear marcado como indisponível. As notas oficiais da atualização de 11/11/2026 anunciavam os três Brawlers novos, que ainda não estavam naquele snapshot da BrawlAPI; por isso o arquivo complementar foi adicionado. Essa combinação forma os 111 personagens atuais no snapshot incluído. Novos lançamentos serão incorporados quando a fonte comunitária for atualizada; se houver atraso, o arquivo complementar pode ser atualizado pela administração/desenvolvimento.

**Dependência de internet:** as imagens são carregadas de CDNs externos. Se a rede do visitante bloquear `cdn.brawlify.com` ou `cdn.brawlhub.gg`, os nomes e a lista permanecem disponíveis, mas as imagens poderão não aparecer. O pacote guarda URLs e metadados, não copia os arquivos de arte para dentro do ZIP.

BrawlAPI, Brawlify e BrawlHub são fontes de terceiros, não serviços oficiais da Supercell. O CDN Brawlify documenta imagens, retratos e modelos de Brawlers. O BrawlHub descreve sua coleção como uma coleta feita por fãs. As imagens são assets relacionados ao jogo, usados somente para identificação em uma comunidade de fãs. A STAR PARK não reproduz o logotipo nem se apresenta como produto oficial. Mantenha o aviso de não oficialidade e consulte a [Política de Conteúdo para Fãs da Supercell](https://supercell.com/en/fan-content-policy/pt/) antes de publicar.

Fontes consultadas: [BrawlAPI — lista de Brawlers](https://api.brawlapi.com/v1/brawlers), [Brawlify CDN — documentação dos assets](https://github.com/Brawlify/CDN), [BrawlHub — coleção de retratos](https://brawlhub.gg/resources/portraits/), [notas oficiais da atualização de novembro de 2026](https://supercell.com/en/games/brawlstars/blog/), [Política de Conteúdo para Fãs](https://supercell.com/en/fan-content-policy/pt/).


## Navegação de acesso (versão 4.2)

O seletor Público/Membros/Admin foi removido da barra lateral. Visitantes navegam somente pela área pública. O botão **ENTRAR** abre um hub com dois acessos separados: portal do membro e acesso administrativo. O acesso administrativo também pode ser encontrado no rodapé. Depois do login, o menu lateral muda conforme o papel da conta; o frontend também redireciona tentativas de abrir páginas internas sem a função correta, enquanto o servidor continua sendo a autoridade real das permissões.

## Instalação local

Requisitos: Node.js 22 ou superior.

1. Extraia o ZIP.
2. Abra um terminal na pasta `star-park`.
3. Copie `.env.example` para `.env`.
4. Configure as três variáveis OWNER antes de usar a área administrativa.
5. Execute:

```bash
npm start
```

6. Abra `http://localhost:4173`.

Para desenvolvimento com reinício automático:

```bash
npm run dev
```

## Primeiro acesso OWNER

Não há senha padrão nem conta universal embutida. No `.env`, configure:

```env
STAR_PARK_OWNER_USERNAME=seu-email@exemplo.com
STAR_PARK_OWNER_PASSWORD=uma-senha-forte-com-14-caracteres-ou-mais
STAR_PARK_SESSION_SECRET=segredo-aleatorio-longo
```

Gere um segredo de sessão com:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Na primeira inicialização, a conta OWNER é criada se ainda não existir. Senhas são derivadas com `scrypt`; cookies de sessão são `HttpOnly`, `SameSite=Strict` e assinados com HMAC. O OWNER cria contas adicionais na área **Administração → Equipe & permissões**. Mantenha `.env` fora do controle de versão.

## Integração com a API oficial de Brawl Stars

Fonte oficial: [developer.brawlstars.com](https://developer.brawlstars.com/).

Configure no `.env`:

```env
BRAWL_STARS_API_TOKEN=token_emitido_no_portal_oficial
BRAWLER_SYNC_INTERVAL_HOURS=6
STAR_PARK_PLAYER_SYNC_INTERVAL_SECONDS=60
STAR_PARK_API_MIN_REQUEST_INTERVAL_MS=300
```

A chave permanece exclusivamente no servidor. Ela é usada para consultar jogadores por tag, troféus e battlelogs; não é necessária para exibir o catálogo visual. A autorização depende das regras vigentes no portal da Supercell, incluindo IP autorizado quando exigido. Não presuma que qualquer hospedagem serverless tem IP de saída fixo.

A aplicação trata falhas, serializa chamadas autenticadas com espaçamento global, respeita pausas HTTP 429 e mantém o último valor válido; não inventa troféus. A API oficial não fornece um agregado vitalício comunitário do “Brawler mais usado”. O site calcula o indicador a partir dos battlelogs recentes consultados. “Brawler com mais troféus” é calculado somando os troféus desse Brawler nos perfis dos membros ativos sincronizados.

## Regras de negócio principais

- A House é independente; membros são cadastrados pela administração usando tags de jogador. Depois de ativos, eles podem solicitar conta própria e aguardar aprovação administrativa.
- A candidatura não pede troféus; a plataforma consulta a API quando configurada. O recrutamento começa fechado por padrão e só deve ser aberto após a revisão de privacidade e armazenamento.
- Uma candidatura válida reserva o Brawler desejado; a operação serializada impede duas reservas concorrentes nesta instância.
- Rejeição, cancelamento e expiração liberam reserva. Aprovação não ativa o membro.
- A ativação ocorre somente após a administração confirmar manualmente que o candidato entrou no WhatsApp.
- O baseline de troféus é capturado na ativação; se a API falhar, fica pendente até captura real posterior.
- Sincronizações comuns atualizam troféus atuais, nunca sobrescrevem o baseline.
- Correção de baseline exige OWNER, justificativa e auditoria.
- Cada membro ativo representa um Brawler e cada Brawler tem no máximo um representante ativo.
- Telefone, faixa etária, motivação e notas de candidatura não aparecem no diretório público.
- Abrir o WhatsApp não é considerado envio; o envio só é registrado após confirmação manual.
- Dados ausentes não são convertidos em zero nos rankings.

## Dados e arquitetura desta entrega

O projeto foi evoluído sobre a base HTML/CSS/JavaScript + Node existente, preservando o frontend e o servidor Node.js atuais. O servidor implementa endpoints, sessões, autorização por papel, validação, proteção CSRF, rate limiting básico, integração server-side com a API oficial e dois modos de persistência: JSON para desenvolvimento local e Cloud Firestore para publicação. Quando `STAR_PARK_STORAGE_DRIVER=firestore`, o servidor usa Firebase Admin SDK e organiza os dados em documentos individuais nas coleções `users`, `applications`, `members`, `events`, `announcements`, `audit`, `privacyRequests`, `snapshots` e `messageLogs`; as configurações ficam em `settings/main`. O navegador não recebe credenciais nem acessa o banco diretamente. As regras `firestore.rules` negam acesso a clientes web/mobile. O catálogo público é mantido em cache local em `data/brawlers-cache.json`; esse cache pode ser reconstruído e não contém os registros de membros.

**Limitações importantes:** as mutações usam transações Firestore, mas a lógica atual carrega os registros em memória e relê as coleções a cada mutação. É uma ponte de compatibilidade adequada para a comunidade em estágio inicial, não a arquitetura final para grande escala. Sessões e rate limits também permanecem em memória; mantenha uma única instância do Render. Para crescer horizontalmente, será necessário persistir sessões/rate limits e substituir a camada de compatibilidade por consultas específicas por domínio. Não receba dados reais de crianças/adolescentes antes de concluir a revisão LGPD, política de retenção, acesso mínimo e backups. O Firestore Admin SDK tem privilégios administrativos e ignora Security Rules; a chave deve permanecer exclusivamente nas variáveis secretas do servidor.

## Testes executados

Com Node.js 22:

```bash
node --check public/app.js
node --check server.mjs
npm test
```

A suíte inclui testes de login OWNER, criação e limites de acesso de MEMBER, edição de perfil, eventos/comunicados, catálogo de Brawlers, reserva concorrente, ausência de métricas fictícias, acesso privado a candidaturas e persistência Firestore simulada. Execute `npm test` para validar a versão modificada.

## Configuração do Firestore

Para desenvolvimento local, `STAR_PARK_STORAGE_DRIVER=json` mantém o comportamento de arquivos JSON. Para produção, defina `STAR_PARK_STORAGE_DRIVER=firestore` e configure `FIREBASE_SERVICE_ACCOUNT_JSON` com o JSON completo de uma conta de serviço Firebase, ou use `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` e `FIREBASE_PRIVATE_KEY`. Essas credenciais ficam somente no servidor. A dependência `firebase-admin` é carregada apenas no modo Firestore. O script `npm run migrate:firestore -- caminho/para/store.json` importa dados legados para coleções vazias; `npm run backup:firestore -- caminho/para/backup.json` exporta uma cópia de apoio.

## Variáveis de ambiente

| Variável | Finalidade |
|---|---|
| `PORT` | Porta HTTP, padrão `4173` |
| `BRAWL_STARS_API_TOKEN` | Token oficial da API, somente servidor |
| `STAR_PARK_OWNER_USERNAME` | Nome de usuário inicial do OWNER |
| `STAR_PARK_OWNER_PASSWORD` | Senha inicial do OWNER, mínimo 14 caracteres |
| `STAR_PARK_SESSION_SECRET` | Segredo HMAC para cookies de sessão |
| `BRAWL_CATALOG_API_URL` | Fonte pública do catálogo visual (sem chave) |
| `BRAWLER_SYNC_INTERVAL_HOURS` | Intervalo de sincronização do catálogo visual, padrão 6 horas |
| `STAR_PARK_PLAYER_SYNC_INTERVAL_SECONDS` | Intervalo-alvo entre ciclos de consulta, padrão 60 segundos (mínimo 30; máximo 3600) |
| `STAR_PARK_API_MIN_REQUEST_INTERVAL_MS` | Espaçamento global mínimo entre chamadas autenticadas à Supercell, padrão 300 ms (mínimo 100) |
| `STAR_PARK_DISABLE_CATALOG_SYNC` | Desativa sincronização automática quando `1` (testes) |
| `STAR_PARK_DATA_DIR` | Diretório alternativo de dados/cache, útil em testes |
| `STAR_PARK_STORAGE_DRIVER` | `json` para desenvolvimento ou `firestore` para produção |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | JSON completo de credenciais Admin, somente servidor |
| `FIREBASE_PROJECT_ID` | ID do projeto Firebase, alternativa à credencial JSON |
| `FIREBASE_CLIENT_EMAIL` | E-mail da conta de serviço, alternativa à credencial JSON |
| `FIREBASE_PRIVATE_KEY` | Chave privada da conta de serviço, alternativa à credencial JSON |
| `NODE_ENV` | Defina `production` somente atrás de HTTPS para ativar cookies `Secure` |

## Limitações e checklist antes de publicar

- Configurar backups periódicos do Firestore e validar restauração antes de abrir inscrições reais.
- Configurar domínio, HTTPS obrigatório, proteção de borda, logs e monitoramento.
- Manter credenciais Admin e token da API somente nas variáveis secretas do servidor; nunca em arquivos públicos.
- Configurar IP de saída estável se exigido pela API oficial.
- Implementar rate limiting distribuído, recuperação de senha e fluxo de convite/primeiro acesso.
- Completar permissões granulares e auditoria de leitura de dados de contato.
- Completar o aviso de privacidade com identificação do controlador, bases legais, retenção, compartilhamentos e canal dos titulares.
- Revisar juridicamente o tratamento de dados de crianças e adolescentes e a participação de responsáveis, conforme LGPD e orientações vigentes da ANPD.
- Testar responsividade, acessibilidade, segurança e concorrência em ambiente de staging e em aparelhos físicos.

Não há estimativa de custo de nuvem nesta entrega, pois nenhum provedor de produção foi selecionado. Custos de hospedagem, banco, IP fixo/NAT, logs, backups e monitoramento dependem de região, tráfego e plano contratado.

## Publicação na internet

A navegação de acesso foi reorganizada: visitantes veem apenas a área pública; o botão **ENTRAR** abre uma página separada para escolher o portal de membro ou o acesso administrativo. O link de administração também fica discretamente no rodapé. Depois de autenticar, o menu lateral passa a mostrar somente a área correspondente ao papel da conta.

Consulte [`docs/publicar.md`](docs/publicar.md) para o passo a passo de publicação como Node Web Service no Render com Firestore, variáveis secretas, criação do OWNER, integração da API oficial, migração de dados e backups.


## Notas da versão 5.0.2

Consulte [docs/alteracoes-v5-0-2.md](docs/alteracoes-v5-0-2.md) para as correções, verificações e limites conhecidos desta versão.

## STAR PARK 6.0.0 — Mega atualização integrada

- Candidaturas novas começam em `PENDING`; a confirmação de WhatsApp exige aprovação administrativa registrada no histórico.
- Solicitação e aprovação de conta de membro continuam em fluxo separado e exigem membro ativo vinculado a candidatura aprovada. Membros já ativados pelo fluxo anterior têm a aprovação histórica preservada na migração.
- Identidades podem reunir permissões `ADMIN`/`OWNER` e `MEMBER`; uma conta administrativa pode ser vinculada a um perfil, preservando e desativando com auditoria a conta de membro antiga quando houver consolidação.
- Correção de tag consulta novamente a API, exige confirmação do nickname retornado, arquiva o contexto anterior e reinicia as estatísticas para não misturar jogadores.
- A confirmação de candidatura substitui o formulário por uma tela com protocolo e link do WhatsApp.
- Indicadores administrativos usam dados atuais de candidaturas, troféus, sincronização e Brawlers; estados sem dados ficam vazios, sem valores fictícios.
- Perfis de Brawlers preservam gadgets, poderes e equipamentos somente quando esses campos estão presentes na resposta oficial.
- As áreas, eventos, anúncios, rankings, catálogo, sincronização, auditoria e recursos existentes são mantidos.

## STAR PARK 6.0.0 — conclusão da atualização

- Contas novas usam nome de usuário e senha; a senha mínima continua em 6 caracteres. Contas antigas sem usuário recebem uma etapa autenticada para definir um nome exclusivo, preservando hash, vínculo, cargo e histórico.
- O nickname do Brawl Stars é obtido pela tag na API e não pode ser digitado ou alterado manualmente. Falha temporária da API não impede o envio de candidatura.
- Candidaturas novas começam em `PENDING`; a entrada só é ativada após aprovação administrativa e confirmação de WhatsApp.
- O monitoramento administrativo reúne faixa etária, contato privado, troféus, snapshots, Brawlers, partidas observadas, sincronização e alterações administrativas. Contato e idade não são publicados.
- A evolução de troféus e a atividade de batalha representam somente os dados observados pelo Star Park; não são estatísticas vitalícias.
- Saídas, membros ocultos e candidaturas arquivadas ficam em área separada; a ação padrão é ocultar/arquivar. Exclusão permanente exige confirmação e não apaga a trilha de auditoria.
- O Brawler representante pode ser alterado pela administração com validação de disponibilidade e registro de auditoria.
- A versão continua identificada como `6.0.0`. O baseline e sua história são preservados; a ação visual de correção manual de baseline foi removida.


## 7.7.9 — Recrutador

Pacote enxuto: administração concede/remove em **Equipe e permissões** (painel ★ Recrutadores, botão TORNAR RECRUTADOR); Recrutador só vê a fila de candidaturas, aprova, confirma a entrada ativando o membro novo, recusa com motivo simples, vê telefone só de candidatos e regulariza gênero. Nunca remove membro, nunca promove, nunca apaga e nunca entra no Gateway. Depende da 7.7.8 (gênero) já publicada.
