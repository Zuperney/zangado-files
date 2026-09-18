# L-PPT — Especificação do conceito

Consolidação da conversa de concepção (importada de um link compartilhado do claude.ai).
Estado: **conceito fechado nas linhas gerais, ainda sem código.**

---

## Visão geral

Duas ferramentas irmãs, do mesmo projeto guarda-chuva, para operação audiovisual de eventos:

| | Ferramenta | Quando é usada | O que é tecnicamente |
|---|---|---|---|
| **A** | Organizador de arquivos | Antes / durante a preparação | App desktop |
| **B** | Monitor OSC | Durante a apresentação ao vivo | Servidor local + interface web |

As duas rodam **sempre na mesma máquina** (notebook de operação). Por isso o monitor não precisa de API nem rede: ele lê o mesmo arquivo de estado local que o app desktop escreve.

---

## A — App desktop organizador

### Plataforma

App desktop, não web. As operações exigidas (abrir arquivo com o programa padrão do SO, criar pastas livremente, abrir pasta de rede no explorador) não existem num navegador comum.

Direção provável: **Electron** — ele expõe o caminho real do arquivo arrastado, o que é essencial para o fluxo de drag-and-drop. Python (PyWebview/Tkinter) foi considerado como alternativa mais leve. **Decisão final ainda não tomada.**

### Modelo de dados

```
Evento (nome apenas)
  └── Apresentador (nome, horário de apresentação, imagem opcional)
        └── Versões do arquivo (v1, v2, v3… todas preservadas)
```

- Apresentadores existem **dentro de um evento**. Não há cadastro recorrente entre eventos.
- Evento tem **só nome**. Sem data, local ou cliente.
- A imagem do apresentador é opcional e serve para mídia extra quando necessário (QR code, imagem específica), não como foto de identificação.

### Ciclo de vida

Sessão única: abre o app → cria o evento → traz os arquivos → roda o Collect → faz o evento. Terminado, o estado fica como está até o próximo evento. Clicar em **Novo Evento** zera tudo.

**Autosave local obrigatório.** O estado é gravado em disco automaticamente e recuperado ao reabrir. A única forma de perder o projeto é criar um novo. (Esse mesmo arquivo de estado é o que o monitor OSC lê.)

### Entrada de arquivos

- Arquivos vêm da máquina do próprio usuário (Downloads, Área de Trabalho, onde estiver). **Nunca lidos direto do media desk** — decisão de segurança: evita problema de permissão, rede instável e sobrescrever material de outro operador.
- O arquivo é trazido por **drag-and-drop**, que já entrega o caminho original. O app guarda a referência; a cópia só acontece no Collect Files.
- **Nome original sempre preservado.** Se dois arquivos tiverem nome idêntico, o app pergunta ao usuário qual é a versão final e renomeia com `vN` para evitar conflito.

### Versionamento

Cada versão nova é atrelada **manualmente** a um apresentador já existente: o usuário solta o arquivo **em cima do card daquele apresentador**, e o app entende que aquela é a próxima versão dele.

Motivo: depois de um ensaio o apresentador altera o arquivo, e o PowerPoint/Windows pode salvar por cima do original ou gerar um `apresentacao (1).pptx` em outra pasta. O app não tem como adivinhar sozinho que os dois são a mesma apresentação — o gesto do usuário resolve a ambiguidade.

Clicar em uma versão abre o arquivo com o programa padrão do SO.

### Collect Files

Botão que materializa a estrutura em disco:

```
<diretório de collect>/<Evento>/<Apresentador>/<arquivos com versão>
```

- Roda **várias vezes** ao longo do evento, conforme novas versões chegam (ensaios, mudanças apontadas pelo apresentador).
- **Em aberto:** ao rodar de novo, coleta só o que mudou desde a última vez, ou refaz a estrutura inteira do zero?

### Diretório de collect e alerta

O usuário define o **diretório padrão do collect**. Se algum arquivo não estiver lá, o app avisa: banner no topo e borda vermelha no card do apresentador com o rótulo "fora do collect".

### Botão Media Desk

Caminho fixo configurado em Configurações. Clicar abre a pasta no explorador do SO. Se o caminho não existir, exibe toast ou modal de aviso.

