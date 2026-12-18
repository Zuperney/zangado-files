import { execFile as execFileCb } from 'node:child_process'
import { promisify } from 'node:util'
import { createServer, type Server, type ServerResponse } from 'node:http'
import { createSocket, type Socket } from 'node:dgram'
import { networkInterfaces } from 'node:os'
import { aplicar, estadoVazio, proximoComVideo, type EstadoAoVivo } from './estadoAoVivo.js'
import { codificar, decodificar } from './osc.js'
import { PAGINA_PAINEL } from './painel.js'
import { empurrar, esquecerVariaveis } from './companion.js'
import type {
  ComandoRemoto,
  ContextoMonitor,
  DadosPainel,
  LinhaLogOsc,
  StatusMonitor
} from '../../comum/tipos.js'

const execFile = promisify(execFileCb)

/**
 * O monitor mora dentro do processo main, não num programa à parte.
 *
 * A especificação original previa dois executáveis conversando por um arquivo de
 * estado. Juntar tem duas vantagens que valem mais que a separação: o operador
 * liga uma coisa só no dia do evento, e o painel lê o estado direto da memória —
 * nunca mostra um evento velho porque alguém esqueceu de reiniciar alguma coisa.
 */

/**
 * O OSCPoint so fala quando algo muda. Um palestrante parado dois minutos no
 * mesmo slide nao gera uma unica mensagem — e tratar silencio como queda fazia
 * o painel anunciar "sem sinal" no meio de uma fala tranquila, voltando so
 * quando alguem passava o slide.
 *
 * A solucao e ter um batimento de verdade: pedimos /feedbacks/refresh de tempos
 * em tempos, o que faz o OSCPoint reenviar os valores atuais. Se nem assim vier
 * resposta, ai sim a comunicacao caiu.
 *
 * Cinco segundos, nao dois.
 *
 * O log do OSCPoint mostrou o que cada batida custa: todo `refresh` e todo
 * `enable` disparam um "Starting feedback send", que le o modelo de objetos do
 * PowerPoint inteiro. A dois segundos, mandando os dois, eram sessenta leituras
 * por minuto — e quando o PowerPoint estava ocupado fechando uma apresentacao,
 * o add-in devolveu `RPC_E_SERVERCALL_RETRYLATER`: "o aplicativo esta ocupado".
 *
 * Saber da queda em 7 s em vez de 16 s nao vale cutucar o PowerPoint tres vezes
 * mais. Um monitor que atrasa o alarme e chato; um suplemento que engasga no
 * meio da palestra e outra categoria de problema.
 */
const BATIMENTO_MS = 5000
/** Uma em cada seis batidas leva o `enable` junto — ou seja, a cada 30 s. */
const BATIDAS_POR_ENABLE = 6
const SEM_SINAL_MS = 16000
const INTERVALO_MS = 500
const LIMITE_LOG = 300

interface Conf {
  oscPortaEscuta: number
  oscHostPowerPoint: string
  oscPortaPowerPoint: number
  portaPainel: number
  controleRemoto: boolean
  companionUrl: string
}

let http: Server | null = null
let udp: Socket | null = null
let relogio: ReturnType<typeof setInterval> | null = null
let ouvintes = new Set<ServerResponse>()
let aoVivo: EstadoAoVivo = estadoVazio()
let contexto: ContextoMonitor = contextoVazio()
let conf: Conf | null = null
let ultimoErro: string | null = null
let batimento: ReturnType<typeof setInterval> | null = null
/**
 * Ninguem escutando na porta do OSCPoint.
 *
 * UDP nao tem conexao: silencio sozinho nao distingue "o suplemento morreu" de
 * "nada mudou de slide". E o caminho obvio nao funciona — no Windows o ICMP
 * Port Unreachable voltaria como erro no socket, mas o libuv desliga isso de
 * proposito (SIO_UDP_CONNRESET) para nao derrubar sockets UDP por engano.
 * Testei: nao chega nada.
 *
 * Entao perguntamos ao sistema quem esta com a porta. Nao tentamos ocupa-la
 * para descobrir: se o PowerPoint subisse no milissegundo errado, o nosso
 * diagnostico seria justamente o que quebraria o suplemento.
 */
let semOuvinte = false
let ultimaSondagem = 0
let log: LinhaLogOsc[] = []
let sequencia = 0

