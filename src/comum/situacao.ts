import { achadosDe, piorGravidade } from './fontes.ts'
import type { AchadoPreVoo, Apresentador, Arquivo, PreVoo } from './tipos.js'
import { versaoEmUso } from './versoes.ts'

export type TipoSituacao = 'sem-arquivo' | 'nada-liberado' | 'problema' | 'falta-copiar' | 'pronto'

export interface Situacao {
  tipo: TipoSituacao
  rotulo: string
  /** Só no problema: o que está errado, para a linha dizer em vez de mandar procurar. */
  motivo: string | null
}

/**
 * Só a versão em uso de cada arquivo vale (a liberada do grupo); as outras
 * ficam guardadas. Dentro de `arquivos` a mais nova vem primeiro do grupo; aqui
 * não há `agrupar` (ele mora na loja do renderer), então agrupa-se por `grupo`.
 */
export function emUso(arquivos: Arquivo[]): Arquivo[] {
  const grupos = new Map<string, Arquivo[]>()
  for (const a of arquivos) {
    const g = grupos.get(a.grupo)
    if (g) g.push(a)
    else grupos.set(a.grupo, [a])
  }
  return [...grupos.values()].map(versaoEmUso)
}

/**
 * Aviso de proporção do slide: é atenção (selo), não problema no arquivo.
 * Reconhecido pelo título para valer também nos pré-voos já salvos no evento.
 */
export function ehDeProporcao(achado: AchadoPreVoo): boolean {
  return (
    achado.titulo === 'Deck em 4:3' ||
    achado.titulo === 'PDF em 4:3' ||
    achado.titulo.startsWith('Proporção fora do comum')
  )
}

/** O erro do pré-voo de PDF que passou do prazo: tenta-se de novo, e não apaga um pré-voo bom. */
export const ERRO_PRAZO_PDF = 'O PDF demorou demais para abrir. Tento de novo na próxima vez que o evento abrir.'

/** PDF pelo nome: é o que o visor e o pré-voo de PDF olham. */
export function ehPdf(nome: string): boolean {
  return /\.pdf$/i.test(nome)
}

/** Arquivos que o pré-voo lê: apresentações (.pptx) e PDF. */
export function temPreVoo(a: Pick<Arquivo, 'tipo' | 'nomeArquivo'>): boolean {
  return a.tipo === 'apresentacao' || ehPdf(a.nomeArquivo)
}

/**
 * O arquivo que o monitor de slides espera ver no PowerPoint, entre os
 * liberados de quem está no palco: a apresentação, senão o primeiro que não é
 * PDF. PDF vai para o visor, nunca para o PowerPoint; se virasse o "esperado",
 * a TV acusaria divergência com o deck que estiver aberto.
 */
export function escolherArquivoDoMonitor(liberados: Arquivo[]): Arquivo | undefined {
  return liberados.find((a) => a.tipo === 'apresentacao') ?? liberados.find((a) => !ehPdf(a.nomeArquivo))
}

/** A proporção da primeira versão em uso e liberada que não é 16:9; `null` se não houver. */
export function proporcaoForaDoPadrao(
  p: Apresentador,
  preVoos: Record<string, PreVoo>
): string | null {
  for (const a of emUso(p.arquivos)) {
    const proporcao = a.liberado ? preVoos[a.id]?.proporcao : undefined
    if (proporcao && proporcao !== '16:9' && proporcao !== 'desconhecida') return proporcao
  }
  return null
}

/**
 * Uma única situação por apresentador, na ordem do que mais atrapalha o palco.
 * Sem pré-voo (ainda não analisado) não há problema: não se inventa defeito.
 */
export function situacaoDe(
  p: Apresentador,
  preVoos: Record<string, PreVoo>,
  instaladas: ReadonlySet<string> | null
): Situacao {
  if (p.arquivos.length === 0) return { tipo: 'sem-arquivo', rotulo: 'Sem arquivo', motivo: null }

  const liberados = emUso(p.arquivos).filter((a) => a.liberado)
  if (liberados.length === 0) return { tipo: 'nada-liberado', rotulo: 'Nada liberado', motivo: null }

  const titulos: string[] = []
  for (const a of liberados) {
    const preVoo = preVoos[a.id]
    if (!preVoo) continue
    // Sem a lista de fontes instaladas não dá para afirmar que falta fonte: só vale o que o pré-voo já achou.
    const achados = (instaladas === null ? preVoo.achados : achadosDe(preVoo, instaladas)).filter(
      (x) => (x.gravidade === 'erro' || x.gravidade === 'atencao') && !ehDeProporcao(x)
    )
    const pior = piorGravidade(achados)
    // O achado mais grave do arquivo; em empate, o primeiro.
    const principal = achados.find((x) => x.gravidade === pior)
    if (principal) titulos.push(principal.titulo)
  }
  if (titulos.length > 0) {
    const extra = titulos.length > 1 ? ` (+${titulos.length - 1})` : ''
    return { tipo: 'problema', rotulo: 'Problema no arquivo', motivo: titulos[0] + extra }
  }

  if (liberados.some((a) => a.coletadoEm === null)) {
    return { tipo: 'falta-copiar', rotulo: 'Falta copiar', motivo: null }
  }
  return { tipo: 'pronto', rotulo: 'Pronto', motivo: null }
}

export function resumoDeSituacoes(situacoes: Situacao[]): Record<TipoSituacao, number> {
  const r: Record<TipoSituacao, number> = {
    'sem-arquivo': 0, 'nada-liberado': 0, problema: 0, 'falta-copiar': 0, pronto: 0
  }
  for (const s of situacoes) r[s.tipo]++
  return r
}

/** Arquivos ainda não copiados para a pasta de collect, guardados incluídos. */
export function contarParaCopiar(apresentadores: Apresentador[]): number {
  return apresentadores.reduce(
    (soma, p) => soma + p.arquivos.filter((a) => a.coletadoEm === null).length,
    0
  )
}

const dois = (n: number): string => String(n).padStart(2, '0')

/** "hoje, 08:40", "2ª versão · ontem, 17:05", "12/12, 17:05". Vazio se a data não for lida. */
/**
 * `numerar` força o "1ª versão" também na mais antiga: num grupo com várias
 * versões, quem vê a primeira precisa saber que ela não é a única.
 */
export function rotuloDaVersao(
  posicao: number,
  trazidoEm: string,
  agora: Date,
  numerar: boolean = posicao > 1
): string {
  const d = new Date(trazidoEm)
  if (Number.isNaN(d.getTime())) return ''
  const hora = `${dois(d.getHours())}:${dois(d.getMinutes())}`
  const dia = (x: Date): number => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const dias = Math.round((dia(agora) - dia(d)) / 86_400_000)
  const quando =
    dias === 0
      ? `hoje, ${hora}`
      : dias === 1
        ? `ontem, ${hora}`
        : `${dois(d.getDate())}/${dois(d.getMonth() + 1)}, ${hora}`
  return numerar ? `${posicao}ª versão · ${quando}` : quando
}
