import { Icone } from './Icone'
import type { Situacao } from '../../comum/situacao'

/**
 * O selo de Situação do apresentador, igual na Montagem e na Operação.
 * O motivo vai embaixo só onde há espaço (`comMotivo`); o `title` guarda o
 * texto inteiro para onde ele não cabe. Deck fora de 16:9 ganha um selo
 * neutro ao lado: é atenção, não muda a situação.
 */
export function SituacaoSelo({
  sit,
  comMotivo,
  proporcao
}: {
  sit: Situacao
  comMotivo?: boolean
  proporcao?: string | null
}): JSX.Element {
  return (
    <div className="situacao" title={sit.motivo ?? undefined}>
      <div className="sit-topo">
        <span className={`sit-selo ${sit.tipo}`}>
          {sit.tipo === 'nada-liberado' && <Icone.Alerta tamanho={13} />}
          {sit.rotulo}
        </span>
        {proporcao && (
          <span className="sit-selo" title={`Deck em ${proporcao}: vai sobrar tarja preta`}>
            {proporcao}
          </span>
        )}
      </div>
      {comMotivo && sit.motivo && <span className="sit-motivo">{sit.motivo}</span>}
    </div>
  )
}
