import type { ReactNode } from 'react';

const TONICS = Array.from({ length: 12 }, (_, pitch) => pitch);

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

interface ChoiceProps<T extends string> {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
}

export function Choice<T extends string>({ label, options, value, onChange }: ChoiceProps<T>) {
  return (
    <div className="choice" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="segments" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
        {options.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

interface TonicsProps {
  label: string;
  value: number;
  nameOf: (pitch: number) => string;
  onChange: (pitch: number) => void;
}

export function Tonics({ label, value, nameOf, onChange }: TonicsProps) {
  return (
    <div className="choice" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="tonics">
        {TONICS.map((pitch) => (
          <button key={pitch} type="button" aria-pressed={pitch === value} onClick={() => onChange(pitch)}>
            {nameOf(pitch)}
          </button>
        ))}
      </div>
    </div>
  );
}

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}

export function Toggle({ checked, onChange, children }: ToggleProps) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {children}
    </label>
  );
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  /** Texto do valor; por padrão, o próprio número. */
  text?: string;
}

export function Slider({ label, value, min, max, onChange, text }: SliderProps) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))} />
      <output>{text ?? value}</output>
    </label>
  );
}