import { BotaoArquivo } from '../BotaoArquivo'
import { agrupar, usarLoja } from '../../loja'
import { usarSelecionado } from './usarSelecionado'
import { situacaoDe } from '../../../comum/situacao'
import { versaoEmUso } from '../../../comum/versoes.ts'

/**
 * Os arquivos liberados de quem está escolhido, um botão por grupo (com capa).
 * O título diz de quem são e avisa quando a pessoa não está no palco: abrir o
 * deck de outra pessoa no meio de uma fala é o erro que se quer evitar. O motivo
 * da situação vai escrito aqui, não só no tooltip da lista.
 */
export function ArquivosSelecionado(): JSX.Element {
  const { p, noPalco } = usarSelecionado()
  const preVoos = usarLoja((s) => s.preVoos)
  const instaladas = usarLoja((s) => s.fontesInstaladas)
  const grupos = p ? agrupar(p.arquivos).filter((g) => versaoEmUso(g).liberado) : []
  const sit = p ? situacaoDe(p, preVoos, instaladas) : null
  const titulo = p
    ? `Arquivos de ${p.nome || 'quem não tem nome'}${noPalco ? '' : ' · não está no palco'}`
    : 'Arquivos'

  return (
    <section className="op-arquivos cartao-op" aria-label={titulo}>
      {/* O nome cede; o aviso de que não está no palco nunca é cortado. */}
      <span className="rotulo-op" title={titulo}>
        <span className="op-arquivos-de">
          {p ? `Arquivos de ${p.nome || 'quem não tem nome'}` : 'Arquivos'}
        </span>
        {p && !noPalco && <span className="op-fora-do-palco">· não está no palco</span>}
      </span>
      {sit && sit.tipo !== 'pronto' && sit.motivo && (
        <p className={`op-motivo ${sit.tipo === 'problema' ? 'problema' : ''}`}>
          <b>{sit.rotulo}:</b> {sit.motivo}
        </p>
      )}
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
