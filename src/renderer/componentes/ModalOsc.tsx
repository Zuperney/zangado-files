import { useEffect, useMemo, useRef, useState } from 'react'
import { Icone } from './Icone'
import { usarLoja } from '../loja'
import type { LinhaLogOsc } from '../../comum/tipos'

/**
 * Referência dos endereços OSC do OSCPoint, dentro do app.
 *
 * No dia do evento ninguém vai abrir o GitHub para lembrar como se pede o
 * refresh dos feedbacks. Os marcados com `usa` são os que o monitor do Zangado
 * escuta ou envia — é a resposta para "o que eu preciso que funcione".
 *
 * Fonte: ACTIONS.md, FEEDBACKS.md e FILES.md do repositório phuvf/oscpoint.
 */

interface Endereco {
  endereco: string
  arg?: string
  oque: string
  usa?: boolean
}

interface Secao {
  titulo: string
  nota?: string
  itens: Endereco[]
}

const RECEBE: Secao[] = [
  {
    titulo: 'Apresentação aberta',
    itens: [
      { endereco: '/oscpoint/presentation/name', arg: 'texto + blob UTF-8', oque: 'Nome do arquivo aberto. O Zangado compara com o arquivo que o evento espera e avisa se divergir.', usa: true },
      { endereco: '/oscpoint/presentation/slides/count', arg: 'int', oque: 'Total de slides, contando os ocultos.', usa: true },
      { endereco: '/oscpoint/presentation/slides/count/visible', arg: 'int', oque: 'Total sem os ocultos — é este que o painel mostra, porque é o que o palco vê. Exige OSCPoint 2.1+.', usa: true },
      { endereco: '/oscpoint/slideshow/state', arg: 'edit | running | paused', oque: 'Se a apresentação está rodando. Em "edit" o painel apaga o número do slide em vez de manter um valor velho.', usa: true }
    ]
  },
  {
    titulo: 'Durante a apresentação',
    itens: [
      { endereco: '/oscpoint/slideshow/currentslide', arg: 'int', oque: 'Slide atual, começando em 1. É o dado central do painel.', usa: true },
      { endereco: '/oscpoint/slideshow/slidesremaining', arg: 'int', oque: 'Quantos faltam, ignorando ocultos.', usa: true },
      { endereco: '/oscpoint/slideshow/notes', arg: 'texto', oque: 'Notas do orador do slide atual. Truncadas em 32.000 caracteres.' },
      { endereco: '/oscpoint/slideshow/notes-utf8', arg: 'blob', oque: 'As mesmas notas em UTF-8. Em português é esta que presta — a versão ASCII estraga os acentos.', usa: true },
      { endereco: '/oscpoint/slideshow/builds/position', arg: 'int', oque: 'Em que passo de animação o slide está.' },
      { endereco: '/oscpoint/slideshow/builds/count', arg: 'int', oque: 'Quantos passos de animação o slide tem.' },
      { endereco: '/oscpoint/slideshow/builds/remaining', arg: 'int', oque: 'Quantos passos faltam até virar o slide.' },
      { endereco: '/oscpoint/slideshow/section/name', arg: 'texto + blob', oque: 'Nome da seção do PowerPoint em que o slide está.' },
      { endereco: '/oscpoint/slideshow/section/index', arg: 'int', oque: 'Número da seção atual.' },
      { endereco: '/oscpoint/slideshow/section/slidesremaining', arg: 'int', oque: 'Quantos slides faltam para acabar a seção.' }
    ]
  },
  {
    titulo: 'Mídia no slide atual',
    nota: 'Enviados a cada 500 ms enquanto há mídia. Podem não atualizar em slideshow com avanço automático.',
    itens: [
      { endereco: '/oscpoint/slideshow/media/state', arg: 'playing | paused | stopped | notready', oque: 'Diz ao vivo se o slide atual tem mídia. "notready" significa que existe mídia mas ela ainda não tocou.', usa: true },
      { endereco: '/oscpoint/slideshow/media/remaining', arg: 'int (ms)', oque: 'Quanto falta do vídeo. É o que vira a contagem regressiva no painel.', usa: true },
      { endereco: '/oscpoint/slideshow/media/duration', arg: 'int (ms)', oque: 'Duração total da mídia.', usa: true },
      { endereco: '/oscpoint/slideshow/media/position', arg: 'int (ms)', oque: 'Posição do cabeçote de reprodução.' },
      { endereco: '/oscpoint/slideshow/media/durationtrimmed', arg: 'int (ms)', oque: 'Duração já considerando os cortes de início e fim. 2.1+.' },
      { endereco: '/oscpoint/slideshow/media/startpoint', arg: 'int (ms)', oque: 'Ponto de entrada do corte. 2.1+.' },
      { endereco: '/oscpoint/slideshow/media/endpoint', arg: 'int (ms)', oque: 'Ponto de saída do corte. 2.1+.' }
    ]
  },
  {
    titulo: 'Estado geral e arquivos',
    itens: [
      { endereco: '/oscpoint/v2/event', arg: 'texto + args', oque: 'Aviso avulso sobre o que acabou de acontecer no PowerPoint.' },
      { endereco: '/oscpoint/v2/presentation', arg: 'texto + blob', oque: 'Objeto da apresentação atual, ou vazio se nenhuma estiver aberta.' },
      { endereco: '/oscpoint/v2/presentations', arg: 'JSON', oque: 'Todas as apresentações abertas, com metadados e seções.' },
      { endereco: '/oscpoint/v2/files', arg: 'JSON', oque: 'Resposta ao pedido de listagem: nome, caminho, tamanho e datas dos arquivos da pasta ativa.' },
      { endereco: '/oscpoint/v2/files/enabled', arg: 'bool', oque: 'Se o acesso a arquivos está ligado. Vem desligado de fábrica.' },
      { endereco: '/oscpoint/v2/files/activefolder', arg: 'texto + blob', oque: 'Pasta ativa, relativa à pasta do usuário.' },
      { endereco: '/oscpoint/v2/files/activefolder/fullpath', arg: 'texto + blob', oque: 'Caminho completo da pasta ativa.' }
    ]
  }
]