### Duas interfaces

**Modo Operação** (enxuto, para o dia do evento) — já esboçado:
- Nome do evento no topo
- Botões Media Desk e Collect Files sempre à mão
- Banner de aviso quando algo está fora do diretório de collect
- **Rundown em coluna**: uma linha por apresentador, ocupando a largura toda, cada linha um card com cue, horário de início, duração e fim, nome, arquivo mais recente, contagem de versões e status do collect. Barra de acento colorida à esquerda (âmbar = no palco, vermelho = fora do collect).
- Clicar na linha expande o histórico de versões, a mídia extra e a área pontilhada "soltar nova versão". Uma linha aberta por vez; a lista rola quando o evento tem muita gente.

**Modo Montagem** (completo, preparação) — ainda não esboçado:
- Edição de nome do apresentador
- Horário de apresentação
- Timeline: quem está apresentando agora, quem foi o último, quem é o próximo
- Tempo de palco de cada apresentador
- Exclusão de versões antigas
- Configuração dos caminhos (media desk, diretório de collect)

---

## B — Monitor OSC

Tela simples, pensada para uma TV/monitor de apoio no backstage, para o operador não ter que espiar o notebook do apresentador.

### Fonte dos dados

[OSCPoint](https://github.com/phuvf/oscpoint) — plugin que já existe e já envia OSC via UDP a partir do PowerPoint. Entrega slide atual, contagem total de slides, nome do arquivo e estado de mídia (play/pause) quando o slide atual tem vídeo.

Endereços relevantes:
- `/oscpoint/slideshow/currentslide`
- `/oscpoint/presentation/slides/count`

### Detecção de slides com vídeo

O OSCPoint **não** entrega "quais slides têm vídeo" — só avisa quando o slide atual está tocando mídia. Então:

- **Pré-evento:** o servidor abre o `.pptx` (que é um zip com XMLs), faz o parse e monta a lista de quais números de slide contêm vídeo.
- **Ao vivo:** cruza essa lista fixa com o número do slide atual vindo do OSC para calcular o **próximo slide com vídeo**.

### Arquitetura

1. Pré-evento: servidor aponta pro `.pptx`, parseia, monta a lista de slides com vídeo
2. Ao vivo: servidor escuta UDP na porta do OSCPoint
3. Interface: qualquer navegador na rede local acessa o servidor e vê o painel atualizando via WebSocket

### O que o painel exibe

- Quantidade total de slides
- Slide atual
- Número do próximo slide com vídeo
- Nome do apresentador

### Origem do nome do apresentador

Puxado automaticamente do evento cadastrado no app desktop. Como as duas ferramentas rodam na mesma máquina, o servidor do monitor **lê o arquivo de estado local do autosave** para saber quem está apresentando agora, cruzando com o slide vindo do OSC. Sem rede, sem API remota, sem sincronização.

---

## Protótipo

O fluxo está montado como protótipo clicável em
<https://claude.ai/code/artifact/441127f0-f831-4918-bf1f-e3205dce6f62> —
dois artboards: o app de operação (todas as telas alcançáveis por clique) e o monitor OSC.

Arquivos-fonte no projeto: `Main.dc.html`, `MonitorOSC.dc.html`, `canvas.json`.

## Pontos ainda em aberto

1. **Collect incremental ou completo?** O protótipo propõe virar isso uma **opção do usuário** em Configurações, com "copiar só o que mudou" como padrão. Falta o aval.
2. **Electron ou Python?** Decisão de stack não fechada. Recomendação atual: Electron, porque o drag-and-drop com caminho real e o "abrir com o programa padrão do SO" são nativos lá.
3. **Ordem do renome no conflito.** O protótipo faz a versão final ficar com o nome original e a anterior receber o sufixo `_vN`. O inverso também seria defensável.
4. **Exclusão de versões antigas** (prevista no modo montagem) ainda não tem lugar na tela — hoje só caberia no menu `···` de cada linha.
5. **Chamada do próximo apresentador.** O protótipo tem um botão "chamar próximo" que avança o palco manualmente. Falta decidir se isso é manual mesmo ou se deve seguir o relógio automaticamente.
