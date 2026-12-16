import { useEffect, useMemo, useState } from 'react'
import { Icone } from '../componentes/Icone'
import { useCallback } from 'react'
import { ListaArquivos } from '../componentes/ListaArquivos'
import { CartaoArquivo } from '../componentes/CartaoArquivo'
import { SeloGrupo } from '../componentes/SeloGrupo'
import { SituacaoSelo } from '../componentes/SituacaoSelo'
import { useSoltar } from '../ganchos/useSoltar'
import { agrupar, hhmm, liberados, usarLoja } from '../loja'
import {
  proporcaoForaDoPadrao,
  resumoDeSituacoes,
  situacaoDe,
  type TipoSituacao
} from '../../comum/situacao'
import type { Apresentador } from '../../comum/tipos'

const COLUNAS = '3px 40px minmax(150px, 1fr) 76px 84px minmax(220px, 1.7fr) 168px 44px'

/**
 * Campo de texto que aceita estados intermediários enquanto se digita.
 * Sem isso, apagar a duração para redigitar faria o valor saltar de volta a cada
 * tecla — o estado só é confirmado quando o texto vira um valor válido.
 *
 * `confirmarAo: 'saida'` é para o horário: confirmar por tecla reordenaria a
 * lista no meio da digitação ("9:00" já valeria antes de virar "9:30"). Aí só
 * Enter ou sair do campo confirmam, e um valor inválido volta ao anterior.
 */
function CampoLivre({
  valor,
  aoConfirmar,
  valida,
  className,
  confirmarAo = 'tecla'
}: {
  valor: string
  aoConfirmar: (texto: string) => void
  valida: (texto: string) => boolean
  className: string
  confirmarAo?: 'tecla' | 'saida'
}): JSX.Element {
  const [texto, definirTexto] = useState(valor)
  useEffect(() => definirTexto(valor), [valor])

  return (
    <input
      className={className}
      value={texto}
      onChange={(e) => {
        definirTexto(e.target.value)
        if (confirmarAo === 'tecla' && valida(e.target.value)) aoConfirmar(e.target.value)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
      onBlur={() => {
        if (confirmarAo === 'saida' && texto !== valor && valida(texto)) aoConfirmar(texto)
        definirTexto(valor)
      }}
    />
  )
}

const MAX_CARTOES = 2

function LinhaMontagem({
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
  const grupos = agrupar(p.arquivos)
  const quantosLiberados = liberados(p).length

  const receber = useCallback(
    async (caminhos: string[]) => {
      const inspecionados = await window.zangado.inspecionar(caminhos)
      usarLoja.getState().receberArquivos(p.id, inspecionados)
    },
    [p.id]
  )
  const { pairando, propsSoltar } = useSoltar(receber)

  async function escolherArquivos(): Promise<void> {
    const caminhos = await window.zangado.escolherArquivos()
    if (caminhos.length > 0) await receber(caminhos)
  }

  // O palco vence a situação: é a cor que o operador procura primeiro.
  const acento = noPalco
    ? 'var(--ambar)'
    : sit.tipo === 'problema'
      ? 'var(--vermelho)'
      : 'var(--linha-forte)'

  return (
    <article
      className={`linha ${aberto ? 'aberta' : ''} ${sit.tipo === 'problema' ? 'problema' : ''}`}
      {...propsSoltar}
    >
      <div className="linha-topo" style={{ gridTemplateColumns: COLUNAS, cursor: 'default', height: 68 }}>
        <div className="acento" style={{ background: acento }} />

        <span className={`cue ${noPalco ? 'palco' : ''}`}>
          {String(indice + 1).padStart(2, '0')}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, paddingRight: 10 }}>
          {noPalco && (
            <span style={{ color: 'var(--ambar)', display: 'flex' }}>
              <Icone.Ponto />
            </span>
          )}
          <input
            className="campo-discreto mont-nome"
            placeholder="Nome do apresentador"
            value={p.nome}
            onChange={(e) => usarLoja.getState().renomear(p.id, e.target.value)}
          />
          <SeloGrupo p={p} />
        </div>

        <div style={{ paddingRight: 8 }}>
          <CampoLivre
            className="campo-discreto mont-hora"
            confirmarAo="saida"
            valor={hhmm(p.inicioMin)}
            valida={(t) => /^\d{1,2}:\d{2}$/.test(t.trim())}
            aoConfirmar={(t) => usarLoja.getState().definirInicio(p.id, t)}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4, paddingRight: 8 }}>
          <CampoLivre
            className="campo-discreto mont-dur"
            valor={String(p.duracaoMin)}
            valida={(t) => {
              const n = Number(t.trim())
              return Number.isInteger(n) && n > 0 && n <= 600
            }}
            aoConfirmar={(t) => usarLoja.getState().definirDuracao(p.id, Number(t.trim()))}
          />
          <span style={{ fontSize: 12, color: 'var(--texto-apagado)' }}>min</span>
        </div>

        <div className={`tipos ${pairando ? 'pairando' : ''}`}>
          <button
            className="add-arquivo"
            title="Adicionar arquivo (ou arraste para cima da linha)"
            onClick={escolherArquivos}
          >
            <Icone.Mais tamanho={13} />
          </button>
          {grupos.slice(0, MAX_CARTOES).map((g) => (
            <CartaoArquivo key={g[0].grupo} grupo={g} />
          ))}
          {grupos.length > MAX_CARTOES && (
            <span className="contagem" title={`${grupos.length} arquivos`}>
              +{grupos.length - MAX_CARTOES}
            </span>
          )}
        </div>

        <SituacaoSelo
          sit={sit}
          comMotivo
          proporcao={proporcaoForaDoPadrao(p, preVoos)}
        />

        <div style={{ display: 'flex', alignItems: 'center' }}>
          <button
            className="seta"
            style={{ background: 'transparent', border: 0, cursor: 'pointer' }}
            title={aberto ? 'Fechar arquivos' : 'Abrir arquivos'}
            onClick={() => usarLoja.getState().alternarLinha(p.id)}
          >
            {aberto ? <Icone.Cima /> : <Icone.Baixo />}
          </button>
        </div>
      </div>

      {aberto && (
        <div className="detalhe">
          <ListaArquivos apresentadorId={p.id} arquivos={p.arquivos} modo="montagem" />

          <button
            className={`zona-drop ${pairando ? 'pairando' : ''}`}
            onClick={escolherArquivos}
          >
            <Icone.Soltar />
            soltar arquivo de {p.nome || 'quem ainda não tem nome'}
          </button>

          <div className="rodape-detalhe">
            <span>
              {quantosLiberados === 0
                ? 'Nada liberado — a operação não vai ver nenhum arquivo deste apresentador.'
                : `${quantosLiberados} de ${p.arquivos.length} liberado(s) para o palco.`}
            </span>
            <button
              className="btn btn-perigo"
              style={{ height: 36, fontSize: 12, padding: '0 10px' }}
              onClick={() => usarLoja.getState().remover(p.id)}
            >
              <Icone.Lixeira tamanho={12} />
              Remover apresentador
            </button>
          </div>
        </div>
      )}
    </article>
  )
}

