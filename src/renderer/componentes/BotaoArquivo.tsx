import { SeloArquivo } from './SeloArquivo'
import { usarLoja } from '../loja'
import { rotuloDaVersao } from '../../comum/situacao'
import type { Apresentador, Arquivo } from '../../comum/tipos'

/**
 * PDF e imagem vão para o visor, no monitor da plateia; apresentação vai para o
 * programa do sistema, que é quem tem modo apresentador. O operador clica no
 * mesmo botão nos dois casos — a diferença é o app que sabe, não ele.
 */
export function dispararArquivo(p: Apresentador, a: Arquivo): void {
  const loja = usarLoja.getState()
  if (a.tipo === 'imagem' || a.tipo === 'documento') void loja.abrirNoVisor(p.id, a.id)
  else void loja.dispararArquivo(a.id)
}

/**
 * O irmão clicável do cartão de arquivo da Montagem, para a Operação. `grupo`
 * vem de `agrupar`, versão mais nova primeiro — é ela que o botão dispara.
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
  const novo = grupo[0]
  const noVisor = novo.tipo === 'imagem' || novo.tipo === 'documento'
  const acao = noVisor ? `Exibir ${novo.nomeArquivo} no monitor da plateia` : `Abrir ${novo.nomeArquivo}`
  return (
    <button
      className="botao-arquivo"
      title={acao}
      aria-label={acao}
      onClick={() => dispararArquivo(apresentador, novo)}
    >
      <SeloArquivo nome={novo.nomeArquivo} ativo />
      <span className="cartao-arquivo-texto">
        <span className="cartao-arquivo-nome">{novo.nomeArquivo}</span>
        {!compacto && (
          <span className="cartao-arquivo-quando">
            {rotuloDaVersao(grupo.length, novo.trazidoEm, new Date())}
          </span>
        )}
      </span>
    </button>
  )
}
