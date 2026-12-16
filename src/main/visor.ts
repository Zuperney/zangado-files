import { app, BrowserWindow, net, protocol, screen } from 'electron'
import { randomUUID } from 'node:crypto'
import { stat, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { ComandoVisor, EstadoVisor } from '../comum/tipos.js'
import { ESQUEMA_PDF, lerRespostaPdf, mesmoDocumento, rotaDoPdf, urlDaPaginaPdf } from './protocoloPdf.js'
import { criarQuadroProximo, proximoDoAlvo, quadroUniforme, type Desenho, type Proximo } from './proximoVisor.js'

/**
 * O visor: uma janela preta, sem moldura, em tela cheia no segundo monitor.
 *
 * PDF e imagem não têm modo apresentador. Hoje o operador abre o arquivo no
 * programa do sistema e fica lutando contra a barra de ferramentas, o fundo
 * cinza e a janela que não ocupa a tela inteira — na frente da plateia. Esta
 * janela existe para ser o "modo apresentador" que esses formatos não têm: só o
 * conteúdo, em cima de preto, e os controles ficam na mão do operador, na tela
 * dele.
 *
 * Ela não tem preload nem IPC de propósito. Tudo o que ela faz é carregar uma
 * URL; quem manda é o processo main. Uma janela que fica na frente do público
 * não deveria ter nenhuma via de script que eu não precise ter.
 */

const EXT_IMAGEM = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.avif'])
const EXT_PDF = new Set(['.pdf'])

export function visorSuporta(caminho: string): boolean {
  const ext = extname(caminho).toLowerCase()
  return EXT_IMAGEM.has(ext) || EXT_PDF.has(ext)
}

/**
 * A página das imagens. Carregar o arquivo direto na janela também mostraria a
 * imagem, mas quem decide o fundo e o zoom aí é o Chromium — e o fundo dele
 * segue o tema do sistema. Numa tela de evento isso é a diferença entre preto e
 * um cinza claro atrás de um PNG com transparência.
 */
const PAGINA_IMAGEM = `<!doctype html>
<meta charset="utf-8">
<title>Visor</title>
<style>
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; }
  img { width: 100%; height: 100%; object-fit: contain; display: block; }
</style>
<img id="foto" alt="">
<script>
  var arquivo = new URLSearchParams(location.search).get('arquivo')
  if (arquivo) document.getElementById('foto').src = arquivo
</script>`

/**
 * PDF: uma página nossa desenha com o pdf.js num `<canvas>` (o leitor do
 * Chromium punha barra de rolagem, borda cinza e um pedaço da página seguinte
 * na tela do público, e não dizia quantas páginas o arquivo tem). Ela e o PDF
 * chegam pelo protocolo `visorpdf://`, que só entrega a lista fixa de
 * `out/visor-pdf/` e o PDF registrado aqui, por um id que muda a cada arquivo.
 */
const PASTA_VISOR_PDF = join(fileURLToPath(import.meta.url), '..', '..', 'visor-pdf')
const CSP_PDF =
  "default-src 'none'; script-src 'self'; worker-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:"

/** id da URL → caminho do PDF. Só o que alguma janela do visor está usando. */
const registrados = new Map<string, string>()

interface DocPdf {
  id: string
  caminho: string
  /** Data de modificação e tamanho quando foi registrado; `null` se não deu para ler. */
  assinatura: string | null
  /** Páginas, contadas pela página do visor; 0 enquanto não respondeu. */
  total: number
  erro: 'senha' | 'falha' | null
}

/** Data de modificação e tamanho: muda quando o arquivo é trocado no disco. */
async function assinaturaDe(caminho: string): Promise<string | null> {
  try {
    const s = await stat(caminho)
    return `${s.mtimeMs}:${s.size}`
  } catch {
    return null
  }
}

/**
 * O PDF registrado para a janela. Outro caminho, o arquivo trocado no disco ou
 * um erro anterior ganham outro id — e a página recarrega e lê de novo.
 */
function registrarPdf(atual: DocPdf | null, caminho: string, assinatura: string | null): DocPdf {
  if (atual && mesmoDocumento(atual, caminho, assinatura)) return atual
  if (atual) registrados.delete(atual.id)
  const doc: DocPdf = { id: randomUUID(), caminho, assinatura, total: 0, erro: null }
  registrados.set(doc.id, caminho)
  return doc
}

function soltarPdf(doc: DocPdf | null): null {
  if (doc) registrados.delete(doc.id)
  return null
}

/** Antes do `ready`: o esquema precisa ser padrão e seguro para o worker e o fetch do pdf.js. */
export function registrarEsquemaPdf(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: ESQUEMA_PDF, privileges: { standard: true, secure: true, supportFetchAPI: true } }
  ])
}