/** Ordem em que a faixa lista as contagens: do que mais atrapalha ao que está resolvido. */
const ORDEM_RESUMO: Array<[TipoSituacao, string]> = [
  ['problema', 'Problema'],
  ['nada-liberado', 'Nada liberado'],
  ['sem-arquivo', 'Sem arquivo'],
  ['falta-copiar', 'Falta copiar'],
  ['pronto', 'Pronto']
]

/**
 * Uma linha com a contagem de cada situação (as zeradas somem), na cor do selo
 * da linha. Tudo pronto vira um texto único; lista vazia não mostra nada.
 */
function FaixaResumo({ apresentadores }: { apresentadores: Apresentador[] }): JSX.Element | null {
  const preVoos = usarLoja((s) => s.preVoos)
  const instaladas = usarLoja((s) => s.fontesInstaladas)
  const r = useMemo(
    () => resumoDeSituacoes(apresentadores.map((p) => situacaoDe(p, preVoos, instaladas))),
    [apresentadores, preVoos, instaladas]
  )
  if (apresentadores.length === 0) return null

  const tudoPronto = r.pronto === apresentadores.length
  return (
    <div className="faixa-resumo" role="status">
      {tudoPronto ? (
        <span className="sit-selo pronto">Tudo pronto</span>
      ) : (
        ORDEM_RESUMO.filter(([tipo]) => r[tipo] > 0).map(([tipo, rotulo]) => (
          <span key={tipo} className={`sit-selo ${tipo}`}>
            {tipo === 'nada-liberado' && <Icone.Alerta tamanho={13} />}
            {r[tipo]} {rotulo}
          </span>
        ))
      )}
    </div>
  )
}

