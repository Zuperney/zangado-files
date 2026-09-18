# L-PPT — Análise: OSC, o que já existe, e para onde ir

Pesquisa feita em 2026-09-03. Complementa [ESPECIFICACAO.md](ESPECIFICACAO.md) e
muda algumas coisas do [PLANO.md](PLANO.md).

---

## Resumo em três frases

1. **O OSCPoint entrega bem mais do que a gente planejou usar** — inclusive estado de mídia ao vivo, contagem regressiva do vídeo tocando, notas do orador, seções, e comandos para *abrir um .pptx por OSC*. Esse último conecta as duas metades do projeto de um jeito que não tínhamos previsto.
2. **A categoria existe e é madura** ("presentation management" / "speaker ready room"), mas é cloud, corporativa e vendida por evento. O espaço que sobra para o L-PPT é real: um operador, um notebook, arquivos chegando na mão e em pen drive, offline.
3. **Não vale reconstruir o Ontime, nem depender dele.** O que o L-PPT tem e ele não tem são os arquivos; o que ele tem e o L-PPT não precisa ter é o cronômetro. A saída é o L-PPT falar OSC/HTTP para conviver com o que já roda.

---

## 1. OSC — o levantamento

Tudo abaixo foi **confirmado** em `FEEDBACKS.md` e `ACTIONS.md` do repositório oficial (<https://github.com/phuvf/oscpoint>). O add-in é gratuito, MIT, **Windows apenas**, exige **PowerPoint 2016 ou mais novo**, e existe módulo pronto para o Bitfocus Companion (`zinc-oscpoint`, Companion 3.2.0+).

### O que precisávamos — confirmado

| Endereço | Tipo | Observação |
|---|---|---|
| `/oscpoint/slideshow/currentslide` | int | 1-based. **Só durante o slideshow** |
| `/oscpoint/presentation/slides/count` | int | Total de slides |
| `/oscpoint/presentation/name` | string + blob UTF-8 | Nome do arquivo |

Os três endereços que eu tinha anotado de memória estavam certos. Todos os feedbacks são **enviados na mudança**, não por polling — a gente escuta e reage.

### O que descobrimos de bônus

| Endereço | Tipo | Por que importa |
|---|---|---|
| `/oscpoint/slideshow/media/state` | string | `playing` / `paused` / `stopped` / **`notready`**. Diz ao vivo se o slide atual **tem** mídia |
| `/oscpoint/slideshow/media/remaining` | int (ms) | **Contagem regressiva do vídeo tocando**, a cada 500 ms |
| `/oscpoint/slideshow/media/duration` · `/position` | int (ms) | Duração e playhead |
| `/oscpoint/presentation/slides/count/visible` | int | Total **sem os slides ocultos** (v2.1+) |
| `/oscpoint/slideshow/slidesremaining` | int | Quantos faltam, ignorando ocultos |
| `/oscpoint/slideshow/state` | string | `edit` / `running` / `paused` |
| `/oscpoint/slideshow/notes` · `/notes-utf8` | string · blob | Notas do orador do slide atual |
| `/oscpoint/slideshow/section/name` · `/index` · `/slidesremaining` | string · int | Seções do PowerPoint |
| `/oscpoint/slideshow/builds/position` · `/count` · `/remaining` | int | Passos de animação dentro do slide |
| `/oscpoint/feedbacks/refresh` | (comando) | **Reenvia os valores atuais** |
| `/oscpoint/feedbacks/enable` · `/disable` | (comando) | Liga/desliga o envio |

### E um achado que muda o desenho

O OSCPoint aceita **comandos de arquivo**:

| Endereço | Argumento | O que faz |
|---|---|---|
| `/oscpoint/files/setpath` | string/blob | Define a pasta ativa (cria se não existir) |
| `/oscpoint/files/list` | — | Devolve `/oscpoint/v2/files` com o conteúdo da pasta |
| `/oscpoint/files/open` | string/blob | Abre um .ppt/.pptx da pasta ativa |
| `/oscpoint/presentations/activate` | string/blob | Alterna para uma apresentação já aberta |
| `/oscpoint/files/close` · `/close/force` · `/close/save` | opcional string | Fecha, com ou sem salvar |
| `/oscpoint/slideshow/start` | opcional int | Inicia (v2.0.0+ a partir de um slide) |

Ou seja: o L-PPT pode apontar o OSCPoint para a pasta de collect e **abrir a apresentação do próximo palestrante com um clique**, direto da linha do rundown. As duas metades do projeto deixam de ser vizinhas e viram uma coisa só.

### Implicações práticas para o nosso código

**Slides ocultos quebram a conta ingênua.** O protótipo mostra "total 42". Existem `count` e `count/visible`, e nosso parser do .pptx precisa respeitar o atributo `show="0"` do slide. **Falta confirmar na máquina** se `currentslide` numera considerando ou ignorando os ocultos — isso decide se o "próximo com vídeo" bate ou erra por alguns slides. É um teste de cinco minutos com o add-in instalado.

**UTF-8 não é opcional aqui.** Nomes como "Ana Beatriz Corrêa" e notas em português passam pelas variantes **blob**, não pelas ASCII. Ler sempre `-utf8`/blob quando existir. Exige OSCPoint 2.1.x.

**Cold start resolvido.** Se o painel subir depois que a apresentação já começou, mandamos `/oscpoint/feedbacks/refresh` e recebemos o estado atual. Isso tem que ser a primeira coisa que o servidor faz ao conectar.

**Ainda precisamos parsear o .pptx.** O OSCPoint só fala do slide *atual*. Para saber qual é o **próximo** slide com vídeo, a lista prévia continua necessária — mas agora ganhamos um jeito de validá-la: se `media/state` disser `notready` num slide que nosso parser marcou como sem vídeo, o parser errou. Vale logar essa divergência durante os ensaios.

### Os avisos que precisam entrar no desenho

- **"Media elements, slide transitions and OSC feedbacks may not play correctly when PowerPoint does not have focus."** É o aviso mais sério do projeto. O painel precisa degradar de forma honesta em vez de mostrar número velho como se fosse atual.
- Issue #67: feedbacks de mídia podem não atualizar em slideshow com auto-avanço.
- Notas acima de 32.000 caracteres são truncadas.
- **Portas confirmadas na máquina** (faixa do OSCPoint, 2026-09-12): ele **envia** os feedbacks para `127.0.0.1:35550` (*Remote port*) e **escuta** comandos em `35551` (*Local port*). Logo o Zangado escuta na 35550 e fala na 35551 — e é assim que ele já vem configurado. Os valores 8000/8001 que eu havia suposto não existem no OSCPoint.

---

## 2. O que já existe

A categoria se chama **presentation management** ou **speaker ready room software**, e é madura. Os nomes que apareceram: **Slidecrew**, **CTI Meeting Technology (cOASIS)**, **X-CD**, **AVFX**, **IrvTech**, **PresenterHub Collect**.

O mais próximo do que estamos fazendo é o **Slidecrew**, que tem exatamente as duas peças que desenhamos: um **Technician App** (gerenciar apresentações, timers e mudanças de sessão em tempo real) e um **Kiosk App** na sala. O fluxo deles: o palestrante recebe um link por e-mail, sobe o arquivo antes, a plataforma distribui automaticamente para a sala certa, e o técnico monitora remotamente se o arquivo chegou.

**Isso torna o L-PPT redundante?** Em um congresso grande que já paga uma dessas plataformas, sim — e vale dizer isso ao cliente em vez de empurrar a nossa. Mas todas elas partem de premissas que não são as suas: cloud obrigatória, o palestrante subindo o arquivo com antecedência por um portal, uma operação de speaker ready room montada, e contrato por evento. O caso real que você descreveu — o arquivo chegando na hora, na mão, num pen drive, para um operador que quer só organizar a própria máquina — não é atendido por nenhuma delas sem contratar a operação inteira junto.

### O que vale copiar deles

Um recurso do Slidecrew merece entrar no nosso escopo: ele **escaneia o arquivo antes** procurando vídeos embutidos, problemas de fonte e incompatibilidade de codec. Para nós isso é quase de graça — já vamos abrir o .pptx como zip para achar os slides com vídeo. No mesmo passo dá para relatar:

- vídeos embutidos vs. **linkados** (o clássico "o vídeo não toca porque ficou no computador do palestrante")
- fontes não padrão usadas no deck
- proporção do slide (16:9 vs 4:3) — vai estourar na tela ou não
- tamanho e codec dos vídeos

Isso vira um "pré-voo" na linha do apresentador e é, honestamente, mais valioso para o operador do que metade do que já planejamos.

---

## 3. Ontime: construir o nosso ou integrar?

**Recomendação: manter o nosso rundown, e falar OSC para conviver.**

O Ontime é open source, roda local, e tem API por OSC, HTTP e WebSocket. Os endereços de entrada confirmados incluem `/ontime/start`, `/ontime/pause`, `/ontime/stop`, `/ontime/roll`, `/ontime/load/cue`, `/ontime/load/next`, `/ontime/start/id`, `/ontime/addtime/add` e `/ontime/change/<event-id>/<field>`. Ele tem **campos personalizados** por evento (criados em Project settings), que aparecem no Editor, no Cuesheet e na Operator view.

Mas: **não encontrei nenhuma noção de arquivos anexados a um evento** na documentação. O Ontime é um cronômetro de rundown, não um gerenciador de mídia. As duas ferramentas não se sobrepõem no que interessa — elas se completam.

Daí a recomendação:

- **Não** jogar fora nossa linha do tempo. Ela existe para mostrar *status de arquivo* junto do horário, e isso o Ontime não sabe fazer.
- **Não** replicar cronômetro, contagem regressiva, roll, telas públicas. Isso o Ontime já faz melhor do que a gente faria.
- **Expor o L-PPT por OSC/HTTP** para conviver com quem já roda Companion.

E uma consequência boa: a pergunta em aberto do plano — "chamar o próximo é manual ou segue o relógio?" — ganha uma terceira resposta melhor que as duas. **Se o cliente já roda Ontime, o L-PPT deve seguir o Ontime**, escutando qual evento está no ar, em vez de ter o próprio botão. Onde não houver Ontime, o botão manual continua valendo.

### Companion como régua

Existe módulo oficial `zinc-oscpoint` para o Bitfocus Companion, e operadores de evento já rodam Companion como superfície de controle. Isso diz uma coisa clara: **não construir superfície de controle própria**. Se o L-PPT aceitar alguns comandos por OSC (rodar o collect, abrir o deck do próximo, marcar quem entrou no palco), ele entra no fluxo que o operador já tem, com botão físico no Streamdeck, por um custo baixíssimo.

---

## 4. O que muda no plano

| # | Mudança | Onde |
|---|---|---|
| 1 | Painel ganha **contagem regressiva do vídeo tocando** (`media/remaining`) | Marco 6 |
| 2 | Tratar **slides ocultos** (`count/visible`, `show="0"` no parser) | Marco 6 |
| 3 | `/oscpoint/feedbacks/refresh` ao conectar, para resolver cold start | Marco 6 |
| 4 | Ler sempre as variantes **blob/UTF-8** (nome, notas, seção) | Marco 6 |
| 5 | Usar `media/state` para **validar o parser** durante os ensaios | Marco 6 |
| 6 | **Novo: pré-voo do .pptx** — vídeo linkado, fontes, proporção, codec | Marco 3.5 |
| 7 | **Novo: abrir o deck no PowerPoint por OSC** direto da linha do rundown | Marco 6 |
| 8 | **Novo: expor o L-PPT por OSC/HTTP** para Companion e Ontime | Marco 7 |
| 9 | Degradar com honestidade quando o PowerPoint perde o foco | Marco 6 |

Os itens 6 e 7 são os que mais mudam o valor da ferramenta por linha de código escrita. O 6 pega um problema que hoje só aparece no palco; o 7 elimina a última etapa manual do fluxo.

---

## 5. O que só se resolve na máquina

1. ~~Porta de escuta e destino dos feedbacks~~ — confirmado: 35550 (escuta) e
   35551 (fala). Já é o padrão do app.
2. Se `currentslide` numera com ou sem os slides ocultos.
3. Como o painel se comporta quando o PowerPoint perde o foco no PC de apresentação.
4. Um `.pptx` real com vídeo — embutido e linkado, de preferência — para calibrar o parser e o pré-voo.

---

## Fontes

- [OSCPoint — repositório](https://github.com/phuvf/oscpoint) · [FEEDBACKS.md](https://raw.githubusercontent.com/phuvf/oscpoint/main/FEEDBACKS.md) · [ACTIONS.md](https://raw.githubusercontent.com/phuvf/oscpoint/main/ACTIONS.md) · [oscpoint.com](https://oscpoint.com/)
- [Módulo Companion zinc-oscpoint](https://github.com/bitfocus/companion-module-zinc-oscpoint)
- [Ontime — OSC API](https://docs.getontime.no/api/protocols/osc/) · [Campos personalizados](https://docs.getontime.no/features/custom-fields/) · [Conceito de rundown](https://docs.getontime.no/concepts/rundown/) · [API HTTP](https://docs.getontime.no/api/protocols/http/)
- [Slidecrew — speaker ready room](https://slidecrew.com/features/speaker-ready-room/)
- [CTI Meeting Technology — presentation management](https://www.ctimeetingtech.com/presentation-management-software-why-every-conference-needs-it/) · [AVFX](https://www.avfx.com/presentation-management/) · [X-CD](https://www.x-cd.com/event-management/onsite-event-software/speaker-ready-room-software/) · [IrvTech](https://www.irvtech.com/speaker-ready-solutions)
