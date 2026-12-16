import { Icone } from '../componentes/Icone'
import { LinhaDoTempo } from '../componentes/LinhaDoTempo'
import { ListaPalco } from '../componentes/operacao/ListaPalco'
import { Cronometro } from '../componentes/operacao/Cronometro'
import { ArquivosSelecionado } from '../componentes/operacao/ArquivosSelecionado'
import { Informacoes } from '../componentes/operacao/Informacoes'
import { BotoesEvento } from '../componentes/operacao/BotoesEvento'
import { usarLoja } from '../loja'
import type { ComandoVisor } from '../../comum/tipos'

/**
 * Os controles do visor ficam aqui, na tela do operador, e não na janela que o
 * público vê — que é o ponto: PDF e still não têm modo apresentador, então o
 * modo apresentador deles é esta faixa.
 */
function BarraVisor(): JSX.Element | null {
  const visor = usarLoja((s) => s.visor)
  if (!visor.aberto) return null

  const mandar = (c: ComandoVisor): void => void usarLoja.getState().comandarVisor(c)

  return (
    <div className="barra-palco barra-visor">
      <span className="rotulo" style={{ color: 'var(--azul-texto)' }}>
        <Icone.Ponto tamanho={8} /> No telão
      </span>
      <span className="palco-nome-barra">{visor.nome}</span>
      <span className="palco-hora">
        {visor.ehPdf
          ? `página ${visor.pagina}`
          : visor.total > 1
            ? `${visor.indice + 1} de ${visor.total}`
            : 'imagem'}
      </span>

      {!visor.noSegundoMonitor && (
        <>
          <span className="palco-sep">|</span>
          <span className="rotulo" style={{ color: 'var(--ambar)' }}>
            só um monitor — sem tela cheia
          </span>
        </>
      )}

      <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
        <button className="btn" onClick={() => mandar('anterior')} title="Anterior" aria-label="Anterior">
          <Icone.Anterior tamanho={13} />
        </button>
        <button className="btn" onClick={() => mandar('proximo')} title="Próximo" aria-label="Próximo">
          <Icone.Proximo tamanho={13} />
        </button>
        <button
          className={`btn ${visor.preto ? 'btn-perigo' : ''}`}
          onClick={() => mandar('preto')}
          title="Apagar o telão sem fechar o arquivo"
        >
          {visor.preto ? 'No preto' : 'Preto'}
        </button>
        <button className="btn" onClick={() => mandar('fechar')} title="Fechar o visor">
          <Icone.Fechar tamanho={13} />
          Fechar
        </button>
      </div>
    </div>
  )
}

/**
 * A Operação em painel: lista enxuta à esquerda, slide ao vivo e monitor de
 * slides em cima, cronômetro e arquivos embaixo, a faixa de informações no pé.
 * Quem está no palco é decisão da operação: é ela que determina qual
 * apresentação o monitor segue e qual nome aparece na TV.
 */
export function Operacao(): JSX.Element {
  return (
    <div className="painel op">
      <div className="op-topo">
        <LinhaDoTempo className="op-linha-do-tempo" />
        <BotoesEvento />
      </div>

      <BarraVisor />

      <div className="op-grade">
        <ListaPalco />

        <section className="op-preview cartao-op" aria-label="Slide atual">
          <span className="rotulo-op">Slide atual</span>
          <p className="op-reservado">A imagem da segunda tela vai aparecer aqui.</p>
        </section>

        <section className="op-monitor cartao-op" aria-label="Monitor de slides">
          <span className="rotulo-op">Monitor de slides</span>
          <p className="op-reservado">Slide atual, total e próximo vídeo vão aparecer aqui.</p>
        </section>

        <Cronometro />
        <ArquivosSelecionado />
        <Informacoes />
      </div>
    </div>
  )
}
