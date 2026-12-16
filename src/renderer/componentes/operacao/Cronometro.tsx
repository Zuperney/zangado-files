import { useRef, type ReactNode } from 'react'
import { Icone } from '../Icone'
import { hhmm, usarLoja } from '../../loja'
import { useAgora } from '../../ganchos/useAgora'
import { usarSelecionado } from './usarSelecionado'
import { tempoDaPessoa } from '../../../comum/tempo.ts'

/** Depois de aparecer, quanto tempo o botão ignora cliques. */
const CARENCIA_MS = 600

/**
 * O botão de ação troca de sentido no mesmo lugar (Começar vira "Chamar próximo";
 * Pôr no palco também). Recém-nascido, ele ignora cliques por um instante: um
 * duplo clique não vira dois comandos nem muda quem está no palco sem querer.
 * Quem chama dá uma `key` por tipo de ação, para o botão nascer de novo a cada troca;
 * Começar e Chamar levam também a pessoa, porque reaparecem no mesmo lugar depois de
 * passar o palco. "Pôr no palco" não: senão escolher na lista e logo clicar seria ignorado.
 */
function BotaoAcao({
  className,
  title,
  aoClicar,
  children
}: {
  className: string
  title: string
  aoClicar: () => void
  children: ReactNode
}): JSX.Element {
  const nasceu = useRef(Date.now())
  return (
    <button
      className={className}
      title={title}
      onClick={() => {
        if (Date.now() - nasceu.current >= CARENCIA_MS) aoClicar()
      }}
    >
      {children}
    </button>
  )
}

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
      <BotaoAcao
        key={`comecar-${p.id}`}
        className="btn btn-primario"
        aoClicar={() => usarLoja.getState().definirPalco(p.id)}
        title={`Começar a contar o tempo de ${p.nome || 'quem está no palco'}`}
      >
        <Icone.Relogio tamanho={13} />
        {naoComecou ? 'Começar' : 'Continuar'}
      </BotaoAcao>
    )
  } else if (noPalco && proximo) {
    acao = (
      <BotaoAcao
        key={`chamar-${p.id}`}
        className="btn btn-chamar"
        aoClicar={() => usarLoja.getState().chamarProximo()}
        title={`Passar o palco para ${proximo.nome || 'o próximo'}`}
      >
        <Icone.Proximo tamanho={13} />
        <span className="btn-chamar-texto">Chamar {proximo.nome || 'próximo'}</span>
      </BotaoAcao>
    )
  } else if (!noPalco) {
    acao = (
      <BotaoAcao
        key="por"
        className="btn btn-primario btn-chamar"
        aoClicar={() =>
          ehOProximo ? usarLoja.getState().chamarProximo() : usarLoja.getState().definirPalco(p.id)
        }
        title={`Passar o palco para ${p.nome || 'esta pessoa'}`}
      >
        <Icone.Proximo tamanho={13} />
        <span className="btn-chamar-texto">
          {ehOProximo ? `Chamar ${p.nome || 'próximo'}` : 'Pôr no palco'}
        </span>
      </BotaoAcao>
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
