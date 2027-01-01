import { useEffect, useMemo, useRef, useState } from 'react';
import { backupName, BackupError, createBackup, missing, readBackup } from '../data/backup';
import { currentRecords, loadRecords, saveRecords, useRecords } from '../data/store';
import type { Volumes } from '../music/events';
import { defaultAccents, metronomeBar } from '../music/metronome';
import { loadDelay, MAX_DELAY_MS, saveDelay } from '../play/delay';
import { useBand } from '../play/useBand';
import { WEEK_GOAL } from '../practice/config';
import { changePreferences, loadPreferences } from '../practice/prefs';
import { useInstall } from '../pwa/install';
import { Choice, Slider } from '../ui/controls';

const DELAY_BPM = 60;
const DELAY_STEP = 10;
const GOALS = WEEK_GOAL.options.map((value) => [String(value), String(value)] as const);

/** O clarão anda junto com o clique quando o atraso está certo. */
function DelaySetting() {
  const [delay, setDelay] = useState(loadDelay);
  const volumes = useMemo<Volumes>(() => ({ bateria: 0, baixo: 0, harmonia: 0, metronomo: 100 }), []);
  const band = useBand(volumes, delay);
  const running = band.status === 'tocando';
  const change = (next: number): void => {
    const value = Math.min(MAX_DELAY_MS, Math.max(0, next));
    setDelay(value);
    saveDelay(value);
  };
  // Um clique por compasso: compasso novo, clarão novo.
  const bar = band.place?.bar;
  return (
    <section className="setting" aria-label="Atraso do Bluetooth">
      <h2>Atraso do Bluetooth</h2>
      <p className="hint">
        No fone, o som chega depois da tela. Ligue o teste com o MINI-X conectado e mova o controle até o clarão bater junto com o
        clique. Vale para este aparelho, em todas as telas.
      </p>
      <div className="flash" aria-hidden="true">
        {running && bar !== undefined && <i key={bar} />}
      </div>
      <button
        type="button"
        onClick={() =>
          band.status === 'parado'
            ? void band.start({
                source: () => metronomeBar({ accents: defaultAccents(1), subdivision: 'nenhuma' }),
                bpm: DELAY_BPM,
                sounds: ['clique-forte'],
              })
            : band.stop()
        }
      >
        {band.status === 'parado' ? 'Ligar o teste' : 'Parar o teste'}
      </button>
      <Slider label="Atraso" min={0} max={MAX_DELAY_MS} value={delay} text={`${delay} ms`} onChange={change} />
      <div className="choices-row">
        <button type="button" aria-label="Menos 10 ms" onClick={() => change(delay - DELAY_STEP)}>
          −10
        </button>
        <button type="button" aria-label="Mais 10 ms" onClick={() => change(delay + DELAY_STEP)}>
          +10
        </button>
      </div>
      <p className="hint">Clarão antes do clique: aumente. Depois: diminua. Sem Bluetooth, deixe em 0.</p>
      {band.error && (
        <p className="error" role="alert">
          {band.error}
        </p>
      )}
    </section>
  );
}

function BackupSetting() {
  const { records, ready } = useRecords();
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);

  const save = (): void => {
    const now = Date.now();
    const url = URL.createObjectURL(new Blob([createBackup(records, now)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = backupName(now);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    changePreferences({ backupAt: now });
    setMessage({ text: `Arquivo ${link.download} criado, na pasta de downloads. Guarde uma cópia fora deste aparelho.`, bad: false });
  };

  const restore = async (file: File): Promise<void> => {
    try {
      const content = readBackup(await file.text());
      await loadRecords();
      const added = missing(currentRecords(), content.records);
      const stored = await saveRecords(added);
      const parts = [
        added.length === 0 ? 'Nenhum registro novo: tudo já estava aqui.' : `${added.length} registros novos. Nada foi apagado.`,
        content.skipped > 0 ? `${content.skipped} não foram reconhecidos e ficaram de fora.` : '',
        stored ? '' : 'O navegador não deixou gravar: eles se perdem ao fechar o app.',
      ];
      setMessage({ text: parts.filter(Boolean).join(' '), bad: !stored });
    } catch (error) {
      setMessage({ text: error instanceof BackupError ? error.message : 'Não consegui ler o arquivo. Nada foi alterado.', bad: true });
    }
  };

  return (
    <section className="setting" aria-label="Backup">
      <h2>Backup</h2>
      <p className="hint">
        Os dados ficam só neste aparelho. Exporte para guardar ou para levar ao computador. Importar junta os registros, sem apagar
        nem duplicar.
      </p>
      <div className="choices-row">
        <button type="button" disabled={!ready || records.length === 0} onClick={save}>
          Exportar
        </button>
        <button type="button" disabled={!ready} onClick={() => fileRef.current?.click()}>
          Importar
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        aria-label="Arquivo de backup"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void restore(file);
        }}
      />
      {message && (
        <p className={message.bad ? 'error' : undefined} role="status">
          {message.text}
        </p>
      )}
      <p className="hint">
        {records.length} registros.{' '}
        {persisted === null
          ? ''
          : persisted
            ? 'O navegador não vai apagá-los por falta de espaço.'
            : 'O navegador ainda pode apagá-los se faltar espaço. Instalar o app costuma resolver.'}
      </p>
    </section>
  );
}

function InstallSetting() {
  const { installed, install, offline } = useInstall();
  return (
    <section className="setting" aria-label="Instalação">
      <h2>Instalação</h2>
      <p className="hint">
        {installed
          ? 'O app está instalado.'
          : 'Instalado, o app abre em tela cheia, pelo ícone.'}{' '}
        {offline === 'pronto'
          ? 'Já funciona sem internet, com todos os sons.'
          : offline === 'baixando'
            ? 'Guardando o app para funcionar sem internet…'
            : 'O uso sem internet ainda não está pronto: abra o app uma vez com conexão.'}
      </p>
      {!installed &&
        (install ? (
          <button type="button" onClick={install}>
            Instalar o app
          </button>
        ) : (
          <p>
            No Chrome, abra o menu ⋮ e escolha “Instalar app” ou “Adicionar à tela inicial”.
          </p>
        ))}
    </section>
  );
}

export function SettingsPage() {
  const [goal, setGoal] = useState(() => loadPreferences().goal);
  return (
    <main className="play-page">
      <h1>Ajustes</h1>
      <DelaySetting />
      <BackupSetting />
      <section className="setting" aria-label="Meta da semana">
        <h2>Meta da semana</h2>
        <Choice
          label="Dias por semana"
          options={GOALS}
          value={String(goal)}
          onChange={(value) => setGoal(changePreferences({ goal: Number(value) }).goal)}
        />
        <p className="hint">Um dia conta a partir de 5 minutos. Dia perdido não zera nada.</p>
      </section>
      <InstallSetting />
      <p className="hint">O nome das notas e o número de casas ficam na tela Braço.</p>
    </main>
  );
}
