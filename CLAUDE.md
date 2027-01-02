# App de guitarra e percepção musical

PWA de uso pessoal, em português do Brasil, para Chrome no Android (celular a 1 metro) e Windows 11.
A especificação completa está em `prompt-app-guitarra.md`, que fica só no computador: **não versionar**.

**O repositório é público.** Não incluir nome, e-mail, idade nem outro dado pessoal em código, commits
ou documentos. Os commits usam o e-mail `noreply` do GitHub.

## Etapa atual

**Etapa 4, percepção (níveis 1 a 4):** pronta e publicada, aguarda o teste no celular (`docs/roteiro-etapa-4.md`).
Não começar a etapa 5 sem o OK do usuário. O afinador foi ampliado a pedido, entre etapas, e também aguarda o teste no
celular (`docs/roteiro-afinador.md`).

Etapas 1, 2 e 3 aprovadas: braço, digitação, metrônomo, backing tracks, sons e prática ficam como estão. Os seis sons gravados
são CC0 (`docs/fontes-de-som.md`), e a síntese é opção e reserva. **Não baixar outros sem nova aprovação.**

Etapa 0 concluída no celular, com os três modos de conexão aprovados. Falta o teste do cabo USB no Windows
(`docs/roteiro-etapa-0.md`), que só é necessário antes da etapa 5.

## Como trabalhar

- Uma etapa por vez. Ao fim: testes, resumo de até 10 linhas com o que testar à mão, commit e parar.
- O que depende de som ou microfone precisa de teste com sinal sintético **e** roteiro manual curto.
- Nunca mostrar nota ou medida inventada: na dúvida, "não foi possível avaliar".

## Comandos

| Comando | Uso |
|---|---|
| `npm run dev` | desenvolvimento em `http://localhost:5173/app-guitarra/` |
| `npm test` | testes de unidade (Vitest) |
| `npm run test:browser` | testes no Chrome instalado, com microfone simulado (Playwright) |
| `node tools/icones.mjs` | refaz os ícones PNG do app |
| `E2E_SERVER=1` | variável para o Playwright usar um `npm run preview` já aberto. Filtrar por `guitar.spec`: `guitar` casa com a pasta |
| `npm run build` | tipos e versão de produção em `dist/` |

Publicação: cada push em `main` roda os testes e publica em `https://duncansnd.github.io/app-guitarra/`.
O endereço é definitivo, porque os dados do navegador ficam presos a ele.

## Arquitetura

- TypeScript, React, Vite, Vitest e Playwright. Sem servidor, login, API paga ou rastreamento.
- `src/audio/`: `pitch`, `note`, `level`, `echo` e `stableNote` são módulos puros. `capture.worklet` roda
  na linha de áudio. Falam com o Web Audio só `engine` (microfone e sons avulsos), `band` (metrônomo e
  backing tracks, sem microfone) e `mixer` (canais, sala e estéreo). `instruments` é o catálogo dos timbres,
  sintetizados em `synth/` (puro).
- `src/music/`: módulo puro. `scheduler` (relógio), `metronome`, `progressions` (em graus), `styles` (levadas em
  grade), `arrange` (eventos por compasso).
- `tools/`: preparo dos sons gravados, fora do app.
- `src/play/`: telas `#metronomo` e `#backing`. `src/ui/`: controles comuns.
- `src/theory/`: módulo puro. `notes` (grafia e intervalos), `catalog` (fórmulas), `positions` (casas e
  digitação), `layers` (escala + acorde do momento).
- `src/fretboard/`: desenho do braço em SVG, sem regra musical. `src/explorer/`: tela `#braco`.
- `src/practice/`: a prática. Puros: `config` (todos os números ajustáveis), `score`, `chords`, `exercises`, `units`
  (currículo), `level` (BPM e domínio), `plan` (monta a sessão), `runner` (blocos em compassos), `calendar`.
  Telas: `TodayPage` (inicial), `SessionPlayer`, `Summary`, `ProgressPage`.
- `src/ear/`: treino de ouvido. Puros: `items` (formatos e trilha), `progress` (domínio e trocas), `question` (escolha,
  notas e grafia), `placement` (nivelamento). Telas: `EarPage` (`#ouvido`) e `EarTrainer`, também usado na sessão.
- `src/data/`: `records` e `backup` (puros) e `store` (IndexedDB). `src/more/`: afinador, ajustes e menu.
- `src/pwa/`: instalação e `sw.js`, que o `vite.config.ts` completa com a lista de arquivos da versão.
- `src/App.tsx`: rotas por `#`, porque o GitHub Pages serve um só HTML. `#prova` abre a prova de áudio.
- `src/proof/`: página da etapa 0. `report.ts` guarda as regras de conclusão, sem interface.
- Identificadores em inglês; comentários e interface em português.

