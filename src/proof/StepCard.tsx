import { useEffect, useRef, type ReactNode } from 'react';
import { STEP_NAMES, type Status, type StepId, type StepResult } from './report';

const STATUS_LABELS: Record<Status, string> = {
  ok: 'Tudo certo',
  atencao: 'Atenção',
  falhou: 'Não funcionou',
};

interface Props {
  id: StepId;
  number: number;
  result: StepResult | undefined;
  /** Em andamento ou esperando resposta: a instrução é trazida para o meio da tela. */
  active?: boolean;
  children: ReactNode;
}

export function StepCard({ id, number, result, active = false, children }: Props) {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active) body.current?.scrollIntoView({ block: 'center' });
  }, [active]);

  return (
    <section className="step" data-testid={`passo-${id}`}>
      <h3>
        <span className="step-number">{number}</span>
        {STEP_NAMES[id]}
      </h3>
      <div className="step-body" ref={body}>
        {children}
      </div>
      {result && (
        <div className={`result result-${result.status}`} role="status">
          <strong>{STATUS_LABELS[result.status]}</strong>
          <p>{result.summary}</p>
          {result.details && (
            <details>
              <summary>Ver medidas</summary>
              <dl>
                {Object.entries(result.details).map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

interface Choice {
  label: string;
  onChoose: () => void;
}

export function Choices({ question, options }: { question: string; options: Choice[] }) {
  return (
    <div className="choices" role="group" aria-label={question}>
      <p className="question">{question}</p>
      {options.map((option) => (
        <button key={option.label} type="button" onClick={option.onChoose}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
