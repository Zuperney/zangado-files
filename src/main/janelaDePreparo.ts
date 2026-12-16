/**
 * Quem pede uma página à janela escondida de preparo e garante que a resposta
 * sempre chega: o preparador faz uma página por vez e uma promessa que não
 * volta pararia a fila inteira.
 *
 * A janela de verdade é criada em visor.ts; aqui não se importa `electron`.
 */

/** Prazo de uma página, contando a carga do documento na primeira. */
export const PRAZO_PAGINA_MS = 30_000

/** O aviso do pdf.js para imagem que o decodificador não abriu. */
const IMAGEM_NAO_ABRIU = 'Unable to decode image'

export interface JanelaDePreparo {
  /** Chama `prepararPagina` na página do PDF desta janela. */
  executar(pagina: number, largura: number, altura: number): Promise<unknown>
  /** As mensagens do console da janela. */
  aoAvisar(cb: (mensagem: string) => void): void
  /** Resolve quando a janela morre (fechada, ou o processo dela caiu). */
  morta: Promise<void>
  fechar(): void
}

export type Desenhada = { jpeg: Buffer; total: number; imagemFalhou: boolean } | { erro: 'senha' | 'falha' | 'prazo' }

function lerResposta(r: unknown, imagemFalhou: boolean): Desenhada {
  const { jpeg, total, erro } = (r ?? {}) as Record<string, unknown>
  if (erro === 'senha') return { erro }
  if (typeof jpeg !== 'string' || !jpeg || typeof total !== 'number' || !Number.isInteger(total) || total < 1) {
    return { erro: 'falha' }
  }
  return { jpeg: Buffer.from(jpeg, 'base64'), total, imagemFalhou }
}

export function criarDesenhista(abrir: (caminho: string) => JanelaDePreparo, prazoMs = PRAZO_PAGINA_MS) {
  /** A janela do documento atual, reaproveitada de uma página para a outra. */
  let atual: { caminho: string; janela: JanelaDePreparo; imagemFalhou: boolean } | null = null
  let encerrado = false

  function encerrarDocumento(): void {
    const antes = atual
    atual = null
    try {
      antes?.janela.fechar()
    } catch {
      // Janela que já se foi.
    }
  }

  async function desenhar(caminho: string, pagina: number, largura: number, altura: number): Promise<Desenhada> {
    if (encerrado) return { erro: 'prazo' }
    let relogio: ReturnType<typeof setTimeout> | undefined
    try {
      if (atual?.caminho !== caminho) encerrarDocumento()
      if (!atual) {
        const nova = { caminho, janela: abrir(caminho), imagemFalhou: false }
        nova.janela.aoAvisar((mensagem) => {
          if (mensagem.includes(IMAGEM_NAO_ABRIU)) nova.imagemFalhou = true
        })
        atual = nova
        // Morta entre duas páginas: esquecida, para a próxima abrir outra.
        void nova.janela.morta.then(() => {
          if (atual === nova) encerrarDocumento()
        })
      }
      const esta = atual
      esta.imagemFalhou = false
      const desistiu = new Promise<'prazo'>((resolve) => {
        relogio = setTimeout(() => resolve('prazo'), prazoMs)
        void esta.janela.morta.then(() => resolve('prazo'))
      })
      const r = await Promise.race([esta.janela.executar(pagina, largura, altura), desistiu])
      if (r !== 'prazo') return lerResposta(r, esta.imagemFalhou)
    } catch {
      // Janela que não abriu ou script que não rodou: não é defeito do PDF.
    } finally {
      clearTimeout(relogio)
    }
    // Travada ou caída: a próxima página abre outra.
    encerrarDocumento()
    return { erro: 'prazo' }
  }

  return {
    desenhar,
    encerrarDocumento,
    /** O app está saindo: fecha a janela e não abre outra. */
    encerrar(): void {
      encerrado = true
      encerrarDocumento()
    }
  }
}
