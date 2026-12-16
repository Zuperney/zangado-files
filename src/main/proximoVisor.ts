/**
 * O "próximo" do visor, como no modo apresentador do PowerPoint: o operador vê
 * o que vai entrar antes de apertar o botão.
 *
 * Quem desenha é uma janela escondida, reaproveitada, que abre a página
 * seguinte do PDF (ou a imagem seguinte da sequência) no mesmo leitor do
 * Chromium que o visor usa. Este módulo só decide o que desenhar e quando: não
 * importa `electron`, e assim os testes rodam no Node puro.
 *
 * Nada vai para o disco: a foto sai daqui como data URL e morre na tela.
 */

/** O que o visor está mostrando agora (o mesmo `alvo` de visor.ts). */
export interface AlvoDoVisor {
  lista: string[]
  indice: number
  pagina: number
}

/** O que entra se o operador apertar "próximo". */
export interface Proximo {
  caminho: string
  pdf: boolean
  /** Página do PDF; numa imagem é sempre 1. */
  pagina: number
}

/**
 * Espelha o botão "próximo" de visor.ts: no PDF é a página seguinte; numa
 * sequência, a imagem seguinte. Na última imagem não há próximo.
 *
 * O leitor de PDF do Chromium não conta quantas páginas o arquivo tem. Pedida
 * uma página além da última, ele mostra a última — então, no fim do PDF, o
 * "próximo" repete a página atual em vez de dizer que acabou.
 */
export function proximoDoAlvo(alvo: AlvoDoVisor | null, ehPdf: (c: string) => boolean): Proximo | null {
  if (!alvo) return null
  const atual = alvo.lista[alvo.indice]
  if (!atual) return null
  if (ehPdf(atual)) return { caminho: atual, pdf: true, pagina: alvo.pagina + 1 }
  const seguinte = alvo.lista[alvo.indice + 1]
  if (!seguinte) return null
  return { caminho: seguinte, pdf: ehPdf(seguinte), pagina: 1 }
}

export function chaveDoProximo(p: Proximo): string {
  return `${p.caminho}\n${p.pdf ? p.pagina : 0}`
}

export interface DependenciasDoProximo {
  /** O próximo de agora, ou `null` (visor fechado, última imagem). */
  proximo(): Proximo | null
  /** Desenha na janela escondida e devolve a data URL, ou `null`. */
  renderizar(p: Proximo): Promise<string | null>
  tempoLimiteMs?: number
}

/** Um PDF pesado demora a desenhar; passou disso, fica sem prévia. */
export const TEMPO_LIMITE_PROXIMO_MS = 5000

/**
 * O serviço do próximo. Guarda só o último quadro (pedir de novo o mesmo não
 * desenha de novo), desenha um por vez (a janela escondida é uma só) e, se o
 * visor andou enquanto desenhava, o pedido antigo não ocupa a janela à toa.
 */
export function criarQuadroProximo(dep: DependenciasDoProximo): {
  pedir: () => Promise<{ url: string } | null>
  esquecer: () => void
} {
  let guardado: { chave: string; url: string } | null = null
  let fila: Promise<unknown> = Promise.resolve()
  let emAndamento: { chave: string; promessa: Promise<{ url: string } | null> } | null = null
  let geracao = 0

  const comLimite = (p: Promise<string | null>): Promise<string | null> => {
    let relogio: ReturnType<typeof setTimeout> | undefined
    const limite = new Promise<null>((r) => {
      relogio = setTimeout(() => r(null), dep.tempoLimiteMs ?? TEMPO_LIMITE_PROXIMO_MS)
    })
    return Promise.race([p.catch(() => null), limite]).finally(() => clearTimeout(relogio))
  }

  function pedir(): Promise<{ url: string } | null> {
    const p = dep.proximo()
    if (!p) return Promise.resolve(null)
    const chave = chaveDoProximo(p)
    if (guardado?.chave === chave) return Promise.resolve({ url: guardado.url })
    if (emAndamento?.chave === chave) return emAndamento.promessa

    const minha = geracao
    const promessa = fila.then(async () => {
      // Enquanto esperava a vez, o visor pode ter andado ou fechado.
      const agora = dep.proximo()
      if (minha !== geracao || !agora || chaveDoProximo(agora) !== chave) return null
      const url = await comLimite(dep.renderizar(p))
      if (minha !== geracao) return null
      if (url) guardado = { chave, url }
      return url ? { url } : null
    })
    const registro = { chave, promessa }
    emAndamento = registro
    fila = promessa.finally(() => {
      if (emAndamento === registro) emAndamento = null
    })
    return promessa
  }

  /** Visor fechado: nada guardado, e o que estava na fila não vale mais. */
  function esquecer(): void {
    geracao += 1
    guardado = null
    emAndamento = null
  }

  return { pedir, esquecer }
}
