import { Icone } from '../Icone'
import { hhmm, usarLoja } from '../../loja'
import { useAgora } from '../../ganchos/useAgora'
import { usarSelecionado } from './usarSelecionado'
import { tempoDaPessoa } from '../../../comum/tempo.ts'

/**
 * O cronômetro de quem está escolhido na lista. Parado se a pessoa não está no
 * palco; é daqui que se põe alguém no palco ou se chama o próximo.
 */
export function Cronometro(): JSX.Element {
  const apresentadores = usarLoja((s) => s.apresentadores)
  const palco = usarLoja((s) => s.palco)
  const { p, indice, noPalco } = usarSelecionado()
  const agora = useAgora(noPalco && palco.entrouEm !== null)

  if (!p) {
    return (
      <section className="op-crono cartao-op" aria-label="Cronômetro">
        <span className="rotulo-op">Cronômetro</span>
        <p className="op-vazio">Ninguém na lista</p>
      </section>
    )
  }

  const t = tempoDaPessoa(p, noPalco, palco, agora)
  const estourou = t.estado === 'estourou'
  const naoComecou = t.estado === 'nao-comecou'
  const ehOProximo = indice === palco.indice + 1
  const proximo = noPalco ? apresentadores[indice + 1] : undefined

  const rotulo = noPalco
    ? t.correndo
      ? 'No palco'
      : 'A entrar'
    : ehOProximo
      ? `A seguir, às ${hhmm(p.inicioMin)}`
      : naoComecou
        ? 'Ainda não falou'
        : 'Já falou'
  const legenda = estourou
    ? 'passou do tempo'
    : naoComecou
      ? 'previstos'
      : t.correndo
        ? 'restantes'
        : 'restantes · parado'

  let acao: JSX.Element | null = null
  if (noPalco && !t.correndo) {
    acao = (
      <button
        className="btn btn-primario"
        onClick={() => usarLoja.getState().definirPalco(p.id)}
        title={`Começar a contar o tempo de ${p.nome || 'quem está no palco'}`}
      >
        <Icone.Relogio tamanho={13} />
        {naoComecou ? 'Começar' : 'Continuar'}
      </button>
    )
  } else if (noPalco && proximo) {
    acao = (
      <button
        className="btn btn-chamar"
        onClick={() => usarLoja.getState().chamarProximo()}
        title={`Passar o palco para ${proximo.nome || 'o próximo'}`}
      >
        <Icone.Proximo tamanho={13} />
        <span className="btn-chamar-texto">Chamar {proximo.nome || 'próximo'}</span>
      </button>
    )
  } else if (!noPalco) {
    acao = (
      <button
        className="btn btn-primario btn-chamar"
        onClick={() =>
          ehOProximo ? usarLoja.getState().chamarProximo() : usarLoja.getState().definirPalco(p.id)
        }
        title={`Passar o palco para ${p.nome || 'esta pessoa'}`}
      >
        <Icone.Proximo tamanho={13} />
        <span className="btn-chamar-texto">
          {ehOProximo ? `Chamar ${p.nome || 'próximo'}` : 'Pôr no palco'}
        </span>
      </button>
    )
  }

  return (
    <section
      className={`op-crono cartao-op ${noPalco ? 'no-palco' : ''} ${estourou ? 'estourou' : ''} ${
        naoComecou ? 'nao-comecou' : ''
      }`}
      aria-label="Cronômetro"
    >
      <div className="op-crono-topo">
        <div className="op-crono-quem">
          <span className="rotulo-op">
            {noPalco && <Icone.Ponto tamanho={8} />} {rotulo}
          </span>
          <span className="op-crono-nome" title={p.nome || undefined}>
            {p.nome || 'Sem nome'}
          </span>
          <span className="op-crono-horario">
            {hhmm(p.inicioMin)} → {hhmm(p.inicioMin + p.duracaoMin)} · {p.duracaoMin} min
          </span>
        </div>
        <div className="op-crono-tempo">
          <span className="palco-tempo" aria-describedby="op-crono-legenda">
            {t.texto}
          </span>
          <span className="palco-tempo-legenda" id="op-crono-legenda">
            {legenda}
          </span>
        </div>
      </div>
      <div className="op-crono-base">
        <div
          className="palco-barra"
          role="progressbar"
          aria-label="Tempo da apresentação"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(t.fracao * 100)}
        >
          <div className="palco-barra-cheia" style={{ width: `${t.fracao * 100}%` }} />
        </div>
        {acao}
      </div>
    </section>
  )
}