/** Guarda as ultimas mensagens cruas, para diagnosticar sem adivinhacao. */
function registrar(direcao: 'recebido' | 'enviado', endereco: string, args: string): void {
  sequencia += 1
  log.push({ n: sequencia, em: Date.now(), direcao, endereco, args })
  if (log.length > LIMITE_LOG) log = log.slice(-LIMITE_LOG)
}

/** Intervalo minimo entre sondagens: so faz sentido enquanto esta mudo. */
const SONDAGEM_MS = 10_000

/**
 * Pergunta ao Windows se alguem esta com a porta do OSCPoint. Roda so quando o
 * monitor ja esta sem sinal — enquanto os feedbacks chegam, nao ha o que
 * diagnosticar.
 */
async function sondarOuvinte(porta: number): Promise<void> {
  ultimaSondagem = Date.now()
  try {
    const { stdout } = await execFile('netstat', ['-ano', '-p', 'UDP'], { timeout: 3000 })
    // Sem regex: a linha do netstat traz "0.0.0.0:35551" e basta procurar o
    // sufixo depois de quebrar por espaços, senão a porta 3555 casaria com 35551.
    const alvo = `:${porta}`
    const ocupada = stdout
      .split('\n')
      .some((linha) => linha.split(/\s+/).some((campo) => campo.endsWith(alvo)))
    if (semOuvinte === ocupada) {
      registrar(
        'recebido',
        ocupada ? '(a porta do OSCPoint voltou a ter dono)' : '(ninguem escutando no OSCPoint)',
        `UDP ${porta}`
      )
    }
    semOuvinte = !ocupada
  } catch {
    // netstat indisponivel ou demorou: nao afirmamos nada. Um diagnostico que
    // chuta e pior que diagnostico nenhum na frente de um evento.
    semOuvinte = false
  }
}

function resumirArgs(args: Array<unknown>): string {
  return args
    .map((a) => {
      if (Buffer.isBuffer(a)) return `blob(${a.length}) "${a.toString('utf8').slice(0, 60)}"`
      if (typeof a === 'string') return `"${a.slice(0, 60)}"`
      return String(a)
    })
    .join(', ')
}

/** O painel da TV e a tela da operação leem exatamente o mesmo pacote. */
export function dadosDoPainel(): DadosPainel {
  return montarDados()
}

export function lerLog(): LinhaLogOsc[] {
  return log
}

export function limparLog(): void {
  log = []
}

function contextoVazio(): ContextoMonitor {
  return {
    evento: '',
    apresentador: '',
    proximoApresentador: '',
    horario: '',
    arquivoEsperado: '',
    arquivoNoCollect: '',
    donos: {},
    faixaInicio: 0,
    faixaFim: 0,
    trechos: [],
    nomes: [],
    cueNoPalco: 0,
    slidesComVideo: [],
    palcoEntrouEm: null,
    palcoDuracaoMin: 0
  }
}

let tratador: ((c: ComandoRemoto) => void) | null = null

/** Quem executa os comandos e o renderer, que e dono do estado do evento. */
export function definirTratadorDeComando(fn: (c: ComandoRemoto) => void): void {
  tratador = fn
}

let aoTrocarSlide: (() => void) | null = null

/** Desde quando há uma apresentação no ar; `null` fora dela. */
let showNoArDesde: number | null = null

export function showDesde(): number | null {
  return udp ? showNoArDesde : null
}

/** Passador de slides: repassa a tecla ao PowerPoint pelo OSCPoint. */
export function passarNoShow(comando: 'proximo' | 'anterior' | 'preto'): void {
  const endereco = { proximo: '/oscpoint/next', anterior: '/oscpoint/previous', preto: '/oscpoint/slideshow/black' }
  mandarComando(endereco[comando])
}

/** Avisa quando o PowerPoint informa outro slide no ar. */
export function definirAoTrocarSlide(fn: () => void): void {
  aoTrocarSlide = fn
}

/**
 * Rotas de controle, para o Companion (ou qualquer coisa que faca HTTP) mexer
 * no palco sem ninguem tocar no notebook.
 *
 * Aceitam GET alem de POST de proposito: o modulo HTTP generico do Companion
 * resolve um GET com dois cliques, e exigir POST so criaria atrito num painel
 * que ja esta exposto na mesma rede.
 */