const ENVIA: Secao[] = [
  {
    titulo: 'Navegar',
    itens: [
      { endereco: '/oscpoint/next', oque: 'Avança um slide, ou um passo de animação se houver.' },
      { endereco: '/oscpoint/previous', oque: 'Volta um slide ou um passo de animação.' },
      { endereco: '/oscpoint/goto/slide', arg: 'int', oque: 'Pula para um slide. Fora da faixa, vai para o primeiro ou o último.' },
      { endereco: '/oscpoint/goto/slide/first', oque: 'Vai para o primeiro slide.' },
      { endereco: '/oscpoint/goto/slide/last', oque: 'Vai para o último slide.' },
      { endereco: '/oscpoint/goto/section', arg: 'texto', oque: 'Vai para o começo de uma seção. Diferencia maiúsculas.' },
      { endereco: '/oscpoint/slide/hide', arg: 'int', oque: 'Oculta um slide.' },
      { endereco: '/oscpoint/slide/unhide', arg: 'int', oque: 'Traz de volta um slide oculto.' }
    ]
  },
  {
    titulo: 'Controlar a apresentação',
    itens: [
      { endereco: '/oscpoint/slideshow/start', arg: 'int (opcional)', oque: 'Começa a apresentação, opcionalmente a partir de um slide.' },
      { endereco: '/oscpoint/slideshow/start/current', oque: 'Começa a partir do slide em que a janela ativa está.' },
      { endereco: '/oscpoint/slideshow/start/section', arg: 'texto', oque: 'Começa no primeiro slide da seção indicada.' },
      { endereco: '/oscpoint/slideshow/end', oque: 'Encerra a apresentação.' },
      { endereco: '/oscpoint/slideshow/black', arg: '0 | 1 (opcional)', oque: 'Liga ou desliga a tela preta. Sem argumento, alterna.' },
      { endereco: '/oscpoint/slideshow/white', arg: '0 | 1 (opcional)', oque: 'O mesmo, com tela branca.' },
      { endereco: '/oscpoint/slideshow/laserpointer', arg: '0 | 1 (opcional)', oque: 'Liga ou desliga o ponteiro laser virtual.' },
      { endereco: '/oscpoint/slideshow/pause', oque: 'Pausa o avanço automático.' },
      { endereco: '/oscpoint/slideshow/resume', oque: 'Retoma o avanço automático.' },
      { endereco: '/oscpoint/slideshow/setwallpaper', arg: 'largura, altura (opcional)', oque: 'Usa o slide atual como papel de parede. Padrão 1920x1080.' }
    ]
  },
  {
    titulo: 'Controlar a mídia',
    itens: [
      { endereco: '/oscpoint/media/play', oque: 'Toca a mídia do slide.' },
      { endereco: '/oscpoint/media/pause', oque: 'Pausa.' },
      { endereco: '/oscpoint/media/playpause', oque: 'Alterna entre tocar e pausar.' },
      { endereco: '/oscpoint/media/stop', oque: 'Para e volta o cabeçote para o início.' },
      { endereco: '/oscpoint/media/goto/position/fromstart', arg: 'int (ms)', oque: 'Salta para uma posição contada do início.' },
      { endereco: '/oscpoint/media/goto/position/beforeend', arg: 'int (ms)', oque: 'Salta para uma posição contada do fim.' },
      { endereco: '/oscpoint/media/goto/position/forward', arg: 'int (ms)', oque: 'Avança a partir de onde está.' },
      { endereco: '/oscpoint/media/goto/position/back', arg: 'int (ms)', oque: 'Recua a partir de onde está.' },
      { endereco: '/oscpoint/media/goto/position/percent', arg: 'float', oque: 'Salta para uma porcentagem do clipe.' },
      { endereco: '/oscpoint/media/goto/bookmark/next', oque: 'Vai para o próximo marcador do clipe.' },
      { endereco: '/oscpoint/media/goto/bookmark/previous', oque: 'Volta para o marcador anterior.' }
    ]
  },
  {
    titulo: 'Abrir e fechar arquivos',
    nota: 'Precisa de "Enable file system access" na faixa do OSCPoint. Só lê arquivos direto na pasta ativa, sem subpastas, e o caminho é relativo à pasta do usuário.',
    itens: [
      { endereco: '/oscpoint/files/setpath', arg: 'texto', oque: 'Define a pasta ativa. Cria se não existir. Padrão: Desktop\\oscpoint.' },
      { endereco: '/oscpoint/files/list', oque: 'Pede a listagem, que volta em /oscpoint/v2/files.' },
      { endereco: '/oscpoint/files/open', arg: 'texto', oque: 'Abre um .ppt ou .pptx da pasta ativa.' },
      { endereco: '/oscpoint/presentations/activate', arg: 'texto', oque: 'Alterna para uma apresentação que já está aberta.' },
      { endereco: '/oscpoint/files/close', arg: 'texto (opcional)', oque: 'Fecha. Desiste se houver alteração não salva.' },
      { endereco: '/oscpoint/files/close/force', arg: 'texto (opcional)', oque: 'Fecha descartando o que não foi salvo.' },
      { endereco: '/oscpoint/files/close/save', arg: 'texto (opcional)', oque: 'Salva e fecha.' }
    ]
  },
  {
    titulo: 'Ligar e desligar',
    itens: [
      { endereco: '/oscpoint/feedbacks/enable', oque: 'Liga o envio de feedbacks. O Zangado manda isto ao iniciar o monitor.', usa: true },
      { endereco: '/oscpoint/feedbacks/refresh', arg: '', oque: 'Reenvia todos os valores atuais. É o que resolve abrir o painel no meio da palestra — sem isso ele ficaria em branco até alguém trocar de slide.', usa: true },
      { endereco: '/oscpoint/feedbacks/disable', oque: 'Para de enviar feedbacks.' },
      { endereco: '/oscpoint/actions/enable', oque: 'Volta a aceitar comandos.' },
      { endereco: '/oscpoint/actions/disable', oque: 'Ignora todos os comandos, menos o de reativar.' }
    ]
  }
]

