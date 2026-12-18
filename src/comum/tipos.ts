/** Tipos compartilhados entre o processo main, o preload e o renderer. */

export type ModoCollect = 'incremental' | 'completo'

export type TipoArquivo = 'apresentacao' | 'documento' | 'imagem' | 'video' | 'outro'

/**
 * Um arquivo trazido para dentro do evento.
 *
 * Arquivos com o mesmo `grupo` são versões da mesma coisa e se substituem; o
 * primeiro da lista é o que vale. Arquivos de grupos diferentes convivem — um
 * apresentador costuma ter o .pptx, um .pdf de apoio e um .png de QR code, e
 * nenhum deles é versão do outro.
 */
export interface Arquivo {
  id: string
  /** Identidade do arquivo: o nome original em minúsculas, fixado na entrada. */
  grupo: string
  /** Caminho completo de onde o arquivo veio. Nunca é alterado. */
  origem: string
  /** Nome original, sempre preservado. */
  nomeArquivo: string
  /** Nome com que vai para a pasta de collect. Ganha sufixo _vN só em conflito. */
  nomeNoCollect: string
  tipo: TipoArquivo
  tamanho: number
  /** ISO. mtime do arquivo de origem no momento em que foi trazido. */
  mtime: string
  trazidoEm: string
  /** ISO da última cópia bem-sucedida para a pasta de collect, ou null. */
  coletadoEm: string | null
  /**
   * Liberado para o palco. A montagem decide, a operação só dispara: no dia do
   * evento o operador não deveria ter que julgar qual dos três PDFs é o certo.
   * Versão antiga sai de circulação sozinha quando uma nova entra no grupo.
   */
  liberado: boolean
  /**
   * Em que slide termina a parte desta pessoa, quando o mesmo arquivo é dividido
   * entre vários apresentadores — um painel é isso: uma pessoa faz os slides
   * 1-5, outra sobe e faz 6-8, outra fecha com 9-16.
   *
   * Só o fim é guardado. O início é o fim do anterior mais um, e não há nada
   * para preencher no último: ele vai até o final do deck. Guardar os dois seria
   * pedir a mesma informação duas vezes, com a chance de discordarem.
   */
  slideFim?: number
}

export interface Apresentador {
  id: string
  nome: string
  /** Minutos desde a meia-noite. Guardado como número para a linha do tempo fazer conta. */
  inicioMin: number
  duracaoMin: number
  /**
   * Tempo de palco já usado, guardado quando a pessoa sai. Enquanto o relógio
   * dela corre, quem vale é `palco.entrouEm`: ver comum/palco.ts.
   */
  usadoMs?: number
  /** Mais recente primeiro dentro de cada grupo. */
  arquivos: Arquivo[]
}

export interface Config {
  dirCollect: string
  mediaDesk: string
  modoCollect: ModoCollect
  /** Porta UDP onde o Zangado escuta os feedbacks do OSCPoint. */
  oscPortaEscuta: number
  /** Onde o OSCPoint escuta comandos — a maquina que roda o PowerPoint. */
  oscHostPowerPoint: string
  oscPortaPowerPoint: number
  /** Porta HTTP do painel de backstage. */
  portaPainel: number
  /**
   * Aceitar comandos pela rede (Companion, Stream Deck, qualquer coisa que faça
   * HTTP). Fica ligado por padrão, mas é desligável: num evento com rede
   * compartilhada, quem alcança o painel também alcança o controle.
   */
  controleRemoto: boolean
  /** Onde o Companion atende. Vazio desliga o empurrão de variáveis. */
  companionUrl: string
}

/** O que o mundo de fora pode pedir ao Zangado. */
export type ComandoRemoto =
  | { acao: 'proximo' }
  | { acao: 'voltar' }
  | { acao: 'palco'; cue: number }
  | { acao: 'collect' }
  /** Abre a apresentação de um apresentador. Cue 0 = quem está no palco. */
  | { acao: 'abrir'; cue: number }

export interface EstadoEvento {
  versaoSchema: 3
  evento: { nome: string }
  config: Config
  palco: { indice: number; entrouEm: string | null }
  apresentadores: Apresentador[]
  /** Resultado do pre-voo por id de arquivo. Derivado, mas guardado para nao
   *  refazer a leitura a cada abertura — e porque o pen drive de origem pode
   *  nao estar mais na maquina. */
  preVoos?: Record<string, PreVoo>
}