/** Depois do `ready`: serve só o que `rotaDoPdf` aceita, sempre com a CSP fechada. */
export function servirPdf(): void {
  protocol.handle(ESQUEMA_PDF, async (pedido) => {
    const rota = rotaDoPdf(pedido.url, registrados, PASTA_VISOR_PDF)
    if (!rota) return new Response('', { status: 404 })
    try {
      const resposta = await net.fetch(pathToFileURL(rota.arquivo).href)
      if (!resposta.ok) return new Response('', { status: 404 })
      return new Response(resposta.body, {
        headers: { 'content-type': rota.tipo, 'content-security-policy': CSP_PDF, 'cache-control': 'no-store' }
      })
    } catch {
      // Apagado ou sem acesso: a página fica preta e conta 'falha'.
      return new Response('', { status: 404 })
    }
  })
}

let visor: BrowserWindow | null = null
let paginaImagem = ''
/** O PDF do telão. */
let docVisor: DocPdf | null = null
/** Número da última ordem dada à página do telão; respostas de ordens velhas não contam. */
let pedidoVisor = 0
/** Última ordem que a página respondeu. */
let respondidoVisor = 0
/** Sem resposta da página nesse tempo (travou, PDF enorme quebrado), vale como 'falha'. */
const PRAZO_RESPOSTA_MS = 15_000

interface Alvo {
  lista: string[]
  indice: number
  pagina: number
  preto: boolean
}

let alvo: Alvo | null = null

async function garantirPagina(): Promise<string> {
  if (!paginaImagem) {
    paginaImagem = join(app.getPath('userData'), 'visor.html')
    await writeFile(paginaImagem, PAGINA_IMAGEM, 'utf8')
  }
  return paginaImagem
}

/**
 * O segundo monitor é onde a plateia olha. Sem ele, abrir em tela cheia por
 * cima da tela do operador seria pior que não abrir: ele perde o rundown no
 * meio do evento e ainda tem que descobrir como sair.
 */
function telaDoPublico(): Electron.Display | null {
  const principal = screen.getPrimaryDisplay()
  const outras = screen.getAllDisplays().filter((d) => d.id !== principal.id)
  return outras[0] ?? null
}

function ehPdf(caminho: string): boolean {
  return EXT_PDF.has(extname(caminho).toLowerCase())
}

async function pintar(): Promise<void> {
  if (!visor || !alvo) return
  const caminho = alvo.lista[alvo.indice]

  // Preto é uma página em branco sobre o fundo preto da janela: nada de overlay
  // com opacidade, que ainda deixaria passar um fantasma da imagem.
  if (alvo.preto || !caminho) {
    await carregar(visor, visor.loadURL('about:blank'))
    return
  }

  if (ehPdf(caminho)) {
    // O mesmo arquivo já no ar: muda só o `#`, sem recarregar — a página
    // cancela o desenho anterior e desenha a última ordem.
    const assinatura = await assinaturaDe(caminho)
    if (!visor || visor.isDestroyed() || !alvo) return
    // Durante o `stat` o operador pode ter ido para outro arquivo: quem pinta é a ordem dele.
    if (alvo.lista[alvo.indice] !== caminho || alvo.preto) return
    docVisor = registrarPdf(docVisor, caminho, assinatura)
    pedidoVisor += 1
    const meu = pedidoVisor
    const doc = docVisor
    setTimeout(() => {
      if (pedidoVisor === meu && respondidoVisor !== meu && docVisor === doc) {
        doc.erro = 'falha'
        doc.total = 0
      }
    }, PRAZO_RESPOSTA_MS)
    await carregar(visor, visor.loadURL(urlDaPaginaPdf(docVisor.id, alvo.pagina, meu)), () => pedidoVisor !== meu)
    return
  }

  docVisor = soltarPdf(docVisor)
  const pagina = await garantirPagina()
  if (!visor || visor.isDestroyed()) return
  await carregar(visor, visor.loadFile(pagina, { query: { arquivo: pathToFileURL(caminho).href } }))
}

