import { Icone } from './Icone'
import type { Situacao } from '../../comum/situacao'

/**
 * O selo de Situação do apresentador, igual na Montagem e na Operação.
 * O motivo vai embaixo só onde há espaço (`comMotivo`); o `title` guarda o
 * texto inteiro para onde ele não cabe.
 */
export function SituacaoSelo({ sit, comMotivo }: { sit: Situacao; comMotivo?: boolean }): JSX.Element {
  return (
    <div className="situacao" title={sit.motivo ?? undefined}>
      <span className={`sit-selo ${sit.tipo}`}>
        {sit.tipo === 'nada-liberado' && <Icone.Alerta tamanho={13} />}
        {sit.rotulo}
      </span>
      {comMotivo && sit.motivo && <span className="sit-motivo">{sit.motivo}</span>}
    </div>
  )
}
