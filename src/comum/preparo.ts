import type { EstadoPreparo } from './tipos.js'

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
