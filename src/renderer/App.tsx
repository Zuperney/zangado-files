import { useEffect, useMemo } from 'react'
import { Icone } from './componentes/Icone'
import { ModalConflito, ModalMediaDesk, ModalNovoEvento, ModalVersao } from './componentes/Modais'
import { ModalOsc } from './componentes/ModalOsc'
import { Configuracoes } from './telas/Configuracoes'
import { Montagem } from './telas/Montagem'
import { Operacao } from './telas/Operacao'
import { Vazio } from './telas/Vazio'
import { derivarContexto, foraDoCollect, liberados, usarLoja } from './loja'
import { contarParaCopiar } from '../comum/situacao'
import { comandoDaTecla } from '../comum/passador.ts'

export function App(): JSX.Element {
  const s = usarLoja()

  useEffect(() => {
    void usarLoja.getState().iniciar()
  }, [])

  // Instalar uma fonte acontece fora daqui, no Windows. Reler na volta para a
  // janela faz o aviso sumir sozinho, sem botão de conferir de novo.
  useEffect(() => {
    const reler = (): void => void usarLoja.getState().atualizarFontes()
    window.addEventListener('focus', reler)
    return () => window.removeEventListener('focus', reler)
  }, [])

  // Soltar um arquivo fora de uma zona faria o Electron navegar para ele e
  // trocar a janela do app pelo arquivo. Bloqueamos no documento inteiro.
  useEffect(() => {
    const bloquear = (e: Event): void => e.preventDefault()
    window.addEventListener('dragover', bloquear)
    window.addEventListener('drop', bloquear)
    return () => {
      window.removeEventListener('dragover', bloquear)
      window.removeEventListener('drop', bloquear)
    }
  }, [])

  // Passador de slides (Cue Light): chega como tecla na janela em foco. Na
  // captura, para vir antes da lista; quem está digitando ou respondendo a uma
  // confirmação não perde a tecla.
  useEffect(() => {
    const teclar = (e: KeyboardEvent): void => {
      const comando = comandoDaTecla(e.key)
      if (!comando || e.ctrlKey || e.altKey || e.metaKey) return
      const alvo = e.target as HTMLElement
      if (alvo.closest('input, textarea, select, [contenteditable="true"]')) return
      if (document.querySelector('[aria-modal="true"]')) return
      // Sem nada no visor, as setas para cima e para baixo seguem na lista.
      const naLista = (e.key === 'ArrowUp' || e.key === 'ArrowDown') && alvo.closest('.op-lista')
      if (naLista && !usarLoja.getState().visor.aberto) return
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) void window.zangado.passador(comando)
    }
    window.addEventListener('keydown', teclar, true)
    const parar = window.zangado.aoVisorMudar((visor) => usarLoja.setState({ visor }))
    return () => {
      window.removeEventListener('keydown', teclar, true)
      parar()
    }
  }, [])

  // Comandos que chegam pela rede (Companion, Stream Deck) caem aqui.
  useEffect(() => {
    return window.zangado.aoComando((c) => {
      const loja = usarLoja.getState()
      if (c.acao === 'proximo') loja.chamarProximo()
      else if (c.acao === 'voltar') loja.voltarApresentador()
      else if (c.acao === 'collect') void loja.rodarCollect()
      else if (c.acao === 'palco') {
        const alvo = loja.apresentadores[c.cue - 1]
        if (alvo) loja.definirPalco(alvo.id)
        else loja.mostrarAviso(`Não existe apresentador no cue ${c.cue}.`)
      } else if (c.acao === 'abrir') {
        // Cue 0 quer dizer "quem está no palco": é o botão que o operador
        // aperta sem olhar o número, no meio do evento.
        const alvo = c.cue === 0 ? loja.apresentadores[loja.palco.indice] : loja.apresentadores[c.cue - 1]
        const arquivo = alvo
          ? (liberados(alvo).find((a) => a.tipo === 'apresentacao') ?? liberados(alvo)[0])
          : undefined
        if (arquivo) void loja.dispararArquivo(arquivo.id)
        else if (alvo) loja.mostrarAviso(`${alvo.nome || 'O apresentador'} não tem arquivo liberado.`)
        else loja.mostrarAviso(`Não existe apresentador no cue ${c.cue}.`)
      }
    })
  }, [])

  useEffect(() => {
    if (!s.aviso) return
    // Com "Desfazer" na tela o aviso fica mais, para dar tempo de decidir.
    const comDesfazer = usarLoja.getState().desfazer?.rotulo === s.aviso
    const t = setTimeout(() => usarLoja.getState().limparAviso(), comDesfazer ? 10000 : 5000)
    return () => clearTimeout(t)
  }, [s.aviso])

  // O painel precisa saber quem esta no palco e quais slides tem video. Em vez
  // de o monitor vasculhar o estado, o app empurra o contexto quando ele muda.
  const contextoSerial = JSON.stringify(derivarContexto(s))
  useEffect(() => {
    if (!s.statusMonitor.ligado) return
    void window.zangado.monitorContexto(JSON.parse(contextoSerial))
  }, [contextoSerial, s.statusMonitor.ligado])

  const pendentes = useMemo(() => s.apresentadores.filter(foraDoCollect), [s.apresentadores])
  const paraCopiar = useMemo(() => contarParaCopiar(s.apresentadores), [s.apresentadores])
  const vazio = s.apresentadores.length === 0
  const semCollect = s.config.dirCollect.trim() === ''
  const semNomeEvento = s.evento.nome.trim() === ''

  async function abrirMediaDesk(): Promise<void> {
    const caminho = s.config.mediaDesk.trim()
    if (!caminho) {
      usarLoja.setState({ tela: 'config', telaAnterior: s.tela })
      usarLoja.getState().mostrarAviso('Defina o caminho do Media Desk primeiro.')
      return
    }
    const estado = await window.zangado.conferirCaminho(caminho)
    if (!estado.existe) {
      usarLoja.setState({
        modal: {
          tipo: 'media-desk',
          caminho,
          motivo: estado.expirou
            ? 'O caminho não respondeu a tempo — provavelmente a rede caiu ou o servidor está desligado.'
            : 'O caminho configurado não foi encontrado. Pode ter mudado desde o último evento.'
        }
      })
      return
    }
    const erro = await window.zangado.abrirPasta(caminho)
    usarLoja
      .getState()
      .mostrarAviso(erro ? `Não foi possível abrir: ${erro}` : `Abrindo ${caminho} no explorador.`)
  }

  function rodarCollect(): void {
    void usarLoja.getState().rodarCollect()
  }

  return (
    <div className="app">
      <header className="barra">
        <div className="marca">
          <Icone.Marca tamanho={18} />
          <span className="marca-nome">
            <b>Zangado</b> Files
          </span>
        </div>

        <div className="divisor" />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <span className="rotulo">Evento</span>
          <input
            className="campo-discreto evento-campo"
            placeholder="Dê um nome ao evento"
            value={s.evento.nome}
            onChange={(e) => usarLoja.getState().definirNomeEvento(e.target.value)}
          />
        </div>

        {!vazio && (
          <div className="segmentado" style={{ marginLeft: 8 }}>
            <button
              className={s.tela === 'montagem' ? 'ativo' : ''}
              onClick={() => usarLoja.getState().irPara('montagem')}
              title="Decidir nomes, horários, ordem e arquivos"
            >
              Montagem
            </button>
            <button
              className={s.tela === 'operacao' ? 'ativo' : ''}
              onClick={() => usarLoja.getState().irPara('operacao')}
              title="O dia do evento: acompanhar e dar o play"
            >
              Operação
            </button>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
          <button
            className="btn btn-fantasma"
            disabled={vazio}
            onClick={() => usarLoja.setState({ modal: { tipo: 'novo-evento' } })}
          >
            <Icone.Mais />
            Novo evento
          </button>
          <button className="btn" onClick={abrirMediaDesk}>
            <Icone.Pasta />
            Media Desk
          </button>
          <button
            className="btn btn-primario"
            disabled={vazio || semCollect || semNomeEvento || s.coletando || pendentes.length === 0}
            onClick={rodarCollect}
            title={
              semNomeEvento
                ? 'Dê um nome ao evento: é ele que nomeia a pasta'
                : semCollect
                  ? 'Defina o diretório de collect em Configurações'
                  : pendentes.length === 0
                    ? 'Nada pendente para copiar'
                    : 'Copia os arquivos para a pasta do evento'
            }
          >
            <Icone.Caixa />
            {s.coletando
              ? 'Copiando…'
              : paraCopiar > 0
                ? `Collect Files (${paraCopiar})`
                : 'Collect Files'}
          </button>
          <button
            className={`btn btn-icone ${s.tela === 'config' ? 'ativo' : ''}`}
            onClick={() => usarLoja.getState().alternarConfig()}
            title="Configurações"
          >
            <Icone.Engrenagem />
          </button>
        </div>
      </header>

      {!vazio && semNomeEvento && (
        <div className="faixa-alerta ambar">
          <Icone.Alerta tamanho={15} />
          <span className="texto">
            <span className="forte">Este evento ainda não tem nome.</span> É o nome que vira a pasta
            do Collect — sem ele, os apresentadores de hoje se misturam com os de todos os outros
            dias na mesma pasta.
          </span>
          <button
            className="btn btn-primario"
            onClick={() => {
              const campo = document.querySelector<HTMLInputElement>('.evento-campo')
              campo?.focus()
              campo?.select()
            }}
          >
            Nomear agora
          </button>
        </div>
      )}

      <div className="corpo">
        {s.tela === 'config' ? (
          <Configuracoes />
        ) : vazio ? (
          <Vazio />
        ) : s.tela === 'montagem' ? (
          <Montagem />
        ) : (
          <Operacao />
        )}
      </div>

      <footer className="rodape">
        <span>
          COLLECT{' '}
          {semCollect ? (
            <span className="pendente">não definido</span>
          ) : (
            <span
              className="valor clicavel"
              title="Abrir a pasta do evento no explorador"
              onClick={() => void usarLoja.getState().abrirPastaDoEvento()}
              style={{ textDecorationLine: 'underline', textDecorationStyle: 'dotted' }}
            >
              {s.config.dirCollect}
            </span>
          )}
        </span>
        <span className="sep">|</span>
        <span>
          MEDIA DESK{' '}
          {s.config.mediaDesk ? (
            <span className="valor">{s.config.mediaDesk}</span>
          ) : (
            <span className="pendente">não definido</span>
          )}
        </span>
        <span className="direita">
          {vazio
            ? 'nenhum apresentador'
            : `${s.apresentadores.length} ${s.apresentadores.length === 1 ? 'apresentador' : 'apresentadores'} · ${paraCopiar === 0 ? 'nada a copiar' : `${paraCopiar} arquivo${paraCopiar === 1 ? '' : 's'} a copiar`}`}
        </span>
      </footer>

      {s.modal?.tipo === 'novo-evento' && <ModalNovoEvento />}
      {s.modal?.tipo === 'media-desk' && <ModalMediaDesk />}
      {s.modal?.tipo === 'conflito' && <ModalConflito />}
      {s.modal?.tipo === 'versao' && <ModalVersao />}
      {s.modal?.tipo === 'osc' && <ModalOsc />}

      {s.aviso && (
        <div className="aviso">
          <span>{s.aviso}</span>
          {s.desfazer?.rotulo === s.aviso && (
            <button className="aviso-acao" onClick={() => usarLoja.getState().desfazerRemocao()}>
              Desfazer
            </button>
          )}
          <button onClick={() => usarLoja.getState().limparAviso()} title="Fechar">
            <Icone.Fechar />
          </button>
        </div>
      )}
    </div>
  )
}