### Decisões de áudio

- Todo som é agendado pelo relógio do `AudioContext`; `setInterval` nunca marca tempo.
- Toda saída passa pelo Web Audio: no Android, só `AudioContext.setSinkId` existe (não há em `<audio>`).
- Altura por MPM, com janela de pelo menos 42 ms. Essa janela é longa demais para medir ritmo: o ataque da
  nota terá detector próprio.
- Não supor 48 kHz: usar sempre a taxa do contexto.
- O Android pode abrir o microfone interno no lugar do USB sem avisar. Conferir pelo som, não só pelo nome.
- Retorno do clique: correlação com o clique enviado e concordância de atraso entre os cliques. Serve também
  para calibrar a latência.

### Resultados da prova no celular (Chrome 159, MINI-X, uma sessão)

| | Cabo USB | Bluetooth | Só microfone |
|---|---|---|---|
| Cordas soltas reconhecidas | 6 de 6 | 6 de 6, pelo microfone | 6 de 6 |
| Retorno do clique | interno, -4 dB, semelhança 0,99 | não volta | pelo alto-falante, -1 dB |
| Ida e volta | 323,5 ms (variação de 1,6) | não mensurável | 312,8 ms (variação de 0,0) |

- **USB:** a entrada ativa se chama "Padrão", mas é o cabo: não ouviu a voz e reconheceu as cordas.
- **USB:** o som do app volta misturado à guitarra. Medir só com clique discreto ou sem acompanhamento.
- **Bluetooth:** o início das notas não é cortado, o som não piora com o microfone aberto e o MINI-X toca fora
  da guitarra.
- O atraso informado pelo navegador (cerca de 20 ms) não inclui o Bluetooth nem serve como calibração.
- **Não testado:** microfone a 1 metro (o roteiro pede 20 cm), detecção com acompanhamento tocando e se o
  atraso se mantém entre sessões.

### Decisões da banda

- Cada instante é `âncora + tempos × duração`; mudar o BPM cria outra âncora. Nunca somar intervalos.
- O temporizador só acorda o agendador, com 0,3 s de antecedência (2,5 s com a página escondida). Nota atrasada
  mais de 20 ms é pulada, para não sair do lugar.
- Pausar suspende o `AudioContext`: nada se desloca ao continuar.
- A duração vira voltas inteiras da progressão, mais contagem e um compasso final.
- Gravações em `public/sons/` (Ogg Opus, 1,75 MB), geradas por `tools/preparar-sons.mjs` a partir dos originais, que
  não são versionados. `recordings.json` é a lista. Carregam só as notas da música; sem internet, vêm do cache.
- Se uma gravação não carrega, **todos** os sons viram síntese e a tela avisa: a banda não mistura os dois. Piano
  elétrico, órgão, baquetas e cliques são sempre sintetizados.
- Cada gravação foi nivelada pelo timbre sintetizado equivalente: `CHANNEL_GAINS` e `level` valem para os dois.
- Afinação de som distorcido: medir pela mediana dos harmônicos. O fundamental oscila até 46 cents.
- Na síntese, a primeira versão de cada som fica pronta antes de tocar; as outras, durante a música. As versões se
  alternam para a repetição não soar como máquina.
- Cordas por modelo físico (Karplus-Strong). Na distorção, as notas são somadas **antes** de distorcer: por isso
  um som é um power chord inteiro. Ele não tem terça; uma guitarra limpa ao fundo diz se o acorde é maior ou menor.
- As folgas de tempo são só para trás e pequenas (menos de 5 ms na bateria). Metrônomo e contagem são exatos.
- A tela desconta o atraso que o navegador informa mais o ajuste manual do Bluetooth, guardado por aparelho e fora
  do backup.
- O som ao tocar no explorador (`tone`) continua o provisório.

### Decisões da prática

- Leitura, contagem, execução e pausa são compassos no relógio da banda. Nenhum `setTimeout` conduz a sessão.
- Cada bloco acaba em execução ou volta inteira. O seguinte compensa a diferença, e a sessão fica a até 20 s do
  pedido.
- A resposta vale para a execução que acabou e só é gravada ao fim da pausa, para dar tempo de corrigir. Sem
  resposta, nada é gravado. O BPM novo entra no segundo compasso da pausa.
- O nível nunca é guardado: `levelOf` recalcula tudo a partir dos registros. Por isso importar é só unir.
- Cada registro vai também para o `localStorage` até o banco confirmar: ao fechar a página, a gravação no IndexedDB
  pode ser interrompida, e isso aconteceu nos testes.