/** O que o main devolve ao inspecionar um caminho solto na interface. */
export interface ArquivoInspecionado {
  caminho: string
  nomeArquivo: string
  tipo: TipoArquivo
  tamanho: number
  mtime: string
  erro?: string
}

export interface EstadoCaminho {
  existe: boolean
  gravavel: boolean
  /** Preenchido quando a checagem estourou o tempo — típico de caminho de rede fora do ar. */
  expirou: boolean
  erro?: string
}

export type AcaoCollect = 'copiado' | 'atualizado' | 'mantido' | 'falhou'

export interface ResultadoArquivo {
  arquivoId: string
  apresentador: string
  nomeArquivo: string
  acao: AcaoCollect
  destino: string
  erro?: string
}

export interface ResultadoCollect {
  raizEvento: string
  resultados: ResultadoArquivo[]
  /** Caminhos que saíram da estrutura e foram parar em _removidos (modo completo). */
  aposentados: string[]
  copiados: number
  mantidos: number
  falhas: number
  duracaoMs: number
  erroGeral?: string
}

/** O que a auditoria encontrou no disco para um arquivo já registrado no evento. */
export interface EstadoNoCollect {
  arquivoId: string
  destino: string
  presente: boolean
  /** Presente e com o mesmo tamanho e mtime da origem registrada. */
  integro: boolean
}

export type Gravidade = 'erro' | 'atencao' | 'nota'

export interface AchadoPreVoo {
  gravidade: Gravidade
  titulo: string
  detalhe: string
}

/**
 * O que se descobre abrindo o .pptx antes do palco: mídia que não vai tocar,
 * fonte que não existe na máquina de operação, proporção errada, slides ocultos.
 * `slidesComVideo` é também o insumo do monitor OSC, que precisa saber qual é o
 * próximo slide com vídeo — o OSCPoint só fala do slide atual.
 */
export interface PreVoo {
  arquivoId: string
  nomeArquivo: string
  analisadoEm: string
  /** ISO, de `docProps/core.xml`. Ausente quando o arquivo não diz (ou foi analisado antes da Fase 6). */
  criadoEm?: string
  /** Nenhum achado de gravidade 'erro'. */
  ok: boolean
  totalSlides: number
  slidesOcultos: number[]
  slidesComVideo: number[]
  slidesComAudio: number[]
  proporcao: string
  larguraPx: number
  alturaPx: number
  fontes: string[]
  /** As que não viajam dentro do deck: dependem de estar no computador. */
  fontesExternas: string[]
  midiaLinkada: string[]
  bytesDeMidia: number
  achados: AchadoPreVoo[]
  erro?: string
}

/** Um apresentador dentro de um deck dividido. `fim` 0 quer dizer "até o final". */
export interface TrechoDeGrupo {
  nome: string
  inicio: number
  fim: number
}

/** O que o app sabe e o OSCPoint não: quem está no palco e o que tem no deck. */
export interface ContextoMonitor {
  evento: string
  apresentador: string
  proximoApresentador: string
  horario: string
  arquivoEsperado: string
  /**
   * Nome com que esse mesmo arquivo foi para a pasta do collect. Um deck que
   * passou por conflito de nome chega la com sufixo `_vN`, e e esse nome que o
   * operador abre no PowerPoint — comparar so com o original acusaria
   * divergencia num arquivo perfeitamente certo.
   */
  arquivoNoCollect: string
  /**
   * Nome de arquivo em minúsculas -> apresentador dono dele. É o que permite ao
   * monitor dizer "esse deck é da Fernanda" em vez de só repetir o nome do
   * arquivo: quem está na TV do backstage pensa em pessoa, não em arquivo.
   */
  donos: Record<string, string>
  /** Trecho do deck que é de quem está no palco. 0 quando é o deck inteiro. */
  faixaInicio: number
  faixaFim: number
  /** A divisão inteira do deck, para o painel pintar onde cada um entra. */
  trechos: TrechoDeGrupo[]
  /** Os nomes do rundown na ordem do cue, para as variáveis do Companion. */
  nomes: string[]
  /** Cue de quem está no palco, 1-based. 0 quando não há ninguém. */
  cueNoPalco: number
  slidesComVideo: number[]
  /** ISO de quando este apresentador entrou no palco, ou null. */
  palcoEntrouEm: string | null
  /** Tempo previsto para ele, em minutos. */
  palcoDuracaoMin: number
}

