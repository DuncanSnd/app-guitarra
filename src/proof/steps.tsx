import { useEffect, useRef, useState } from 'react';
import { analyzeEcho, createClick } from '../audio/echo';
import {
  describeInputError,
  listDevices,
  wait,
  type AudioEngine,
  type InputInfo,
} from '../audio/engine';
import { heardVoice, median, percentile, toDb } from '../audio/level';
import { centsFromMidi, describeFrequency, STANDARD_TUNING } from '../audio/note';
import { matchString, StableNoteTracker } from '../audio/stableNote';
import { createKeepAlive, createQualitySample, createThreeNotes } from '../audio/testSounds';
import type { ScenarioId, Status, StepId, StepResult } from './report';
import { Choices, StepCard } from './StepCard';

export interface StepProps {
  number: number;
  scenario: ScenarioId;
  result: StepResult | undefined;
  input: InputInfo | null;
  /** Outro passo está em andamento. */
  locked: boolean;
  getEngine: () => Promise<AudioEngine>;
  setInput: (input: InputInfo | null) => void;
  setBusy: (busy: boolean) => void;
  save: (
    step: StepId,
    status: Status,
    value: StepResult['value'],
    summary: string,
    details?: Record<string, string>,
  ) => void;
}

const db = (value: number): string => (value <= -100 ? 'silêncio total' : `${value.toFixed(0)} dBFS`);
const decimal = (value: number, digits = 1): string => value.toFixed(digits).replace('.', ',');
const onOff = (value: boolean | null): string =>
  value === null ? 'não informado' : value ? 'ligado' : 'desligado';

/** Executa uma ação travando os outros passos e mostrando o erro, se houver. */
function useRunner(setBusy: StepProps['setBusy']) {
  const [phase, setPhase] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<void>): Promise<void> => {
    setError(null);
    setPhase('Preparando…');
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof DOMException ? describeInputError(cause) : String((cause as Error).message ?? cause));
    } finally {
      setPhase(null);
      setBusy(false);
    }
  };
  return { phase, setPhase, error, run };
}