- "Quase" interrompe a sequência de limpas, mas não conta como falha.
- O foco alterna entre duas unidades abertas. A fase 1 só abre com a fase 0 dominada.
- O diagnóstico não gera execuções, só o melhor BPM limpo de cada habilidade. Sem resposta, "não foi possível avaliar".
- A sessão interrompida pode ser retomada só no mesmo dia, do começo do bloco.
- Uso sem internet: um cache, com a impressão digital de cada arquivo na chave. Versão nova só entra com o botão
  "Atualizar", nunca no meio de uma sessão, e não baixa de novo os sons que não mudaram.

### Decisões do treino de ouvido

- Cada som em cada formato (`asc/5J`) tem domínio próprio: 85% das últimas 20 respostas, em 2 dias. O passo seguinte
  abre quando todos os sons do atual estão dominados.
- Um erro pesa contra o som perguntado **e** contra o escolhido: responder sempre "5ª" não domina a 5ª.
- Os botões mostram só os sons já apresentados naquele formato. Timbre, registro e nota de partida mudam a cada
  pergunta.
- Notas de 50 a 72, perto das gravadas. As gravações estão a menos de 10 cents da nota (`e2e/ear-tuning.spec.ts`).
- Pergunta com notas juntas não oferece "uma nota por vez": isso a transformaria em ascendente. Só na correção.
- O ritmo é de quem responde, então o bloco usa o relógio de parede, e só ele. Depois de 30 s parado, o tempo deixa de
  contar como prática. Na sessão, o bloco acaba sozinho.
- O nivelamento não mostra acertos nem grava respostas, só os passos pulados, que voltam em revisão. Interrompido, não
  pula nada.
- Simulação: 25 perguntas por dia e 90 a 95% de acerto levam de 65 a 79 dias nos quatro níveis.

### Decisões do afinador

- `src/audio/tuner` (afinações, leitura, cores) e `src/audio/inputs` (tipo de cada entrada) são puros. Referência de 420 a
  450 Hz, afinação e entrada ficam no aparelho (`afinador-v1`), fora do backup, e valem só para o afinador.
- Com a corda escolhida à mão, só ela é medida: ao mudar de afinação, a corda mais próxima pode ser a errada. A mais de
  350 cents, o app não manda apertar, para não arrebentar a corda.
- Verde até 4 cents, amarelo em 14, laranja em 28, vermelho a partir de 50. A cor nunca é o único sinal: há seta e texto.
- O detector lê a partir de 62 Hz: cobre o D grave em 420 Hz e fica acima do zumbido de 60 Hz da rede.
- O tipo da entrada vem do nome que o sistema dá. Nome desconhecido aparece em "Outras entradas", sem palpite. O medidor
  de sinal existe para conferir se o cabo é mesmo o cabo.
- O MINI-X não tem microfone Bluetooth: só recebe som.

### Decisões de teoria

- Cada grau usa a sua própria letra. A tônica entre C#/Db etc. é a que gera menos acidentes na fórmula.
- As 5 posições partem da pentatônica com duas notas por corda. Cada nota extra fica na corda da vizinha que
  está a um semitom. A posição 1 começa na tônica, na 6ª corda; a forma do CAGED é a do acorde da tônica.
- Arpejos usam a mão da escala de origem (`host`). Acordes simétricos (dim7, aum) não têm posição: só braço todo.
- Se a posição não cabe nas primeiras casas, aparece 12 casas acima.
- Símbolos: quadrado = tônica; círculo = escala; losango = nota do acorde fora da escala.

### Decisões para as próximas etapas

- O fone é com fio, ligado ao MINI-X, que recebe o som do celular por Bluetooth, inclusive na percepção.
  No modo cantar, o app toca, para e só então escuta.
- Modo Microfone com Bluetooth: medir notas e regularidade, sem dizer se adianta ou atrasa.
- Gravações de áudio têm exportação separada do JSON.
- Acordes, frases e exercícios em graus, cordas e ritmo; as casas são sempre calculadas.
- Digitação: 5 posições (CAGED) na fase 1; 3 notas por corda a partir da fase 2; sempre identificada na tela.
- Antes de baixar samples, mostrar fonte e licença.

## Etapas

0. Prova de áudio
1. Teoria, braço interativo e explorador
2. Metrônomo, timbres e backing tracks
3. Prática utilizável: sessão diária, diagnóstico autoavaliado, fases 0 e 1, histórico, **instalação,
   offline, backup, afinador e atraso visual**
4. Percepção, níveis 1 a 4, com nivelamento
5. Modos Medição e Microfone, calibração e modo cantar
6. Painel, avaliação quinzenal (séries separadas por modo de conexão) e gravações
7. Fases 2 e 3, níveis 5 a 8 e importação de áudio próprio
8. Acabamento
