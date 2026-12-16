import { app, BrowserWindow, net, protocol, screen } from 'electron'
import { randomUUID } from 'node:crypto'
import { statSync } from 'node:fs'
import { stat, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { ComandoVisor, EstadoVisor } from '../comum/tipos.js'
import { CSP_PDF, ESQUEMA_PDF, lerAnalisePdf, lerRespostaPdf, mesmoDocumento, rotaDoPdf, urlDaPaginaPdf, urlDePreparo, type AnalisePdf, type RespostaPdf } from './protocoloPdf.js'
import { criarQuadroProximo, proximoDoAlvo, quadroUniforme, type Desenho, type Proximo } from './proximoVisor.js'
import { tamanhoDaTela } from './avisoDePreparo.js'
import { criarDesenhista, type JanelaDePreparo } from './janelaDePreparo.js'
import type { Preparador } from './preparoPdf.js'
import { dataDoPdf, tamanhoGirado, type ErroPdf, type ResultadoLeituraPdf } from './analisePdf.js'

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

/** A mesma assinatura, sem espera, para a chave do "próximo". */
function versaoNoDisco(caminho: string): string {
  try {
    const s = statSync(caminho)
    return `${s.mtimeMs}:${s.size}`
  } catch {
    return ''
  }
}

/**
 * O PDF registrado para a janela. Outro caminho, o arquivo trocado no disco ou
 * um erro anterior ganham outro id — e a página recarrega e lê de novo.
 */
function registrarPdf(atual: DocPdf | null, caminho: string, assinatura: string | null): DocPdf {
  if (atual && mesmoDocumento(atual, caminho, assinatura)) return atual
  soltarPdf(atual)
  const doc: DocPdf = { id: randomUUID(), caminho, assinatura, total: 0, erro: null }
  registrados.set(doc.id, caminho)
  return doc
}

/** id do PDF na URL → pasta das imagens preparadas dele, quando há. */
const pastasProntas = new Map<string, string>()

/** Quem prepara as imagens (criado em index.ts). */
let preparador: Preparador | null = null

export function usarPreparador(p: Preparador): void {
  preparador = p
}

/** O tamanho das imagens preparadas: o da tela do público. */
export function tamanhoDoTelao(): { largura: number; altura: number } {
  return tamanhoDaTela(telaDoPublico())
}

/**
 * Liga o documento à pasta das imagens dele, se há. A URL leva o id sempre:
 * ela não muda quando o preparo começa no meio, e a página não recarrega.
 */
function registrarPasta(doc: DocPdf): void {
  const dir = doc.assinatura && preparador?.pastaPronta(doc.caminho, doc.assinatura, tamanhoDoTelao())
  if (dir) pastasProntas.set(doc.id, dir)
  else pastasProntas.delete(doc.id)
}

function soltarPdf(doc: DocPdf | null): null {
  if (doc) {
    registrados.delete(doc.id)
    pastasProntas.delete(doc.id)
  }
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
    const rota = rotaDoPdf(pedido.url, registrados, PASTA_VISOR_PDF, pastasProntas)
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

/** Depois de um comando do telão o preparo espera: o show vem primeiro. */
const PAUSA_APOS_COMANDO_MS = 3000

interface Alvo {
  lista: string[]
  indice: number
  pagina: number
  preto: boolean
}

let alvo: Alvo | null = null
/** Quando o operador pôs este conteúdo no telão (o passador decide por isso). */
let abertoEm = 0
/** Tecla apertada com a janela do telão em foco. */
let aoTeclarNoTelao: ((tecla: string) => void) | null = null

export function visorDesde(): number | null {
  return visor && !visor.isDestroyed() && alvo ? abertoEm : null
}

export function definirTeclaDoTelao(fn: (tecla: string) => void): void {
  aoTeclarNoTelao = fn
}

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
    registrarPasta(docVisor)
    pedidoVisor += 1
    const meu = pedidoVisor
    const doc = docVisor
    setTimeout(() => {
      if (pedidoVisor === meu && respondidoVisor !== meu && docVisor === doc) {
        doc.erro = 'falha'
        doc.total = 0
      }
    }, PRAZO_RESPOSTA_MS)
    await carregar(visor, visor.loadURL(urlDaPaginaPdf(docVisor.id, alvo.pagina, meu, '', false, docVisor.id)), () => pedidoVisor !== meu)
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
    documento: doc?.id ?? '',
    preto: alvo?.preto ?? false,
    noSegundoMonitor: telaDoPublico() !== null
  }
}

