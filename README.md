# Zangado Files

Organizador de arquivos de apresentadores para operação audiovisual de eventos.
App desktop, local, offline: você cria o evento, arrasta os arquivos de cada
palestrante, o app guarda todas as versões e o **Collect Files** copia tudo para
uma pasta organizada.

Para usar o app: [INSTALACAO.md](INSTALACAO.md) e [MANUAL.md](MANUAL.md).

Documentos do projeto:

- [ESPECIFICACAO.md](ESPECIFICACAO.md) — o conceito e as decisões
- [PLANO.md](PLANO.md) — stack e marcos
- [ANALISE.md](ANALISE.md) — pesquisa de OSC, concorrentes e direção
- [design/](design/) — o protótipo clicável que serviu de referência

## Rodar

Duplo clique em **`Zangado Files.bat`** — na primeira vez ele instala e compila
sozinho, depois abre direto. Para mexer no código com recarga automática, use
**`Zangado Files (dev).bat`**.

Pela linha de comando:

```bash
npm install
npm run dev
```

Se o npm avisar que bloqueou scripts de instalação, os postinstall do `electron`
e do `esbuild` precisam rodar — são eles que baixam os binários da plataforma:

```bash
npm approve-scripts electron esbuild && npm rebuild electron esbuild
```

Para gerar o instalador e o portátil em `dist/`: `npm run dist`.

Outros comandos: `npm test`, `npm run typecheck`, `npm run build`, `npm start` (roda o build).

## Onde as coisas estão

```
src/
  comum/tipos.ts        contrato entre os três processos
  comum/fontes.ts       o que o deck pede contra o que o computador tem
  main/                 janela, IPC, sistema de arquivos
    fs/caminhos.ts      inspecionar arquivos, conferir caminhos (com timeout)
    fs/estado.ts        autosave atômico do evento
    fs/collect.ts       reconciliar a pasta do evento com o estado
    fs/previo.ts        pré-voo: abrir o .pptx e achar problema antes do palco
    fs/fontes.ts        quais fontes existem neste computador
    monitor/osc.ts      decodificador OSC 1.0
    monitor/servidor.ts UDP do OSCPoint + painel HTTP/SSE
    monitor/painel.ts   a página que roda na TV do backstage
  preload/index.ts      a única ponte para o sistema — inclusive webUtils
  renderer/
    loja.ts             store Zustand + regras do evento
    telas/              Operacao, Montagem, Configuracoes, Vazio
    componentes/        Icone, Modais
    estilos/            tokens.css (paleta) e app.css
```

## Duas coisas que não são óbvias no código

**O caminho do arquivo arrastado sai do preload.** Até o Electron 31 dava para
ler `File.path` no renderer; isso foi removido no 32. Hoje o caminho real só sai
de `webUtils.getPathForFile`, que existe apenas no preload — veja
`src/preload/index.ts`. É a peça que justifica o app ser desktop e não um site.

**Checar caminho de rede corre contra um relógio.** Um UNC fora do ar deixa o
`fs.access` pendurado por dezenas de segundos e congelaria a interface. Toda
checagem em `src/main/fs/caminhos.ts` desiste em 1,5 s e devolve `expirou`.

**O Collect reconcilia, não só copia.** `src/main/fs/collect.ts` compara tamanho
e mtime do destino com a origem registrada — por isso a cópia preserva o mtime.
É o que permite dizer "fora do collect" olhando o disco, e não a nossa própria
contabilidade: se o operador mexer na pasta pela mão, a auditoria percebe.

**Nada é apagado.** No modo completo, arquivo e pasta órfãos vão para
`_removidos/<carimbo>/` dentro da pasta do evento. Apagar material de palestrante
no meio de um evento é irreversível e não vale o risco.

**Montagem decide, operação dispara.** Todo arquivo tem um campo `liberado`, e
só o que está liberado aparece na operação — onde cada arquivo é um botão com o
selo da extensão e o nome, e clicar nele abre o arquivo. No dia do evento o operador não deveria ter que julgar
qual dos três PDFs é o certo; isso já foi resolvido na montagem. Versão nova tira
a anterior de circulação sozinha, mas ela continua na linha e continua indo para
o collect.

**Um arquivo pode ter vários apresentadores — isso é um grupo.** Um painel
costuma ser um deck só dividido entre três pessoas: uma faz os slides 1-5, outra
sobe e faz 6-8, outra fecha o resto. O mesmo arquivo entra na linha de cada uma,
e o grupo é derivado da origem em comum — não existe entidade "grupo" guardada,
porque ela seria só uma segunda verdade para discordar da primeira.

