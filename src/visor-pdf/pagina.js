/**
 * A página que desenha o PDF no telão (e, escondida, o "próximo").
 *
 * Roda sem preload e sem IPC. O main manda pelo `#` da URL
 * (`#pagina=N&pedido=K`) e ouve pelo título da janela, que vira um JSON:
 * `{ pedido, pagina, total, erro? }`. O `pedido` é o número que o main deu a
 * cada ordem; com ele o main sabe se a resposta é da última ordem ou de uma que
 * já ficou para trás.
 *
 * O PDF e o pdf.js chegam pelo protocolo `visorpdf://`, que só entrega o que
 * está na lista dele e o PDF registrado para esta janela (`?doc=<id>`).
 *
 * Com `preparo` na URL a janela não desenha na tela: só carrega o PDF e espera
 * o main chamar `prepararPagina`. Com `p=<id>`, a tela usa a imagem já
 * preparada da página e só desenha na hora se ela não existir ou não abrir.
 */
import * as pdfjs from './pdf.min.mjs'

pdfjs.GlobalWorkerOptions.workerSrc = './pdf.worker.min.mjs'

const consulta = new URLSearchParams(location.search)
const preparando = consulta.has('preparo')
const pronta = consulta.get('p')

// Nas janelas escondidas (a do "próximo", com `n` na URL, e a do preparo) o
// requestAnimationFrame roda perto de uma vez por segundo, e o pdf.js desenha em
// passos dele: a página demorava segundos para ficar pronta.
if (consulta.has('n') || preparando) window.requestAnimationFrame = (f) => setTimeout(f, 0)

// Na leitura da capa e do pré-voo (`a` na URL) a resposta leva também o tamanho
// da página sem girar e o giro (o main faz a conta), a caixa do desenho na
// janela (para a foto da capa) e a data de criação, como o PDF a escreve.
const analise = consulta.has('a')
let criado = ''

let documento = null
/** O desenho em andamento: cancelado quando chega outra ordem. */
let tarefa = null
/** Conta as ordens; um desenho só vai para a tela se ainda for o da última. */
let vez = 0

function lerHash() {
  const p = new URLSearchParams(location.hash.slice(1))
  return {
    pagina: Number.parseInt(p.get('pagina') ?? '', 10) || 1,
    pedido: Number.parseInt(p.get('pedido') ?? '', 10) || 0
  }
}

function responder(resposta) {
  document.title = JSON.stringify(resposta)
}

/** Telão preto e o motivo para o main: 'senha' ou 'falha'. */
function falhar(erro) {
  vez += 1
  if (tarefa) tarefa.cancel()
  tarefa = null
  document.querySelector('canvas')?.remove()
  responder({ pedido: lerHash().pedido, pagina: 0, total: 0, erro })
}

/** A imagem preparada da página, num canvas que cabe na janela; `null` se não há ou não abre. */
async function imagemPronta(numero) {
  if (!pronta) return null
  try {
    const resposta = await fetch(`pronta/${encodeURIComponent(pronta)}/${numero}.jpg`)
    if (!resposta.ok) return null
    const imagem = await createImageBitmap(await resposta.blob())
    const tela = document.createElement('canvas')
    tela.width = imagem.width
    tela.height = imagem.height
    tela.getContext('2d').drawImage(imagem, 0, 0)
    imagem.close()
    const escala = Math.min(window.innerWidth / tela.width, window.innerHeight / tela.height)
    tela.style.width = `${tela.width * escala}px`
    tela.style.height = `${tela.height * escala}px`
    tela.dataset.pronta = '1'
    return tela
  } catch {
    return null
  }
}

