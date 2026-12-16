import { usarLoja } from '../../loja'
import type { Apresentador } from '../../../comum/tipos'

/**
 * Quem os cartões da Operação mostram: o escolhido na lista ou, sem escolha,
 * quem está no palco. Escolher não mexe no palco: é só olhar.
 */
export function usarSelecionado(): { p: Apresentador | undefined; indice: number; noPalco: boolean } {
  const apresentadores = usarLoja((s) => s.apresentadores)
  const selecionado = usarLoja((s) => s.selecionado)
  const indicePalco = usarLoja((s) => s.palco.indice)

  const escolhido = selecionado ? apresentadores.findIndex((a) => a.id === selecionado) : -1
  const indice = escolhido >= 0 ? escolhido : indicePalco
  return { p: apresentadores[indice], indice, noPalco: indice === indicePalco }
}
