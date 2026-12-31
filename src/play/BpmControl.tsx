import { clampBpm, MAX_BPM, MIN_BPM } from '../music/metronome';

interface BpmControlProps {
  bpm: number;
  onChange: (bpm: number) => void;
}

export function BpmControl({ bpm, onChange }: BpmControlProps) {
  const step = (amount: number) => (
    <button type="button" aria-label={`${amount > 0 ? 'Mais' : 'Menos'} ${Math.abs(amount)} BPM`} onClick={() => onChange(clampBpm(bpm + amount))}>
      {amount > 0 ? '+' : '−'}
      {Math.abs(amount)}
    </button>
  );
  return (
    <div className="bpm" role="group" aria-label="Velocidade">
      <p>
        <strong data-testid="bpm">{bpm}</strong> BPM
      </p>
      <div className="bpm-steps">
        {step(-5)}
        {step(-1)}
        {step(1)}
        {step(5)}
      </div>
      <input
        type="range"
        aria-label="BPM"
        min={MIN_BPM}
        max={MAX_BPM}
        value={bpm}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}
