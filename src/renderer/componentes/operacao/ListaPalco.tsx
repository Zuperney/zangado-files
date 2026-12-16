import { useRef, type KeyboardEvent } from 'react'
import { conflitosDeHorario, textoDoConflito } from '../../../comum/horario'
import { Icone } from '../Icone'
import { SeloGrupo } from '../SeloGrupo'
import { usarLoja } from '../../loja'
import { useAgora } from '../../ganchos/useAgora'
import { usarSelecionado } from './usarSelecionado'
import { proporcaoForaDoPadrao, situacaoDe } from '../../../comum/situacao'
import { tempoDaPessoa } from '../../../comum/tempo.ts'
import type { Apresentador } from '../../../comum/tipos'

function Item({
  p,
  indice,
  noPalco,
  escolhido,
  agora
}: {
  p: Apresentador
  indice: number
  noPalco: boolean
  escolhido: boolean
  agora: number
}): JSX.Element {
  const palco = usarLoja((s) => s.palco)
  const preVoos = usarLoja((s) => s.preVoos)
  const instaladas = usarLoja((s) => s.fontesInstaladas)
  const conflito = usarLoja((s) => {
    const c = conflitosDeHorario(s.apresentadores).get(p.id)
    return c ? textoDoConflito(c) : null
  })
  const sit = situacaoDe(p, preVoos, instaladas)
  const proporcao = proporcaoForaDoPadrao(p, preVoos)
  const t = tempoDaPessoa(p, noPalco, palco, agora)
  const estourou = t.estado === 'estourou'
  // Quem nunca falou mostra a duração prevista; quem falou, o que sobra (ou o estouro).
  const tempo = t.estado === 'nao-comecou' ? `${p.duracaoMin} min` : t.texto
  const quem = p.nome || 'Sem nome'

  return (
    <li>
      <button
        className={`op-item ${escolhido ? 'escolhido' : ''} ${noPalco ? 'palco' : ''}`}
        aria-pressed={escolhido}
        aria-label={[
          `${String(indice + 1).padStart(2, '0')} ${quem}`,
          noPalco ? 'no palco' : '',
          estourou ? `passou ${t.texto.slice(1)}` : tempo,
          sit.tipo !== 'pronto' ? [sit.rotulo, sit.motivo].filter(Boolean).join(': ') : '',
          proporcao ? `deck em ${proporcao}` : '',
          conflito ?? ''
        ]
          .filter(Boolean)
          .join(', ')}
        title={conflito || sit.motivo || p.nome || undefined}
        onClick={() => usarLoja.getState().selecionar(p.id)}
      >
        <span className="op-item-n">{String(indice + 1).padStart(2, '0')}</span>
        <span className="op-item-corpo">
          <span className="op-item-nome">
            {noPalco && (
              <span className="op-item-ponto">
                <Icone.Ponto tamanho={8} />
              </span>
            )}
            <span className={`nome ${p.nome ? '' : 'sem'}`}>{quem}</span>
            <SeloGrupo p={p} />
          </span>
          {(sit.tipo !== 'pronto' || proporcao || conflito) && (
            <span className="op-item-selos">
              {sit.tipo !== 'pronto' && (
                <span className={`sit-selo ${sit.tipo}`}>
                  {sit.tipo === 'nada-liberado' && <Icone.Alerta tamanho={12} />}
                  {sit.rotulo}
                </span>
              )}
              {proporcao && <span className="sit-selo">{proporcao}</span>}
              {conflito && <span className="sit-selo conflito">Conflito</span>}
            </span>
          )}
        </span>
        <span
          className={`op-item-tempo ${estourou ? 'estourou' : ''} ${t.estado === 'nao-comecou' ? 'previsto' : ''}`}
        >
          {tempo}
        </span>
      </button>
    </li>
  )
}

/** A lista enxuta da esquerda: clicar só mostra a pessoa nos cartões. */
export function ListaPalco(): JSX.Element {
  const apresentadores = usarLoja((s) => s.apresentadores)
  const palco = usarLoja((s) => s.palco)
  const { indice: indiceEscolhido } = usarSelecionado()
  // Só quem está no palco tem relógio andando; os outros estão parados.
  const agora = useAgora(palco.entrouEm !== null)
  const lista = useRef<HTMLUListElement>(null)

  // Setas sobem e descem na lista, escolhendo junto: o operador não precisa do mouse.
  function aoTeclar(e: KeyboardEvent<HTMLUListElement>): void {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const botoes = [...(lista.current?.querySelectorAll<HTMLButtonElement>('.op-item') ?? [])]
    const atual = botoes.indexOf(document.activeElement as HTMLButtonElement)
    if (atual < 0) return
    e.preventDefault()
    const alvo = botoes[Math.max(0, Math.min(botoes.length - 1, atual + (e.key === 'ArrowDown' ? 1 : -1)))]
    alvo.focus()
    alvo.click()
  }

  return (
    <nav className="op-lista" aria-label="Apresentadores">
      <span className="rotulo op-lista-titulo">Apresentadores · {apresentadores.length}</span>
      <ul className="op-lista-itens" ref={lista} onKeyDown={aoTeclar}>
        {apresentadores.map((p, i) => (
          <Item
            key={p.id}
            p={p}
            indice={i}
            noPalco={i === palco.indice}
            escolhido={i === indiceEscolhido}
            agora={agora}
          />
        ))}
      </ul>
    </nav>
  )
}
