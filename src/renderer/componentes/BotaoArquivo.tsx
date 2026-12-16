import { Capa } from './Capa'
import { LinhaDePreparo, usarPreparo } from './LinhaDePreparo'
import { usarLoja } from '../loja'
import { rotuloDaVersao } from '../../comum/situacao'
import { posicaoDaVersao, versaoEmUso } from '../../comum/versoes.ts'
import type { Apresentador, Arquivo } from '../../comum/tipos'

/**
 * PDF e imagem vão para o visor, no monitor da plateia; apresentação vai para o
 * programa do sistema, que é quem tem modo apresentador. O operador clica no
 * mesmo botão nos dois casos — a diferença é o app que sabe, não ele.
 */
function dispararArquivo(p: Apresentador, a: Arquivo): void {
  const loja = usarLoja.getState()
  if (a.tipo === 'imagem' || a.tipo === 'documento') void loja.abrirNoVisor(p.id, a.id)
  else void loja.dispararArquivo(a.id)
}

/**
 * O irmão clicável do cartão de arquivo da Montagem, para a Operação. `grupo`
 * vem de `agrupar` inteiro (todas as versões): o botão dispara a versão em uso,
 * que não é necessariamente a mais nova.
 */
export function BotaoArquivo({
  apresentador,
  grupo,
  compacto
}: {
  apresentador: Apresentador
  grupo: Arquivo[]
  compacto?: boolean
}): JSX.Element {
  const novo = versaoEmUso(grupo)
  const noVisor = novo.tipo === 'imagem' || novo.tipo === 'documento'
  const acao = noVisor ? `Exibir ${novo.nomeArquivo} no monitor da plateia` : `Abrir ${novo.nomeArquivo}`
  const preparo = usarPreparo(novo.id)
  const dica = preparo.texto ? `${acao}. ${preparo.texto}` : acao
  return (
    <button
      className={`botao-arquivo ${preparo.atencao ? 'com-aviso' : ''}`}
      title={dica}
      aria-label={dica}
      onClick={() => dispararArquivo(apresentador, novo)}
    >
      <Capa arquivo={novo} ativo />
      <span className="cartao-arquivo-texto">
        <span className="cartao-arquivo-nome">{novo.nomeArquivo}</span>
        {!compacto && (
          <span className="cartao-arquivo-quando">
            {rotuloDaVersao(posicaoDaVersao(grupo, novo), novo.trazidoEm, new Date(), grupo.length > 1)}
          </span>
        )}
        <LinhaDePreparo arquivoId={novo.id} />
      </span>
    </button>
  )
}