export function Montagem(): JSX.Element {
  const apresentadores = usarLoja((s) => s.apresentadores)
  const indice = usarLoja((s) => s.palco.indice)

  const preVoos = usarLoja((s) => s.preVoos)
  const instaladas = usarLoja((s) => s.fontesInstaladas)

  /**
   * A régua é em minutos de relógio, não em duração: os vãos entre uma palestra
   * e a seguinte ocupam espaço proporcional. Sem isso um intervalo de almoço
   * apareceria do mesmo tamanho de uma troca de cinco minutos.
   */
  const blocos = useMemo(() => {
    const saida: Array<{
      chave: string
      peso: number
      vao: boolean
      intervalo: boolean
      nome: string
      meta: string
      classe: string
    }> = []

    apresentadores.forEach((p, i) => {
      saida.push({
        chave: p.id,
        peso: Math.max(1, p.duracaoMin),
        vao: false,
        intervalo: false,
        nome: p.nome || 'Sem nome',
        meta: `${hhmm(p.inicioMin)} · ${p.duracaoMin}'`,
        classe: i === indice ? 'agora' : i < indice ? 'passou' : situacaoDe(p, preVoos, instaladas).tipo === 'problema' ? 'fora' : ''
      })

      const seguinte = apresentadores[i + 1]
      if (!seguinte) return
      const vao = seguinte.inicioMin - (p.inicioMin + p.duracaoMin)
      if (vao <= 0) return
      saida.push({
        chave: `${p.id}-vao`,
        peso: vao,
        vao: true,
        intervalo: vao >= 60,
        nome: '',
        meta:
          vao >= 60
            ? `INTERVALO · ${hhmm(p.inicioMin + p.duracaoMin)} → ${hhmm(seguinte.inicioMin)}`
            : '',
        classe: 'vao'
      })
    })

    return saida
  }, [apresentadores, indice, preVoos, instaladas])

  // Arquivos soltos no botão viram apresentadores novos, um por arquivo.
  const criar = useCallback(async (caminhos: string[]) => {
    const inspecionados = await window.zangado.inspecionar(caminhos)
    usarLoja.getState().criarPorArquivos(inspecionados)
  }, [])
  const { pairando, propsSoltar } = useSoltar(criar)

  const primeiro = apresentadores[0]
  const ultimo = apresentadores[apresentadores.length - 1]
  const janela = primeiro
    ? `${hhmm(primeiro.inicioMin)} → ${hhmm(ultimo.inicioMin + ultimo.duracaoMin)}`
    : 'sem apresentadores'

  return (
    <div className="painel">
      <FaixaResumo apresentadores={apresentadores} />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 7, flexShrink: 0 }}>
        <span className="rotulo">Linha do tempo · {janela}</span>
        <div className="linha-do-tempo">
          {blocos.map((b) => (
            <div key={b.chave} className={`bloco ${b.classe}`} style={{ flexGrow: b.peso }}>
              {b.vao ? (
                b.intervalo && <span className="bloco-meta">{b.meta}</span>
              ) : (
                <>
                  <span className="bloco-nome">{b.nome}</span>
                  <span className="bloco-meta">{b.meta}</span>
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="cabecalho-colunas" style={{ gridTemplateColumns: COLUNAS }}>
        <span />
        <span style={{ textAlign: 'center' }}>Nº</span>
        <span style={{ paddingLeft: 10 }}>Apresentador</span>
        <span style={{ paddingLeft: 10 }}>Início</span>
        <span style={{ paddingLeft: 10 }}>Palco</span>
        <span>Arquivos</span>
        <span>Situação</span>
        <span />
      </div>

      <div className="lista">
        {apresentadores.map((p, i) => (
          <LinhaMontagem key={p.id} p={p} indice={i} noPalco={i === indice} />
        ))}
        <button
          className={`adicionar ${pairando ? 'pairando' : ''}`}
          title="Adicionar apresentador (ou solte arquivos aqui)"
          onClick={() => usarLoja.getState().adicionarApresentador()}
          {...propsSoltar}
        >
          <Icone.Mais />
          Adicionar apresentador
        </button>
      </div>
    </div>
  )
}