/** Desenha a página num canvas novo que cabe na janela; `null` se outra ordem chegou. */
async function desenharNaHora(pagina, minha) {
  // Cabe inteira na janela, desenhada em pixels físicos da tela.
  const proporcao = window.devicePixelRatio || 1
  const base = pagina.getViewport({ scale: 1 })
  const escala = Math.min(window.innerWidth / base.width, window.innerHeight / base.height)
  const vista = pagina.getViewport({ scale: escala * proporcao })

  const tela = document.createElement('canvas')
  tela.width = Math.floor(vista.width)
  tela.height = Math.floor(vista.height)
  tela.style.width = `${tela.width / proporcao}px`
  tela.style.height = `${tela.height / proporcao}px`

  const esta = pagina.render({ canvasContext: tela.getContext('2d'), viewport: vista })
  tarefa = esta
  await esta.promise
  if (tarefa === esta) tarefa = null
  return minha === vez ? tela : null
}

/**
 * Para o preparo: a página desenhada para caber em `largura` x `altura` pixels,
 * em JPEG (base64). Erro vai na resposta: o motivo de uma exceção se perde no
 * caminho até o main.
 */
globalThis.prepararPagina = async (numero, largura, altura) => {
  try {
    const doc = await carregando
    const pagina = await doc.getPage(numero)
    const base = pagina.getViewport({ scale: 1 })
    const vista = pagina.getViewport({ scale: Math.min(largura / base.width, altura / base.height) })
    const tela = document.createElement('canvas')
    tela.width = Math.floor(vista.width)
    tela.height = Math.floor(vista.height)
    await pagina.render({ canvasContext: tela.getContext('2d'), viewport: vista }).promise
    const jpeg = tela.toDataURL('image/jpeg', 0.92).split(',')[1]
    pagina.cleanup()
    return jpeg ? { jpeg, total: doc.numPages } : { erro: 'falha' }
  } catch (e) {
    return { erro: e?.name === 'PasswordException' ? 'senha' : 'falha' }
  }
}

async function desenhar() {
  if (!documento) return
  const minha = ++vez
  if (tarefa) {
    tarefa.cancel()
    tarefa = null
  }
  const { pagina: pedida, pedido } = lerHash()
  // Pedida além da última, fica na última; o main sabe pelo título.
  const total = documento.numPages
  const numero = Math.min(Math.max(1, pedida), total)
  try {
    const pagina = await documento.getPage(numero)
    if (minha !== vez) return

    // A tela nova só troca no fim: a anterior fica no ar até lá, sem piscar
    // preto entre uma página e outra.
    const tela = (await imagemPronta(numero)) ?? (minha === vez ? await desenharNaHora(pagina, minha) : null)
    if (!tela || minha !== vez) return

    const atual = document.querySelector('canvas')
    if (atual) atual.replaceWith(tela)
    else document.body.append(tela)
    if (analise) {
      const [x1, y1, x2, y2] = pagina.view
      const caixa = tela.getBoundingClientRect()
      responder({
        pedido,
        pagina: numero,
        total,
        largura: Math.abs(x2 - x1),
        altura: Math.abs(y2 - y1),
        giro: pagina.rotate,
        caixa: [caixa.x, caixa.y, caixa.width, caixa.height],
        criado
      })
      return
    }
    responder({ pedido, pagina: numero, total })
  } catch (e) {
    // Cancelado por uma ordem mais nova: quem responde é ela.
    if (minha !== vez || e?.name === 'RenderingCancelledException') return
    falhar('falha')
  }
}

if (!preparando) {
  window.addEventListener('hashchange', () => void desenhar())
  window.addEventListener('resize', () => void desenhar())
}

const carregando = (async () => {
  const id = consulta.get('doc')
  if (!id) throw new Error('Sem PDF registrado.')
  return pdfjs.getDocument({
    url: `doc/${encodeURIComponent(id)}.pdf`,
    isEvalSupported: false,
    cMapUrl: 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: 'standard_fonts/'
  }).promise
})()

try {
  documento = await carregando
  if (analise) {
    const dados = await documento.getMetadata().catch(() => null)
    const data = dados?.info?.CreationDate
    criado = typeof data === 'string' ? data.slice(0, 64) : ''
  }
  if (!preparando) await desenhar()
} catch (e) {
  falhar(e?.name === 'PasswordException' ? 'senha' : 'falha')
}