function rotaDeControle(rota: string): ComandoRemoto | null {
  if (rota === '/api/proximo') return { acao: 'proximo' }
  if (rota === '/api/voltar') return { acao: 'voltar' }
  if (rota === '/api/collect') return { acao: 'collect' }
  if (rota === '/api/abrir') return { acao: 'abrir', cue: 0 }
  const palco = /^\/api\/palco\/(\d+)$/.exec(rota)
  if (palco) return { acao: 'palco', cue: Number(palco[1]) }
  const abrir = /^\/api\/abrir\/(\d+)$/.exec(rota)
  if (abrir) return { acao: 'abrir', cue: Number(abrir[1]) }
  return null
}

/**
 * Comandos de slide que nao passam pelo renderer: viram OSC na hora.
 *
 * Os enderecos saem do modulo zinc-oscpoint instalado, nao de memoria — e bem
 * que conferi: `next` e `previous` sao de raiz, nao ficam sob `/slideshow/`.
 */
function rotaDeSlide(rota: string): { endereco: string; arg?: number } | null {
  if (rota === '/api/slide/proximo') return { endereco: '/oscpoint/next' }
  if (rota === '/api/slide/anterior') return { endereco: '/oscpoint/previous' }
  if (rota === '/api/slide/primeiro') return { endereco: '/oscpoint/goto/slide/first' }
  if (rota === '/api/slide/ultimo') return { endereco: '/oscpoint/goto/slide/last' }
  if (rota === '/api/apresentar') return { endereco: '/oscpoint/slideshow/start' }
  if (rota === '/api/apresentar/aqui') return { endereco: '/oscpoint/slideshow/start/current' }
  if (rota === '/api/encerrar') return { endereco: '/oscpoint/slideshow/end' }
  if (rota === '/api/preto') return { endereco: '/oscpoint/slideshow/black' }
  const ir = /^\/api\/slide\/(\d+)$/.exec(rota)
  if (ir) return { endereco: '/oscpoint/goto/slide', arg: Number(ir[1]) }
  return null
}

const AJUDA = [
  'Zangado Files — controle remoto',
  '',
  'GET ou POST:',
  '  /api/proximo      passa o palco para o proximo apresentador',
  '  /api/voltar       volta para o anterior',
  '  /api/palco/<n>    coloca o apresentador de cue <n> no palco (1 = o primeiro)',
  '  /api/collect      roda o Collect Files',
  '  /api/abrir        abre a apresentacao de quem esta no palco',
  '  /api/abrir/<n>    abre a apresentacao do apresentador de cue <n>',
  '',
  'Direto para o PowerPoint, via OSCPoint:',
  '  /api/apresentar        entra em modo de apresentacao',
  '  /api/apresentar/aqui   apresenta a partir do slide atual',
  '  /api/slide/proximo     proximo slide (ou proxima animacao)',
  '  /api/slide/anterior    slide anterior',
  '  /api/slide/primeiro    volta para o primeiro slide',
  '  /api/slide/ultimo      vai para o ultimo slide',
  '  /api/slide/<n>         vai para o slide <n>',
  '  /api/preto             tela preta',
  '  /api/encerrar          sai do modo de apresentacao',
  '',
  'GET:',
  '  /api/estado       o mesmo JSON que alimenta o painel',
  '  /                 o painel de backstage',
  '',
  'No Companion, use o modulo "Generic HTTP" apontando para estas rotas, e o',
  'modulo "Zinc: OSCPoint" para falar com o PowerPoint. Um botao pode ter as',
  'duas acoes.'
].join(String.fromCharCode(10))

export function definirContexto(novo: ContextoMonitor): void {
  const trocouDeDeck = novo.arquivoEsperado !== contexto.arquivoEsperado
  contexto = novo
  void empurrarParaCompanion()
  // Operador acabou de mudar quem esta no palco: e exatamente quando um deck
  // novo abre no PowerPoint. Pedir os feedbacks de novo aqui e o momento mais
  // barato de recuperar o add-in que ficou preso na apresentacao anterior.
  if (trocouDeDeck) religar()
  emitir()
}