**Só o fim de cada trecho é digitado.** O início é o fim do anterior mais um, e
o último não tem fim: vai até o final do deck. Guardar os dois números seria
pedir a mesma informação duas vezes, com a chance de discordarem — e `slideFim`
sozinho não tem como ficar inconsistente. O preço é não conseguir descrever um
buraco no meio (slides de intervalo que não são de ninguém); se aparecer, aí sim
vale um segundo campo.

**Cor é identidade, não estado.** As `--grupo-N` em `tokens.css` ficam longe do
âmbar (palco), do verde (ok) e do vermelho (problema) de propósito: duas escalas
de cor com significados diferentes na mesma tela só funcionam se não se
confundirem. Na barra do painel, vídeo e slide atual mandam na cor — estado
ganha de identidade.

O painel mostra o trecho de quem está no palco e **acende quando a apresentação
sai dele**, dizendo quem chamar: é o único jeito de o operador saber a hora da
troca sem contar slide na mão. O pré-voo lê o arquivo uma vez só e reaproveita o
resultado para os outros — num deck de 90 MB, ler três vezes para chegar ao
mesmo número não ajuda ninguém.

**Um apresentador tem vários arquivos, não uma pilha de versões.** O modelo é
uma lista única onde o campo `grupo` (o nome original em minúsculas) diz quem é
versão de quem. Assim o .pptx, o .pdf de apoio e o .png do QR code convivem sem
que nenhum vire "versão" do outro, e mandar o mesmo nome de novo continua caindo
no diálogo de conflito. Estado antigo é migrado do schema 1 no carregamento.

**O nome do arquivo já preenche nome e horário.** Arquivos soltos em
**Adicionar apresentador** viram um apresentador cada um, e `Ana Beatriz - 14h20.pptx`
entra como Ana Beatriz às 14:20. O horário (`14h20`, `14h`, `14:20`) vale no começo
ou no fim do nome, separado por traço **com espaço dos dois lados** ou por
sublinhado (`Ana Beatriz_14h.pdf`). Fora disso o texto inteiro fica no nome, sem
horário: `Congresso 2026` e `Aula 1-2h` não são hora.

**Deck fora de 16:9 é atenção, não problema.** Um deck 4:3 ganha um selo neutro
com a proporção ao lado da Situação, que continua dizendo o que falta de verdade:
a tarja preta é uma escolha de quem montou o slide, não uma falha.

**A capa do primeiro slide aparece no lugar do selo de extensão.** Para
apresentações, o app pede ao PowerPoint que exporte o primeiro slide de uma cópia
temporária, com as macros desligadas, e **só quando o PowerPoint está fechado** —
ele nunca mexe num que já esteja aberto. Com o PowerPoint aberto vale a
miniatura embutida no `.pptx`, quando existe (pequena, às vezes desatualizada).
Depois de achar o PowerPoint aberto, o app espera um minuto antes de tentar de
novo, e cinco minutos depois de ele mesmo abrir uma apresentação para o palco. Ao
voltar para o app, ele pede a capa de novo (no máximo uma vez por minuto). Uma
capa que falhou de verdade (deck com senha, arquivo corrompido) só é tentada outra
vez se o arquivo mudar ou se o app for reaberto. A capa vale para a versão gravada
no evento: sai do cache mesmo se a origem sumir, e é gerada da cópia do collect
ou da origem, desde que ainda sejam o mesmo arquivo. Imagens JPG e PNG são a
própria capa. PDF e vídeo ficam com o selo, assim como qualquer capa que falhe.

**Versão: duas perguntas, um botão.** Mandar o mesmo nome de novo pergunta qual
das duas é a final (o diálogo de conflito). Mandar um nome *novo* para quem já tem
apresentação liberada pergunta **"É uma nova versão ou outro arquivo?"**: cada
apresentação liberada aparece como "Nova versão de …", mais "Outro arquivo". Se a
pessoa só tem apresentações guardadas, ou nenhuma, o arquivo entra sem perguntar,
e cancelar a pergunta deixa o arquivo de fora, com aviso. No detalhe da Montagem,
as versões antigas têm **Usar esta versão**, que a devolve ao palco e guarda a que
estava valendo. Vale no máximo uma versão de cada arquivo no palco por vez, e o
cartão, a Situação e a Operação mostram sempre a que está em uso. Nenhuma versão
some: as antigas ficam na linha e continuam indo para o collect.

