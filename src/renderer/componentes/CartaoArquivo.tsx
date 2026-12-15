import { SeloArquivo } from './SeloArquivo'
import { rotuloDaVersao } from '../../comum/situacao'
import type { Arquivo } from '../../comum/tipos'

/**
 * Um cartão por arquivo (não por versão): o selo do tipo, o nome e, embaixo,
 * quando e de que versão ele chegou. `grupo` vem de `agrupar`, com a versão
 * mais nova primeiro — é ela que o cartão mostra.
 */
export function CartaoArquivo({ grupo }: { grupo: Arquivo[] }): JSX.Element {
  const novo = grupo[0]
  const rotulo = rotuloDaVersao(grupo.length, novo.trazidoEm, new Date())
  return (
    <div className="cartao-arquivo" title={`${novo.nomeArquivo} · ${rotulo}\n${novo.origem}`}>
      <SeloArquivo nome={novo.nomeArquivo} ativo={novo.liberado} />
      <div className="cartao-arquivo-texto">
        <span className="cartao-arquivo-nome">{novo.nomeArquivo}</span>
        <span className="cartao-arquivo-quando">{rotulo}</span>
      </div>
    </div>
  )
}