function Lista({ secoes, filtro }: { secoes: Secao[]; filtro: string }): JSX.Element {
  const [copiado, definirCopiado] = useState<string | null>(null)

  const visiveis = useMemo(() => {
    const termo = filtro.trim().toLowerCase()
    if (!termo) return secoes
    return secoes
      .map((s) => ({
        ...s,
        itens: s.itens.filter(
          (i) =>
            i.endereco.toLowerCase().includes(termo) ||
            i.oque.toLowerCase().includes(termo) ||
            s.titulo.toLowerCase().includes(termo)
        )
      }))
      .filter((s) => s.itens.length > 0)
  }, [secoes, filtro])

  if (visiveis.length === 0) {
    return <div className="osc-vazio">Nada com “{filtro}”.</div>
  }

  async function copiar(endereco: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(endereco)
      definirCopiado(endereco)
      setTimeout(() => definirCopiado(null), 1200)
    } catch {
      usarLoja.getState().mostrarAviso('Não foi possível copiar.')
    }
  }

  return (
    <>
      {visiveis.map((s) => (
        <section className="osc-secao" key={s.titulo}>
          <div className="osc-secao-titulo">{s.titulo}</div>
          {s.nota && <div className="osc-secao-nota">{s.nota}</div>}
          {s.itens.map((i) => (
            <div className={`osc-item ${i.usa ? 'usado' : ''}`} key={i.endereco}>
              <button
                className="osc-endereco"
                title="Copiar endereço"
                onClick={() => void copiar(i.endereco)}
              >
                {copiado === i.endereco ? '✓ copiado' : i.endereco}
              </button>
              {i.arg ? <span className="osc-arg">{i.arg}</span> : <span className="osc-arg vazio">sem argumento</span>}
              {i.usa && <span className="osc-usado">o Zangado usa</span>}
              <div className="osc-oque">{i.oque}</div>
            </div>
          ))}
        </section>
      ))}
    </>
  )
}