**O palco acompanha a pessoa, não a posição.** O índice guardado aponta para um
lugar na lista, e reordenar ou remover apresentadores mudaria quem está no palco
sem ninguém pedir. Por isso o palco segue quem estava nele: se a pessoa sai, ele
vai para quem tomou o lugar dela. Remover apresentador mostra **Desfazer** por
10 segundos, e soltar vários arquivos de uma vez só pergunta pelos repetidos.

**A lista segue o horário, e a Situação diz o que falta.** Na Montagem os
apresentadores ficam em ordem de início. A lista só se reorganiza quando o
horário é confirmado (Enter ou sair do campo) — reordenar a cada tecla faria a
linha fugir do dedo — e o palco segue a pessoa, e um aviso diz quem mudou de
número. A coluna Situação mostra uma coisa só por apresentador, na ordem de
prioridade: **Sem arquivo** (nada foi trazido), **Nada liberado** (há arquivo,
mas nenhum liberado), **Problema no arquivo** (o pré-voo achou falha, como fonte
faltando), **Falta copiar** (liberado, ainda fora do collect) e **Pronto**.

**A Operação é um painel.** No alto, a linha do tempo do dia e os botões
**Iniciar evento** e **Reiniciar**. À esquerda, a lista enxuta: número, nome e o
tempo de cada um (restante, `+MM:SS` em **laranja** quando estoura, ou a duração
prevista de quem ainda não falou), com o ponto e a borda âmbar em quem está no
palco. Clicar numa pessoa, ou andar com as setas, só a **seleciona**: os cartões
mostram os arquivos e as informações dela, mas o palco, o monitor e o telão não
mudam — pôr no palco é sempre um botão. No meio, o **slide ao vivo**; à direita,
o **monitor de slides**; embaixo, o **cronômetro** (Começar, Continuar, Chamar
\<próximo\>, Pôr no palco), os **arquivos** de quem está selecionado e a faixa de
**informações** (slides, proporção, vídeo, tamanho, criado em). Estourar o tempo
não é erro, então não é vermelho; vermelho fica só para erro.

**O tempo é de cada pessoa, não do palco.** Cada apresentador guarda o tempo que
já usou (`usadoMs`, regra pura em `src/comum/palco.ts` e `src/comum/tempo.ts`).
Trocar de palco guarda o tempo de quem sai; voltar a quem já falou continua de
onde parou; remover quem está no palco guarda o tempo dele (e o **Desfazer**
devolve); reordenar por horário não passa tempo de uma pessoa para outra. O
relógio começa no comando, não na abertura do app: quem está no palco sem ter
começado aparece "A entrar" com **Começar**, e com o relógio andando pôr no palco
quem já está falando não faz nada. A TV do backstage mostra o mesmo tempo.

**Iniciar e Reiniciar.** **Iniciar evento** liga o relógio de quem está no
palco (o botão vira "Evento em andamento"). **Reiniciar** zera os tempos de
todos e devolve o palco ao primeiro da lista, parado, mas pergunta
antes: um clique sem querer no meio do evento apagaria o dia. A caixa abre com o
foco em **Cancelar**, Esc fecha e o Tab não sai dela.

**O slide ao vivo é uma foto da tela do público.** `src/main/capturaTela.ts`
pede ao processo principal uma foto pequena (~480 px, JPEG, no máximo 2 por
segundo) só enquanto a Operação está aberta e a janela não está minimizada. Com
o visor aberto a foto é da própria janela dele; senão é da outra tela (o
PowerPoint em apresentação), nunca da tela do operador. Com um monitor só, o
cartão diz isso e não captura nada; com o PowerPoint aberto fora da apresentação
(pelo monitor OSC), mostra "Nada em apresentação". Nada vai para o disco.

**Com PDF ou imagem no telão, o slide ao vivo vira modo apresentador.** Como o
modo do apresentador do PowerPoint: **Atual** (o que o público vê, inclusive o
preto), **Próximo** (o que entra no próximo clique), o número da página ou a
posição na sequência, e os botões anterior (‹), próximo (›), **Preto** e
**Fechar**. Os controles ficam só aí: a Montagem não abre o visor. No PDF o
contador diz "página 3 de 8"; na última página o próximo não anda e o quadro
avisa. PDF que não abre (estragado ou com senha) deixa o telão preto, e o cartão
diz o motivo.

