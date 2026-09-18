import { Icone } from './Icone'
import { CORES_GRUPO, grupoDoApresentador, usarLoja } from '../loja'
import type { Apresentador } from '../../comum/tipos'

/**
 * Diz, na linha, que este apresentador divide o deck com outros — e com qual
 * cor ele aparece na régua e no painel. Some quando não há grupo, que é o caso
 * da esmagadora maioria das linhas.
 */
export function SeloGrupo({ p }: { p: Apresentador }): JSX.Element | null {
  const apresentadores = usarLoja((s) => s.apresentadores)
  const grupo = grupoDoApresentador(apresentadores, p)
  if (!grupo) return null

  const { membros, eu } = grupo
  const outros = membros.filter((m) => m.apresentadorId !== p.id).map((m) => m.nome)
  const ate = eu.fim > 0 ? eu.fim : 'o fim'

  return (
    <span
      className="selo-grupo"
      style={{ color: `var(--grupo-${(eu.indice % CORES_GRUPO) + 1})` }}
      title={`Divide o arquivo com ${outros.join(', ')} — slides ${eu.inicio} a ${ate}`}
    >
      <Icone.Grupo tamanho={12} />
      {eu.indice + 1}/{membros.length}
    </span>
  )
}
