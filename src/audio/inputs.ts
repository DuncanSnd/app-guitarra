/** Reconhece, pelo nome que o sistema dá, por onde cada entrada chega. Módulo puro. */

export type InputKind = 'microfone' | 'cabo' | 'bluetooth';
export const INPUT_KINDS: readonly InputKind[] = ['microfone', 'cabo', 'bluetooth'];
export const KIND_NAMES: Record<InputKind, string> = {
  microfone: 'Microfone',
  cabo: 'Cabo',
  bluetooth: 'Bluetooth',
};

export interface InputDevice {
  deviceId: string;
  label: string;
}

/** O que a pessoa escolheu. `deviceId` só quando escolheu um dispositivo da lista completa. */
export interface InputChoice {
  kind: InputKind | null;
  deviceId: string | null;
}

/** Apelidos do sistema para outra entrada da lista, e não dispositivos. */
const ALIASES = ['', 'default', 'communications'];
export const realInputs = <T extends InputDevice>(devices: readonly T[]): T[] =>
  devices.filter(({ deviceId }) => !ALIASES.includes(deviceId));

/** `null` quando o nome não diz por onde a entrada chega. */
export function kindOf(label: string): InputKind | null {
  if (/bluetooth|hands-?free|airpods|\bbuds/i.test(label)) return 'bluetooth';
  // No Windows, o Chrome acrescenta "(0d8c:0014)" a tudo o que é USB, inclusive à webcam.
  if (/cam(era|\b)|câmera/i.test(label)) return 'microfone';
  if (/\busb|\([0-9a-f]{4}:[0-9a-f]{4}\)|wired|mini-?x|line in|entrada de linha/i.test(label)) return 'cabo';
  if (/speakerphone|earpiece|micro(f|ph)one|\bmic\b|built-?in|intern[oa]/i.test(label)) return 'microfone';
  return null;
}

export type Picked =
  | { found: true; kind: InputKind | null; deviceId: string | undefined; label: string | null }
  | { found: false; kind: InputKind | null };

/**
 * Traduz a escolha em um dispositivo. Sem escolha, o cabo vem primeiro: quem o ligou quer usá-lo.
 * Sem cabo, ou só com microfones, vale o padrão do navegador, que já foi testado no celular.
 */
export function pickInput(choice: InputChoice, devices: readonly InputDevice[]): Picked {
  const inputs = realInputs(devices);
  if (choice.deviceId) {
    const exact = inputs.find(({ deviceId }) => deviceId === choice.deviceId);
    return exact ? { found: true, kind: kindOf(exact.label), ...exact } : { found: false, kind: choice.kind };
  }
  const kind = choice.kind ?? 'cabo';
  const device = inputs.find(({ label }) => kindOf(label) === kind);
  const onlyMicrophones = inputs.every(({ label }) => kindOf(label) === 'microfone');
  if ((choice.kind === null && !device) || (kind === 'microfone' && onlyMicrophones)) {
    return { found: true, kind: onlyMicrophones ? 'microfone' : null, deviceId: undefined, label: null };
  }
  return device ? { found: true, kind, ...device } : { found: false, kind };
}

/** Entradas que os três botões não alcançam: as de tipo desconhecido e as repetidas. */
export function hiddenInputs<T extends InputDevice>(devices: readonly T[]): T[] {
  const seen = new Set<InputKind>();
  return realInputs(devices).filter(({ label }) => {
    const kind = kindOf(label);
    if (kind === null) return true;
    // O Android lista o mesmo microfone do aparelho duas vezes.
    if (/earpiece/i.test(label)) return false;
    if (seen.has(kind)) return true;
    seen.add(kind);
    return false;
  });
}