**Modo de Exibição Protegido cega o OSC.** Arquivo baixado ou recebido por
e-mail carrega a marca da web (`Zone.Identifier`) e o PowerPoint o abre num
processo isolado que não expõe nada ao modelo de objetos — o OSCPoint responde
`(none)` e o monitor mostra slide 0. Por isso o Collect remove essa marca dos
arquivos que copia, e o painel sabe reconhecer o sintoma e dizer o nome dele.

**O botão da operação abre a cópia, nunca a origem.** Tirar a marca da web na
cópia não adianta nada se o clique do operador continua abrindo o arquivo que
veio do e-mail ou do pen drive — era exatamente isso que acontecia, e o
PowerPoint abria em Modo Protegido com o arquivo já coletado e limpo ao lado.
`caminhoDeAbertura` em `src/main/fs/collect.ts` resolve o destino do collect e
só cai na origem quando a cópia não está lá.

**O visor é o modo apresentador de PDF e still.** `src/main/visor.ts` abre uma
janela sem moldura, preta, em tela cheia no segundo monitor, e os controles
ficam na tela do operador. Ela não tem preload nem IPC: só carrega URL, porque
uma janela que fica na frente do público não precisa de nenhuma via de script.
Quem desenha o PDF é uma página nossa com o pdf.js (`src/visor-pdf/`), servida
por um protocolo próprio (`visorpdf://`) que só entrega os arquivos dela e o PDF
registrado. O main manda a página pelo `#` da URL e a página responde pelo
título da janela: página desenhada, total e erro (senha ou falha).

O **Próximo** sai de uma janela escondida (`src/main/proximoVisor.ts` decide o
que desenhar), com a mesma página na folha seguinte, reaproveitada e fechada
junto com o visor; a foto é data URL e não vai para o disco. No PDF ela é tirada
quando a página avisa que desenhou. Na última página do PDF e na última imagem da
sequência não há próximo, e o quadro diz isso.

**Fonte embutida não é problema.** O pré-voo lê o `<p:embeddedFontLst>` do
`presentation.xml` e não avisa sobre fontes que viajam dentro do arquivo. Sem
isso, decks reais geravam trinta avisos inúteis — e o aviso que importa
(mídia linkada) se perdia no meio.

**O aviso de fonte não fica salvo.** O que o deck pede é um fato do arquivo; o
que falta é um fato do computador, e muda quando o operador instala a fonte. O
pré-voo guarda só o que o deck pede, e `src/comum/fontes.ts` compara na hora de
mostrar — as fontes são relidas quando a janela volta ao foco, e o aviso some
sozinho. O nome sai de dentro do arquivo da fonte (`src/main/fs/fontes.ts`), e a
busca passa também pela pasta privada do Office e pelas fontes que ele baixa da
nuvem: o PowerPoint enxerga as duas, e nenhuma aparece em `Windows\Fonts`.

**A ordem dos slides não é a ordem dos arquivos.** O pré-voo em
`src/main/fs/previo.ts` lê o `sldIdLst` do `presentation.xml` e resolve cada
`r:id` pelo arquivo de relacionamentos. Um deck reordenado no PowerPoint mantém
`slide1.xml`, `slide2.xml`… nos nomes antigos, então numerar pelos nomes daria
slides trocados — e é justamente esse número que o monitor OSC vai cruzar com o
slide atual vindo do OSCPoint.

## Estado atual

Funciona: criar evento, adicionar apresentadores, arrastar arquivos com o
caminho real, abrir arquivo no programa padrão do SO, editar nome/horário/duração
na montagem, linha do tempo proporcional, conflito de nome, atalho do Media Desk
com aviso quando o caminho não responde, autosave que sobrevive a fechar o app,
o **Collect Files** completo — incremental ou refazendo tudo, com auditoria do
disco na abertura — e o **pré-voo do `.pptx`**, que roda sozinho ao trazer uma
apresentação e avisa sobre mídia linkada, fontes que faltam neste computador (com
um recado pronto para mandar ao cliente), proporção fora de 16:9 (só como atenção) e
slides ocultos.

E o **monitor OSC**: liga em Configurações, escuta os feedbacks do OSCPoint por
UDP e serve um painel de backstage em `http://<ip-da-máquina>:7070` — slide
atual, total (descontando ocultos), próximo slide com vídeo, contagem regressiva
do vídeo tocando, e quem está no palco.

