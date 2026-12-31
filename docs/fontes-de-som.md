# Sons gravados: fontes e licenças

Baixados em 31/12/2026, com aprovação do usuário. Todos são **CC0** (domínio público): permitem usar, cortar e
publicar sem obrigação de crédito. A licença foi conferida na página e no arquivo que acompanha cada download.

| Som no app | Fonte | Arquivo original |
|---|---|---|
| Bumbo, caixa, aro, tambores, chimbal e prato | [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums), Versilian Studios e Karoryfer Samples | 69 arquivos FLAC avulsos, 21 MB |
| Guitarra com distorção | [FreePats, FSBS Electric Guitar Distorted #2](https://freepats.zenvoid.org/ElectricGuitar/distorted-electric-guitar.html) | EGuitarFSBS-dist2-SFZ+FLAC-20220911, 129 MB |
| Guitarra limpa | [FreePats, FSBS Electric Guitar Clean #1](https://freepats.zenvoid.org/ElectricGuitar/clean-electric-guitar.html) | EGuitarFSBS-clean-bridge-small-SFZ+FLAC-20260807, 3,0 MB |
| Violão de náilon | [FreePats, Spanish classical guitar](https://freepats.zenvoid.org/Guitar/acoustic-guitar.html) | SpanishClassicalGuitar-SFZ+FLAC-20190618, 4,5 MB |
| Piano | [FreePats, Upright Piano KW](https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html) | UprightPianoKW-small-SFZ+FLAC-20190703, 2,9 MB |
| Baixo | [FreePats, Bass Guitar YR](https://freepats.zenvoid.org/ElectricGuitar/clean-electric-bass.html) | FingerBassYR-SFZ+FLAC-20190930, 3,1 MB |

## O que foi feito com eles

`tools/preparar-sons.mjs` corta, afina, nivela e comprime. O resultado, em `public/sons/`, tem 1,75 MB. Os
originais não ficam no repositório.

- **Power chords:** três notas gravadas (fundamental, quinta e oitava) somadas e saturadas juntas.
- **Notas abafadas:** não havia gravação. São a nota normal com a queda e o som escuro da palma da mão.
- **Bateria:** mistura de dois a quatro microfones. É um kit de jazz: bumbo, caixa e tambores foram descidos um
  semitom, e bumbo e caixa, levemente saturados.
- **Baixo:** gravado até o Eb. As notas acima disso usam essa última, acelerada.

## Descartados

- **Piano elétrico e órgão do FreePats** (CC0): foram gravados de sintetizadores. Não há ganho claro sobre os
  do app.
- **MuldjordKit** (bateria, 157 MB): boa alternativa para o rock, mas a licença CC BY 4.0 exige crédito.
- **jRhodes3d** (piano elétrico): os samples proíbem uso comercial.
- **Violão de aço do FreePats**: licença GPL, com condições para redistribuir.
