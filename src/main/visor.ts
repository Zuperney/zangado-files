import { app, BrowserWindow, screen } from 'electron'
import { writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { ComandoVisor, EstadoVisor } from '../comum/tipos.js'
import { criarQuadroProximo, proximoDoAlvo, type Proximo } from './proximoVisor.js'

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

let visor: BrowserWindow | null = null
let paginaImagem = ''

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
    await visor.loadURL('about:blank')
    return
  }

  if (ehPdf(caminho)) {
    // A barra de ferramentas do leitor de PDF do Chromium não pode aparecer na
    // tela do público, e `page` é o que faz a página virar: o leitor é uma
    // origem interna e fechada, sem script nosso lá dentro. Cada virada é uma
    // navegação — determinística, e o número da página é nosso, não um palpite.
    await visor.loadURL(urlDoPdf(caminho, alvo.pagina))
    return
  }

  await visor.loadFile(await garantirPagina(), {
    query: { arquivo: pathToFileURL(caminho).href }
  })
}

/**
 * O `?pagina=` não chega ao leitor; está ali para cada página ser outra URL.
 * Se só o `#page=` mudasse, a navegação ficaria no mesmo documento e o leitor
 * do Chromium continuaria parado na página antiga.
 */
function urlDoPdf(caminho: string, pagina: number): string {
  return `${pathToFileURL(caminho).href}?pagina=${pagina}#toolbar=0&navpanes=0&view=Fit&page=${pagina}`
}

export function estadoVisor(): EstadoVisor {
  const caminho = alvo?.lista[alvo.indice] ?? ''
  return {
    aberto: visor !== null && !visor.isDestroyed(),
    caminho,
    nome: caminho ? basename(caminho) : '',
    ehPdf: caminho ? ehPdf(caminho) : false,
    indice: alvo?.indice ?? 0,
    total: alvo?.lista.length ?? 0,
    pagina: alvo?.pagina ?? 1,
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
        nodeIntegration: false,
        // O leitor de PDF do Chromium é um plugin interno; sem isto o arquivo
        // seria oferecido para download em vez de exibido.
        plugins: true
      }
    })
    visor.setMenuBarVisibility(false)
    visor.on('closed', () => {
      visor = null
      alvo = null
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
      if (pdf) alvo.pagina += 1
      else if (alvo.indice < alvo.lista.length - 1) alvo.indice += 1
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
      plugins: true,
      // Escondida, o Chromium pararia de desenhar; aqui desenhar é o trabalho.
      backgroundThrottling: false
    }
  })
  oculta.on('closed', () => {
    oculta = null
  })
  return oculta
}

const espera = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/**
 * Carrega o próximo na janela escondida e tira a foto. O leitor de PDF não
 * avisa quando terminou de desenhar, então a foto se repete até duas seguidas
 * saírem iguais (ou acabarem as tentativas, e vale a última).
 */
async function renderizarProximo(p: Proximo): Promise<string | null> {
  const janela = janelaOculta()
  if (p.pdf) await janela.loadURL(urlDoPdf(p.caminho, p.pagina))
  else await janela.loadFile(await garantirPagina(), { query: { arquivo: pathToFileURL(p.caminho).href } })

  let anterior: string | null = null
  for (let tentativa = 0; tentativa < 8; tentativa++) {
    await espera(tentativa === 0 ? 300 : 250)
    if (janela.isDestroyed()) return null
    const imagem = await janela.webContents.capturePage(undefined, { stayHidden: true })
    if (imagem.isEmpty()) continue
    const reduzida =
      imagem.getSize().width > LARGURA_PROXIMO ? imagem.resize({ width: LARGURA_PROXIMO, quality: 'good' }) : imagem
    const url = `data:image/jpeg;base64,${reduzida.toJPEG(70).toString('base64')}`
    if (url === anterior) return url
    anterior = url
  }
  return anterior
}

const servicoProximo = criarQuadroProximo({
  proximo: () => (visor && !visor.isDestroyed() ? proximoDoAlvo(alvo, ehPdf) : null),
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
  if (oculta && !oculta.isDestroyed()) oculta.destroy()
  oculta = null
}

export function fecharVisor(): void {
  if (visor && !visor.isDestroyed()) visor.destroy()
  visor = null
  alvo = null
  fecharOculta()
}
