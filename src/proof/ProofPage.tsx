import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { AudioEngine, type InputInfo } from '../audio/engine';
import { LiveMonitor } from './LiveMonitor';
import {
  concludeScenario,
  emptyReport,
  reportText,
  SCENARIO_NAMES,
  SCENARIO_STEPS,
  type Report,
  type ScenarioId,
  type StepId,
} from './report';
import {
  ClickStep,
  HearAppStep,
  InputStep,
  OnsetStep,
  QualityStep,
  StandaloneStep,
  StringsStep,
  TogetherStep,
  VoiceStep,
  type StepProps,
} from './steps';

const STORAGE_KEY = 'prova-audio-v1';

const STEPS: Record<StepId, ComponentType<StepProps>> = {
  input: InputStep,
  hearApp: HearAppStep,
  voice: VoiceStep,
  strings: StringsStep,
  click: ClickStep,
  together: TogetherStep,
  onset: OnsetStep,
  quality: QualityStep,
  standalone: StandaloneStep,
};

const SETUP: Record<ScenarioId, string[]> = {
  usb: [
    'Desligue o Bluetooth do celular.',
    'Encaixe o MINI-X na guitarra, ligue-o e ponha o fone nele.',
    'Escolha um timbre limpo, com pouco ganho, e deixe MOD e SPACE no mínimo.',
    'Ligue o MINI-X ao aparelho com um cabo USB-C de dados.',
  ],
  bluetooth: [
    'Tire o cabo USB.',
    'Conecte o celular ao MINI-X por Bluetooth, com o fone no MINI-X.',
    'Deixe o volume confortável.',
  ],
  mic: [
    'Desligue o Bluetooth e tire o cabo USB.',
    'Fique em um lugar silencioso, com o celular perto da guitarra.',
  ],
};

function loadReport(): Report {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? { ...emptyReport(), ...(JSON.parse(saved) as Partial<Report>) } : emptyReport();
  } catch {
    return emptyReport();
  }
}

export function ProofPage() {
  const [scenario, setScenario] = useState<ScenarioId>('usb');
  const [report, setReport] = useState<Report>(loadReport);
  const [engine, setEngine] = useState<AudioEngine | null>(null);
  const [input, setInput] = useState<InputInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const engineRef = useRef<Promise<AudioEngine> | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(report));
    } catch {
      setNotice('O navegador não deixou salvar os resultados. Copie o relatório antes de fechar.');
    }
  }, [report]);

  // Tela ligada enquanto a entrada estiver aberta.
  useEffect(() => {
    if (!input || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let active = true;
    const request = (): void => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then(
        (next) => (active ? (lock = next) : void next.release()),
        () => {}, // bateria fraca, por exemplo: a tela pode apagar, nada mais muda
      );
    };
    request();
    document.addEventListener('visibilitychange', request);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, [input]);

  const getEngine = useCallback((): Promise<AudioEngine> => {
    engineRef.current ??= AudioEngine.create().then(
      (created) => {
        created.onInputEnded = () => {
          setInput(null);
          setNotice('A entrada foi desconectada. Confira o cabo e abra de novo.');
        };
        setEngine(created);
        return created;
      },
      (error: unknown) => {
        engineRef.current = null;
        throw error;
      },
    );
    return engineRef.current;
  }, []);

  // Ao trocar de ligação, recomeça o áudio para o navegador adotar a saída nova.
  const changeScenario = (next: ScenarioId): void => {
    if (next === scenario) return;
    void engineRef.current?.then((current) => current.dispose());
    engineRef.current = null;
    setEngine(null);
    setInput(null);
    setNotice(null);
    setScenario(next);
  };

  const save: StepProps['save'] = (step, status, value, summary, details) => {
    setNotice(null);
    setReport((current) => ({
      ...current,
      [scenario]: {
        ...current[scenario],
        [step]: { status, value, summary, ...(details ? { details } : {}), at: new Date().toISOString() },
      },
    }));
  };

  const restart = (): void => {
    if (!window.confirm(`Apagar os resultados de "${SCENARIO_NAMES[scenario]}"?`)) return;
    setReport((current) => ({ ...current, [scenario]: {} }));
  };

  const text = reportText(report, {
    Navegador: navigator.userAgent,
    Tela: `${window.screen.width} x ${window.screen.height}`,
  });

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setNotice('Não consegui copiar. Selecione o texto do relatório e copie à mão.');
    }
  };

  const results = report[scenario];
  const conclusion = concludeScenario(scenario, results);
  const supported = window.isSecureContext && 'mediaDevices' in navigator && 'AudioWorkletNode' in window;

  if (!supported) {
    return (
      <main>
        <h1>Prova de áudio</h1>
        <p className="error">
          Este navegador não libera o áudio aqui. Abra a página no Chrome, pelo endereço que começa com
          https.
        </p>
      </main>
    );
  }

  return (
    <main>
      <header>
        <h1>Prova de áudio</h1>
        <p>
          Faça os três modos no celular. No computador, basta o Cabo USB. Nada é enviado: os resultados
          ficam neste aparelho.
        </p>
      </header>

      <nav className="tabs" aria-label="Modo de ligação">
        {(Object.keys(SCENARIO_NAMES) as ScenarioId[]).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === scenario}
            disabled={busy}
            onClick={() => changeScenario(id)}
          >
            {SCENARIO_NAMES[id]}
          </button>
        ))}
      </nav>

      {engine && input && <LiveMonitor engine={engine} label={input.label} />}
      {notice && (
        <p className="error" role="alert">
          {notice}
        </p>
      )}

      <section className="setup">
        <h2>Antes de começar</h2>
        <ul>
          {SETUP[scenario].map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      <div className="steps">
        {SCENARIO_STEPS[scenario].map((id, index) => {
          const Step = STEPS[id];
          return (
            <Step
              key={`${scenario}-${id}`}
              number={index + 1}
              scenario={scenario}
              result={results[id]}
              input={input}
              locked={busy}
              getEngine={getEngine}
              setInput={setInput}
              setBusy={setBusy}
              save={save}
            />
          );
        })}
      </div>

      <section className={`conclusion conclusion-${conclusion.status}`} data-testid="conclusao">
        <h2>{SCENARIO_NAMES[scenario]}: conclusão</h2>
        <p>{conclusion.text}</p>
      </section>

      <section className="report">
        <h2>Relatório</h2>
        <p>Quando terminar, copie e cole na conversa.</p>
        <button type="button" className="primary" onClick={() => void copy()}>
          {copied ? 'Copiado' : 'Copiar relatório'}
        </button>
        <textarea readOnly value={text} rows={12} aria-label="Texto do relatório" />
        <button type="button" className="quiet" disabled={busy} onClick={restart}>
          Apagar resultados de {SCENARIO_NAMES[scenario]}
        </button>
      </section>
    </main>
  );
}
