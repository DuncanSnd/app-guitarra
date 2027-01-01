const LINKS = [
  { href: '#ouvido', name: 'Treino de ouvido', text: 'Sem guitarra: intervalos e acordes, com nivelamento' },
  { href: '#afinador', name: 'Afinador', text: 'Pelo microfone ou por notas de referência' },
  { href: '#progresso', name: 'Progresso', text: 'Histórico, currículo e prática de um só exercício' },
  { href: '#ajustes', name: 'Ajustes', text: 'Atraso do Bluetooth, backup, meta e instalação' },
  { href: '#prova', name: 'Prova de áudio', text: 'Testes de entrada e saída da etapa 0' },
];

export function MorePage() {
  return (
    <main className="play-page">
      <h1>Mais</h1>
      <ul className="link-list">
        {LINKS.map(({ href, name, text }) => (
          <li key={href}>
            <a href={href}>
              <strong>{name}</strong>
              <span>{text}</span>
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}