/** O que o Companion mostra nos botões. Só o que mudou sai pela rede. */
async function empurrarParaCompanion(): Promise<void> {
  const base = conf?.companionUrl?.trim()
  if (!base) return
  const valores: Record<string, string> = {
    zangado_evento: contexto.evento,
    zangado_palco: contexto.apresentador,
    zangado_proximo: contexto.proximoApresentador,
    zangado_cue: String(contexto.cueNoPalco)
  }
  contexto.nomes.forEach((nome, i) => {
    valores[`zangado_ap_${i + 1}`] = nome
  })
  const r = await empurrar(base, valores)
  if (r.inexistentes.length > 0) {
    registrar(
      'enviado',
      '(variáveis que faltam criar no Companion)',
      r.inexistentes.join(', ')
    )
  }
  if (r.erro) registrar('enviado', '(Companion não respondeu)', base)
}

function enderecoLocal(): string {
  for (const lista of Object.values(networkInterfaces())) {
    for (const nic of lista ?? []) {
      if (nic.family === 'IPv4' && !nic.internal) return nic.address
    }
  }
  return '127.0.0.1'
}

function montarDados(): DadosPainel {
  const agora = Date.now()
  const desde = aoVivo.ultimoSinalEm === null ? null : agora - aoVivo.ultimoSinalEm
  const conectado = desde !== null && desde < SEM_SINAL_MS

  const alvo = proximoComVideo(aoVivo.slideAtual, contexto.slidesComVideo)

  const entrou = contexto.palcoEntrouEm ? new Date(contexto.palcoEntrouEm).getTime() : null

  // Só acusamos divergência quando temos os dois nomes: no começo do evento o
  // PowerPoint pode nem estar aberto ainda.
  //
  // Vale tanto o nome original quanto o nome que o arquivo recebeu no collect:
  // depois de um conflito de versao os dois sao diferentes, e o que o operador
  // abre e o do collect.
  const aceitos = [contexto.arquivoEsperado, contexto.arquivoNoCollect]
    .filter((n) => n)
    .map((n) => n.toLowerCase())
  const divergencia =
    !!aoVivo.apresentacao &&
    aceitos.length > 0 &&
    !aceitos.includes(aoVivo.apresentacao.toLowerCase())

  return {
    evento: contexto.evento,
    apresentador: contexto.apresentador,
    proximoApresentador: contexto.proximoApresentador,
    horario: contexto.horario,
    arquivoEsperado: contexto.arquivoEsperado,
    arquivoNoCollect: contexto.arquivoNoCollect,
    donos: contexto.donos,
    faixaInicio: contexto.faixaInicio,
    faixaFim: contexto.faixaFim,
    trechos: contexto.trechos,
    nomes: contexto.nomes,
    cueNoPalco: contexto.cueNoPalco,
    slidesComVideo: contexto.slidesComVideo,
    donoDaApresentacao: contexto.donos[aoVivo.apresentacao.toLowerCase()] ?? '',
    suplementoAusente: semOuvinte,
    conectado,
    segundosSemSinal: desde === null ? null : Math.floor(desde / 1000),
    estadoShow: aoVivo.estadoShow,
    apresentacao: aoVivo.apresentacao,
    slideAtual: aoVivo.slideAtual,
    totalSlides: aoVivo.totalSlides,
    totalVisiveis: aoVivo.totalVisiveis,
    proximoVideo: alvo,
    distanciaVideo: alvo === null || aoVivo.slideAtual === null ? null : alvo - aoVivo.slideAtual,
    midiaEstado: aoVivo.midiaEstado,
    midiaRestanteMs: aoVivo.midiaRestanteMs,
    divergenciaArquivo: divergencia,
    palcoEntrouEm: contexto.palcoEntrouEm,
    palcoDuracaoMin: contexto.palcoDuracaoMin,
    palcoDecorridoMs: entrou === null ? null : Math.max(0, agora - entrou),
    palcoPrevistoMs: contexto.palcoDuracaoMin * 60_000,
    tempoNoSlideMs: aoVivo.slideDesde === null ? null : agora - aoVivo.slideDesde
  }
}

function emitir(): void {
  if (ouvintes.size === 0) return
  const linha = `data: ${JSON.stringify(montarDados())}\n\n`
  for (const res of ouvintes) {
    try {
      res.write(linha)
    } catch {
      ouvintes.delete(res)
    }
  }
}

