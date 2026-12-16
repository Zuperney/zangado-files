import { join } from 'node:path'

/**
 * O que o protocolo `visorpdf://` entrega à página que desenha o PDF.
 *
 * A página roda numa janela sem preload e sem IPC, e tudo o que ela pode ler
 * passa por aqui: os arquivos da lista fixa (a página, o pdf.js, as tabelas de
 * caracteres e as fontes padrão) e o PDF que o main registrou. Nada de caminho
 * montado a partir da URL: o nome pedido é comparado com a lista, e o PDF é
 * procurado pelo id, nunca pelo caminho.
 *
 * Não importa `electron`: os testes rodam no Node puro.
 */

export const ESQUEMA_PDF = 'visorpdf'
/** O "host" das URLs do protocolo: `visorpdf://pdf/index.html`. */
export const HOST_PDF = 'pdf'

/**
 * A regra de segurança da página, no cabeçalho e no `<meta>` dela (o teste
 * confere que são iguais). `'wasm-unsafe-eval'` existe para o decodificador de
 * imagens JPEG2000 do pdf.js, que é WebAssembly: sem isso a imagem some sem
 * aviso. Não libera `eval` nem script de fora.
 */
export const CSP_PDF =
  "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:"

const FIXOS: Record<string, string> = {
  'index.html': 'text/html; charset=utf-8',
  'pagina.js': 'text/javascript; charset=utf-8',
  'pdf.min.mjs': 'text/javascript; charset=utf-8',
  'pdf.worker.min.mjs': 'text/javascript; charset=utf-8'
}

/** Pastas do pdf.js com muitos arquivos: só nomes simples, sem barra e sem começar com ponto. */
const PASTAS = new Set(['cmaps', 'standard_fonts'])
const NOME_SIMPLES = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/

/** Id do PDF registrado: o que o main gera (UUID), nada mais. */
const ID_DOC = /^[A-Za-z0-9-]{1,64}$/

/** Imagem de página preparada: `<n>.jpg`, com n a partir de 1. */
const IMAGEM_PRONTA = /^[1-9]\d{0,5}\.jpg$/

/**
 * Arquivo e tipo para uma URL do protocolo, ou `null` se ela não pode ser
 * entregue. `registrados` liga o id da URL (`doc/<id>.pdf`) ao caminho do PDF;
 * `base` é a pasta copiada no build (`out/visor-pdf`); `pastas` liga o id de
 * `pronta/<id>/<n>.jpg` à pasta das imagens preparadas.
 */
export function rotaDoPdf(
  url: string,
  registrados: ReadonlyMap<string, string>,
  base: string,
  pastas?: ReadonlyMap<string, string>
): { arquivo: string; tipo: string } | null {
  let endereco: URL
  try {
    endereco = new URL(url)
  } catch {
    return null
  }
  if (endereco.protocol !== `${ESQUEMA_PDF}:` || endereco.hostname !== HOST_PDF) return null

  // O caminho cru, sem decodificar: um `%` (como em `%2e%2e` ou `%2f`) já é
  // motivo para recusar — nenhum nome da lista precisa dele.
  const caminho = endereco.pathname
  if (caminho.includes('%') || caminho.includes('\\')) return null
  const partes = caminho.split('/').slice(1)

  if (partes.length === 1) {
    const nome = partes[0]
    const tipo = Object.hasOwn(FIXOS, nome) ? FIXOS[nome] : undefined
    return tipo ? { arquivo: join(base, nome), tipo } : null
  }

  if (partes.length === 3 && partes[0] === 'pronta') {
    const [, id, nome] = partes
    if (!ID_DOC.test(id) || !IMAGEM_PRONTA.test(nome)) return null
    const dir = pastas?.get(id)
    return dir ? { arquivo: join(dir, nome), tipo: 'image/jpeg' } : null
  }

  if (partes.length !== 2) return null
  const [pasta, nome] = partes
  if (!NOME_SIMPLES.test(nome) || nome.includes('..')) return null

  if (pasta === 'doc') {
    if (!nome.endsWith('.pdf')) return null
    const id = nome.slice(0, -'.pdf'.length)
    if (!ID_DOC.test(id)) return null
    const arquivo = registrados.get(id)
    return arquivo ? { arquivo, tipo: 'application/pdf' } : null
  }

  if (PASTAS.has(pasta)) return { arquivo: join(base, pasta, nome), tipo: 'application/octet-stream' }
  return null
}