/** O pacote que vai para a TV a cada atualização. */
export interface DadosPainel extends ContextoMonitor {
  conectado: boolean
  segundosSemSinal: number | null
  estadoShow: 'edit' | 'running' | 'paused' | 'desconhecido'
  apresentacao: string
  slideAtual: number | null
  totalSlides: number | null
  totalVisiveis: number | null
  proximoVideo: number | null
  distanciaVideo: number | null
  midiaEstado: 'playing' | 'paused' | 'stopped' | 'notready' | null
  midiaRestanteMs: number | null
  /** O PowerPoint está com um arquivo diferente do que o evento espera. */
  divergenciaArquivo: boolean
  /** De quem é o arquivo que o PowerPoint tem aberto, quando dá para saber. */
  donoDaApresentacao: string
  /**
   * Ninguém está escutando na porta do OSCPoint. O suplemento morreu no
   * arranque — quase sempre porque outra instância do PowerPoint já estava com
   * a porta — e o PowerPoint abre sem a faixa dele, sem avisar nada.
   */
  suplementoAusente: boolean
  /**
   * Tempo de palco. O OSCPoint não expõe o cronômetro do modo apresentador —
   * confirmado no FEEDBACKS.md —, então contamos daqui, a partir de quando o
   * operador colocou a pessoa no palco. Sai melhor: sabemos o tempo previsto e
   * conseguimos dizer que estourou, coisa que o relógio do PowerPoint não faz.
   */
  palcoDecorridoMs: number | null
  palcoPrevistoMs: number
  /** Há quanto tempo a apresentação está no mesmo slide. */
  tempoNoSlideMs: number | null
}

/** Uma mensagem OSC crua, como entrou ou saiu. Existe para diagnostico. */
export interface LinhaLogOsc {
  n: number
  em: number
  direcao: 'recebido' | 'enviado'
  endereco: string
  args: string
}

export interface StatusMonitor {
  ligado: boolean
  url: string
  paineisAbertos: number
  oscRecebendo: boolean
  erro: string | null
}

/** O que o operador pode mandar para a janela do público. */
export type ComandoVisor = 'proximo' | 'anterior' | 'primeiro' | 'preto' | 'fechar'

/**
 * A janela de PDF e imagem no monitor da plateia. PDF e still não têm modo
 * apresentador; esta janela é o substituto, com os controles do lado do operador.
 */
export interface EstadoVisor {
  aberto: boolean
  caminho: string
  nome: string
  ehPdf: boolean
  /** Posição na lista de arquivos daquele apresentador. */
  indice: number
  total: number
  /** Página atual quando é PDF. */
  pagina: number
  /** Páginas do PDF no ar; 0 enquanto a página do visor ainda não contou. */
  totalPaginas: number
  /** O PDF não abriu: 'senha' (protegido) ou 'falha' (estragado, vazio, sumiu). */
  erroPdf: 'senha' | 'falha' | null
  /** Identifica o PDF carregado no telão; muda quando o arquivo é relido. Vazio sem PDF. */
  documento: string
  preto: boolean
  /** Falso quando só existe um monitor — aí a janela abre sem tela cheia. */
  noSegundoMonitor: boolean
}