export async function abrirVisor(lista: string[], indice = 0): Promise<EstadoVisor> {
  const arquivos = lista.filter((c) => visorSuporta(c))
  if (arquivos.length === 0) return estadoVisor()
  preparador?.pausar(PAUSA_APOS_COMANDO_MS)
  abertoEm = Date.now()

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
    visor.webContents.on('before-input-event', (evento, tecla) => {
      if (tecla.type !== 'keyDown' || tecla.isAutoRepeat || tecla.control || tecla.alt || tecla.meta) return
      evento.preventDefault()
      aoTeclarNoTelao?.(tecla.key)
    })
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
  preparador?.pausar(PAUSA_APOS_COMANDO_MS)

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
        const doc = docNoAr()
        if (doc && total > 0 && alvo.pagina >= total) {
          // Trocado no disco por um mais longo: anda, e o `pintar` relê.
          const assinatura = await assinaturaDe(caminho)
          const mudou = assinatura !== null && assinatura !== doc.assinatura
          if (!mudou || !alvo || alvo.lista[alvo.indice] !== caminho) return estadoVisor()
        }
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

/** Antes disto, nem dois quadros iguais provam que a imagem terminou de desenhar. */
const ESPERA_MINIMA_MS = 700
/** Dentro do limite do serviço (5 s), com folga para a última foto. */
const PRAZO_DESENHO_MS = 4000
/** Depois que a página do PDF avisou: tempo para o desenho chegar à foto. */
const PRAZO_FOTO_PDF_MS = 1000

interface Foto {
  url: string
  /** Uma cor só: nada desenhado ainda, ou uma página em branco. */
  uniforme: boolean
}

async function fotografar(janela: BrowserWindow): Promise<Foto | null> {
  if (janela.isDestroyed()) return null
  const imagem = await janela.webContents.capturePage(undefined, { stayHidden: true })
  if (imagem.isEmpty()) return null
  const reduzida =
    imagem.getSize().width > LARGURA_PROXIMO ? imagem.resize({ width: LARGURA_PROXIMO, quality: 'good' }) : imagem
  const { width, height } = reduzida.getSize()
  return {
    url: `data:image/jpeg;base64,${reduzida.toJPEG(70).toString('base64')}`,
    uniforme: quadroUniforme(reduzida.toBitmap(), width, height)
  }
}

/**
 * O PDF na janela escondida: a página avisa pelo título quando terminou de
 * desenhar. Sem resposta no prazo, com erro, ou pedida além da última página,
 * fica sem prévia.
 */
async function renderizarPdf(janela: BrowserWindow, p: Proximo): Promise<Desenho | null> {
  // Sempre uma carga nova (o `n` muda a URL), para a foto começar do preto e
  // não pegar a página anterior parada.
  const assinatura = await assinaturaDe(p.caminho)
  // Visor fechado durante o `stat`: registrar agora deixaria o PDF preso.
  if (janela.isDestroyed()) return null
  docOculta = registrarPdf(docOculta, p.caminho, assinatura)
  registrarPasta(docOculta)
  cargaOculta += 1
  const pedido = cargaOculta
  let ouvir: (evento: unknown, titulo: string) => void = () => {}
  let relogio: ReturnType<typeof setTimeout> | undefined
  const resposta = new Promise<RespostaPdf | null>((resolve) => {
    ouvir = (_evento, titulo) => {
      const r = lerRespostaPdf(titulo)
      if (r?.pedido === pedido) resolve(r)
    }
    relogio = setTimeout(() => resolve(null), PRAZO_DESENHO_MS)
  })
  janela.webContents.on('page-title-updated', ouvir)
  try {
    const url = urlDaPaginaPdf(docOculta.id, p.pagina, pedido, String(pedido), false, docOculta.id)
    // Interrompido: outro pedido assumiu a janela.
    if (!(await carregar(janela, janela.loadURL(url)))) return null
    const r = await resposta
    if (!r || r.erro || r.pagina !== p.pagina || pedido !== cargaOculta) return null
  } finally {
    clearTimeout(relogio)
    if (!janela.isDestroyed()) janela.webContents.removeListener('page-title-updated', ouvir)
  }

  const inicio = Date.now()
  let ultima: Foto | null = null
  while (Date.now() - inicio < PRAZO_FOTO_PDF_MS) {
    await espera(100)
    ultima = (await fotografar(janela)) ?? ultima
    if (ultima && !ultima.uniforme) return { url: ultima.url, completo: true }
  }
  // Página em branco de verdade: aparece, mas não fica guardada.
  return ultima ? { url: ultima.url, completo: false } : null
}

/**
 * Carrega o próximo na janela escondida e tira a foto. A página das imagens não
 * avisa quando terminou de desenhar, então vale como pronto só depois da espera
 * mínima, com duas fotos seguidas iguais e que não sejam de uma cor só. Sem
 * isso até o prazo, devolve a última foto marcada como incompleta: aparece, mas
 * não fica guardada.
 */
async function renderizarProximo(p: Proximo): Promise<Desenho | null> {
  const janela = janelaOculta()
  if (p.pdf) return renderizarPdf(janela, p)

  const inicio = Date.now()
  docOculta = soltarPdf(docOculta)
  const pagina = await garantirPagina()
  const carga = janela.loadFile(pagina, { query: { arquivo: pathToFileURL(p.caminho).href } })
  // Interrompido: outro pedido assumiu a janela.
  if (!(await carregar(janela, carga))) return null

  let anterior: string | null = null
  let ultima: string | null = null
  while (Date.now() - inicio < PRAZO_DESENHO_MS) {
    await espera(250)
    if (janela.isDestroyed()) return null
    const foto = await fotografar(janela)
    if (!foto) continue
    ultima = foto.url
    if (foto.uniforme) {
      anterior = null
      continue
    }
    if (foto.url === anterior && Date.now() - inicio >= ESPERA_MINIMA_MS) return { url: foto.url, completo: true }
    anterior = foto.url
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
    const doc = docNoAr()
    const p = proximoDoAlvo(alvo, ehPdf, doc?.total ?? 0)
    // Num PDF que não abriu também não há próximo.
    if (p?.pdf && p.caminho === doc?.caminho && doc.erro !== null) return null
    return p && { ...p, versao: versaoNoDisco(p.caminho) }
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

/**
 * Capa e pré-voo do PDF: a mesma página do visor, numa janela escondida própria
 * (uma por leitura, destruída no fim), desenha a página 1 e responde páginas,
 * tamanho, giro e data. A foto da capa é só da área da página. Tudo dentro de
 * `PRAZO_LEITURA_MS`; passou disso, é "prazo" (lê de novo outra vez). Quem garante uma leitura
 * por vez é o leitor de `analisePdf.ts`.
 */
const PRAZO_LEITURA_MS = 10_000

/** A janela da leitura em andamento, para fechar junto com o app. */
let leitora: BrowserWindow | null = null
/** O app está saindo: nenhuma janela nova de leitura. */
let encerrado = false

/**
 * A janela escondida que desenha as imagens do preparo: uma por documento, com
 * as mesmas travas das outras. O prazo e a reciclagem são do desenhista.
 */
function abrirJanelaDePreparo(caminho: string): JanelaDePreparo {
  const id = randomUUID()
  const janela = new BrowserWindow({
    width: 960,
    height: 540,
    show: false,
    frame: false,
    skipTaskbar: true,
    focusable: false,
    backgroundColor: '#000000',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  })
  registrados.set(id, caminho)
  travarNavegacao(janela)
  const morta = new Promise<void>((resolve) => {
    janela.webContents.on('render-process-gone', () => resolve())
    janela.on('closed', () => {
      registrados.delete(id)
      resolve()
    })
  })
  const carga = janela.loadURL(urlDePreparo(id))
  // Quem vê a falha da carga é o `executar`; sem isto ela ficaria solta.
  carga.catch(() => undefined)
  return {
    executar: async (pagina, largura, altura) => {
      await carga
      return janela.webContents.executeJavaScript(`prepararPagina(${pagina}, ${largura}, ${altura})`)
    },
    aoAvisar: (cb) => janela.webContents.on('console-message', (_evento, _nivel, mensagem) => cb(mensagem)),
    morta,
    fechar: () => {
      registrados.delete(id)
      if (!janela.isDestroyed()) janela.destroy()
    }
  }
}

const desenhista = criarDesenhista(abrirJanelaDePreparo)
export const desenharPaginaPreparada = desenhista.desenhar
export const encerrarPaginaPreparada = desenhista.encerrarDocumento

/**
 * Fecha as janelas escondidas e não abre outra: elas não podem segurar o app
 * aberto depois que o operador fechou a janela dele.
 */
export function encerrarLeituras(): void {
  encerrado = true
  // O preparador primeiro: a janela fechada no meio não pode virar página com falha.
  preparador?.encerrar()
  desenhista.encerrar()
  if (leitora && !leitora.isDestroyed()) leitora.destroy()
  leitora = null
}

export async function lerPdfEscondido(caminho: string, larguraCapa: number): Promise<ResultadoLeituraPdf> {
  // Saindo: "prazo" para não ficar guardado como falha.
  if (encerrado) return { erro: 'prazo' }
  const limite = Date.now() + PRAZO_LEITURA_MS
  let id = ''
  let janela: BrowserWindow | null = null
  let relogio: ReturnType<typeof setTimeout> | undefined
  try {
    id = randomUUID()
    registrados.set(id, caminho)
    janela = new BrowserWindow({
      width: 960,
      height: 540,
      useContentSize: true,
      show: false,
      frame: false,
      skipTaskbar: true,
      focusable: false,
      backgroundColor: '#000000',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
    })
    leitora = janela
    travarNavegacao(janela)
    const atual = janela
    const resposta = new Promise<AnalisePdf | ErroPdf | 'prazo'>((resolve) => {
      atual.webContents.on('page-title-updated', (_evento, titulo) => {
        const r = lerRespostaPdf(titulo)
        if (!r || r.pedido !== 1) return
        resolve(r.erro ?? lerAnalisePdf(titulo) ?? 'falha')
      })
      atual.webContents.on('render-process-gone', () => resolve('falha'))
      // Fechada no meio (o app saindo): não é defeito do PDF.
      atual.on('closed', () => resolve('prazo'))
      relogio = setTimeout(() => resolve('prazo'), PRAZO_LEITURA_MS)
    })
    // A falha da carga aparece como título de erro ou como prazo estourado.
    atual.loadURL(urlDaPaginaPdf(id, 1, 1, '1', true)).catch(() => undefined)
    const r = await resposta
    if (typeof r === 'string') return { erro: r }
    const { largura, altura } = tamanhoGirado(r.largura, r.altura, r.giro)
    // Os dados já lidos valem mesmo se a foto falhar ou travar.
    const capa = await fotoDaCapa(atual, r.caixa, larguraCapa, limite).catch(() => null)
    return { total: r.total, largura, altura, criadoEm: dataDoPdf(r.criado), capa }
  } finally {
    clearTimeout(relogio)
    if (id) registrados.delete(id)
    if (janela && !janela.isDestroyed()) janela.destroy()
    if (leitora === janela) leitora = null
  }
}

/** A promessa, ou `null` se ela não chegar até `limite`. */
function ate<T>(promessa: Promise<T>, limite: number): Promise<T | null> {
  let relogio: ReturnType<typeof setTimeout> | undefined
  const prazo = new Promise<null>((r) => (relogio = setTimeout(() => r(null), Math.max(0, limite - Date.now()))))
  return Promise.race([promessa, prazo]).finally(() => clearTimeout(relogio))
}

/**
 * Foto da página desenhada, recortada na caixa dela. Espera até 1 s pelo
 * desenho chegar à foto; uma página em branco de verdade também vale como capa.
 * Uma captura que não volta até o limite da leitura conta como sem capa.
 */
async function fotoDaCapa(
  janela: BrowserWindow,
  [x, y, w, h]: [number, number, number, number],
  largura: number,
  limite: number
): Promise<Buffer | null> {
  const area = { x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)), width: Math.round(w), height: Math.round(h) }
  if (area.width < 1 || area.height < 1) return null
  const fim = Math.min(limite, Date.now() + PRAZO_FOTO_PDF_MS)
  let ultima: Electron.NativeImage | null = null
  while (Date.now() < fim && !janela.isDestroyed()) {
    await espera(100)
    if (janela.isDestroyed()) break
    const imagem = await ate(janela.webContents.capturePage(area, { stayHidden: true }), limite)
    if (!imagem) break
    if (imagem.isEmpty()) continue
    ultima = imagem.getSize().width > largura ? imagem.resize({ width: largura, quality: 'good' }) : imagem
    const { width, height } = ultima.getSize()
    if (!quadroUniforme(ultima.toBitmap(), width, height)) break
  }
  return ultima ? ultima.toJPEG(80) : null
}