/**
 * O que esta chegando de verdade, agora.
 *
 * Toda hipotese sobre "por que o monitor nao le" vira palpite sem isto. Aqui da
 * para ver o endereco e o argumento crus, inclusive pacotes que o decodificador
 * nao reconheceu.
 */
function AoVivo(): JSX.Element {
  const [linhas, definirLinhas] = useState<LinhaLogOsc[]>([])
  const [colado, definirColado] = useState(true)
  const fim = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    let vivo = true
    const puxar = async (): Promise<void> => {
      const l = await window.zangado.monitorLog()
      if (vivo) definirLinhas(l)
    }
    void puxar()
    const t = setInterval(() => void puxar(), 600)
    return () => {
      vivo = false
      clearInterval(t)
    }
  }, [])

  useEffect(() => {
    if (colado) fim.current?.scrollIntoView({ block: 'end' })
  }, [linhas, colado])

  const hora = (em: number): string => {
    const d = new Date(em)
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
  }

  return (
    <>
      <div className="log-topo">
        <span>{linhas.length} mensagens</span>
        <label className="log-colar">
          <input
            type="checkbox"
            checked={colado}
            onChange={(e) => definirColado(e.target.checked)}
          />
          acompanhar o fim
        </label>
        <button
          className="btn btn-fantasma"
          style={{ height: 26, fontSize: 12, marginLeft: 'auto' }}
          onClick={() => void window.zangado.monitorReligar()}
          title="Reenvia enable + refresh ao OSCPoint. Use quando trocar de apresentação e o monitor ficar preso na anterior."
        >
          Religar OSCPoint
        </button>
        <button
          className="btn btn-fantasma"
          style={{ height: 26, fontSize: 12 }}
          onClick={() => void window.zangado.monitorLimparLog().then(() => definirLinhas([]))}
        >
          Limpar
        </button>
      </div>

      {linhas.length === 0 ? (
        <div className="osc-vazio">
          Nada ainda. Ligue o monitor, abra uma apresentação e passe um slide.
          <br />
          O batimento que o Zangado envia a cada 2 s não aparece aqui — só o que ele provoca de
          volta.
        </div>
      ) : (
        <div className="log-lista">
          {linhas.map((l) => (
            <div className={`log-linha ${l.direcao}`} key={l.n}>
              <span className="log-hora">{hora(l.em)}</span>
              <span className="log-seta">{l.direcao === 'recebido' ? '◀' : '▶'}</span>
              <span className="log-endereco">{l.endereco}</span>
              <span className="log-args">{l.args}</span>
            </div>
          ))}
          <div ref={fim} />
        </div>
      )}
    </>
  )
}