/** Superfície que o preload expõe ao renderer. É a única porta para o sistema. */
export interface ZangadoApi {
  /** Extrai o caminho real dos arquivos de um evento de drop. Síncrono, roda no preload. */
  caminhosDe(arquivos: File[]): string[]
  inspecionar(caminhos: string[]): Promise<ArquivoInspecionado[]>
  abrirComSO(caminho: string): Promise<string>
  abrirPasta(caminho: string): Promise<string>
  conferirCaminho(caminho: string): Promise<EstadoCaminho>
  escolherPasta(titulo: string, inicial?: string): Promise<string | null>
  escolherArquivos(): Promise<string[]>
  carregarEstado(): Promise<EstadoEvento | null>
  salvarEstado(estado: EstadoEvento): Promise<void>
  caminhoDoEstado(): Promise<string>
  coletar(estado: EstadoEvento): Promise<ResultadoCollect>
  auditar(estado: EstadoEvento): Promise<EstadoNoCollect[]>
  abrirPastaDoEvento(estado: EstadoEvento): Promise<string>
  preVoo(arquivoId: string, caminho: string): Promise<PreVoo>
  /** Famílias de fonte deste computador, em minúsculas. `null` se não deu para ler. */
  fontesInstaladas(): Promise<string[] | null>
  /**
   * Capa do primeiro slide da versão gravada (data URL JPEG), ou null — aí vale
   * o selo da extensão. `definitiva` = exportada ou imagem; senão é a embutida.
   */
  miniatura(estado: EstadoEvento, arquivoId: string): Promise<{ url: string; definitiva: boolean } | null>
  monitorIniciar(config: Config): Promise<StatusMonitor>
  monitorParar(): Promise<StatusMonitor>
  /** Vale na hora, com o monitor ligado: comandos pela rede e endereço do Companion. */
  monitorAjustar(parcial: { controleRemoto?: boolean; companionUrl?: string }): Promise<void>
  monitorStatus(): Promise<StatusMonitor>
  monitorContexto(contexto: ContextoMonitor): Promise<void>
  monitorLog(): Promise<LinhaLogOsc[]>
  /** O mesmo pacote que vai para a TV, para a operação ver sem abrir o painel. */
  monitorDados(): Promise<DadosPainel>
  monitorLimparLog(): Promise<void>
  /** Reenvia enable+refresh ao OSCPoint sem derrubar o monitor. */
  monitorReligar(): Promise<void>
  /** Por onde abrir o arquivo: a cópia do collect quando existe, senão a origem. */
  caminhoDeAbertura(estado: EstadoEvento, arquivoId: string): Promise<string>
  visorAbrir(caminhos: string[], indice: number): Promise<EstadoVisor>
  visorComando(comando: ComandoVisor): Promise<EstadoVisor>
  visorEstado(): Promise<EstadoVisor>
  /** Tecla do passador de slides: vai para o visor ou para o PowerPoint. */
  passador(comando: 'proximo' | 'anterior' | 'preto'): Promise<void>
  /** Um toque nas setas ou em PageUp/PageDown, com qualquer programa em foco. */
  aoCue(cb: (lado: 'proximo' | 'anterior') => void): () => void
  /** O ajudante que lê essas teclas está de pé? */
  cueLendo(): Promise<boolean>
  /** O visor mudou por uma tecla do passador. Devolve a função de cancelar. */
  aoVisorMudar(cb: (estado: EstadoVisor) => void): () => void
  /**
   * Foto pequena (data URL JPEG) do que está na tela do público: o visor, se
   * aberto, senão a outra tela. Nunca a tela do operador; nada vai para o disco.
   * 'pausada': a janela do operador está minimizada e nada foi capturado.
   */
  quadroAoVivo(): Promise<{ url: string } | { motivo: 'uma-tela' | 'falha' | 'pausada' }>
  /**
   * Foto pequena (data URL JPEG) do que entra se o operador apertar "próximo"
   * no visor: a página seguinte do PDF ou a imagem seguinte. `null` com o visor
   * fechado, na última imagem ou se não deu para desenhar. Nada vai para o disco.
   */
  quadroProximo(): Promise<{ url: string } | null>
  /**
   * A lista dos arquivos que devem estar com as imagens prontas, na ordem do
   * evento; só os PDFs contam, e `prioridadeId` passa na frente. Volta logo,
   * sem esperar o preparo.
   */
  prepararPdfs(estado: EstadoEvento, arquivoIds: string[], prioridadeId: string | null): Promise<void>
  /** O preparo de cada PDF do último pedido, por id do arquivo. */
  preparos(): Promise<Record<string, EstadoPreparo>>
  /** Assina as mudanças do preparo. Devolve a função de cancelar. */
  aoPreparo(cb: (p: Record<string, EstadoPreparo>) => void): () => void
  /** Assina os comandos que chegam pela rede. Devolve a função de cancelar. */
  aoComando(cb: (c: ComandoRemoto) => void): () => void
}

declare global {
  interface Window {
    zangado: ZangadoApi
  }
}

/** Como está o preparo das imagens de um PDF (main/preparoPdf.ts). */
export interface EstadoPreparo {
  situacao: 'na-fila' | 'preparando' | 'pronto' | 'sem-preparo'
  /** Páginas já passadas, com ou sem defeito. */
  feitas: number
  /** 0 enquanto a primeira página não foi desenhada. */
  total: number
  avisos: { pagina: number; motivo: 'imagem' | 'falha' }[]
}
