import { Icone } from '../componentes/Icone'
import { ListaArquivos } from '../componentes/ListaArquivos'
import { SeloArquivo } from '../componentes/SeloArquivo'
import { SeloGrupo } from '../componentes/SeloGrupo'
import { CartoesPalco } from '../componentes/CartoesPalco'
import { dispararArquivo } from '../componentes/BotaoArquivo'
import { agrupar, foraDoCollect, hhmm, liberados, usarLoja } from '../loja'
import type { Apresentador, ComandoVisor } from '../../comum/tipos'

/** Mesma grade no cabeçalho e nas linhas, para as colunas alinharem. */
const COLUNAS = '3px 46px 150px minmax(0, 1fr) 210px 132px 40px'

function Linha({
  p,
  indice,
  noPalco
}: {
  p: Apresentador
  indice: number
  noPalco: boolean
}): JSX.Element {
  const aberto = usarLoja((s) => s.aberto === p.id)
  const fora = foraDoCollect(p)
  const noPalcoArquivos = liberados(p)
  const grupos = agrupar(noPalcoArquivos)
  const semNada = p.arquivos.length === 0

  const resumo = semNada
    ? 'nenhum arquivo trazido ainda'
    : noPalcoArquivos.length === 0
      ? 'nada liberado para o palco'
      : grupos.map((g) => g[0].nomeArquivo).join(' · ')

  const chip = fora
    ? { classe: 'fora', texto: 'fora do collect' }
    : semNada
      ? { classe: 'neutro', texto: 'sem arquivo' }
      : { classe: 'ok', texto: 'no collect' }

  const acento = fora
    ? 'var(--vermelho)'
    : noPalco
      ? 'var(--ambar)'
      : semNada
        ? 'var(--linha-fraca)'
        : 'var(--linha-forte)'

  return (
    <article
      className={`linha ${aberto ? 'aberta' : ''} ${fora ? 'fora' : ''} ${semNada ? 'vazia' : ''}`}
    >
      <div className="linha-topo" style={{ gridTemplateColumns: COLUNAS }}>
        <div className="acento" style={{ background: acento }} />

        <span
          className={`cue ${noPalco ? 'palco' : ''} clicavel`}
          onClick={() => usarLoja.getState().alternarLinha(p.id)}
        >
          {String(indice + 1).padStart(2, '0')}
        </span>

        <div className="celula clicavel" onClick={() => usarLoja.getState().alternarLinha(p.id)}>
          <span className="hora" style={noPalco ? { color: 'var(--ambar)' } : undefined}>
            {hhmm(p.inicioMin)}
          </span>
          <span className="hora-sub">
            {p.duracaoMin} min · até {hhmm(p.inicioMin + p.duracaoMin)}
          </span>
        </div>

        <div className="celula clicavel" onClick={() => usarLoja.getState().alternarLinha(p.id)}>
          <div className="nome-linha">
            {noPalco && (
              <span style={{ color: 'var(--ambar)', display: 'flex' }}>
                <Icone.Ponto />
              </span>
            )}
            <span className={`nome ${p.nome ? '' : 'sem'}`}>{p.nome || 'Sem nome'}</span>
            <SeloGrupo p={p} />
          </div>
          <span className="resumo">{resumo}</span>
        </div>

        {/* Os selos são os gatilhos: clicar abre o arquivo no programa do SO.
            É a única ação da operação — o resto foi decidido na montagem. */}
        <div className="tipos">
          {grupos.length === 0 ? (
            <span className="contagem">—</span>
          ) : (
            grupos.slice(0, 5).map((g) => (
              <button
                key={g[0].grupo}
                className="disparo"
                title={
                  g[0].tipo === 'imagem' || g[0].tipo === 'documento'
                    ? `Exibir ${g[0].nomeArquivo} no monitor da plateia`
                    : `Abrir ${g[0].nomeArquivo}`
                }
                onClick={() => dispararArquivo(p, g[0])}
              >
                <SeloArquivo nome={g[0].nomeArquivo} ativo />
              </button>
            ))
          )}
          {grupos.length > 5 && <span className="contagem">+{grupos.length - 5}</span>}
        </div>

        <span className={`chip ${chip.classe}`}>{chip.texto}</span>

        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {!noPalco && (
            <button
              className="por-no-palco"
              title={`Colocar ${p.nome || 'este apresentador'} no palco`}
              onClick={() => usarLoja.getState().definirPalco(p.id)}
            >
              <Icone.Ponto tamanho={8} />
            </button>
          )}
          <button
            className="seta"
            style={{ background: 'transparent', border: 0, cursor: 'pointer' }}
            onClick={() => usarLoja.getState().alternarLinha(p.id)}
          >
            {aberto ? <Icone.Cima /> : <Icone.Baixo />}
          </button>
        </div>
      </div>

      {aberto && (
        <div className="detalhe">
          <ListaArquivos apresentadorId={p.id} arquivos={p.arquivos} modo="operacao" />
        </div>
      )}
    </article>
  )
}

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
      <span className="rotulo" style={{ color: 'var(--azul)' }}>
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
        <button className="btn" onClick={() => mandar('anterior')} title="Anterior">
          <Icone.Anterior tamanho={13} />
        </button>
        <button className="btn" onClick={() => mandar('proximo')} title="Próximo">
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

export function Operacao(): JSX.Element {
  const apresentadores = usarLoja((s) => s.apresentadores)
  const indicePalco = usarLoja((s) => s.palco.indice)

  return (
    <div className="painel">
      {/* Quem está no palco é decisão da operação: é ela que determina qual
          apresentação o monitor segue e qual nome aparece na TV. */}
      <CartoesPalco />

      <BarraVisor />

      <div className="cabecalho-colunas" style={{ gridTemplateColumns: COLUNAS }}>
        <span />
        <span style={{ textAlign: 'center' }}>Nº</span>
        <span>Início</span>
        <span>Apresentador</span>
        <span>Abrir</span>
        <span>Collect</span>
        <span />
      </div>

      <div className="lista">
        {apresentadores.map((p, i) => (
          <Linha key={p.id} p={p} indice={i} noPalco={i === indicePalco} />
        ))}
      </div>
    </div>
  )
}
