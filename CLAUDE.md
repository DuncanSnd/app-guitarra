# App de guitarra e percepção musical

PWA de uso pessoal, em português do Brasil, para Chrome no Android (celular a 1 metro) e Windows 11.
A especificação completa está em `prompt-app-guitarra.md`, que fica só no computador: **não versionar**.

**O repositório é público.** Não incluir nome, e-mail, idade nem outro dado pessoal em código, commits
ou documentos. Os commits usam o e-mail `noreply` do GitHub.

## Etapa atual

**Etapa 0, prova de áudio:** publicada e testada no celular nos três modos (resultados abaixo). Falta o teste
do cabo USB no Windows, que não impede a etapa 1. Não começar a etapa 1 sem o OK do usuário.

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
| `npm run build` | tipos e versão de produção em `dist/` |

Publicação: cada push em `main` roda os testes e publica em `https://duncansnd.github.io/app-guitarra/`.
O endereço é definitivo, porque os dados do navegador ficam presos a ele.

## Arquitetura

- TypeScript, React, Vite, Vitest e Playwright. Sem servidor, login, API paga ou rastreamento.
- `src/audio/`: `pitch`, `note`, `level`, `echo` e `stableNote` são módulos puros. `capture.worklet` roda
  na linha de áudio. `engine` é o único arquivo que fala com o Web Audio e o microfone.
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

### Decisões para as próximas etapas

- O fone é com fio, ligado ao MINI-X, que recebe o som do celular por Bluetooth, inclusive na percepção.
  No modo cantar, o app toca, para e só então escuta.
- Modo Microfone com Bluetooth: medir notas e regularidade, sem dizer se adianta ou atrasa.
- Dados: registros imutáveis com identificador único, salvos a cada execução. Importar é unir, sem duplicar.
- Gravações de áudio têm exportação separada do JSON.
- Acordes, frases e exercícios em graus, cordas e ritmo; as casas são sempre calculadas.
- Braço em duas camadas: escala e, com outro símbolo, notas do acorde fora dela (C# do A7 no blues).
- Digitação: 5 posições (CAGED) na fase 1; 3 notas por corda a partir da fase 2; sempre identificada na tela.
- Cada execução termina com dois compassos de pausa para a autoavaliação; sem toque, não conta.
- Exercício em duas telas: "Preparar" (completa) e "Tocar" (só o essencial, letras grandes).
- Bateria e baixo sintetizados primeiro; antes de baixar samples, mostrar fonte e licença.
- Braço de 22 casas, valor ajustável.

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