function mandarComando(endereco: string, silencioso = false, arg?: number): void {
  if (!udp || !conf) return
  try {
    const pacote = codificar(endereco, arg === undefined ? [] : [arg])
    udp.send(pacote, conf.oscPortaPowerPoint, conf.oscHostPowerPoint)
    if (!silencioso) registrar('enviado', endereco, arg === undefined ? '' : String(arg))
  } catch {
    /* comando é cortesia: se o OSCPoint não estiver escutando, seguimos ouvindo */
  }
}

/**
 * O que pode mudar com o monitor no ar: aceitar comandos pela rede e o endereço
 * do Companion. Sem isso, desmarcar o controle remoto só valeria no próximo ligar.
 */
export function ajustar(parcial: Partial<Pick<Conf, 'controleRemoto' | 'companionUrl'>>): void {
  if (!conf) return
  const urlMudou = parcial.companionUrl !== undefined && parcial.companionUrl !== conf.companionUrl
  conf = { ...conf, ...parcial }
  if (urlMudou) {
    esquecerVariaveis()
    void empurrarParaCompanion()
  }
}

export async function iniciar(novaConf: Conf): Promise<StatusMonitor> {
  await parar()
  conf = novaConf
  ultimoErro = null
  semOuvinte = false
  ultimaSondagem = 0
  esquecerVariaveis()
  aoVivo = estadoVazio()

  try {
    await new Promise<void>((ok, falha) => {
      const socket = createSocket({ type: 'udp4', reuseAddr: true })
      socket.on('error', (e) => {
        const codigo = (e as NodeJS.ErrnoException).code
        // Depois que o socket ja subiu, o erro que chega aqui nao e nosso: e o
        // ICMP dizendo que a porta do OSCPoint esta fechada. Derrubar o monitor
        // por causa disso seria trocar um diagnostico por um apagao.
        // Depois que o socket subiu, erro aqui nao derruba o monitor. Quem diz
        // se ha alguem do outro lado e a sondagem, nao este evento.
        if (udp) {
          registrar('recebido', '(erro no socket UDP)', codigo ?? e.message)
          return
        }
        ultimoErro = `Porta UDP ${novaConf.oscPortaEscuta}: ${e.message}`
        falha(e)
      })
      socket.on('message', (dados, origem) => {
        // Chegou pacote: tem alguem do outro lado, seja la o que tenha havido.
        semOuvinte = false
        const mensagens = decodificar(dados)
        if (mensagens.length === 0) {
          registrar('recebido', `(pacote nao reconhecido de ${origem.address})`, `${dados.length} bytes`)
        }
        const slideAntes = aoVivo.slideAtual
        for (const msg of mensagens) {
          registrar('recebido', msg.endereco, resumirArgs(msg.args))
          aoVivo = aplicar(aoVivo, msg)
        }
        if (aoVivo.slideAtual !== slideAntes) aoTrocarSlide?.()
        const noAr = aoVivo.estadoShow === 'running' || aoVivo.estadoShow === 'paused'
        showNoArDesde = noAr ? (showNoArDesde ?? Date.now()) : null
        emitir()
      })
      socket.bind(novaConf.oscPortaEscuta, () => {
        udp = socket
        ok()
      })
    })
  } catch {
    await parar()
    return status()
  }

  // Sem isto, um painel aberto no meio da palestra ficaria em branco até o
  // apresentador trocar de slide. O refresh reenvia o estado atual na hora.
  religar()

  try {
    await new Promise<void>((ok, falha) => {
      const servidor = createServer((req, res) => {
        const rota = (req.url ?? '/').split('?')[0]

        if (rota === '/eventos') {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no'
          })
          res.write(`data: ${JSON.stringify(montarDados())}\n\n`)
          ouvintes.add(res)
          req.on('close', () => ouvintes.delete(res))
          return
        }

        if (rota === '/estado' || rota === '/api/estado') {
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*'
          })
          res.end(JSON.stringify(montarDados(), null, 2))
          return
        }

        if (rota === '/api' || rota === '/api/') {
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
          res.end(AJUDA)
          return
        }

        const slide = rotaDeSlide(rota)
        if (slide) {
          if (conf?.controleRemoto === false) {
            res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ ok: false, erro: 'Controle remoto desligado nas configurações' }))
            return
          }
          // Nao passa pelo renderer: isto nao mexe no evento, so fala com o
          // PowerPoint. Um salto a menos entre o botao e o slide.
          mandarComando(slide.endereco, false, slide.arg)
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*'
          })
          res.end(JSON.stringify({ ok: true, osc: slide.endereco, arg: slide.arg ?? null }))
          return
        }

        const comando = rotaDeControle(rota)
        if (comando) {
          if (conf?.controleRemoto === false) {
            res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ ok: false, erro: 'Controle remoto desligado nas configurações' }))
            return
          }
          registrar('recebido', `HTTP ${rota}`, req.method ?? 'GET')
          tratador?.(comando)
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*'
          })
          res.end(JSON.stringify({ ok: true, ...comando }))
          return
        }

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(PAGINA_PAINEL)
      })

      servidor.on('error', (e) => {
        ultimoErro = `Porta ${novaConf.portaPainel}: ${e.message}`
        falha(e)
      })
      servidor.listen(novaConf.portaPainel, () => {
        http = servidor
        ok()
      })
    })
  } catch {
    await parar()
    return status()
  }

  // Um pulso regular resolve três coisas de uma vez: atualiza o contador de
  // "sem sinal", segura a conexão SSE viva através de proxies, e faz a
  // contagem do vídeo andar mesmo entre dois feedbacks do OSCPoint.
  relogio = setInterval(emitir, INTERVALO_MS)

  // O batimento nao entra no log: seriam 30 linhas por minuto afogando o que
  // interessa. O que ele provoca de volta, sim, aparece.
  //
  // O `refresh` e o batimento. O `enable` e rede de seguranca, e vai raro de
  // proposito: ele reengata o add-in que perdeu os ganchos ao trocar de deck,
  // mas quem cobre esse caso na hora e o religamento na troca de apresentador.
  //
  // Trinta `enable` por minuto, por horas, e um padrao de uso que o autor do
  // OSCPoint nunca testou — e um add-in VSTO que engasga o Office desativa. Nao
  // ha prova de que isso aconteca, mas o ganho de mandar a cada 2 s em vez de a
  // cada 30 s e recuperar 28 segundos mais cedo num caso que ja tem gatilho
  // proprio. Nao paga o risco.
  let batidas = 0
  batimento = setInterval(() => {
    batidas += 1
    if (batidas % BATIDAS_POR_ENABLE === 0) mandarComando('/oscpoint/feedbacks/enable', true)
    mandarComando('/oscpoint/feedbacks/refresh', true)

    const mudo =
      aoVivo.ultimoSinalEm === null || Date.now() - aoVivo.ultimoSinalEm > SEM_SINAL_MS
    if (mudo && Date.now() - ultimaSondagem > SONDAGEM_MS) {
      void sondarOuvinte(novaConf.oscPortaPowerPoint)
    }
  }, BATIMENTO_MS)

  return status()
}

