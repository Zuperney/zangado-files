# L-PPT — Plano de implementação

Base: [ESPECIFICACAO.md](ESPECIFICACAO.md) e o protótipo em
<https://claude.ai/code/artifact/441127f0-f831-4918-bf1f-e3205dce6f62>.

> **Revisado pela [ANALISE.md](ANALISE.md)** (pesquisa de 2026-09-03). A seção 4
> daquele documento lista nove mudanças que ainda não foram costuradas nos marcos
> abaixo — em especial dois marcos novos: o pré-voo do .pptx e abrir o deck no
> PowerPoint por OSC. Ler os dois documentos juntos até eu consolidar.

---

## Stack

| Camada | Escolha | Por quê |
|---|---|---|
| Casca | **Electron** | Só ele entrega o caminho real do arquivo arrastado e o "abrir com o programa padrão" sem gambiarra |
| Build | **electron-vite** + TypeScript | Hot reload no renderer, build de produção pronto, três entradas (main / preload / renderer) já configuradas |
| UI | **React** + CSS puro | O protótipo já é CSS escrito à mão; nenhum framework de componentes agrega aqui |
| Estado | **Zustand** | Uma store só, sem boilerplate. O app tem um evento por vez |
| Empacotamento | **electron-builder** | Instalador Windows (NSIS) e portable `.exe` |

Bibliotecas pontuais: `yauzl` (ler o .pptx como zip), `fast-xml-parser` (XMLs do
pptx), `osc` (UDP do OSCPoint), `ws` (WebSocket do painel).

### Uma mudança em relação à especificação

A especificação previa **dois programas** conversando por um arquivo de estado.
Recomendo **um programa só**: o servidor do monitor sobe dentro do processo main
do Electron, ligado quando o app abre.

O motivo é operacional — no dia do evento o operador liga uma coisa, não duas, e
não existe o risco de o monitor estar rodando contra um estado velho. O servidor
lê o estado direto da memória em vez de ficar vigiando um arquivo. O arquivo de
estado continua existindo, mas volta ao papel original: autosave e recuperação de
crash.

Se você preferir manter separado (por exemplo, para rodar o monitor num
mini-PC atrás da TV), é uma troca de poucas linhas: o servidor vira um processo
Node isolado que lê o JSON. Vale decidir antes do marco 6.

---

## Estrutura de pastas

```
src/
  main/            processo main do Electron
    index.ts       janela, ciclo de vida
    ipc.ts         handlers invoke()
    fs/
      collect.ts   copiar para o diretório de collect, resolver conflito
      probe.ts     existe? é gravável? (com timeout para UNC)
      estado.ts    autosave e recuperação
    monitor/
      servidor.ts  http + ws na porta do painel
      osc.ts       escuta UDP do OSCPoint
      pptx.ts      abre o .pptx e lista os slides com vídeo
  preload/
    index.ts       contextBridge: a única superfície que o renderer enxerga
  renderer/
    App.tsx
    store.ts       Zustand: evento, apresentadores, versões, config
    telas/         Operacao.tsx  Montagem.tsx  Configuracoes.tsx  Vazio.tsx
    componentes/   LinhaRundown.tsx  Timeline.tsx  Modal*.tsx  Toast.tsx
    estilos/       tokens.css  (as cores e a tipografia do protótipo)
  monitor-web/     página servida na rede local (HTML+JS avulso, sem build)
```

`tokens.css` sai direto do protótipo: `#14130F` fundo, `#1D1B16` superfície,
`#35312A`/`#4A453B` bordas, `#EDE9E0`/`#9A9284`/`#6B655A`/`#55504A` texto,
`#E8A33D` âmbar, `#7DC08D` verde, `#E0705C` vermelho, IBM Plex Sans + Mono.

---

## Contrato do arquivo de estado

Um só arquivo, `%APPDATA%\L-PPT\evento-atual.json`, gravado com debounce de ~1s
e escrita atômica (grava `.tmp`, depois renomeia — evita JSON truncado se o PC
cair no meio).

```jsonc
{
  "versaoSchema": 1,
  "evento": { "nome": "Summit Vitale 2026" },
  "config": {
    "dirCollect": "D:\\Eventos",
    "mediaDesk": "\\\\mediadesk\\entrada",
    "modoCollect": "incremental",     // | "completo"
    "portaOsc": 8000,
    "portaPainel": 7070
  },
  "palco": { "indiceAtual": 2, "entrouEm": "2026-09-03T13:20:11Z" },
  "apresentadores": [
    {
      "id": "uuid",
      "nome": "Fernanda Lyra",
      "inicioMin": 620,               // minutos desde a meia-noite
      "duracaoMin": 30,
      "versoes": [
        {
          "id": "uuid",
          "origem": "C:\\Users\\op\\Desktop\\lyra-cases.pptx",
          "nomeArquivo": "lyra-cases.pptx",
          "nomeNoCollect": "lyra-cases.pptx",   // ganha _vN só em conflito
          "tamanho": 95420416,
          "mtime": "2026-09-03T12:50:00Z",
          "trazidoEm": "2026-09-03T12:51:03Z",
          "coletadoEm": null
        }
      ],
      "extras": [ /* mesma forma; mídia que não é versão */ ]
    }
  ]
}
```

Duas decisões embutidas aqui que valem reparo: `inicioMin` guarda minutos, não
string, porque o protótipo já mostrou que a linha do tempo precisa fazer conta
com isso; e `coletadoEm` fica **na versão**, não no apresentador, porque é a
versão que foi ou não copiada.

---

## Marcos

Cada marco termina em algo que dá pra abrir e ver funcionando.

