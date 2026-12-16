import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Icone } from '../Icone'
import { usarLoja } from '../../loja'

/**
 * Confirmação do Reiniciar. O foco começa em Cancelar: um Enter ou espaço
 * apertado sem querer no meio do evento não zera o tempo de ninguém.
 */
function ConfirmarReinicio({ fechar }: { fechar: () => void }): JSX.Element {
  const cancelar = useRef<HTMLButtonElement>(null)
  const confirmar = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    cancelar.current?.focus()
  }, [])

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>): void {
    if (e.key === 'Escape') {
      e.stopPropagation()
      fechar()
    } else if (e.key === 'Tab') {
      // O foco não sai da caixa: só há os dois botões.
      e.preventDefault()
      const alvo = document.activeElement === cancelar.current ? confirmar : cancelar
      alvo.current?.focus()
    }
  }

  return (
    <div className="cortina" onClick={fechar}>
      <div
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="titulo-reiniciar"
        aria-describedby="texto-reiniciar"
        // Focável: clicar no texto da caixa leva o foco para ela, não para o
        // documento, e Esc e Tab continuam presos aqui.
        tabIndex={-1}
        style={{ width: 460, outline: 'none' }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={aoTeclar}
      >
        <div className="modal-cabeca">
          <div className="modal-selo atencao">
            <Icone.Relogio tamanho={18} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span id="titulo-reiniciar" className="modal-titulo">
              Reiniciar o evento?
            </span>
            <span id="texto-reiniciar" className="modal-texto">
              Os tempos de todos os apresentadores voltam a zero e o palco volta ao primeiro da
              lista, com o relógio parado. Não dá para desfazer.
            </span>
          </div>
        </div>
        <div className="modal-acoes">
          <button className="btn" ref={cancelar} onClick={fechar}>
            Cancelar
          </button>
          <button
            className="btn btn-primario"
            ref={confirmar}
            onClick={() => {
              usarLoja.getState().reiniciarEvento()
              fechar()
            }}
          >
            Reiniciar e zerar tempos
          </button>
        </div>
      </div>
    </div>
  )
}

/** "Iniciar evento" dispara o relógio de quem está no palco; "Reiniciar" pede confirmação. */
export function BotoesEvento(): JSX.Element {
  const entrouEm = usarLoja((s) => s.palco.entrouEm)
  const atual = usarLoja((s) => s.apresentadores[s.palco.indice])
  const [confirmando, definirConfirmando] = useState(false)
  const reiniciar = useRef<HTMLButtonElement>(null)
  const andando = entrouEm !== null

  function fechar(): void {
    definirConfirmando(false)
    // O foco volta para onde estava, não para o começo da página.
    requestAnimationFrame(() => reiniciar.current?.focus())
  }

  return (
    <div className="op-botoes">
      <button
        className="btn btn-primario"
        disabled={andando || !atual}
        onClick={() => atual && usarLoja.getState().definirPalco(atual.id)}
        title={
          andando
            ? 'O relógio já está andando'
            : `Começar a contar o tempo de ${atual?.nome || 'quem está no palco'}`
        }
      >
        <Icone.Relogio tamanho={13} />
        {andando ? 'Evento em andamento' : 'Iniciar evento'}
      </button>
      <button
        className="btn"
        ref={reiniciar}
        onClick={() => definirConfirmando(true)}
        title="Zerar todos os tempos e voltar ao primeiro"
      >
        Reiniciar
      </button>
      {confirmando && <ConfirmarReinicio fechar={fechar} />}
    </div>
  )
}