/** O que a página responde pelo título da janela depois de cada ordem. */
export interface RespostaPdf {
  pedido: number
  /** Página que ficou na tela; 0 quando deu erro. */
  pagina: number
  total: number
  erro?: 'senha' | 'falha'
}

/** Lê o título da página do PDF; `null` se não é uma resposta dela. */
export function lerRespostaPdf(titulo: string): RespostaPdf | null {
  let r: unknown
  try {
    r = JSON.parse(titulo)
  } catch {
    return null
  }
  if (!r || typeof r !== 'object') return null
  const { pedido, pagina, total, erro } = r as Record<string, unknown>
  const inteiro = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0
  if (!inteiro(pedido) || !inteiro(pagina) || !inteiro(total)) return null
  if (erro !== undefined && erro !== 'senha' && erro !== 'falha') return null
  return erro ? { pedido, pagina, total, erro } : { pedido, pagina, total }
}

/**
 * URL da página do PDF: o documento na query, a página e o pedido no `#`.
 * `analise`: a página responde também tamanho, giro, caixa e data (capa e pré-voo).
 * `pronta`: id da pasta de imagens preparadas deste documento.
 */
export function urlDaPaginaPdf(
  id: string,
  pagina: number,
  pedido: number,
  extra = '',
  analise = false,
  pronta?: string
): string {
  const consulta = new URLSearchParams({ doc: id })
  if (extra) consulta.set('n', extra)
  if (analise) consulta.set('a', '1')
  if (pronta) consulta.set('p', pronta)
  return `${ESQUEMA_PDF}://${HOST_PDF}/index.html?${consulta}#pagina=${pagina}&pedido=${pedido}`
}

/** A página na janela de preparo: só carrega o PDF e espera `prepararPagina`. */
export function urlDePreparo(id: string): string {
  return `${ESQUEMA_PDF}://${HOST_PDF}/index.html?${new URLSearchParams({ doc: id, preparo: '1' })}`
}

/**
 * O documento já aberto na janela serve para este pedido? Só se for o mesmo
 * caminho, o mesmo arquivo no disco (`assinatura`: data de modificação e
 * tamanho) e se ele não deu erro — um PDF consertado ou trocado com o mesmo
 * nome tem que ser lido de novo, não só mudar o `#`.
 */
export function mesmoDocumento(
  atual: { caminho: string; assinatura: string | null; erro: 'senha' | 'falha' | null } | null,
  caminho: string,
  assinatura: string | null
): boolean {
  return (
    atual !== null &&
    atual.caminho === caminho &&
    atual.erro === null &&
    assinatura !== null &&
    atual.assinatura === assinatura
  )
}

/** A resposta da página na leitura de capa e pré-voo (`a` na URL). */
export interface AnalisePdf extends RespostaPdf {
  /** Tamanho da página em pontos, sem girar; `giro` em graus. */
  largura: number
  altura: number
  giro: number
  /** Onde a página ficou na janela, em px CSS: x, y, largura, altura. */
  caixa: [number, number, number, number]
  /** A data de criação como o PDF escreve (`D:2024...`), ou vazio. */
  criado: string
}

/** Lê a resposta da leitura; `null` se faltar algum campo (ou se for erro). */
export function lerAnalisePdf(titulo: string): AnalisePdf | null {
  const base = lerRespostaPdf(titulo)
  if (!base || base.erro) return null
  const r = JSON.parse(titulo) as Record<string, unknown>
  const positivo = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0
  const { largura, altura, giro, caixa, criado } = r
  if (!positivo(largura) || !positivo(altura) || typeof giro !== 'number' || !Number.isInteger(giro)) return null
  if (!Array.isArray(caixa) || caixa.length !== 4 || !caixa.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    return null
  }
  return {
    ...base,
    largura,
    altura,
    giro,
    caixa: caixa as [number, number, number, number],
    criado: typeof criado === 'string' ? criado : ''
  }
}
