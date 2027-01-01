import { useInstall } from './install';

export function UpdateNotice() {
  const { update } = useInstall();
  if (!update) return null;
  return (
    <section className="notice">
      <p>Há uma versão nova do app. Seus dados não mudam.</p>
      <button type="button" onClick={update}>
        Atualizar
      </button>
    </section>
  );
}