### 1 — Casca (≈ meio dia)
Janela do Electron, cabeçalho, rodapé, alternância Operação/Montagem, tela de
Configurações, tokens de cor e as duas fontes. Dados ainda fixos no código.
**Demonstra:** o app abre e navega entre as três telas.

### 2 — Trazer arquivos de verdade
Store do Zustand, criar/editar apresentador, drag-and-drop capturando o caminho
real, clicar na versão e abrir com o programa padrão do SO.
**Demonstra:** arrastar um .pptx do Downloads para uma linha, clicar e o
PowerPoint abre.

### 3 — Collect Files
Criar a árvore `<dirCollect>/<Evento>/<Apresentador>/`, copiar, detectar conflito
de nome e abrir o modal, aplicar o sufixo `_vN`, calcular quem está "fora do
collect" e acender o banner.
**Demonstra:** o ciclo inteiro de organização, que é o coração da ferramenta.

### 4 — Persistência e Media Desk
Autosave com escrita atômica, recuperação ao abrir, "novo evento" com
confirmação, botão do Media Desk com verificação de caminho e o modal de erro.
**Demonstra:** matar o app no meio e reabrir sem perder nada.

### 5 — Modo montagem
Edição inline de nome, horário e duração; linha do tempo proporcional com os
intervalos; cartões anterior / no palco / próximo; "chamar próximo".
**Demonstra:** montar a grade do dia do zero.

### 6 — Monitor OSC
Parse do .pptx listando os slides com vídeo; escuta UDP do OSCPoint; servidor
http + WebSocket; a página do painel.
**Demonstra:** abrir a apresentação no PowerPoint e ver o painel acompanhar
noutro navegador da rede.

### 7 — Empacotamento
electron-builder, ícone, instalador NSIS, versionamento.
**Demonstra:** instalar no notebook de operação.

Marcos 1–4 entregam uma ferramenta já útil sozinha. Se o tempo apertar, 6 pode
virar uma segunda entrega.

---

## Detalhes que costumam morder

**O caminho do arquivo arrastado.** `File.path` foi removido no Electron 32. O
caminho hoje sai de `webUtils.getPathForFile(file)`, e isso tem que ser chamado
no **preload** e exposto pelo contextBridge — no renderer não existe. É a peça
mais importante do app inteiro; vale ser a primeira coisa testada no marco 2.

**Caminho de rede que não responde.** `fs.access` num UNC fora do ar pode
travar por dezenas de segundos e congelar a interface. Toda checagem do Media
Desk precisa de `Promise.race` com timeout curto (~1,5s) e rodar no main, nunca
no renderer.

**Conflito de nome no collect.** A regra fechada é: a versão final fica com o
nome original e as outras recebem `_vN`. Isso implica **renomear arquivos já
copiados** quando uma versão nova assume o posto de final. O collect não é só
copiar — é reconciliar a pasta com o estado. Cuidado com arquivo aberto no
PowerPoint (Windows trava o arquivo): tratar `EBUSY` e avisar em vez de estourar.

**Detectar "fora do collect".** Não basta olhar `coletadoEm`. O operador pode ter
mexido na pasta pela mão. A checagem honesta é: o destino existe **e** tem o
mesmo tamanho e mtime da origem. Roda em background, não a cada render.

**Slides com vídeo.** O `.pptx` é um zip. Para cada `ppt/slides/slideN.xml`,
abrir `ppt/slides/_rels/slideN.xml.rels` e procurar relacionamento cujo `Type`
termine em `/video` ou cujo `Target` seja `../media/*.mp4|.mov|.wmv|.avi|.m4v`.
Vídeo linkado (não embutido) aparece com `TargetMode="External"` — também conta.
**Isso precisa ser validado contra decks reais seus**; deck de PowerPoint tem
variação demais para eu garantir a regra sem testar.

**Endereços OSC.** Anotamos `/oscpoint/slideshow/currentslide` e
`/oscpoint/presentation/slides/count`, mas confirme na versão do OSCPoint que
você usa antes de eu codar o marco 6 — basta rodar um monitor OSC qualquer e ver
o que chega. Se preferir, o marco 6 começa com um modo "log cru" que imprime tudo
que chega na porta, e a gente mapeia a partir do que aparecer.

**Sem sinal.** O painel precisa distinguir "slide 1" de "OSCPoint mudo". Guardar
o horário da última mensagem e, passados uns 5s, mostrar o estado sem sinal (já
desenhado no protótipo).

---

## Fora do escopo da v1

Reordenar apresentadores arrastando, múltiplos eventos salvos, cadastro de
palestrante recorrente, thumbnail dos slides, ler direto do Media Desk, e
qualquer coisa em rede além do painel do monitor.

---

## O que ainda preciso de você

1. **Collect incremental como padrão** — o protótipo assume "copiar só o que
   mudou". Confirma?
2. **Monitor embutido ou separado** — ver a seção do stack. Recomendo embutido.
3. **Ordem do renome** — versão final com o nome limpo e as antigas com `_vN`,
   como está no protótipo. Confirma?
4. **Chamar o próximo é manual?** A pesquisa abriu uma terceira opção melhor:
   seguir o Ontime por OSC onde ele existir, e manter o botão manual onde não
   existir. Ver ANALISE.md §3.
5. **Um .pptx de verdade** com vídeo — embutido *e* linkado, se possível — para
   calibrar tanto a detecção de slides quanto o pré-voo.
6. **Cinco minutos na máquina com o OSCPoint instalado**, para responder três
   coisas que só se resolvem lá: a porta e o destino dos feedbacks na faixa do
   PowerPoint, se `currentslide` conta slides ocultos, e como o painel se comporta
   quando o PowerPoint perde o foco. Ver ANALISE.md §5.
