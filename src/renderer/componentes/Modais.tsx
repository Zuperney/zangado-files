import { useState } from 'react'
import { Icone } from './Icone'
import { horaCurta, tamanhoLegivel, usarLoja } from '../loja'

export function ModalNovoEvento(): JSX.Element {
  const fechar = usarLoja((s) => s.fecharModal)

  return (
    <div className="cortina" onClick={fechar}>
      <div className="modal" style={{ width: 500 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-cabeca">
          <div className="modal-selo alerta">
            <Icone.Lixeira tamanho={18} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="modal-titulo">Começar um evento novo?</span>
            <span className="modal-texto">
              O evento atual sai da tela e o Zangado volta vazio. É a única coisa que apaga o estado
              salvo.
            </span>
          </div>
        </div>

        <div className="estado-caminho ok">
          <Icone.Check tamanho={13} />
          <span>
            Os arquivos já coletados continuam na pasta do evento — o Collect não é desfeito.
          </span>
        </div>

        <div className="modal-acoes">
          <button className="btn" onClick={fechar}>
            Cancelar
          </button>
          <button
            className="btn btn-solido-perigo"
            onClick={() => usarLoja.getState().novoEvento()}
          >
            Começar do zero
          </button>
        </div>
      </div>
    </div>
  )
}

export function ModalMediaDesk(): JSX.Element | null {
  const modal = usarLoja((s) => s.modal)
  const fechar = usarLoja((s) => s.fecharModal)
  if (modal?.tipo !== 'media-desk') return null

  // Capturado fora da closure: o narrowing do union não atravessa a função async.
  const caminho = modal.caminho

  async function tentarDeNovo(): Promise<void> {
    const estado = await window.zangado.conferirCaminho(caminho)
    if (estado.existe) {
      usarLoja.setState({ modal: null })
      await window.zangado.abrirPasta(caminho)
      usarLoja.getState().mostrarAviso('Respondeu agora. Abrindo a pasta.')
    } else {
      usarLoja.getState().mostrarAviso('Continua sem resposta. Confira a rede ou ajuste o caminho.')
    }
  }

  return (
    <div className="cortina" onClick={fechar}>
      <div className="modal" style={{ width: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-cabeca">
          <div className="modal-selo alerta">
            <Icone.Alerta tamanho={18} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="modal-titulo">Media Desk não encontrado</span>
            <span className="modal-texto">{modal.motivo}</span>
          </div>
        </div>

        <div className="estado-caminho neutro">
          <Icone.Pasta tamanho={15} />
          <span style={{ fontFamily: 'var(--fonte-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {caminho}
          </span>
        </div>

        <div className="modal-texto" style={{ display: 'flex', gap: 9, fontSize: 11.5 }}>
          <Icone.Info tamanho={14} />
          <span>
            Nada do seu evento foi afetado — o Zangado não lê nem escreve no Media Desk, só abre a
            pasta pra você.
          </span>
        </div>

        <div className="modal-acoes">
          <button className="btn" onClick={tentarDeNovo}>
            Tentar de novo
          </button>
          <button
            className="btn btn-primario"
            onClick={() => {
              const s = usarLoja.getState()
              usarLoja.setState({ modal: null, telaAnterior: s.tela, tela: 'config' })
            }}
          >
            <Icone.Engrenagem tamanho={14} />
            Abrir configurações
          </button>
        </div>
      </div>
    </div>
  )
}

export function ModalConflito(): JSX.Element | null {
  const modal = usarLoja((s) => s.modal)
  const fechar = usarLoja((s) => s.fecharModal)
  const [manterEntrando, definirManterEntrando] = useState(true)
  if (modal?.tipo !== 'conflito') return null

  const { entrando, existente } = modal
  const base = entrando.nomeArquivo.replace(/(\.[^.]+)$/, '')
  const ext = entrando.nomeArquivo.slice(base.length)
  const renomeada = `${base}_v1${ext}`

  const pasta = (caminho: string): string => caminho.replace(/[\\/][^\\/]+$/, '')

  return (
    <div className="cortina" onClick={fechar}>
      <div className="modal" style={{ width: 660 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-cabeca">
          <div className="modal-selo atencao">
            <Icone.Documento tamanho={18} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="modal-titulo">Dois arquivos com o mesmo nome</span>
            <span className="modal-texto">
              Já existe uma versão chamada{' '}
              <code style={{ fontFamily: 'var(--fonte-mono)', color: 'var(--texto)' }}>
                {entrando.nomeArquivo}
              </code>
              . Qual das duas é a versão final?
            </span>
          </div>
        </div>

        <div className="escolhas">
          <button
            className={`escolha ${!manterEntrando ? 'marcada' : ''}`}
            onClick={() => definirManterEntrando(false)}
          >
            <span className="escolha-rotulo">
              <span className="radio" />
              Já no Zangado
            </span>
            <span className="escolha-arquivo">{existente.nomeArquivo}</span>
            <span className="escolha-meta">{pasta(existente.origem)}</span>
            <span className="escolha-meta">
              {horaCurta(existente.mtime)} · {tamanhoLegivel(existente.tamanho)}
            </span>
          </button>

          <button
            className={`escolha ${manterEntrando ? 'marcada' : ''}`}
            onClick={() => definirManterEntrando(true)}
          >
            <span className="escolha-rotulo">
              <span className="radio" />
              Arquivo que você soltou
            </span>
            <span className="escolha-arquivo">{entrando.nomeArquivo}</span>
            <span className="escolha-meta">{pasta(entrando.caminho)}</span>
            <span className="escolha-meta">
              {horaCurta(entrando.mtime)} · {tamanhoLegivel(entrando.tamanho)}
            </span>
          </button>
        </div>

        <div className="previa">
          <span className="rotulo">Na pasta de collect vai ficar assim</span>
          <div className="previa-item">
            <span style={{ color: 'var(--texto)' }}>{entrando.nomeArquivo}</span>
            <span className="marca-final">
              ← versão final ({manterEntrando ? 'a que você soltou' : 'a que já estava'})
            </span>
          </div>
          <div className="previa-item">
            <span style={{ color: 'var(--texto-medio)' }}>{renomeada}</span>
            <span className="marca-outra">← renomeada para não conflitar</span>
          </div>
        </div>

        <div className="modal-acoes">
          <span className="nota">
            Nenhuma versão é apagada — as duas continuam na linha do apresentador.
          </span>
          <button className="btn" onClick={fechar}>
            Cancelar
          </button>
          <button
            className="btn btn-primario"
            onClick={() => usarLoja.getState().resolverConflito(manterEntrando)}
          >
            Confirmar versão final
          </button>
        </div>
      </div>
    </div>
  )
}
