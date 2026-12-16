import type { AchadoPreVoo, PreVoo } from '../comum/tipos.js'
import { ERRO_PRAZO_PDF } from '../comum/situacao.ts'
import { proporcaoDe } from './fs/previo.ts'

/**
 * Pré-voo do PDF: páginas, proporção e data de criação.
 *
 * Quem lê o PDF é a mesma página do visor (pdf.js), numa janela escondida que
 * o main abre — ver `lerPdfEscondido` em visor.ts. Aqui fica só o que não
 * depende do Electron: montar o pré-voo, ler a data do PDF e a fila que deixa
 * uma leitura por vez e não repete a mesma versão do arquivo.
 */

export type ErroPdf = 'senha' | 'falha'

/** O que a janela escondida trouxe do PDF. Medidas da página 1 em pontos, já giradas. */
export interface LeituraPdf {
  total: number
  largura: number
  altura: number
  criadoEm?: string
  /** A primeira página em JPEG, ou null se não deu para fotografar. */
  capa: Buffer | null
  erro?: undefined
}

/** `prazo`: a leitura passou do limite; pode ser a máquina ocupada, então não fica guardada. */
export type ResultadoLeituraPdf = LeituraPdf | { erro: ErroPdf | 'prazo' }

/** Pontos do PDF (1/72 pol.) para pixels a 96 dpi, a mesma medida do .pptx. */
const PX_POR_PONTO = 96 / 72

/** Página com /Rotate 90 ou 270 aparece deitada: largura e altura trocam. */
export function tamanhoGirado(largura: number, altura: number, giro: number): { largura: number; altura: number } {
  const deitada = (((Math.round(giro / 90) % 4) + 4) % 4) % 2 === 1
  return deitada ? { largura: altura, altura: largura } : { largura, altura }
}

/**
 * Data do PDF (`D:AAAAMMDDHHmmSSOHH'mm'`, quase tudo opcional depois do ano)
 * em ISO; `undefined` se não for lida.
 */
export function dataDoPdf(texto: string | undefined | null): string | undefined {
  if (!texto) return undefined
  const m = /^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(?:([Zz+-])(?:(\d{2})'?(\d{2})?'?)?)?/.exec(texto.trim())
  if (!m) return undefined
  const [, a, mes = '01', dia = '01', h = '00', min = '00', s = '00', sinal, fh = '00', fm = '00'] = m
  const n = (x: string): number => Number.parseInt(x, 10)
  if (n(mes) < 1 || n(mes) > 12 || n(dia) < 1 || n(dia) > 31 || n(h) > 23 || n(min) > 59 || n(s) > 59) return undefined
  const utc = Date.UTC(n(a), n(mes) - 1, n(dia), n(h), n(min), n(s))
  // Sem fuso, vale como UTC: a data só aparece como dia no rodapé.
  const fuso = sinal === '+' || sinal === '-' ? (sinal === '-' ? -1 : 1) * (n(fh) * 60 + n(fm)) : 0
  const d = new Date(utc - fuso * 60_000)
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
}

function vazio(arquivoId: string, nomeArquivo: string): PreVoo {
  return {
    arquivoId,
    nomeArquivo,
    analisadoEm: new Date().toISOString(),
    ok: true,
    totalSlides: 0,
    slidesOcultos: [],
    slidesComVideo: [],
    slidesComAudio: [],
    proporcao: 'desconhecida',
    larguraPx: 0,
    alturaPx: 0,
    fontes: [],
    fontesExternas: [],
    midiaLinkada: [],
    bytesDeMidia: 0,
    achados: []
  }
}

/**
 * O pré-voo de um PDF lido. `totalSlides` guarda as páginas (o formato salvo
 * não muda); a interface diz "páginas" quando o arquivo é PDF. A proporção
 * segue a mesma regra do .pptx, e fora de 16:9 é atenção, não problema.
 */
export function preVooDePdf(
  arquivoId: string,
  nomeArquivo: string,
  dados: { total: number; largura: number; altura: number; criadoEm?: string }
): PreVoo {
  const proporcao = proporcaoDe(dados.largura, dados.altura)
  const larguraPx = Math.round(dados.largura * PX_POR_PONTO)
  const alturaPx = Math.round(dados.altura * PX_POR_PONTO)
  const achados: AchadoPreVoo[] = []
  if (proporcao === '4:3') {
    achados.push({
      gravidade: 'atencao',
      titulo: 'PDF em 4:3',
      detalhe: `A página mede ${larguraPx}×${alturaPx}. Numa tela 16:9 vai sobrar tarja preta dos dois lados.`
    })
  } else if (proporcao !== '16:9' && proporcao !== 'desconhecida') {
    achados.push({
      gravidade: 'atencao',
      titulo: `Proporção fora do comum (${proporcao})`,
      detalhe: `A página mede ${larguraPx}×${alturaPx}. Confira como vai ficar na tela do evento.`
    })
  }
  return {
    ...vazio(arquivoId, nomeArquivo),
    ...(dados.criadoEm ? { criadoEm: dados.criadoEm } : {}),
    totalSlides: dados.total,
    proporcao,
    larguraPx,
    alturaPx,
    achados
  }
}

/** O pré-voo de um PDF que não abriu. */
export function preVooDeErroPdf(arquivoId: string, nomeArquivo: string, erro: ErroPdf | 'prazo'): PreVoo {
  return {
    ...vazio(arquivoId, nomeArquivo),
    erro:
      erro === 'senha'
        ? 'Não consegui abrir este PDF: ele tem senha.'
        : erro === 'prazo'
          ? ERRO_PRAZO_PDF
          : 'Não consegui abrir este PDF.'
  }
}

export interface OpcoesLeitorPdf {
  /** Data de modificação e tamanho; `null` se o arquivo não está lá. */
  assinatura: (caminho: string) => Promise<string | null>
  /** Abre o PDF na janela escondida (com prazo próprio) e devolve o que leu. */
  ler: (caminho: string) => Promise<ResultadoLeituraPdf>
}

export interface LeitorPdf {
  ler: (caminho: string) => Promise<ResultadoLeituraPdf>
}

/** Quantas leituras ficam guardadas na memória (cada capa tem dezenas de KB). */
const GUARDADAS = 64

/**
 * Uma leitura por vez (cada uma é uma janela escondida desenhando um PDF), e a
 * capa e a análise do mesmo arquivo na mesma versão saem de uma leitura só.
 * Resultado com erro também fica guardado: não se tenta de novo até o arquivo
 * mudar no disco. O prazo estourado é a exceção: a próxima vez lê de novo.
 */
export function criarLeitorPdf(opcoes: OpcoesLeitorPdf): LeitorPdf {
  const guardadas = new Map<string, Promise<ResultadoLeituraPdf>>()
  let fila: Promise<unknown> = Promise.resolve()

  return {
    async ler(caminho) {
      const assinatura = await opcoes.assinatura(caminho).catch(() => null)
      if (assinatura === null) return { erro: 'falha' }
      const chave = `${caminho}\n${assinatura}`
      const pronta = guardadas.get(chave)
      if (pronta) return pronta
      const nova = fila.then(() => opcoes.ler(caminho)).catch((): ResultadoLeituraPdf => ({ erro: 'falha' }))
      fila = nova
      guardadas.set(chave, nova)
      void nova.then((r) => {
        if (r.erro === 'prazo' && guardadas.get(chave) === nova) guardadas.delete(chave)
      })
      if (guardadas.size > GUARDADAS) guardadas.delete(guardadas.keys().next().value as string)
      return nova
    }
  }
}
