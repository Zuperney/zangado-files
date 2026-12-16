import { Icone } from '../componentes/Icone'
import { ListaArquivos } from '../componentes/ListaArquivos'
import { SeloGrupo } from '../componentes/SeloGrupo'
import { CartoesPalco } from '../componentes/CartoesPalco'
import { BotaoArquivo } from '../componentes/BotaoArquivo'
import { SituacaoSelo } from '../componentes/SituacaoSelo'
import { agrupar, hhmm, usarLoja } from '../loja'
import { proporcaoForaDoPadrao, situacaoDe } from '../../comum/situacao'
import { versaoEmUso } from '../../comum/versoes.ts'
import type { Apresentador, ComandoVisor } from '../../comum/tipos'

/** Mesma grade no cabeçalho e nas linhas, para as colunas alinharem. */
const COLUNAS = '3px 40px minmax(130px, 1fr) minmax(190px, 1.7fr) 64px 64px minmax(150px, 1fr) 176px'

/** Barra de rolagem (10 px) + o respiro de 2 px da lista, reservados sempre para as colunas do cabeçalho alinharem com as das linhas. */
const GUTTER_LISTA = 13

/** Com mais que isto o "+N" assume: a coluna não comporta mais botões de 40 px. */
const MAX_BOTOES = 3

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
  const preVoos = usarLoja((s) => s.preVoos)
  const instaladas = usarLoja((s) => s.fontesInstaladas)
  const sit = situacaoDe(p, preVoos, instaladas)
  // Grupo inteiro (com as versões guardadas): só entram os que têm a versão em uso liberada.
  const grupos = agrupar(p.arquivos).filter((g) => versaoEmUso(g).liberado)
  const quem = p.nome || 'apresentador sem nome'
  const alternar = (): void => usarLoja.getState().alternarLinha(p.id)

  // Mesma regra da Montagem: o palco vence a situação, problema é vermelho,
  // o resto fica neutro. Laranja é só de tempo estourado, não entra aqui.
  const acento = noPalco
    ? 'var(--ambar)'
    : sit.tipo === 'problema'
      ? 'var(--vermelho)'
      : 'var(--linha-forte)'

  return (
    <article
      className={`linha ${aberto ? 'aberta' : ''} ${sit.tipo === 'problema' ? 'problema' : ''}`}
    >
      <div className="linha-topo" style={{ gridTemplateColumns: COLUNAS }}>
        <div className="acento" style={{ background: acento }} />

        <span className={`cue ${noPalco ? 'palco' : ''} clicavel`} onClick={alternar}>
          {String(indice + 1).padStart(2, '0')}
        </span>

        <div
          className="nome-linha clicavel"
          style={{ paddingRight: 10 }}
          onClick={alternar}
          title={p.nome || undefined}
        >
          {noPalco && (
            <span style={{ color: 'var(--ambar)', display: 'flex' }}>
              <Icone.Ponto />
            </span>
          )}
          <span className={`nome ${p.nome ? '' : 'sem'}`}>{p.nome || 'Sem nome'}</span>
          <SeloGrupo p={p} />
        </div>

        {/* Os botões são os gatilhos: clicar abre o arquivo no programa do SO. */}
        <div className="tipos">
          {grupos.length === 0 ? (
            <span className="contagem">—</span>
          ) : (
            grupos
              .slice(0, MAX_BOTOES)
              .map((g) => <BotaoArquivo key={g[0].grupo} apresentador={p} grupo={g} compacto />)
          )}
          {grupos.length > MAX_BOTOES && (
            <span className="contagem" title={`${grupos.length} arquivos liberados`}>
              +{grupos.length - MAX_BOTOES}
            </span>
          )}
        </div>

        <span
          className="hora clicavel"
          style={noPalco ? { color: 'var(--ambar)' } : undefined}
          onClick={alternar}
        >
          {hhmm(p.inicioMin)}
        </span>

        <span className="palco-min clicavel" onClick={alternar}>
          {p.duracaoMin} min
        </span>

        <SituacaoSelo
          sit={sit}
          comMotivo
          proporcao={proporcaoForaDoPadrao(p, preVoos)}
        />

        <div className="acao-linha">
          {noPalco ? (
            <span className="no-palco-texto">
              <Icone.Ponto tamanho={8} /> No palco
            </span>
          ) : (
            <button
              className="por-no-palco"
              title={`Colocar ${p.nome || 'este apresentador'} no palco`}
              aria-label={`Pôr ${quem} no palco`}
              onClick={() => usarLoja.getState().definirPalco(p.id)}
            >
              Pôr no palco
            </button>
          )}
          <button
            className="seta"
            style={{ background: 'transparent', border: 0, cursor: 'pointer' }}
            title={aberto ? 'Fechar arquivos' : 'Abrir arquivos'}
            aria-label={`${aberto ? 'Fechar' : 'Abrir'} arquivos de ${quem}`}
            aria-expanded={aberto}
            onClick={alternar}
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

      <div
        className="cabecalho-colunas"
        style={{ gridTemplateColumns: COLUNAS, paddingRight: GUTTER_LISTA }}
      >
        <span />
        <span style={{ textAlign: 'center' }}>Nº</span>
        <span>Apresentador</span>
        <span>Arquivos</span>
        <span>Início</span>
        <span>Palco</span>
        <span>Situação</span>
        <span />
      </div>

      <div className="lista" style={{ scrollbarGutter: 'stable' }}>
        {apresentadores.map((p, i) => (
          <Linha key={p.id} p={p} indice={i} noPalco={i === indicePalco} />
        ))}
      </div>
    </div>
  )
}
