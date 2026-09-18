import { useEffect, useState } from 'react'
import { Icone } from '../componentes/Icone'
import { usarLoja } from '../loja'
import type { EstadoCaminho } from '../../comum/tipos'

function EstadoDoCaminho({ caminho }: { caminho: string }): JSX.Element {
  const [estado, definirEstado] = useState<EstadoCaminho | null>(null)

  useEffect(() => {
    let vivo = true
    if (!caminho.trim()) {
      definirEstado(null)
      return
    }
    definirEstado(null)
    void window.zangado.conferirCaminho(caminho).then((r) => {
      if (vivo) definirEstado(r)
    })
    return () => {
      vivo = false
    }
  }, [caminho])

  if (!caminho.trim()) {
    return (
      <div className="estado-caminho neutro">
        <Icone.Info tamanho={13} />
        <span>Nenhum caminho definido</span>
      </div>
    )
  }
  if (!estado) {
    return (
      <div className="estado-caminho neutro">
        <Icone.Relogio />
        <span>Conferindo…</span>
      </div>
    )
  }
  if (estado.existe && estado.gravavel) {
    return (
      <div className="estado-caminho ok">
        <Icone.Check tamanho={13} />
        <span>Pasta encontrada e gravável</span>
      </div>
    )
  }
  if (estado.existe) {
    return (
      <div className="estado-caminho ruim">
        <Icone.Alerta tamanho={13} />
        <span>Existe, mas não é gravável</span>
      </div>
    )
  }
  return (
    <div className="estado-caminho ruim">
      <Icone.Alerta tamanho={13} />
      <span>{estado.expirou ? 'Não respondeu a tempo' : 'Caminho não encontrado'}</span>
    </div>
  )
}