/**
 * Como montar o botao no Companion.
 *
 * Um botao util junta as duas metades: OSC para o PowerPoint comecar a
 * apresentar, e HTTP para o Zangado passar o palco e zerar o cronometro. Nenhum
 * dos dois sozinho resolve.
 */
function Companion(): JSX.Element {
  const config = usarLoja((s) => s.config)
  const status = usarLoja((s) => s.statusMonitor)
  const base = status.url || `http://<ip-desta-máquina>:${config.portaPainel}`

  const apresentadores = usarLoja((s) => s.apresentadores)

  const rotas: Array<[string, string]> = [
    ['/api/abrir', 'Abre a apresentação de quem está no palco, sempre a cópia do collect.'],
    ['/api/abrir/3', 'Abre a apresentação de quem está no cue 3.'],
    ['/api/apresentar', 'Põe o PowerPoint em modo de apresentação.'],
    ['/api/slide/proximo', 'Próximo slide — ou próxima animação, se o slide tiver.'],
    ['/api/slide/anterior', 'Slide anterior.'],
    ['/api/slide/primeiro', 'Volta para o primeiro slide.'],
    ['/api/slide/12', 'Vai direto para o slide 12.'],
    ['/api/preto', 'Tela preta no PowerPoint.'],
    ['/api/proximo', 'Passa o palco para o próximo apresentador e reinicia o tempo de palco.'],
    ['/api/voltar', 'Volta para o apresentador anterior.'],
    ['/api/palco/3', 'Coloca no palco quem está no cue 3.'],
    ['/api/collect', 'Roda o Collect Files.'],
    ['/api/estado', 'Devolve o JSON do painel — serve para acender feedback no botão.']
  ]

  const variaveis: Array<[string, string]> = [
    ['zangado_palco', 'Nome de quem está no palco agora.'],
    ['zangado_proximo', 'Nome de quem vem depois.'],
    ['zangado_cue', 'Número do cue no palco.'],
    ['zangado_evento', 'Nome do evento.'],
    ...apresentadores
      .slice(0, 8)
      .map((p, i): [string, string] => [`zangado_ap_${i + 1}`, p.nome || 'sem nome'])
  ]

  return (
    <>
      {!config.controleRemoto && (
        <div className="estado-caminho ruim" style={{ marginBottom: 4 }}>
          <Icone.Alerta tamanho={13} />
          <span>
            O controle pela rede está desligado em Configurações — estas rotas vão responder 403.
          </span>
        </div>
      )}

      <section className="osc-secao">
        <div className="osc-secao-titulo">O botão que você quer</div>
        <div className="osc-secao-nota">
          No Companion, um botão aceita várias ações em sequência. Junte as duas metades:
        </div>
        <div className="passo">
          <span className="passo-n">1</span>
          <div>
            <b>Zinc: OSCPoint</b> → ação <code>Start slideshow</code>. É o que faz o PowerPoint
            entrar em apresentação. O módulo aponta para {config.oscHostPowerPoint}:
            {config.oscPortaPowerPoint}.
          </div>
        </div>
        <div className="passo">
          <span className="passo-n">2</span>
          <div>
            <b>Generic HTTP</b> → ação <code>GET</code> para <code>{base}/api/proximo</code>. É o
            que passa o palco no Zangado e zera o cronômetro.
          </div>
        </div>
        <div className="osc-secao-nota" style={{ marginTop: 6 }}>
          Para feedback no botão, use <b>Generic HTTP</b> com <code>{base}/api/estado</code> e leia
          o campo <code>palcoDecorridoMs</code> contra <code>palcoPrevistoMs</code> — dá para
          acender o botão quando o tempo estoura.
        </div>
      </section>

      <section className="osc-secao">
        <div className="osc-secao-titulo">Nome do apresentador no botão</div>
        <div className="osc-secao-nota">
          O Zangado mantém o rundown em variáveis do Companion, então o botão mostra o nome de quem
          está no cue e muda sozinho quando você mexe na montagem. Ponha no texto do botão, por
          exemplo, <code>$(internal:custom_zangado_ap_3)</code> e na ação{' '}
          <code>GET {base}/api/abrir/3</code>.
        </div>
        <div className="osc-secao-nota">
          <b>Crie as variáveis primeiro</b>, em Variables → Custom Variables. A API do Companion só
          escreve em variável que já existe — conferido na máquina, criar pela API não dá.
          {config.companionUrl.trim()
            ? ` O Zangado está empurrando para ${config.companionUrl}.`
            : ' Depois ponha o endereço do Companion em Configurações para ligar o empurrão.'}
        </div>
        {variaveis.map(([nome, oque]) => (
          <div className="osc-item usado" key={nome}>
            <span className="osc-endereco">{nome}</span>
            <span className="osc-arg">texto</span>
            <span />
            <div className="osc-oque">{oque}</div>
          </div>
        ))}
      </section>

      <section className="osc-secao">
        <div className="osc-secao-titulo">Rotas do Zangado</div>
        <div className="osc-secao-nota">
          Aceitam GET e POST. Abrir <code>{base}/api</code> no navegador lista todas.
        </div>
        {rotas.map(([rota, oque]) => (
          <div className="osc-item usado" key={rota}>
            <span className="osc-endereco">{base + rota}</span>
            <span className="osc-arg">GET</span>
            <span />
            <div className="osc-oque">{oque}</div>
          </div>
        ))}
      </section>
    </>
  )
}