/**
 * A página do telão respondeu pelo título. Só vale a resposta da última ordem:
 * com cliques rápidos, as do meio foram canceladas e a página que fica é a do
 * contador. Pedida além da última, a página fica na última e diz qual.
 */
function receberTitulo(titulo: string): void {
  const resposta = lerRespostaPdf(titulo)
  if (!resposta || !alvo || !docVisor || resposta.pedido !== pedidoVisor) return
  respondidoVisor = resposta.pedido
  if (resposta.erro) {
    docVisor.erro = resposta.erro
    docVisor.total = 0
    return
  }
  docVisor.erro = null
  docVisor.total = resposta.total
  if (resposta.pagina >= 1) alvo.pagina = resposta.pagina
}

/** O documento do telão, se é ele que está no ar. */
function docNoAr(): DocPdf | null {
  const caminho = alvo?.lista[alvo.indice]
  return docVisor && caminho === docVisor.caminho ? docVisor : null
}

export function estadoVisor(): EstadoVisor {
  const caminho = alvo?.lista[alvo.indice] ?? ''
  const doc = docNoAr()
  return {
    aberto: visor !== null && !visor.isDestroyed(),
    caminho,
    nome: caminho ? basename(caminho) : '',
    ehPdf: caminho ? ehPdf(caminho) : false,
    indice: alvo?.indice ?? 0,
    total: alvo?.lista.length ?? 0,
    pagina: alvo?.pagina ?? 1,
    totalPaginas: doc?.total ?? 0,
    erroPdf: doc?.erro ?? null,
    preto: alvo?.preto ?? false,
    noSegundoMonitor: telaDoPublico() !== null
  }
}

export async function abrirVisor(lista: string[], indice = 0): Promise<EstadoVisor> {
  const arquivos = lista.filter((c) => visorSuporta(c))
  if (arquivos.length === 0) return estadoVisor()

  alvo = { lista: arquivos, indice: Math.min(Math.max(0, indice), arquivos.length - 1), pagina: 1, preto: false }

  if (!visor || visor.isDestroyed()) {
    const tela = telaDoPublico()
    visor = new BrowserWindow({
      ...(tela ? { x: tela.bounds.x, y: tela.bounds.y, width: tela.bounds.width, height: tela.bounds.height } : { width: 1280, height: 720 }),
      backgroundColor: '#000000',
      frame: false,
      fullscreen: tela !== null,
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    })
    visor.setMenuBarVisibility(false)
    travarNavegacao(visor)
    visor.webContents.on('page-title-updated', (_evento, titulo) => receberTitulo(titulo))
    // A página do PDF caiu: o telão fica preto e o operador vê a falha; a
    // próxima ordem carrega tudo de novo (erro pede documento novo).
    visor.webContents.on('render-process-gone', () => {
      if (docVisor) {
        docVisor.erro = 'falha'
        docVisor.total = 0
      }
    })
    visor.on('closed', () => {
      visor = null
      alvo = null
      docVisor = soltarPdf(docVisor)
      fecharOculta()
    })
    visor.once('ready-to-show', () => visor?.showInactive())
  }

  await pintar()
  if (!visor.isVisible()) visor.showInactive()
  return estadoVisor()
}

