import { BotaoArquivo } from '../BotaoArquivo'
import { agrupar } from '../../loja'
import { usarSelecionado } from './usarSelecionado'
import { versaoEmUso } from '../../../comum/versoes.ts'

/**
 * Os arquivos liberados de quem está escolhido, um botão por grupo (com capa).
 * O grupo vai inteiro para o botão, que dispara a versão em uso.
 */
export function ArquivosSelecionado(): JSX.Element {
  const { p } = usarSelecionado()
  const grupos = p ? agrupar(p.arquivos).filter((g) => versaoEmUso(g).liberado) : []

  return (
    <section className="op-arquivos cartao-op" aria-label="Arquivos">
      <span className="rotulo-op">Arquivos{grupos.length > 0 ? ` · ${grupos.length}` : ''}</span>
      {grupos.length === 0 ? (
        <p className="op-vazio">{p ? 'Nada liberado para o palco' : 'Ninguém na lista'}</p>
      ) : (
        <div className="op-arquivos-lista">
          {p &&
            grupos.map((g) => (
              <BotaoArquivo key={g[0].grupo} apresentador={p} grupo={g} compacto />
            ))}
        </div>
      )}
    </section>
  )
}