export async function parar(): Promise<void> {
  showNoArDesde = null
  if (relogio) {
    clearInterval(relogio)
    relogio = null
  }
  if (batimento) {
    clearInterval(batimento)
    batimento = null
  }
  for (const res of ouvintes) {
    try {
      res.end()
    } catch {
      /* já caiu */
    }
  }
  ouvintes = new Set()

  if (udp) {
    const s = udp
    udp = null
    await new Promise<void>((ok) => s.close(() => ok()))
  }
  if (http) {
    const s = http
    http = null
    // close() sozinho espera cada conexao viva terminar — e um navegador com o
    // painel aberto mantem a conexao de pe indefinidamente. Sem derrubar as
    // conexoes primeiro, desligar o monitor ou trocar de porta ficaria travado.
    s.closeAllConnections()
    await new Promise<void>((ok) => s.close(() => ok()))
  }
}

export function status(): StatusMonitor {
  return {
    ligado: http !== null && udp !== null,
    url: conf ? `http://${enderecoLocal()}:${conf.portaPainel}` : '',
    paineisAbertos: ouvintes.size,
    oscRecebendo: aoVivo.ultimoSinalEm !== null && Date.now() - aoVivo.ultimoSinalEm < SEM_SINAL_MS,
    erro: ultimoErro
  }
}

/**
 * Reapresenta o Zangado ao OSCPoint: liga os feedbacks e pede o estado atual.
 *
 * Diferente do batimento, entra no log — quem aperta o botao quer justamente
 * ver na aba "Ao vivo" se o add-in respondeu alguma coisa.
 */
export function religar(): void {
  mandarComando('/oscpoint/feedbacks/enable')
  mandarComando('/oscpoint/feedbacks/refresh')
}
