/** Resultados da prova de áudio: regras de conclusão e texto do relatório. Módulo puro. */

export type ScenarioId = 'usb' | 'bluetooth' | 'mic';

export type StepId =
  | 'input'
  | 'hearApp'
  | 'voice'
  | 'strings'
  | 'click'
  | 'together'
  | 'onset'
  | 'quality'
  | 'standalone';

export type Status = 'ok' | 'atencao' | 'falhou';

export interface StepResult {
  status: Status;
  summary: string;
  /** Valor usado nas regras de conclusão. */
  value: string | number | boolean;
  details?: Record<string, string>;
  at: string;
}

export type ScenarioResults = Partial<Record<StepId, StepResult>>;
export type Report = Record<ScenarioId, ScenarioResults>;

export const emptyReport = (): Report => ({ usb: {}, bluetooth: {}, mic: {} });

export const SCENARIO_NAMES: Record<ScenarioId, string> = {
  usb: 'Cabo USB',
  bluetooth: 'Bluetooth',
  mic: 'Só microfone',
};

export const STEP_NAMES: Record<StepId, string> = {
  input: 'Entrada de áudio',
  hearApp: 'Som do app no fone',
  voice: 'O que a entrada escuta',
  strings: 'Cordas soltas',
  click: 'Retorno do clique',
  together: 'Guitarra e app juntos',
  onset: 'Início das notas',
  quality: 'Som com o microfone aberto',
  standalone: 'MINI-X fora da guitarra',
};

export const SCENARIO_STEPS: Record<ScenarioId, StepId[]> = {
  usb: ['input', 'hearApp', 'voice', 'strings', 'click', 'together'],
  bluetooth: ['onset', 'quality', 'input', 'strings', 'click', 'standalone'],
  mic: ['input', 'voice', 'strings', 'click'],
};

export interface Conclusion {
  status: Status | 'incompleto';
  text: string;
}

export function concludeScenario(id: ScenarioId, results: ScenarioResults): Conclusion {
  const failed = (text: string): Conclusion => ({ status: 'falhou', text });

  if (results.input?.status === 'falhou') return failed('O navegador não abriu a entrada de áudio.');

  if (id === 'usb' && results.voice?.value === true) {
    return failed(
      'A entrada aberta é o microfone do aparelho, não a guitarra. Escolha outra entrada na lista e repita.',
    );
  }
  if (id === 'bluetooth' && results.quality && results.quality.value !== 'igual') {
    return failed(
      'Abrir o microfone prejudica o som no MINI-X. O modo Microfone e o modo cantar não podem tocar e ouvir ao mesmo tempo por Bluetooth.',
    );
  }
  const strings = results.strings?.value;
  const minimum = id === 'usb' ? 4 : 3;
  if (typeof strings === 'number' && strings < minimum) {
    return failed(`Só ${strings} de 6 cordas foram reconhecidas. Não dá para medir com confiança.`);
  }

  const missing = SCENARIO_STEPS[id].filter((step) => !results[step]);
  if (missing.length > 0) {
    return {
      status: 'incompleto',
      text: `Falta: ${missing.map((step) => STEP_NAMES[step].toLowerCase()).join(', ')}.`,
    };
  }

  const warnings: string[] = [];
  if (id === 'usb') {
    if (results.hearApp?.value !== 'fone') warnings.push('o som do app não sai no fone do MINI-X');
    if (results.click?.value === 'interno' || results.click?.value === 'alterado') {
      warnings.push('o som do app volta misturado à guitarra');
    }
    if (results.together?.value !== 'os dois') warnings.push('você não ouve guitarra e app juntos');
  }
  if (id === 'bluetooth') {
    if (results.onset?.value === 'corta sempre') warnings.push('o início das notas chega cortado');
    if (results.onset?.value === 'corta sem sinal') {
      warnings.push('o app precisa manter a conexão ativa para não cortar o início das notas');
    }
    if (results.standalone?.value !== true) {
      warnings.push('o MINI-X não toca fora da guitarra, então a percepção precisa de outro fone');
    }
  }
  if (results.click?.value === 'inconclusivo') warnings.push('o retorno do clique ficou inconclusivo');
  if (typeof strings === 'number' && strings < 6) warnings.push(`${strings} de 6 cordas reconhecidas`);
  if (results.input?.status === 'atencao') warnings.push(results.input.summary);

  return warnings.length > 0
    ? { status: 'atencao', text: `Funciona, com ressalvas: ${warnings.join('; ')}.` }
    : { status: 'ok', text: 'Funciona sem ressalvas.' };
}

const STATUS_NAMES: Record<Conclusion['status'], string> = {
  ok: 'OK',
  atencao: 'ATENÇÃO',
  falhou: 'FALHOU',
  incompleto: 'INCOMPLETO',
};

export function reportText(report: Report, environment: Record<string, string>): string {
  const lines = ['PROVA DE ÁUDIO, ETAPA 0'];
  for (const [name, value] of Object.entries(environment)) lines.push(`${name}: ${value}`);

  for (const id of Object.keys(SCENARIO_STEPS) as ScenarioId[]) {
    const results = report[id];
    if (Object.keys(results).length === 0) {
      lines.push('', `== ${SCENARIO_NAMES[id]}: não testado`);
      continue;
    }
    const conclusion = concludeScenario(id, results);
    lines.push('', `== ${SCENARIO_NAMES[id]}: ${STATUS_NAMES[conclusion.status]}`, conclusion.text);
    for (const step of SCENARIO_STEPS[id]) {
      const result = results[step];
      if (!result) {
        lines.push(`- ${STEP_NAMES[step]}: não testado`);
        continue;
      }
      lines.push(`- ${STEP_NAMES[step]}: ${STATUS_NAMES[result.status]}. ${result.summary}`);
      for (const [name, value] of Object.entries(result.details ?? {})) {
        lines.push(`    ${name}: ${value}`);
      }
    }
  }
  return lines.join('\n');
}
