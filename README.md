<p align="center"><img src="web/terror_logo.svg" alt="Terror Studio" width="240"></p>

<h1 align="center">Terror Studio</h1>

<p align="center"><b>Firmware e estúdio no navegador para a Valeton GP-5, com looper, controlador de pé e interface em português.</b><br>
<i>Firmware and browser studio for the Valeton GP-5: looper, footswitch controller and a Portuguese interface.</i></p>

O Terror Studio é feito sobre o **[Frost](https://github.com/freelender/frost-gp5)**, de **aLeX (freelender)**, e sobre o **[OpenGP5](https://github.com/OpenGP5/OpenGP5)**. Todo o mérito do firmware de efeitos, do editor ao vivo e das ferramentas de preset é deles. Este repositório acompanha as atualizações do Frost e acrescenta o que está abaixo. As melhorias que servem ao Frost são oferecidas de volta como pull requests.

## O que o Terror Studio acrescenta

- **Looper ao vivo** (página Looper): usa a GP-5 como placa de áudio USB.
  - 4 faixas sincronizadas.
  - Desfazer e refazer ilimitado por faixa, emendas sem clique e compensação do atraso da USB.
  - Contagem antes de gravar, andamento por TAP, loop ajustado a compassos inteiros e metrônomo.
  - Reverso, meia velocidade (uma oitava abaixo), filtro, mudo, decay na sobreposição e parada com fade.
  - Faixas que começam no próximo compasso e podem ter 1, 2, 4 ou 8 vezes o tamanho do loop.
  - **Seções A, B e C** (verso, refrão, ponte), trocadas no fim do loop.
  - **Máquina de bateria**: 9 peças sintetizadas, grade de 16 passos por compasso, batidas prontas (blues e shuffle com swing ajustável). No **modo bateria**, os pés tocam as peças e gravam o padrão.
  - Exportar a mixagem ou as faixas em WAV e salvar/abrir a sessão no navegador.
  - Na GP-5: o LED e a tela mostram o looper (estado, posição, faixa e seção).
- **Controlador de pé M-VAVE Chocolate Plus** (página Controlador):
  - Configuração visual pelo navegador.
  - Três ações por botão: pisada, pisada dupla e segurar 2 s.
  - B+C juntos alternam entre os modos **Efeitos** e **Loop**; os loops continuam tocando enquanto você troca de efeito.
  - Tutorial interativo na própria página.
- **Cor do LED da GP-5**: escolhida no site ou no pedal (GLOBAL SETTINGS → DISPLAY). No modo Loop, o LED mostra o estado: gravando, sobrepondo ou tocando.
- **Interface em português** (menu de idiomas, com o inglês como padrão e um arquivo por idioma em `web/lang/`) e **layout de pedaleira**, com skins e cada bloco na cor da sua categoria, como na tela da GP-5.
- **Comunidade sem login** (página Comunidade): loops, presets, modelos de amp e caixas com o nome de quem fez.
  - Cada navegador assina o que publica; o apelido é de quem usou primeiro.
  - Grave por cima do loop de alguém no Looper e a sua parte vira uma resposta.
  - Cada loop tem um link que toca em qualquer navegador.
  - O primeiro envio de cada pessoa espera a aprovação do dono; denúncia esconde na hora.
  - Servidor: [community/](community/README.md) (Cloudflare, plano grátis).
- **TONE3000 integrado** (páginas NAMs e IRs e Editor, em "Buscar no TONE3000"): o catálogo do [TONE3000](https://www.tone3000.com) aparece num painel do próprio estúdio, com Em alta (por tipo: amp + caixa, cabeçote, pedal), Novidades, Favoritos e Baixados. A conta é conectada uma vez numa janelinha do TONE3000 (e-mail e código, sem senha); escolher uma captura NAM A2 ou um IR manda o arquivo direto para a conversão e para a pedaleira, com o nome do criador e a licença guardados. A busca por texto no catálogo inteiro abre o seletor do próprio TONE3000 (a API reserva a busca para apps comerciais).
  - Chave pública do site em `CLIENT_ID`, no começo de [web/tone3000.js](web/tone3000.js); endereço de retorno cadastrado na chave: `https://felipe2tecnologia.github.io/terror-studio/t3k-callback.html` (o `localhost` já é aceito sem cadastro).

## Documentação

- [Guia do Frost (instalação, pedal, efeitos, site)](docs/Frost.md)
- [Comandos MIDI](docs/Midi%20Command.md), incluindo o canal 16 das pisadas, das duplas, das cores e do looper.
- [Compilar o firmware](docs/Build%20Firmware.md)

## Licença e créditos

MIT, como o Frost e o OpenGP5: veja [LICENSE](LICENSE) e [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

- Copyright do Frost: Frost contributors.
- Copyright do OpenGP5: OpenGP5 contributors.
- As partes do Terror Studio: felipe2tecnologia.
- "Valeton" e "GP-5" são marcas da Valeton. Este projeto é independente, não tem vínculo com a Valeton e não é endossado por ela.
- O nome e o logo do Frost pertencem ao projeto Frost.
