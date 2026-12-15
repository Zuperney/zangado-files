import { Icone } from './Icone'
import { BotaoArquivo } from './BotaoArquivo'
import { SituacaoSelo } from './SituacaoSelo'
import { agrupar, hhmm, usarLoja } from '../loja'
import { useAgora } from '../ganchos/useAgora'
import { situacaoDe } from '../../comum/situacao'
import { tempoDePalco } from '../../comum/tempo.ts'
import { versaoEmUso } from '../../comum/versoes.ts'
import type { Apresentador } from '../../comum/tipos'

/**
 * Os arquivos liberados de quem fala, um botão por grupo, ou a frase que explica o vazio.
 * O grupo vai inteiro para o botão (ele precisa saber a posição da versão); entra
 * quem tem a versão em uso liberada.
 */
function ArquivosDoPalco({ p }: { p: Apresentador }): JSX.Element {
  const grupos = agrupar(p.arquivos).filter((g) => versaoEmUso(g).liberado)
  if (grupos.length === 0) return <p className="palco-vazio">Nada liberado para o palco</p>
  return (
    <div className="palco-arquivos">
      {grupos.map((g) => (
        <BotaoArquivo key={g[0].grupo} apresentador={p} grupo={g} compacto />
      ))}
    </div>
  )
}

function CartaoNoPalco({ atual }: { atual: Apresentador | undefined }): JSX.Element {
  const entrouEm = usarLoja((s) => s.palco.entrouEm)
  // O relógio só anda para quem já começou; antes disso não há o que contar.
  const agora = useAgora(!!atual && !!entrouEm)

  if (!atual) {
    return (
      <section className="cartao-palco no-palco" aria-label="No palco">
        <span className="rotulo-palco">No palco</span>
        <p className="palco-vazio">Ninguém no palco</p>
      </section>
    )
  }

  const t = tempoDePalco(entrouEm, atual.duracaoMin, agora)
  const naoComecou = t.estado === 'nao-comecou'
  const estourou = t.estado === 'estourou'

  return (
    <section
      className={`cartao-palco no-palco ${naoComecou ? 'nao-comecou' : ''} ${estourou ? 'estourou' : ''}`}
      aria-label="No palco"
    >
      <span className="rotulo-palco">
        <Icone.Ponto tamanho={8} /> {naoComecou ? 'A entrar' : 'No palco'}
      </span>
      <div className="palco-nome" title={atual.nome || undefined}>
        {atual.nome || 'Sem nome'}
      </div>
      <div className="palco-horario">
        {hhmm(atual.inicioMin)} → {hhmm(atual.inicioMin + atual.duracaoMin)} · {atual.duracaoMin} min
      </div>

      <div className="palco-tempo-linha">
        <span className="palco-tempo" aria-describedby="palco-legenda">{t.texto}</span>
        <span className="palco-tempo-legenda" id="palco-legenda">
          {naoComecou ? 'Ainda não começou' : estourou ? 'passou do tempo' : 'restantes'}
        </span>
      </div>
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

      {naoComecou && (
        <div>
          <button
            className="btn btn-primario"
            onClick={() => usarLoja.getState().definirPalco(atual.id)}
            title={`Começar a contar o tempo de ${atual.nome || 'quem está no palco'}`}
          >
            <Icone.Relogio tamanho={13} />
            Começar
          </button>
        </div>
      )}

      <ArquivosDoPalco p={atual} />
    </section>
  )
}

function CartaoASeguir({
  proximo,
  indicePalco,
  anterior
}: {
  proximo: Apresentador | undefined
  indicePalco: number
  anterior: Apresentador | undefined
}): JSX.Element {
  const preVoos = usarLoja((s) => s.preVoos)
  const instaladas = usarLoja((s) => s.fontesInstaladas)

  const voltar = (
    <button
      className="btn"
      disabled={indicePalco <= 0}
      onClick={() => usarLoja.getState().voltarApresentador()}
      title={indicePalco > 0 ? `Voltar para ${anterior?.nome || 'o anterior'}` : 'Já está no primeiro'}
    >
      <Icone.Anterior tamanho={13} />
      Voltar
    </button>
  )

  if (!proximo) {
    return (
      <section className="cartao-palco a-seguir" aria-label="A seguir">
        <span className="rotulo-palco">A seguir</span>
        <p className="palco-vazio">É a última apresentação do dia</p>
        <div className="palco-acoes">{voltar}</div>
      </section>
    )
  }

  const sit = situacaoDe(proximo, preVoos, instaladas)
  const nomeChamar = proximo.nome ? `Chamar ${proximo.nome}` : 'Chamar próximo'

  return (
    <section className="cartao-palco a-seguir" aria-label="A seguir">
      <span className="rotulo-palco">A seguir, às {hhmm(proximo.inicioMin)}</span>
      <div className="palco-nome" title={proximo.nome || undefined}>
        {proximo.nome || 'Sem nome'}
      </div>
      <ArquivosDoPalco p={proximo} />
      {sit.tipo !== 'pronto' && <SituacaoSelo sit={sit} comMotivo />}
      <div className="palco-acoes">
        {voltar}
        <button
          className="btn btn-primario btn-chamar"
          onClick={() => usarLoja.getState().chamarProximo()}
          title={proximo.nome ? `Passar o palco para ${proximo.nome}` : 'Passar o palco para o próximo'}
        >
          <Icone.Proximo tamanho={13} />
          <span className="btn-chamar-texto">{nomeChamar}</span>
        </button>
      </div>
    </section>
  )
}

export function CartoesPalco(): JSX.Element {
  const apresentadores = usarLoja((s) => s.apresentadores)
  const indicePalco = usarLoja((s) => s.palco.indice)
  return (
    <div className="cartoes-palco">
      <CartaoNoPalco atual={apresentadores[indicePalco]} />
      <CartaoASeguir
        proximo={apresentadores[indicePalco + 1]}
        indicePalco={indicePalco}
        anterior={apresentadores[indicePalco - 1]}
      />
    </div>
  )
}
