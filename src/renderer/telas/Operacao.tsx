import { LinhaDoTempo } from '../componentes/LinhaDoTempo'
import { ListaPalco } from '../componentes/operacao/ListaPalco'
import { Cronometro } from '../componentes/operacao/Cronometro'
import { ArquivosSelecionado } from '../componentes/operacao/ArquivosSelecionado'
import { MonitorSlides } from '../componentes/operacao/MonitorSlides'
import { SlideAoVivo } from '../componentes/operacao/SlideAoVivo'
import { Informacoes } from '../componentes/operacao/Informacoes'
import { BotoesEvento } from '../componentes/operacao/BotoesEvento'

/**
 * A Operação em painel: lista enxuta à esquerda, slide ao vivo e monitor de
 * slides em cima, cronômetro e arquivos embaixo, a faixa de informações no pé.
 * Quem está no palco é decisão da operação: é ela que determina qual
 * apresentação o monitor segue e qual nome aparece na TV.
 *
 * Com PDF ou imagem no telão, o cartão do slide vira o modo apresentador do
 * visor (atual, próximo e os controles): é o único lugar que abre o visor.
 */
export function Operacao(): JSX.Element {
  return (
    <div className="painel op">
      <div className="op-topo">
        <LinhaDoTempo className="op-linha-do-tempo" />
        <BotoesEvento />
      </div>

      <div className="op-grade">
        <ListaPalco />

        <SlideAoVivo />

        <MonitorSlides />

        <Cronometro />
        <ArquivosSelecionado />
        <Informacoes />
      </div>
    </div>
  )
}
