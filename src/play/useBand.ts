import { useCallback, useEffect, useRef, useState } from 'react';
import { Band } from '../audio/band';
import type { Kit } from '../audio/recordings';
import type { BandEvent, Sound, Volumes } from '../music/events';
import type { BarSource, Place } from '../music/scheduler';
import { useWakeLock } from '../ui/useWakeLock';
import { loadDelay } from './delay';

export type PlayStatus = 'parado' | 'preparando' | 'tocando' | 'pausado';

interface StartRequest {
  source: BarSource<BandEvent>;
  bpm: number;
  sounds: readonly Sound[];
  /** Sem isso, tudo é sintetizado. */
  kit?: Kit;
  /** A música chegou ao fim sozinha. */
  onEnd?: () => void;
}

/**
 * Liga uma tela à banda: um só som por vez, que para ao sair da tela.
 * `delayMs`: atraso do fone, que o navegador não informa; por padrão, o ajuste salvo.
 */
export function useBand(volumes: Volumes, delayMs?: number) {
  const [status, setStatus] = useState<PlayStatus>('parado');
  const [error, setError] = useState<string | null>(null);
  /** As gravações não carregaram e a síntese entrou no lugar. */
  const [fellBack, setFellBack] = useState(false);
  /** Compasso e tempo inteiros, para a tela só redesenhar quando algo muda. */
  const [place, setPlace] = useState<Place | null>(null);
  const bandRef = useRef<Promise<Band> | null>(null);
  const orderRef = useRef(0);
  const readyRef = useRef<Band | null>(null);

  useWakeLock(status === 'tocando' || status === 'preparando');

  useEffect(
    () => () => {
      orderRef.current++;
      void bandRef.current?.then((band) => band.dispose()).catch(() => {});
      bandRef.current = null;
      readyRef.current = null;
    },
    [],
  );

  useEffect(() => readyRef.current?.setVolumes(volumes), [volumes]);
  const [savedDelay] = useState(loadDelay);
  const delay = (delayMs ?? savedDelay) / 1000;
  const delayRef = useRef(delay);
  delayRef.current = delay;
  const volumesRef = useRef(volumes);
  volumesRef.current = volumes;

  useEffect(() => {
    if (status !== 'tocando') return;
    let frame = 0;
    const read = (): void => {
      const next = readyRef.current?.place(delayRef.current) ?? null;
      const beat = next ? Math.floor(next.beat + 1e-6) : 0;
      setPlace((current) => {
        if (!next) return current;
        return current?.bar === next.bar && current.beat === beat ? current : { bar: next.bar, beat };
      });
      frame = requestAnimationFrame(read);
    };
    frame = requestAnimationFrame(read);
    return () => cancelAnimationFrame(frame);
  }, [status]);

  const stop = useCallback((): void => {
    orderRef.current++;
    readyRef.current?.stop();
    setStatus('parado');
    setPlace(null);
  }, []);

  const start = useCallback(
    async ({ source, bpm, sounds, kit, onEnd }: StartRequest): Promise<void> => {
      const order = ++orderRef.current;
      setStatus('preparando');
      setError(null);
      setFellBack(false);
      setPlace(null);
      try {
        bandRef.current ??= Band.create();
        const band = await bandRef.current;
        readyRef.current = band;
        band.onInterrupted = () => setStatus('pausado');
        band.setVolumes(volumesRef.current);
        const used = await band.prepare(sounds, kit);
        if (order !== orderRef.current) return; // parou ou saiu da tela enquanto preparava
        setFellBack(kit !== undefined && used !== kit);
        await band.start(source, bpm, () => {
          stop();
          onEnd?.();
        });
        if (order !== orderRef.current) return band.stop();
        setStatus('tocando');
        void band.enrich(sounds);
      } catch {
        if (order !== orderRef.current) return;
        bandRef.current = null;
        readyRef.current = null;
        setStatus('parado');
        setError('Não consegui iniciar o som. Feche outros apps de áudio e tente de novo.');
      }
    },
    [stop],
  );

  const pause = useCallback(async (): Promise<void> => {
    await readyRef.current?.pause();
    setStatus('pausado');
  }, []);

  const resume = useCallback(async (): Promise<void> => {
    try {
      await readyRef.current?.resume();
      setStatus('tocando');
    } catch {
      setError('O sistema ainda está usando o áudio. Tente de novo.');
    }
  }, []);

  /** Adianta o preparo de sons que virão depois, sem parar o que toca. */
  const preload = useCallback((sounds: readonly Sound[], kit?: Kit): void => {
    void readyRef.current?.prepare(sounds, kit).catch(() => {});
  }, []);

  const setBpm = useCallback((bpm: number): void => readyRef.current?.setBpm(bpm), []);

  return { status, error, fellBack, place, start, stop, pause, resume, setBpm, preload };
}
