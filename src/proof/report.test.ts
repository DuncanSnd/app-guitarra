import { describe, expect, it } from 'vitest';
import {
  concludeScenario,
  emptyReport,
  reportText,
  type ScenarioResults,
  type StepResult,
} from './report';

const step = (value: StepResult['value'], status: StepResult['status'] = 'ok'): StepResult => ({
  status,
  value,
  summary: 'resumo',
  at: '2026-01-01T00:00:00Z',
});

const goodUsb: ScenarioResults = {
  input: step('USB Audio'),
  hearApp: step('fone'),
  voice: step(false),
  strings: step(6),
  click: step('nao'),
  together: step('os dois'),
};

describe('conclusão do cabo USB', () => {
  it('aprova quando tudo funciona', () => {
    expect(concludeScenario('usb', goodUsb).status).toBe('ok');
  });

  it('reprova quando o Android abriu o microfone interno no lugar do cabo', () => {
    const result = concludeScenario('usb', { ...goodUsb, voice: step(true) });
    expect(result.status).toBe('falhou');
    expect(result.text).toContain('microfone do aparelho');
  });

  it('avisa quando o clique volta misturado', () => {
    const result = concludeScenario('usb', { ...goodUsb, click: step('interno') });
    expect(result.status).toBe('atencao');
    expect(result.text).toContain('misturado');
  });

  it('não conclui com teste faltando', () => {
    const { click: _click, ...partial } = goodUsb;
    const result = concludeScenario('usb', partial);
    expect(result.status).toBe('incompleto');
    expect(result.text).toContain('retorno do clique');
  });

  it('reprova quando poucas cordas são reconhecidas', () => {
    expect(concludeScenario('usb', { ...goodUsb, strings: step(2) }).status).toBe('falhou');
  });
});

describe('conclusão do Bluetooth', () => {
  it('reprova quando o microfone aberto piora o som', () => {
    expect(concludeScenario('bluetooth', { quality: step('pior', 'falhou') }).status).toBe('falhou');
  });
});

describe('relatório', () => {
  it('lista o que foi e o que não foi testado', () => {
    const report = { ...emptyReport(), usb: goodUsb };
    const text = reportText(report, { Aparelho: 'celular' });
    expect(text).toContain('Aparelho: celular');
    expect(text).toContain('== Cabo USB: OK');
    expect(text).toContain('== Só microfone: não testado');
  });
});
