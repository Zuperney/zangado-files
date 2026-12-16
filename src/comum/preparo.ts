import { ehPdf, emUso } from './situacao.ts'
import type { Apresentador, EstadoPreparo } from './tipos.js'

/**
 * O que o cartão do PDF diz sobre o preparo das imagens. Texto vazio: nada a
 * mostrar. `atencao` é selo de atenção, nunca erro que impeça de apresentar.
 */
export function textoDoPreparo(e: EstadoPreparo): { texto: string; atencao: boolean } {
  const calado = { texto: '', atencao: false }
  if (e.situacao === 'preparando') {
    return e.total > 0 ? { texto: `Preparando ${e.feitas} de ${e.total}`, atencao: false } : calado
  }
  if (e.situacao !== 'pronto') return calado
  const [primeiro, ...outros] = e.avisos
  if (!primeiro) return { texto: 'Pronto para o telão', atencao: false }
  const texto =
    primeiro.motivo === 'imagem'
      ? `Confira a página ${primeiro.pagina}: uma imagem não abriu`
      : `A página ${primeiro.pagina} não abriu`
  return { texto: outros.length ? `${texto} e mais ${outros.length}` : texto, atencao: true }
}

/**
 * O que pedir ao preparador: os PDFs em uso e liberados, na ordem do evento, e
 * quem passa na frente: o de quem está no palco e, pronto esse, o de quem está
 * selecionado.
 */
export function pedidoDePreparo(
  apresentadores: Apresentador[],
  noPalco: number,
  selecionado: string | null,
  preparos: Record<string, EstadoPreparo>
): { ids: string[]; prioridadeId: string | null } {
  const pdfs = (p: Apresentador | undefined): string[] =>
    p ? emUso(p.arquivos).filter((a) => a.liberado && ehPdf(a.nomeArquivo)).map((a) => a.id) : []
  const naFrente = [...pdfs(apresentadores[noPalco]), ...pdfs(apresentadores.find((p) => p.id === selecionado))]
  const falta = (id: string): boolean => {
    const situacao = preparos[id]?.situacao
    return situacao !== 'pronto' && situacao !== 'sem-preparo'
  }
  return { ids: apresentadores.flatMap(pdfs), prioridadeId: naFrente.find(falta) ?? null }
}
