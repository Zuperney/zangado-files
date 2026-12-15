import { SeloArquivo } from './SeloArquivo'
import { rotuloDaVersao } from '../../comum/situacao'
import { posicaoDaVersao, versaoEmUso } from '../../comum/versoes.ts'
import type { Arquivo } from '../../comum/tipos'

/**
 * Um cartão por arquivo (não por versão): o selo do tipo, o nome e, embaixo,
 * quando e de que versão ele chegou. `grupo` vem de `agrupar`, com a versão
 * mais nova primeiro. O cartão mostra a versão em uso (a liberada), que pode
 * ser uma antiga: quem voltou à 1ª versão vê a 1ª, não a mais nova.
 */
export function CartaoArquivo({ grupo }: { grupo: Arquivo[] }): JSX.Element {
  const novo = versaoEmUso(grupo)
  const rotulo = rotuloDaVersao(posicaoDaVersao(grupo, novo), novo.trazidoEm, new Date(), grupo.length > 1)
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