export function ModalOsc(): JSX.Element {
  const fechar = usarLoja((s) => s.fecharModal)
  const config = usarLoja((s) => s.config)
  const [aba, definirAba] = useState<'recebe' | 'envia' | 'aovivo' | 'companion'>('recebe')
  const [filtro, definirFiltro] = useState('')

  return (
    <div className="cortina" onClick={fechar}>
      <div className="modal osc-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-cabeca">
          <div className="modal-selo atencao">
            <Icone.Marca tamanho={18} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexGrow: 1, minWidth: 0 }}>
            <span className="modal-titulo">Endereços OSC do OSCPoint</span>
            <span className="modal-texto">
              O OSCPoint envia os feedbacks para <b>esta máquina na porta {config.oscPortaEscuta}</b>, e
              escuta comandos em <b>{config.oscHostPowerPoint}:{config.oscPortaPowerPoint}</b>. Os dois
              valores se configuram na faixa do OSCPoint dentro do PowerPoint, e precisam bater com o
              que está em Configurações.
            </span>
          </div>
          <button className="acao-arquivo" onClick={fechar} title="Fechar">
            <Icone.Fechar tamanho={14} />
          </button>
        </div>

        <div className="osc-barra">
          <div className="segmentado">
            <button
              className={aba === 'recebe' ? 'ativo' : ''}
              onClick={() => definirAba('recebe')}
            >
              O que ele envia
            </button>
            <button className={aba === 'envia' ? 'ativo' : ''} onClick={() => definirAba('envia')}>
              O que ele aceita
            </button>
            <button className={aba === 'aovivo' ? 'ativo' : ''} onClick={() => definirAba('aovivo')}>
              Ao vivo
            </button>
            <button
              className={aba === 'companion' ? 'ativo' : ''}
              onClick={() => definirAba('companion')}
            >
              Companion
            </button>
          </div>
          {aba !== 'aovivo' && aba !== 'companion' && (
            <input
              className="campo"
              style={{ flexGrow: 1 }}
              placeholder="Filtrar por endereço ou descrição…"
              value={filtro}
              onChange={(e) => definirFiltro(e.target.value)}
            />
          )}
        </div>

        <div className="osc-lista">
          {aba === 'companion' ? (
            <Companion />
          ) : aba === 'aovivo' ? (
            <AoVivo />
          ) : (
            <Lista secoes={aba === 'recebe' ? RECEBE : ENVIA} filtro={filtro} />
          )}
        </div>

        <div className="osc-rodape">
          <Icone.Info tamanho={14} />
          <span>
            Clique num endereço para copiar. Para testar: ligue o monitor, abra uma apresentação e
            passe um slide — o status em Configurações deve acusar recepção. Lembre que o OSCPoint
            avisa que os feedbacks podem falhar quando o PowerPoint perde o foco.
          </span>
        </div>
      </div>
    </div>
  )
}