export async function comandarVisor(comando: ComandoVisor): Promise<EstadoVisor> {
  if (!visor || visor.isDestroyed() || !alvo) return estadoVisor()

  const caminho = alvo.lista[alvo.indice]
  const pdf = caminho ? ehPdf(caminho) : false

  switch (comando) {
    case 'proximo':
      // No PDF o "próximo" é a próxima página; numa sequência de imagens é a
      // próxima imagem. É o mesmo botão porque para o operador é o mesmo gesto.
      if (pdf) {
        // Na última página o próximo não anda. Sem o total ainda (o PDF
        // acabou de abrir), anda; a página do visor segura na última.
        const total = docNoAr()?.total ?? 0
        if (total > 0 && alvo.pagina >= total) return estadoVisor()
        alvo.pagina += 1
      } else if (alvo.indice < alvo.lista.length - 1) alvo.indice += 1
      else return estadoVisor()
      break
    case 'anterior':
      if (pdf) alvo.pagina = Math.max(1, alvo.pagina - 1)
      else if (alvo.indice > 0) alvo.indice -= 1
      else return estadoVisor()
      break
    case 'primeiro':
      if (pdf) alvo.pagina = 1
      else alvo.indice = 0
      break
    case 'preto':
      alvo.preto = !alvo.preto
      break
    case 'fechar':
      fecharVisor()
      return estadoVisor()
  }

  await pintar()
  return estadoVisor()
}

/**
 * Foto do visor para o slide ao vivo da Operação, em ~480 px e JPEG, ou `null`
 * se ele não está aberto. É a própria janela: sai o que o público vê, inclusive
 * o preto, e nada de outras janelas que estejam na mesma tela.
 */
export async function quadroDoVisor(largura: number): Promise<string | null> {
  if (!visor || visor.isDestroyed() || !visor.isVisible()) return null
  const imagem = await visor.webContents.capturePage()
  if (imagem.isEmpty()) return null
  const reduzida = imagem.getSize().width > largura ? imagem.resize({ width: largura, quality: 'good' }) : imagem
  return `data:image/jpeg;base64,${reduzida.toJPEG(70).toString('base64')}`
}

/**
 * A janela que desenha o "próximo": nunca aparece, e tem a proporção da tela do
 * público para o PDF caber igual ao telão. É criada no primeiro pedido,
 * reaproveitada e fechada junto com o visor. Mesmas travas do visor: sem
 * preload, sem IPC, só carrega a URL que o main manda.
 */
let oculta: BrowserWindow | null = null
/** O PDF registrado para a janela escondida (independente do telão). */
let docOculta: DocPdf | null = null
let cargaOculta = 0
const LARGURA_PROXIMO = 480

function janelaOculta(): BrowserWindow {
  if (oculta && !oculta.isDestroyed()) return oculta
  const tela = telaDoPublico() ?? screen.getPrimaryDisplay()
  const largura = 960
  const altura = Math.max(1, Math.round((largura * tela.bounds.height) / Math.max(1, tela.bounds.width)))
  oculta = new BrowserWindow({
    width: largura,
    height: altura,
    show: false,
    frame: false,
    skipTaskbar: true,
    focusable: false,
    backgroundColor: '#000000',
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // Escondida, o Chromium pararia de desenhar; aqui desenhar é o trabalho.
      backgroundThrottling: false
    }
  })
  travarNavegacao(oculta)
  oculta.on('closed', () => {
    oculta = null
  })
  return oculta
}

const espera = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** Antes disto, nem dois quadros iguais provam que o PDF terminou de desenhar. */
const ESPERA_MINIMA_MS = 700
/** Dentro do limite do serviço (5 s), com folga para a última foto. */
const PRAZO_DESENHO_MS = 4000

/**
 * Carrega o próximo na janela escondida e tira a foto. A página não avisa esta
 * janela quando terminou de desenhar, então vale como pronto só depois da
 * espera mínima, com duas fotos seguidas iguais e que não sejam de uma cor só
 * (página ainda em branco ou só o preto). Sem isso até o prazo, devolve a
 * última foto marcada como incompleta: aparece, mas não fica guardada.
 */
