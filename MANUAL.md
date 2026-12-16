# Manual do Zangado Files

> **Manual completo, com telas e busca:** abra [manual/index.html](manual/index.html) no navegador.

## A ideia

**Montagem** é antes: trazer os arquivos, acertar nomes e horários, liberar o que vai para o telão.
**Operação** é na hora: ver quem está no palco, o tempo, o slide, e abrir o arquivo certo.

## Montagem

1. **Novo evento** e dê um nome. O nome vira a pasta do Collect.
2. Arraste os arquivos para a janela. Cada um cria um apresentador.
   Um nome como `Ana Beatriz - 14h20.pptx` já preenche nome e horário.
3. Ajuste início e duração. A lista se organiza pelo horário.
4. Se chegar outra versão de um arquivo, arraste para a linha da pessoa e responda à pergunta.
   A versão anterior fica guardada.
5. **Collect Files** copia tudo para uma pasta organizada. Faça antes do evento:
   o app passa a abrir as cópias, mesmo sem o pen drive de origem.

Selos que pedem atenção:

| Selo | O que quer dizer |
|---|---|
| Sem arquivo | Nada foi trazido |
| Nada liberado | Há arquivo, mas nenhum vai para o telão |
| Problema no arquivo | Fonte faltando, vídeo por link ou outro achado |
| Falta copiar | Ainda fora do Collect |
| Conflito | Começa antes de alguém anterior terminar. É só um aviso |
| 4:3 (ou outra) | O deck não é 16:9: vai aparecer com tarja |

## Operação

- **Iniciar evento** liga o relógio de quem está no palco. **Reiniciar** zera os tempos (pede confirmação).
- Clicar numa pessoa só **seleciona**. Para trocar quem está no palco, use **Pôr no palco** ou **Chamar**.
- Tempo estourado aparece em laranja, com `+MM:SS`.
- Clique no arquivo para abrir: PDF e imagem vão para o telão (segunda tela); PowerPoint abre no PowerPoint.
- **Preto** escurece o telão; **Fechar** tira o arquivo.
- O Zangado prepara as páginas dos PDFs antes, para a troca ser rápida.

## Passar os slides

| Tecla do passador ou teclado | O que faz |
|---|---|
| Seta direita, seta baixo, PageDown | Avança |
| Seta esquerda, seta cima, PageUp | Volta |
| B ou ponto | Tela preta |

O comando vai para o que entrou por último: o PDF no telão ou o PowerPoint em apresentação.
Para o PowerPoint, o monitor precisa estar ligado e o OSCPoint instalado.

## Cue light

No cartão **Monitor de slides** há duas luzes, **Voltar** (vermelha) e **Avançar** (verde).

- Acendem a **cada toque** do passador, mesmo com o PowerPoint em foco e mesmo que o slide não mude.
  Serve para saber se o apresentador está apertando o botão.
- Clicar nelas também avança ou volta.
- O app não distingue o passador do teclado: uma seta apertada por você também acende.

## Monitor de slides e TV do backstage

Clique em **Ligar monitor** na Operação. Ele começa desligado toda vez que o app abre.

A TV ou o tablet do backstage, na mesma rede, abre `http://IP-DO-COMPUTADOR:7070` e mostra
o slide atual, o próximo vídeo e o tempo.

O mesmo endereço aceita comandos (`/api`), para Companion ou Stream Deck. Quem alcança o painel
alcança o controle: em rede compartilhada, desligue o controle remoto nas configurações.

## Se algo der errado

| Sintoma | O que fazer |
|---|---|
| Monitor mostra slide 0 ou nada | Confira a aba OSCPoint no PowerPoint; feche e abra o PowerPoint; use **Religar OSCPoint** |
| PowerPoint abre em Modo de Exibição Protegido | Rode o Collect e abra pelo Zangado (ele abre a cópia liberada) |
| Passador não muda o slide, mas a luz acende | O PDF não está no telão, ou o monitor está desligado |
| Luz não acende | Veja se o cartão diz "Sem leitura do teclado"; reabra o app |
| PDF não abre | Arquivo com senha ou estragado: peça outro ao apresentador |

Os dados do evento ficam em `%APPDATA%\zangado-files`.