export function Configuracoes(): JSX.Element {
  const config = usarLoja((s) => s.config)
  const evento = usarLoja((s) => s.evento)
  const status = usarLoja((s) => s.statusMonitor)
  const [caminhoEstado, definirCaminhoEstado] = useState('')

  useEffect(() => {
    void window.zangado.caminhoDoEstado().then(definirCaminhoEstado)
    void usarLoja.getState().atualizarStatusMonitor()
  }, [])

  // Enquanto a tela esta aberta, o status do monitor e reconferido: e aqui que
  // o operador descobre se o OSCPoint comecou a responder.
  useEffect(() => {
    const t = setInterval(() => void usarLoja.getState().atualizarStatusMonitor(), 1500)
    return () => clearInterval(t)
  }, [])

  const nomeEvento = evento.nome.trim() || 'Nome do evento'
  const raiz = config.dirCollect.trim() || 'D:\\Eventos'

  async function escolher(qual: 'dirCollect' | 'mediaDesk'): Promise<void> {
    const titulo =
      qual === 'dirCollect' ? 'Escolher o diretório de collect' : 'Escolher a pasta do Media Desk'
    const escolhido = await window.zangado.escolherPasta(titulo, config[qual])
    if (escolhido) usarLoja.getState().definirConfig({ [qual]: escolhido })
  }

  return (
    <div className="painel">
      <div className="grade-config">
        <section className="secao">
          <div>
            <div className="secao-titulo">Diretório de Collect</div>
            <div className="secao-ajuda">
              Onde o Zangado monta a pasta do evento com as subpastas dos apresentadores.
            </div>
          </div>
          <div className="linha-campo">
            <input
              className="campo"
              placeholder="D:\Eventos"
              value={config.dirCollect}
              onChange={(e) => usarLoja.getState().definirConfig({ dirCollect: e.target.value })}
            />
            <button className="btn" onClick={() => escolher('dirCollect')}>
              Escolher…
            </button>
          </div>
          <EstadoDoCaminho caminho={config.dirCollect} />
          <div className="secao-ajuda" style={{ display: 'flex', gap: 8 }}>
            <Icone.Info tamanho={13} />
            <span>A pasta do evento é criada dentro deste caminho, com o nome do evento.</span>
          </div>
        </section>

        <section className="secao">
          <div>
            <div className="secao-titulo">Media Desk</div>
            <div className="secao-ajuda">
              Atalho para a pasta compartilhada. O botão só abre o explorador — o Zangado nunca lê
              nem escreve aqui.
            </div>
          </div>
          <div className="linha-campo">
            <input
              className="campo"
              placeholder="\\servidor\media\entrada"
              value={config.mediaDesk}
              onChange={(e) => usarLoja.getState().definirConfig({ mediaDesk: e.target.value })}
            />
            <button className="btn" onClick={() => escolher('mediaDesk')}>
              Escolher…
            </button>
          </div>
          <EstadoDoCaminho caminho={config.mediaDesk} />
          <div className="secao-ajuda" style={{ display: 'flex', gap: 8 }}>
            <Icone.Info tamanho={13} />
            <span>
              Caminho de rede fora do ar não trava a interface: a checagem desiste depois de 1,5 s.
            </span>
          </div>
        </section>

        <section className="secao">
          <div>
            <div className="secao-titulo">Ao rodar o Collect de novo</div>
            <div className="secao-ajuda">
              O Collect roda várias vezes ao longo do evento, conforme chegam versões novas.
            </div>
          </div>
          <button
            className={`opcao ${config.modoCollect === 'incremental' ? 'marcada' : ''}`}
            onClick={() => usarLoja.getState().definirModoCollect('incremental')}
          >
            <span className="radio" />
            <span>
              <div className="opcao-titulo">Copiar só o que mudou</div>
              <div className="opcao-ajuda">Rápido. Não toca em nada que já foi coletado.</div>
            </span>
          </button>
          <button
            className={`opcao ${config.modoCollect === 'completo' ? 'marcada' : ''}`}
            onClick={() => usarLoja.getState().definirModoCollect('completo')}
          >
            <span className="radio" />
            <span>
              <div className="opcao-titulo">Refazer a estrutura inteira</div>
              <div className="opcao-ajuda">
                Mais lento, mas garante que nada na pasta ficou desatualizado.
              </div>
            </span>
          </button>
        </section>

        <section className="secao">
          <div>
            <div className="secao-titulo">Estrutura de saída</div>
            <div className="secao-ajuda">
              Nome original sempre preservado. O sufixo <code>_vN</code> só entra quando há conflito
              de nome.
            </div>
          </div>
          <div className="arvore">
            <span className="folha">{raiz}\</span>
            {'\n'}
            <span className="raiz">└─ {nomeEvento}\</span>
            {'\n'}
            {'   ├─ Ana Beatriz Corrêa\\\n'}
            <span className="folha">{'   │  ├─ abertura.pptx\n'}</span>
            <span className="folha">{'   │  └─ abertura_v1.pptx\n'}</span>
            {'   └─ Fernanda Lyra\\\n'}
            <span className="folha">{'      ├─ cases.pptx\n'}</span>
            <span className="folha">{'      └─ qrcode.png'}</span>
          </div>
        </section>

        <section className="secao">
          <div>
            <div className="secao-titulo">Estado do evento</div>
            <div className="secao-ajuda">
              Salvo em disco automaticamente. Se o app fechar, ele volta exatamente como estava.
            </div>
          </div>
          <input className="campo" readOnly value={caminhoEstado} />
          <div className="secao-ajuda" style={{ display: 'flex', gap: 8 }}>
            <Icone.Info tamanho={13} />
            <span>É este arquivo que o Monitor OSC vai ler para saber quem está no palco.</span>
          </div>
          <button
            className="btn btn-perigo"
            style={{ alignSelf: 'flex-start', marginTop: 'auto' }}
            onClick={() => usarLoja.setState({ modal: { tipo: 'novo-evento' } })}
          >
            <Icone.Lixeira />
            Apagar e começar novo evento
          </button>
        </section>

        <section className="secao">
          <div>
            <div className="secao-titulo">Monitor OSC</div>
            <div className="secao-ajuda">
              Painel de backstage alimentado pelo OSCPoint. Na faixa do OSCPoint dentro do
              PowerPoint: o <b>Remote port</b> dele é a porta em que eu escuto; o <b>Local port</b>
              dele é a porta em que eu falo.
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span className="rotulo">Escuto na porta</span>
              <input
                className="campo"
                value={config.oscPortaEscuta}
                disabled={status.ligado}
                onChange={(e) =>
                  usarLoja.getState().definirConfig({ oscPortaEscuta: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span className="rotulo">Porta do painel</span>
              <input
                className="campo"
                value={config.portaPainel}
                disabled={status.ligado}
                onChange={(e) =>
                  usarLoja.getState().definirConfig({ portaPainel: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span className="rotulo">PowerPoint em</span>
              <input
                className="campo"
                value={config.oscHostPowerPoint}
                disabled={status.ligado}
                onChange={(e) =>
                  usarLoja.getState().definirConfig({ oscHostPowerPoint: e.target.value })
                }
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span className="rotulo">Escutando na porta</span>
              <input
                className="campo"
                value={config.oscPortaPowerPoint}
                disabled={status.ligado}
                onChange={(e) =>
                  usarLoja
                    .getState()
                    .definirConfig({ oscPortaPowerPoint: Number(e.target.value) || 0 })
                }
              />
            </div>
          </div>

          {status.ligado ? (
            <div className={`estado-caminho ${status.oscRecebendo ? 'ok' : 'neutro'}`}>
              {status.oscRecebendo ? <Icone.Check tamanho={13} /> : <Icone.Relogio />}
              <span style={{ fontFamily: 'var(--fonte-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {status.url}
              </span>
            </div>
          ) : status.erro ? (
            <div className="estado-caminho ruim">
              <Icone.Alerta tamanho={13} />
              <span>{status.erro}</span>
            </div>
          ) : (
            <div className="estado-caminho neutro">
              <Icone.Info tamanho={13} />
              <span>Desligado</span>
            </div>
          )}

          {status.ligado && (
            <div className="secao-ajuda">
              {status.oscRecebendo
                ? 'Recebendo dados do OSCPoint.'
                : 'Sem dados do OSCPoint ainda — confira as portas na faixa do PowerPoint.'}
              {status.paineisAbertos > 0 &&
                ` ${status.paineisAbertos} painel(éis) aberto(s).`}
            </div>
          )}

          <button
            className={`opcao ${config.controleRemoto ? 'marcada' : ''}`}
            onClick={() =>
              usarLoja.getState().definirConfig({ controleRemoto: !config.controleRemoto })
            }
          >
            <span className="radio" />
            <span>
              <div className="opcao-titulo">Aceitar comandos pela rede</div>
              <div className="opcao-ajuda">
                Deixa o Companion passar o palco e rodar o Collect. Quem alcança o painel também
                alcança o controle — desligue em rede compartilhada.
              </div>
            </span>
          </button>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 4 }}>
            <span className="rotulo">Companion (nomes dinâmicos nos botões)</span>
            <input
              className="campo"
              placeholder="http://127.0.0.1:8000 — vazio desliga"
              value={config.companionUrl}
              onChange={(e) =>
                usarLoja.getState().definirConfig({ companionUrl: e.target.value })
              }
            />
            <span className="opcao-ajuda">
              O Zangado mantém o rundown em variáveis do Companion, e os botões mostram o nome de
              quem está no cue. As variáveis precisam ser criadas uma vez no Companion — a lista
              está na aba Companion dos endereços OSC.
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
            {status.ligado ? (
              <button className="btn" onClick={() => void usarLoja.getState().desligarMonitor()}>
                Desligar monitor
              </button>
            ) : (
              <button
                className="btn btn-primario"
                onClick={() => void usarLoja.getState().ligarMonitor()}
              >
                Ligar monitor
              </button>
            )}
            {status.ligado && (
              <button
                className="btn"
                onClick={() => void window.zangado.abrirComSO(status.url)}
              >
                Abrir painel
              </button>
            )}
            <button
              className="btn btn-fantasma"
              style={{ marginLeft: 'auto' }}
              onClick={() => usarLoja.setState({ modal: { tipo: 'osc' } })}
            >
              Ver endereços OSC
            </button>
          </div>
        </section>

      </div>
    </div>
  )
}
