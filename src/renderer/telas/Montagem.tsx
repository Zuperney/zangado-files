import { useEffect, useMemo, useState } from 'react'
import { Icone } from '../componentes/Icone'
import { useCallback } from 'react'
import { ListaArquivos } from '../componentes/ListaArquivos'
import { SeloArquivo } from '../componentes/SeloArquivo'
import { SeloGrupo } from '../componentes/SeloGrupo'
import { useSoltar } from '../ganchos/useSoltar'
import { agrupar, foraDoCollect, hhmm, liberados, totalDeArquivos, usarLoja } from '../loja'
import type { Apresentador } from '../../comum/tipos'

const COLUNAS = '3px 34px 44px minmax(0, 1fr) 104px 116px 148px 128px 40px'

/**
 * Campo de texto que aceita estados intermediários enquanto se digita.
 * Sem isso, apagar a duração para redigitar faria o valor saltar de volta a cada
 * tecla — o estado só é confirmado quando o texto vira um valor válido.
 */
function CampoLivre({
  valor,
  aoConfirmar,
  valida,
  className
}: {
  valor: string
  aoConfirmar: (texto: string) => void
  valida: (texto: string) => boolean
  className: string
}): JSX.Element {
  const [texto, definirTexto] = useState(valor)
  useEffect(() => definirTexto(valor), [valor])

  return (
    <input
      className={className}
      value={texto}
      onChange={(e) => {
        definirTexto(e.target.value)
        if (valida(e.target.value)) aoConfirmar(e.target.value)
      }}
      onBlur={() => definirTexto(valor)}
    />
  )
}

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
  const fora = foraDoCollect(p)
  const vazio = totalDeArquivos(p) === 0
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

  const chip = fora
    ? { classe: 'fora', texto: 'fora do collect' }
    : vazio
      ? { classe: 'neutro', texto: 'sem arquivo' }
      : { classe: 'ok', texto: 'no collect' }

  const acento = fora
    ? 'var(--vermelho)'
    : noPalco
      ? 'var(--ambar)'
      : vazio
        ? 'var(--linha-fraca)'
        : 'var(--linha-forte)'

  return (
    <article
      className={`linha ${aberto ? 'aberta' : ''} ${fora ? 'fora' : ''}`}
      {...propsSoltar}
    >
      <div className="linha-topo" style={{ gridTemplateColumns: COLUNAS, cursor: 'default', height: 60 }}>
        <div className="acento" style={{ background: acento }} />

        <span className="seta" title="Reordenar (em breve)">
          <Icone.Alca />
        </span>

        <span className={`cue ${noPalco ? 'palco' : ''}`}>
          {String(indice + 1).padStart(2, '0')}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, paddingRight: 14 }}>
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

        <div style={{ paddingRight: 10 }}>
          <CampoLivre
            className="campo-discreto mont-hora"
            valor={hhmm(p.inicioMin)}
            valida={(t) => /^\d{1,2}:\d{2}$/.test(t.trim())}
            aoConfirmar={(t) => usarLoja.getState().definirInicio(p.id, t)}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingRight: 10 }}>
          <CampoLivre
            className="campo-discreto mont-dur"
            valor={String(p.duracaoMin)}
            valida={(t) => {
              const n = Number(t.trim())
              return Number.isInteger(n) && n > 0 && n <= 600
            }}
            aoConfirmar={(t) => usarLoja.getState().definirDuracao(p.id, Number(t.trim()))}
          />
          <span style={{ fontSize: 11, color: 'var(--texto-apagado)' }}>min</span>
        </div>

        <div className={`tipos ${pairando ? 'pairando' : ''}`}>
          <button
            className="add-arquivo"
            title="Adicionar arquivo (ou arraste para cima da linha)"
            onClick={escolherArquivos}
          >
            <Icone.Mais tamanho={13} />
          </button>
          {grupos.slice(0, 4).map((g) => (
            <SeloArquivo key={g[0].grupo} nome={g[0].nomeArquivo} ativo={g[0].liberado} />
          ))}
          {grupos.length > 4 && <span className="contagem">+{grupos.length - 4}</span>}
        </div>

        <span className={`chip ${chip.classe}`}>{chip.texto}</span>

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
              style={{ height: 26, fontSize: 11, padding: '0 10px' }}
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

export function Montagem(): JSX.Element {
  const apresentadores = usarLoja((s) => s.apresentadores)
  const indice = usarLoja((s) => s.palco.indice)

  const anterior = apresentadores[indice - 1]
  const atual = apresentadores[indice]
  const proximo = apresentadores[indice + 1]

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
        classe: i === indice ? 'agora' : i < indice ? 'passou' : foraDoCollect(p) ? 'fora' : ''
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
  }, [apresentadores, indice])

  const primeiro = apresentadores[0]
  const ultimo = apresentadores[apresentadores.length - 1]
  const janela = primeiro
    ? `${hhmm(primeiro.inicioMin)} → ${hhmm(ultimo.inicioMin + ultimo.duracaoMin)}`
    : 'sem apresentadores'

  return (
    <div className="painel">
      <div className="cartoes-palco">
        <div className="cartao">
          <span className="rotulo">Anterior</span>
          <span className="cartao-nome apagado">{anterior?.nome || '—'}</span>
          <span className="cartao-info">
            {anterior
              ? `${hhmm(anterior.inicioMin)} · ${anterior.duracaoMin} min · encerrado`
              : 'ninguém ainda'}
          </span>
        </div>

        <div className="cartao destaque">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <span style={{ color: 'var(--ambar)', display: 'flex' }}>
              <Icone.Ponto />
            </span>
            <span className="rotulo" style={{ color: 'var(--ambar)' }}>
              No palco agora
            </span>
            <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--texto-apagado)' }}>
              quem entra no palco se decide na Operação
            </span>
          </div>
          <span className="cartao-nome">{atual?.nome || '—'}</span>
          <span className="cartao-info">
            {atual
              ? `${hhmm(atual.inicioMin)} → ${hhmm(atual.inicioMin + atual.duracaoMin)}`
              : 'nenhum apresentador'}
          </span>
        </div>

        <div className="cartao">
          <span className="rotulo">Próximo</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span className="cartao-nome">{proximo?.nome || '—'}</span>
            {proximo && foraDoCollect(proximo) && (
              <span className="chip fora">fora do collect</span>
            )}
          </div>
          <span className="cartao-info">
            {proximo
              ? `${hhmm(proximo.inicioMin)} · ${proximo.duracaoMin} min`
              : 'último do dia'}
          </span>
        </div>
      </div>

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
        <span />
        <span style={{ textAlign: 'center' }}>Cue</span>
        <span style={{ paddingLeft: 10 }}>Apresentador</span>
        <span style={{ paddingLeft: 10 }}>Início</span>
        <span style={{ paddingLeft: 10 }}>Palco</span>
        <span>Arquivos</span>
        <span>Collect</span>
        <span />
      </div>

      <div className="lista">
        {apresentadores.map((p, i) => (
          <LinhaMontagem key={p.id} p={p} indice={i} noPalco={i === indice} />
        ))}
        <button className="adicionar" onClick={() => usarLoja.getState().adicionarApresentador()}>
          <Icone.Mais />
          Adicionar apresentador
        </button>
      </div>
    </div>
  )
}