function Phase({ text, error }: { text: string | null; error: string | null }) {
  return (
    <>
      {text && (
        <p className="phase" role="status">
          {text}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

const NeedsInput = () => <p className="hint">Abra a entrada de áudio primeiro.</p>;

export function InputStep(props: StepProps) {
  const { number, scenario, result, input, locked, getEngine, setInput, setBusy, save } = props;
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([]);
  const [output, setOutput] = useState('');
  const { phase, error, run } = useRunner(setBusy);

  useEffect(() => {
    if (!input) return;
    const refresh = (): void => {
      void listDevices().then((devices) => {
        setInputs(devices.inputs);
        setOutputs(devices.outputs);
      });
    };
    refresh();
    navigator.mediaDevices.addEventListener('devicechange', refresh);
    return () => navigator.mediaDevices.removeEventListener('devicechange', refresh);
  }, [input]);

  const open = (deviceId?: string) =>
    run(async () => {
      const engine = await getEngine();
      try {
        const info = await engine.openInput(deviceId);
        setInput(info);
        const devices = await listDevices();
        const out = engine.outputInfo();
        const processed = info.echoCancellation || info.noiseSuppression || info.autoGainControl;
        const problems = [
          info.differentFromRequested ? 'o navegador abriu uma entrada diferente da escolhida' : '',
          processed ? 'o aparelho manteve algum tratamento de voz ligado' : '',
        ].filter(Boolean);
        save(
          'input',
          problems.length > 0 ? 'atencao' : 'ok',
          info.label,
          problems.length > 0 ? problems.join('; ') : `Aberta: ${info.label}`,
          {
            'Entrada ativa': info.label,
            Entradas: devices.inputs.map((device) => device.label || 'sem nome').join(' | ') || 'nenhuma',
            Saídas: devices.outputs.map((device) => device.label || 'sem nome').join(' | ') || 'não listadas',
            'Cancelamento de eco': onOff(info.echoCancellation),
            'Redução de ruído': onOff(info.noiseSuppression),
            'Ganho automático': onOff(info.autoGainControl),
            'Canais da entrada': info.channelCount?.toString() ?? 'não informado',
            'Taxa da entrada': info.sampleRate ? `${info.sampleRate} Hz` : 'não informada',
            'Taxa do app': `${out.sampleRate} Hz`,
            'Atraso de saída informado': out.outputLatencyMs
              ? `${decimal(out.outputLatencyMs, 0)} ms`
              : 'não informado',
          },
        );
      } catch (cause) {
        setInput(null);
        save('input', 'falhou', false, describeInputError(cause));
      }
    });

  const chooseOutput = (deviceId: string) =>
    run(async () => {
      const engine = await getEngine();
      await engine.setOutput(deviceId);
      setOutput(deviceId);
    });

  return (
    <StepCard id="input" number={number} result={result}>
      {!input && (
        <button type="button" className="primary" disabled={locked} onClick={() => void open()}>
          Abrir entrada
        </button>
      )}
      {input && (
        <>
          <label className="field">
            Entrada
            <select
              value={input.deviceId}
              disabled={locked}
              onChange={(event) => void open(event.target.value)}
            >
              {!inputs.some((device) => device.deviceId === input.deviceId) && (
                <option value={input.deviceId}>{input.label}</option>
              )}
              {inputs.map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label || 'Entrada sem nome'}
                </option>
              ))}
            </select>
          </label>
          {outputs.length > 1 ? (
            <label className="field">
              Saída
              <select
                value={output}
                disabled={locked}
                onChange={(event) => void chooseOutput(event.target.value)}
              >
                <option value="">Padrão do sistema</option>
                {outputs
                  .filter((device) => device.deviceId !== 'default')
                  .map((device) => (
                    <option key={device.deviceId} value={device.deviceId}>
                      {device.label || 'Saída sem nome'}
                    </option>
                  ))}
              </select>
            </label>
          ) : (
            <p className="hint">
              Este navegador não lista as saídas. O som segue a saída do sistema: no Galaxy, troque em
              Configurações rápidas, Saída de mídia.
            </p>
          )}
        </>
      )}
      {scenario === 'usb' && input && (
        <p className="hint">
          Se houver um item com USB ou MINI-X na lista e ele não estiver escolhido, escolha-o.
        </p>
      )}
      <Phase text={phase} error={error} />
    </StepCard>
  );
}

export function VoiceStep({ number, scenario, result, input, locked, getEngine, setBusy, save }: StepProps) {
  const { phase, setPhase, error, run } = useRunner(setBusy);
  const start = () =>
    run(async () => {
      const engine = await getEngine();
      setPhase('Silêncio: não toque nem fale');
      await wait(700);
      const quiet = await engine.collect(3);
      setPhase('Fale "um, dois, três" perto do celular, sem tocar');
      await wait(300);
      const spoken = await engine.collect(4);
      if (quiet.length === 0 || spoken.length === 0) throw new Error('Nenhum áudio chegou da entrada.');

      const levels = (frames: typeof quiet): number[] =>
        frames.map((frame) => toDb(Math.max(...frame.rms)));
      const silenceDb = percentile(levels(quiet), 0.9);
      const voiceDb = percentile(levels(spoken), 0.9);
      const heard = heardVoice(silenceDb, voiceDb);
      const zeros = median(quiet.map((frame) => frame.zeros));
      const details = {
        Silêncio: db(silenceDb),
        'Durante a voz': db(voiceDb),
        'Silêncio digital': `${Math.round(zeros * 100)}% das amostras`,
      };
      if (scenario === 'usb') {
        if (heard) {
          save('voice', 'falhou', true, 'A entrada ouviu a sua voz. É o microfone do aparelho, não a guitarra.', details);
        } else {
          save('voice', 'ok', false, 'A entrada não ouviu a sua voz, como esperado do cabo.', details);
        }
      } else if (heard) {
        save('voice', 'ok', true, 'O microfone ouviu a sua voz.', details);
      } else {
        save('voice', 'falhou', false, 'O microfone quase não ouviu a sua voz.', details);
      }
    });

  return (
    <StepCard id="voice" number={number} result={result} active={phase !== null}>
      <p>
        {scenario === 'usb'
          ? 'O Android às vezes abre o microfone interno no lugar do cabo, sem avisar. Este teste descobre.'
          : 'Confere se o microfone está captando.'}
      </p>
      {input ? (
        <button type="button" disabled={locked} onClick={() => void start()}>
          {result ? 'Repetir' : 'Começar (8 segundos)'}
        </button>
      ) : (
        <NeedsInput />
      )}
      <Phase text={phase} error={error} />
    </StepCard>
  );
}

const STRING_NAMES = ['6ª corda (E grave)', '5ª corda (A)', '4ª corda (D)', '3ª corda (G)', '2ª corda (B)', '1ª corda (E aguda)'];

export function StringsStep({ number, scenario, result, input, locked, getEngine, setBusy, save }: StepProps) {
  const [current, setCurrent] = useState<number | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const skip = useRef<(() => void) | null>(null);
  const { phase, error, run } = useRunner(setBusy);

  const start = () =>
    run(async () => {
      const engine = await getEngine();
      const details: Record<string, string> = {};
      let detected = 0;
      let octaveErrors = 0;
      try {
        for (const [index, midi] of STANDARD_TUNING.entries()) {
          setCurrent(index);
          setHeard(null);
          let wrongOctave: string | null = null;
          const tracker = new StableNoteTracker();
          const note = await new Promise<Parameters<typeof format>[0] | null>((resolve) => {
            const unsubscribe = engine.onFrame((frame) => {
              const stable = tracker.push(frame.pitch, toDb(Math.max(...frame.rms)));
              if (!stable) return;
              const match = matchString(stable.frequency, midi);
              if (match === 'corda') {
                unsubscribe();
                resolve(stable);
                return;
              }
              const name = describeFrequency(stable.frequency).name;
              if (match === 'oitava') wrongOctave = name;
              setHeard(name);
            });
            skip.current = () => {
              unsubscribe();
              resolve(null);
            };
          });
          if (wrongOctave) octaveErrors++;
          const octaveNote = wrongOctave ? `; também leu ${wrongOctave}` : '';
          if (note) {
            detected++;
            details[STRING_NAMES[index]!] = format(note, midi) + octaveNote;
          } else {
            details[STRING_NAMES[index]!] = `não reconhecida${octaveNote}`;
          }
        }
      } finally {
        skip.current = null;
        setCurrent(null);
      }
      const summary = `${detected} de 6 cordas reconhecidas${octaveErrors ? `, ${octaveErrors} com leitura em outra oitava` : ''}.`;
      save('strings', detected === 6 ? 'ok' : detected >= 3 ? 'atencao' : 'falhou', detected, summary, details);
    });

  return (
    <StepCard id="strings" number={number} result={result} active={current !== null}>
      <p>
        Toque a corda pedida, solta, e deixe soar. Pode estar desafinada.
        {scenario !== 'usb' && ' Deixe o celular a uns 20 cm das cordas.'}
      </p>
      {current !== null ? (
        <div className="string-prompt">
          <p className="big">{STRING_NAMES[current]}</p>
          <p className="hint">{heard ? `Ouvi ${heard}. Toque a corda pedida.` : 'Ouvindo…'}</p>
          <button type="button" onClick={() => skip.current?.()}>
            Não reconheceu, pular
          </button>
        </div>
      ) : input ? (
        <button type="button" disabled={locked} onClick={() => void start()}>
          {result ? 'Repetir' : 'Começar'}
        </button>
      ) : (
        <NeedsInput />
      )}
      <Phase text={current === null ? phase : null} error={error} />
    </StepCard>
  );
}

function format(note: { frequency: number; clarity: number; levelDb: number }, midi: number): string {
  const cents = Math.round(centsFromMidi(note.frequency, midi));
  return `${decimal(note.frequency)} Hz (${cents > 0 ? '+' : ''}${cents} cents), confiança ${decimal(note.clarity, 2)}, ${db(note.levelDb)}`;
}

export function ClickStep({ number, scenario, result, input, locked, getEngine, setBusy, save }: StepProps) {
  const { phase, setPhase, error, run } = useRunner(setBusy);
  const start = () =>
    run(async () => {
      const engine = await getEngine();
      const { sampleRate } = engine.context;
      const click = createClick(sampleRate);
      const total = 8;
      const interval = 0.9;
      setPhase('Tocando 8 cliques. Abafe as cordas e não fale');
      const recordingPromise = engine.record(total * interval + 0.9);
      const first = engine.context.currentTime + 0.4;
      const plays = await Promise.all(
        Array.from({ length: total }, (_, index) => engine.play([click], { when: first + index * interval })),
      );
      const recording = await recordingPromise;
      setPhase('Analisando…');
      await wait(50); // deixa a tela atualizar antes do cálculo

      const results = recording.channels.map((channel) =>
        analyzeEcho({
          recording: channel,
          recordingStart: recording.startTime,
          sampleRate,
          click,
          clickTimes: plays.map((play) => play.startTime),
        }),
      );
      const echo = results.reduce((best, next) => (next.detected > best.detected ? next : best));
      const details: Record<string, string> = { 'Cliques reconhecidos': `${echo.detected} de ${echo.sent}` };
      if (echo.delayMs !== null && echo.spreadMs !== null && echo.similarity !== null && echo.gainDb !== null) {
        details['Atraso de ida e volta'] = `${decimal(echo.delayMs)} ms (variação de ${decimal(echo.spreadMs)} ms)`;
        details['Semelhança com o clique'] = decimal(echo.similarity, 2);
        details['Nível do retorno'] = `${decimal(echo.gainDb, 0)} dB em relação ao enviado`;
      }
      const messages: Record<typeof echo.verdict, [Status, string]> = {
        nao: ['ok', 'O clique não volta pela entrada.'],
        interno: ['atencao', 'O clique volta limpo pela entrada: há retorno interno.'],
        alterado: ['atencao', 'O clique volta pela entrada com o som alterado, pelo ar ou por algum efeito.'],
        inconclusivo: ['atencao', 'Só parte dos cliques voltou. Repita em um lugar mais silencioso.'],
      };
      let [status, summary] = messages[echo.verdict];
      if (scenario === 'mic' && (echo.verdict === 'alterado' || echo.verdict === 'interno')) {
        status = 'ok';
        summary = 'O microfone ouve o alto-falante, como esperado. Dá para medir o atraso assim.';
      } else if (scenario === 'mic' && echo.verdict === 'nao') {
        status = 'atencao';
        summary = 'O microfone não ouviu o clique. Aumente o volume e repita.';
      }
      save('click', status, echo.verdict, summary, details);
    });

  return (
    <StepCard id="click" number={number} result={result} active={phase !== null}>
      <p>
        {scenario === 'mic'
          ? 'O clique sai pelo alto-falante. Deixe o volume pela metade.'
          : 'Verifica se o som do app se mistura à guitarra na entrada.'}
      </p>
      {input ? (
        <button type="button" disabled={locked} onClick={() => void start()}>
          {result ? 'Repetir' : 'Começar (9 segundos)'}
        </button>
      ) : (
        <NeedsInput />
      )}
      <Phase text={phase} error={error} />
    </StepCard>
  );
}

/** Passo que toca um trecho e pergunta o que foi ouvido. */
function ListenStep(
  props: StepProps & {
    id: StepId;
    text: string;
    question: string;
    repeats: number;
    needsInput?: boolean;
    options: { label: string; value: StepResult['value']; status: Status }[];
  },
) {
  const { id, number, result, input, locked, getEngine, setBusy, save, text, question, repeats, needsInput, options } = props;
  const [played, setPlayed] = useState(false);
  const { phase, setPhase, error, run } = useRunner(setBusy);
  const start = () =>
    run(async () => {
      const engine = await getEngine();
      setPhase('Tocando…');
      for (let i = 0; i < repeats; i++) {
        const { ended } = await engine.play(createQualitySample(engine.context.sampleRate));
        await ended;
      }
      setPlayed(true);
    });
  return (
    <StepCard id={id} number={number} result={result} active={played && !phase}>
      <p>{text}</p>
      {needsInput && !input ? (
        <NeedsInput />
      ) : (
        <button type="button" disabled={locked} onClick={() => void start()}>
          {played || result ? 'Tocar de novo' : 'Tocar trecho'}
        </button>
      )}
      <Phase text={phase} error={error} />
      {played && !phase && (
        <Choices
          question={question}
          options={options.map((option) => ({
            label: option.label,
            onChoose: () => {
              save(id, option.status, option.value, option.label);
              setPlayed(false);
            },
          }))}
        />
      )}
    </StepCard>
  );
}

export function HearAppStep(props: StepProps) {
  return (
    <ListenStep
      {...props}
      id="hearApp"
      text="Toca 4 segundos de acordes com chimbal."
      question="Por onde o som saiu?"
      repeats={1}
      options={[
        { label: 'No fone do MINI-X', value: 'fone', status: 'ok' },
        { label: 'No alto-falante do aparelho', value: 'aparelho', status: 'falhou' },
        { label: 'Não ouvi nada', value: 'nada', status: 'falhou' },
      ]}
    />
  );
}

export function TogetherStep(props: StepProps) {
  return (
    <ListenStep
      {...props}
      id="together"
      needsInput
      text="Toque guitarra enquanto o trecho soa por 8 segundos."
      question="O que você ouviu no fone?"
      repeats={2}
      options={[
        { label: 'Guitarra e app juntos', value: 'os dois', status: 'ok' },
        { label: 'Só o app', value: 'app', status: 'atencao' },
        { label: 'Só a guitarra', value: 'guitarra', status: 'atencao' },
      ]}
    />
  );
}

export function StandaloneStep(props: StepProps) {
  return (
    <ListenStep
      {...props}
      id="standalone"
      text="Tire o MINI-X da guitarra, deixe-o ligado e conectado, com o fone nele. É como você o usaria no ônibus."
      question="O som saiu no fone?"
      repeats={1}
      options={[
        { label: 'Saiu normalmente', value: true, status: 'ok' },
        { label: 'Não saiu', value: false, status: 'atencao' },
      ]}
    />
  );
}

export function OnsetStep({ number, result, locked, getEngine, setInput, setBusy, save }: StepProps) {
  type Answer = 'inteiras' | 'cortada' | 'faltou';
  const [stage, setStage] = useState<'inicio' | 'pergunta-a' | 'pergunta-b'>('inicio');
  const [first, setFirst] = useState<Answer | null>(null);
  const { phase, setPhase, error, run } = useRunner(setBusy);

  const play = (keepAlive: boolean) =>
    run(async () => {
      const engine = await getEngine();
      engine.closeInput();
      setInput(null);
      setPhase('12 segundos de silêncio, depois 3 notas curtas. Preste atenção na primeira');
      const { sampleRate } = engine.context;
      const background = keepAlive
        ? await engine.play([createKeepAlive(sampleRate)], { loop: true })
        : null;
      try {
        const { ended } = await engine.play([createThreeNotes(sampleRate)], {
          when: engine.context.currentTime + 12,
        });
        await ended;
        await wait(400);
      } finally {
        background?.stop();
      }
      setStage(keepAlive ? 'pergunta-b' : 'pergunta-a');
    });

  const answer = (value: Answer): void => {
    if (stage === 'pergunta-a') {
      setFirst(value);
      if (value === 'inteiras') {
        save('onset', 'ok', 'inteiras', 'As três notas chegam inteiras depois do silêncio.');
        setStage('inicio');
      } else {
        void play(true);
      }
      return;
    }
    const names: Record<Answer, string> = {
      inteiras: 'inteiras',
      cortada: 'a primeira cortada',
      faltou: 'faltou nota',
    };
    const details = {
      'Depois de silêncio total': names[first ?? 'cortada'],
      'Com a conexão mantida ativa': names[value],
    };
    if (value === 'inteiras') {
      save('onset', 'atencao', 'corta sem sinal', 'O começo é cortado, mas manter a conexão ativa resolve.', details);
    } else {
      save('onset', 'falhou', 'corta sempre', 'O começo é cortado mesmo com a conexão ativa.', details);
    }
    setStage('inicio');
  };

  return (
    <StepCard id="onset" number={number} result={result} active={phase !== null || stage !== 'inicio'}>
      <p>Descobre se o Bluetooth corta o começo do som depois de uma pausa.</p>
      {stage === 'inicio' && !phase && (
        <button type="button" disabled={locked} onClick={() => void play(false)}>
          {result ? 'Repetir' : 'Começar (14 segundos)'}
        </button>
      )}
      <Phase text={phase} error={error} />
      {stage !== 'inicio' && !phase && (
        <Choices
          question="Como as três notas chegaram?"
          options={[
            { label: 'As três inteiras', onChoose: () => answer('inteiras') },
            { label: 'A primeira veio cortada', onChoose: () => answer('cortada') },
            { label: 'Faltou nota', onChoose: () => answer('faltou') },
          ]}
        />
      )}
    </StepCard>
  );
}

export function QualityStep({ number, result, locked, getEngine, setInput, setBusy, save }: StepProps) {
  const [details, setDetails] = useState<Record<string, string> | null>(null);
  const { phase, setPhase, error, run } = useRunner(setBusy);

  const start = () =>
    run(async () => {
      setDetails(null);
      const engine = await getEngine();
      engine.closeInput();
      setInput(null);
      const sample = createQualitySample(engine.context.sampleRate);
      const latency = (): string => {
        const { outputLatencyMs } = engine.outputInfo();
        return outputLatencyMs ? `${decimal(outputLatencyMs, 0)} ms` : 'não informado';
      };

      setPhase('Trecho A: microfone fechado');
      await wait(1000);
      await (await engine.play(sample)).ended;
      const before = latency();

      setPhase('Abrindo o microfone…');
      try {
        const info = await engine.openInput();
        await wait(1800); // a troca de perfil do Bluetooth leva um tempo

        setPhase('Trecho B: microfone aberto');
        await (await engine.play(sample)).ended;
        setDetails({
          'Microfone usado': info.label,
          'Atraso informado, fechado': before,
          'Atraso informado, aberto': latency(),
        });
      } finally {
        engine.closeInput(); // o passo seguinte abre e registra a entrada
      }
    });

  const answer = (value: string, status: Status, label: string) => () => {
    save('quality', status, value, label, details ?? undefined);
    setDetails(null);
  };

  return (
    <StepCard id="quality" number={number} result={result} active={phase !== null || details !== null}>
      <p>Toca o mesmo trecho duas vezes: com o microfone fechado e depois aberto.</p>
      <button type="button" disabled={locked} onClick={() => void start()}>
        {result || details ? 'Ouvir de novo' : 'Começar (12 segundos)'}
      </button>
      <Phase text={phase} error={error} />
      {details && !phase && (
        <Choices
          question="Como ficou o trecho B?"
          options={[
            { label: 'Igual ao A', onChoose: answer('igual', 'ok', 'O som ficou igual com o microfone aberto.') },
            {
              label: 'Pior ou abafado',
              onChoose: answer('pior', 'falhou', 'O som piorou com o microfone aberto.'),
            },
            {
              label: 'Sumiu ou saiu pelo celular',
              onChoose: answer('sumiu', 'falhou', 'O som deixou o MINI-X com o microfone aberto.'),
            },
          ]}
        />
      )}
    </StepCard>
  );
}