async function renderizarProximo(p: Proximo): Promise<Desenho | null> {
  const janela = janelaOculta()
  const inicio = Date.now()
  // PDF: sempre uma carga nova (o `n` muda a URL), para a foto começar do
  // preto e a conferência abaixo não pegar a página anterior parada.
  if (p.pdf) docOculta = registrarPdf(docOculta, p.caminho, await assinaturaDe(p.caminho))
  else docOculta = soltarPdf(docOculta)
  cargaOculta += 1
  const carregou = docOculta
    ? await carregar(janela, janela.loadURL(urlDaPaginaPdf(docOculta.id, p.pagina, cargaOculta, String(cargaOculta))))
    : await carregar(janela, janela.loadFile(await garantirPagina(), { query: { arquivo: pathToFileURL(p.caminho).href } }))
  // Interrompido: outro pedido assumiu a janela.
  if (!carregou) return null

  let anterior: string | null = null
  let ultima: string | null = null
  while (Date.now() - inicio < PRAZO_DESENHO_MS) {
    await espera(250)
    if (janela.isDestroyed()) return null
    const imagem = await janela.webContents.capturePage(undefined, { stayHidden: true })
    if (imagem.isEmpty()) continue
    const reduzida =
      imagem.getSize().width > LARGURA_PROXIMO ? imagem.resize({ width: LARGURA_PROXIMO, quality: 'good' }) : imagem
    const url = `data:image/jpeg;base64,${reduzida.toJPEG(70).toString('base64')}`
    ultima = url
    const { width, height } = reduzida.getSize()
    if (quadroUniforme(reduzida.toBitmap(), width, height)) {
      anterior = null
      continue
    }
    if (url === anterior && Date.now() - inicio >= ESPERA_MINIMA_MS) return { url, completo: true }
    anterior = url
  }
  return ultima ? { url: ultima, completo: false } : null
}

let avisouCarga = false

/**
 * Espera a navegação sem deixar a promessa rejeitada solta. Dois cliques
 * rápidos em próximo/anterior interrompem a carga anterior (ERR_ABORTED): é o
 * esperado e devolve `false`. No PDF, quando só o `#` muda, a ordem atropelada
 * vem como ERR_FAILED: se `atropelada()` diz que já há ordem mais nova, também
 * conta como interrompida. Outra falha vai uma vez para o log e segue — a
 * janela ainda pode mostrar alguma coisa, e o operador não fica travado.
 */
async function carregar(janela: BrowserWindow, carga: Promise<void>, atropelada?: () => boolean): Promise<boolean> {
  try {
    await carga
    return true
  } catch (e) {
    const codigo = (e as { code?: string }).code
    if (codigo === 'ERR_ABORTED' || janela.isDestroyed()) return false
    if (atropelada?.()) return false
    if (!avisouCarga) {
      avisouCarga = true
      console.warn('Visor: a carga falhou.', codigo ?? e)
    }
    return true
  }
}

/**
 * As duas janelas do visor só mostram o que o main manda: nenhuma janela nova
 * (window.open, link com alvo) e nenhuma navegação pedida pela página (um link
 * dentro do PDF levaria o telão para um site). `loadURL` do main não passa por
 * `will-navigate`, então as viradas de página continuam valendo.
 */
function travarNavegacao(janela: BrowserWindow): void {
  janela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  janela.webContents.on('will-navigate', (evento) => evento.preventDefault())
}

const servicoProximo = criarQuadroProximo({
  proximo: () => {
    if (!visor || visor.isDestroyed()) return null
    const p = proximoDoAlvo(alvo, ehPdf)
    // Na última página do PDF não há próximo; num PDF que não abriu, também não.
    const doc = docNoAr()
    if (p?.pdf && p.caminho === doc?.caminho && (doc.erro !== null || (doc.total > 0 && p.pagina > doc.total))) {
      return null
    }
    return p
  },
  renderizar: renderizarProximo
})

/**
 * Foto do que entra se o operador apertar "próximo", ou `null` se não há
 * (visor fechado, última imagem da sequência) ou não deu para desenhar.
 */
export function quadroProximo(): Promise<{ url: string } | null> {
  return servicoProximo.pedir()
}

function fecharOculta(): void {
  servicoProximo.esquecer()
  docOculta = soltarPdf(docOculta)
  if (oculta && !oculta.isDestroyed()) oculta.destroy()
  oculta = null
}

export function fecharVisor(): void {
  if (visor && !visor.isDestroyed()) visor.destroy()
  visor = null
  alvo = null
  docVisor = soltarPdf(docVisor)
  fecharOculta()
}
