# Instalação do Zangado Files 1.0.1

Para Windows 10 ou 11, 64 bits. O app funciona sem internet depois de instalado.

## 1. O programa

Na pasta **1 - Programa**, escolha um:

- **Zangado-Files-Setup-1.0.1.exe**: instala no computador (recomendado no computador de operação).
- **Zangado-Files-Portatil-1.0.1.exe**: roda direto, sem instalar. Demora um pouco mais para abrir.

O Windows pode mostrar **"O Windows protegeu o computador"**, porque o programa não tem assinatura digital.
Se o arquivo veio de você mesmo, clique em **Mais informações** e em **Executar assim mesmo**.

Na primeira vez que o monitor for ligado, o Windows pode perguntar sobre o **firewall**.
Permitir em redes privadas só é necessário para ver o painel em outro aparelho (a TV do backstage)
ou para comandar o app pela rede.

Se o antivírus reclamar do PowerShell: o app usa um ajudante que apenas lê as setas e
PageUp/PageDown, para acender a luz do cue light. Ele não grava nem envia nada.

## 2. PowerPoint (para apresentações .ppt e .pptx)

O **Microsoft PowerPoint** precisa estar instalado. Ele não vem nesta pasta.
PDF e imagens funcionam sem ele.

Para o app ver o número do slide e passar os slides do PowerPoint, instale o suplemento
gratuito **OSCPoint**:

1. Feche o PowerPoint.
2. Em **2 - PowerPoint (OSCPoint)\oscpoint-2.2.1.0**, rode **setup.exe**.
3. Abra o PowerPoint e confira se apareceu a aba **OSCPoint**.

O OSCPoint precisa do **.NET Framework 4.7.2 ou mais novo** (já vem no Windows 10 e 11 atualizados) e do
**Visual Studio 2010 Tools for Office Runtime** (costuma vir com o Office). Se o `setup.exe` reclamar de
algum deles, instale o que está em **Componentes da Microsoft (so se faltar)**, sem precisar de internet,
e rode o `setup.exe` de novo. Os dois pedem permissão de administrador:

- `ndp48-x86-x64-allos-enu.exe`: .NET Framework 4.8.
- `vstor_redist.exe`: Tools for Office Runtime.

As portas de fábrica do OSCPoint e do Zangado já combinam: o OSCPoint escuta na **35551**
e envia para **127.0.0.1:35550**. Se o monitor ficar mudo, confira esses números na aba OSCPoint
e nas configurações (engrenagem) do Zangado.

O OSCPoint é um projeto de terceiros, de licença MIT (veja `LICENCA-OSCPoint.txt`):
<https://github.com/phuvf/oscpoint>. Versões novas saem em <https://oscpoint.com>.

## 3. Projeto de teste

Na pasta **3 - Projeto de teste**:

1. Instale o Zangado (ou deixe o portátil à mão) e **feche o app**.
2. Dê dois cliques em **Abrir projeto de teste.bat**.
3. Abra o Zangado Files.

O atalho copia os arquivos para `C:\Zangado-Teste` e carrega o evento **Projeto de Teste**,
com sete apresentadores: imagens, PDFs (um deles 4:3), um PowerPoint e um conflito de horário
de propósito. Se já havia um evento no app, ele é guardado em `%APPDATA%\zangado-files`
com o nome `evento-antes-do-teste-....json`. Para voltar a ele, feche o app e renomeie esse
arquivo para `evento-atual.json`.

## Conferência antes do evento

- [ ] Segunda tela ligada em modo **Estender** (Windows + P).
- [ ] Um PDF abre no telão e as setas passam as páginas.
- [ ] Um PowerPoint abre em apresentação e o monitor mostra o número do slide.
- [ ] O passador (cue light) acende a luz verde e a vermelha no app.
- [ ] Notebook na tomada e sem suspensão automática.