E o **controle remoto**: o mesmo servidor do painel aceita `GET`/`POST` em
`/api/proximo`, `/api/voltar`, `/api/palco/<n>` e `/api/collect`, além de
`/api/estado` com o JSON do painel. É o que permite um botão do Companion
disparar a apresentação pelo OSCPoint e passar o palco no Zangado de uma vez.
Abrir `/api` no navegador lista tudo. Desligável em Configurações — quem alcança
o painel alcança o controle.

Os números de palco da API e do Companion são a posição na lista, então quando os
horários de início reorganizam a lista eles passam a apontar para outra pessoa (as
variáveis enviadas ao Companion se atualizam sozinhas).

A versão 1.0.0 sai como instalador e portátil para Windows (`npm run dist`).

Ainda não: assinatura digital do instalador.
Ver [ANALISE.md](ANALISE.md) §4.

## Sobre o monitor

O painel usa **SSE**, não WebSocket: o fluxo é só do servidor para a TV, o
`EventSource` do navegador reconecta sozinho quando o app reinicia, e não entra
nenhuma dependência no projeto.

O **decodificador OSC é escrito à mão** (`src/main/monitor/osc.ts`). O formato é
pequeno e estável, e uma biblioteca aqui seria código que eu também não
conseguiria testar contra o OSCPoint real. Os testes montam os pacotes byte a
byte a partir da especificação — não com o nosso próprio codificador, senão um
erro de entendimento passaria pelos dois lados sem ninguém perceber.

Ao ligar, o monitor manda `/oscpoint/feedbacks/enable` e
`/oscpoint/feedbacks/refresh`. Sem isso, um painel aberto no meio da palestra
ficaria em branco até o apresentador trocar de slide.

**O `enable` vai em toda batida, não só na ligação.** Fechar uma apresentação e
abrir outra pode deixar o add-in sem os ganchos da janela nova — e aí o
`refresh` sozinho reenvia os valores da apresentação que já fechou: o painel
fica conectado, com o nome e o slide congelados no deck anterior. Mandar o
`enable` a cada 2 s custa um pacote UDP minúsculo e devolve o monitor sozinho.
Além disso, trocar quem está no palco dispara um religamento imediato, e a aba
"Ao vivo" tem o botão **Religar OSCPoint** para forçar na mão.

**Duas portas, não uma.** Confirmado na faixa do OSCPoint: ele **envia** os
feedbacks para a porta **35550** (por isso escutamos nela) e **escuta** comandos
na **35551** (por isso falamos nela). Inverter as duas é o erro mais fácil de
cometer aqui, e os dois valores já vêm assim de fábrica no app.

**O suplemento morre calado, e o painel precisa dizer isso.** O OSCPoint prende
a porta UDP 35551 no arranque. Se uma segunda janela do PowerPoint subir — ou se
sobrar um `POWERPNT` pendurado —, o `bind` falha, o add-in morre no
`ThisAddIn_Startup` e o PowerPoint abre **sem a faixa dele, sem avisar nada**.
Foi exatamente o que aconteceu aqui, e está no
`%APPDATA%\OSCPoint\logs\*startup-error.log`.

Como UDP não tem conexão, silêncio não distingue "morreu" de "ninguém mudou de
slide". O caminho óbvio não funciona: no Windows o ICMP Port Unreachable
voltaria como erro no socket, mas o libuv desliga isso de propósito
(`SIO_UDP_CONNRESET`) — testado, não chega nada. Então, **só enquanto o monitor
está mudo**, perguntamos ao sistema quem está com a porta. Não tentamos ocupá-la
para descobrir: se o PowerPoint subisse no milissegundo errado, o diagnóstico
seria justamente o que quebraria o suplemento.

**O batimento cutuca o PowerPoint de propósito devagar.** O log do OSCPoint
mostra que todo `refresh` e todo `enable` disparam uma leitura do modelo de
objetos inteiro. A dois segundos, mandando os dois, eram sessenta leituras por
minuto — e com o PowerPoint ocupado fechando uma apresentação o add-in devolveu
`RPC_E_SERVERCALL_RETRYLATER`. Hoje o `refresh` vai a cada 5 s e o `enable` a
cada 30 s. Saber da queda em 7 s em vez de 16 s não vale o risco.

**O OSCPoint não expõe o cronômetro do modo apresentador** — confirmado no
FEEDBACKS.md, não existe endereço de tempo decorrido. O tempo de palco que o
painel mostra é contado pelo próprio app, a partir de quando o operador colocou
a pessoa no palco. Sai melhor: sabemos o tempo previsto e conseguimos avisar que
estourou, coisa que o relógio do PowerPoint não faz.
