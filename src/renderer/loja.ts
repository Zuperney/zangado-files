import { create } from 'zustand'
import { ancorarPalco, inserirNaPosicao, removerDaLista, trocarPalco, zerarTempos } from '../comum/palco'
import { ordenarPorInicio } from '../comum/horario'
import { lerNomeDoArquivo } from '../comum/nomeDoArquivo'
import { avisoDeRemocao } from '../comum/remocao'
import { arquivoRepetido, avisoDeCancelamento, resolverRepetido, separarConflitos } from '../comum/conflitos'
import { alternarVersao, candidatosDeVersao, comoNovaVersao, usarVersao as aplicarUsarVersao } from '../comum/versoes'
import { pedidoDePreparo } from '../comum/preparo'
import { ERRO_PRAZO_PDF, ehPdf, escolherArquivoDoMonitor, temPreVoo } from '../comum/situacao'
import type {
  Apresentador,
  Arquivo,
  ArquivoInspecionado,
  Config,
  EstadoEvento,
  EstadoPreparo,
  ContextoMonitor,
  ComandoVisor,
  EstadoVisor,
  ModoCollect,
  PreVoo,
  StatusMonitor
} from '../comum/tipos'

export type Tela = 'operacao' | 'montagem' | 'config'
export type Modal =
  | null
  | { tipo: 'novo-evento' }
  | { tipo: 'media-desk'; caminho: string; motivo: string }
  | { tipo: 'osc' }
  | {
      tipo: 'conflito'
      apresentadorId: string
      entrando: ArquivoInspecionado
      existente: Arquivo
      // Os outros conflitantes do mesmo drop, que esperam a vez depois do atual.
      fila: ArquivoInspecionado[]
    }
  | {
      tipo: 'versao'
      apresentadorId: string
      entrando: ArquivoInspecionado
      // Versões em uso que o arquivo novo pode estar substituindo.
      candidatos: Arquivo[]
      // Os próximos do mesmo drop, ainda sem checagem: livres que esperam a vez
      // e, no fim, os repetidos (que só perguntam depois das versões).
      fila: ArquivoInspecionado[]
    }

const CONFIG_PADRAO: Config = {
  dirCollect: '',
  mediaDesk: '',
  modoCollect: 'incremental',
  // Padroes de fabrica do OSCPoint, lidos da faixa dele dentro do PowerPoint:
  // ele ENVIA os feedbacks para a porta 35550 (por isso escutamos nela) e
  // ESCUTA comandos na 35551 (por isso falamos nela). Inverter as duas e o
  // erro mais facil de cometer aqui.
  oscPortaEscuta: 35550,
  oscHostPowerPoint: '127.0.0.1',
  oscPortaPowerPoint: 35551,
  portaPainel: 7070,
  controleRemoto: true,
  companionUrl: ''
}

const STATUS_PARADO: StatusMonitor = {
  ligado: false,
  url: '',
  paineisAbertos: 0,
  oscRecebendo: false,
  erro: null
}

const VISOR_FECHADO: EstadoVisor = {
  aberto: false,
  caminho: '',
  nome: '',
  ehPdf: false,
  indice: 0,
  total: 0,
  pagina: 1,
  totalPaginas: 0,
  erroPdf: null,
  documento: '',
  preto: false,
  noSegundoMonitor: false
}

function id(): string {
  return crypto.randomUUID()
}

export function hhmm(minutos: number): string {
  const m = ((minutos % 1440) + 1440) % 1440
  const h = Math.floor(m / 60)
  const mm = m % 60
  return `${h < 10 ? '0' : ''}${h}:${mm < 10 ? '0' : ''}${mm}`
}

export function paraMinutos(texto: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(texto.trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

export function tamanhoLegivel(bytes: number): string {
  if (bytes <= 0) return '—'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  const mb = bytes / (1024 * 1024)
  return mb < 1024 ? `${Math.round(mb)} MB` : `${(mb / 1024).toFixed(1)} GB`
}

export function horaCurta(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const hoje = new Date()
  const mesmoDia =
    d.getFullYear() === hoje.getFullYear() &&
    d.getMonth() === hoje.getMonth() &&
    d.getDate() === hoje.getDate()
  const hora = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  if (mesmoDia) return hora
  const ontem = new Date(hoje)
  ontem.setDate(hoje.getDate() - 1)
  const foiOntem =
    d.getFullYear() === ontem.getFullYear() &&
    d.getMonth() === ontem.getMonth() &&
    d.getDate() === ontem.getDate()
  return foiOntem ? `ontem ${hora}` : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${hora}`
}

export function extensaoDe(nome: string): string {
  const m = /\.([^.]+)$/.exec(nome)
  return m ? m[1].toUpperCase() : '—'
}

/** A identidade de um arquivo é o nome original: mesmo nome, mesma coisa. */
function grupoDe(nome: string): string {
  return nome.toLowerCase()
}

/**
 * Agrupa os arquivos de um apresentador: cada grupo é uma coisa (o deck, o PDF
 * de apoio, o QR code), e dentro dele as versões da mais nova para a mais velha.
 */
export function agrupar(arquivos: Arquivo[]): Arquivo[][] {
  const mapa = new Map<string, Arquivo[]>()
  for (const a of arquivos) {
    const lista = mapa.get(a.grupo)
    if (lista) lista.push(a)
    else mapa.set(a.grupo, [a])
  }
  return [...mapa.values()]
}

function novoArquivo(insp: ArquivoInspecionado): Arquivo {
  return {
    id: id(),
    grupo: grupoDe(insp.nomeArquivo),
    origem: insp.caminho,
    nomeArquivo: insp.nomeArquivo,
    nomeNoCollect: insp.nomeArquivo,
    tipo: insp.tipo,
    tamanho: insp.tamanho,
    mtime: insp.mtime,
    trazidoEm: new Date().toISOString(),
    coletadoEm: null,
    liberado: true
  }
}

/** Um apresentador está fora do collect se tem algum arquivo ainda não copiado. */
export function foraDoCollect(p: Apresentador): boolean {
  return p.arquivos.some((a) => a.coletadoEm === null)
}

export function totalDeArquivos(p: Apresentador): number {
  return p.arquivos.length
}

/** O que a operação enxerga: só o que a montagem liberou para o palco. */
/** Quantas cores o grupo tem antes de repetir. Ver tokens.css. */
export const CORES_GRUPO = 6

export interface MembroDoGrupo {
  apresentadorId: string
  arquivoId: string
  nome: string
  /** Posição no grupo — é ela que define a cor. */
  indice: number
  inicio: number
  /** 0 quer dizer "até o final do deck". */
  fim: number
}

/**
 * O grupo de um arquivo: todo mundo que divide o mesmo deck, na ordem do
 * rundown, com os trechos já resolvidos.
 *
 * Um painel é isso — um arquivo só e três pessoas se revezando. O início de cada
 * um é o fim do anterior mais um, porque num deck dividido as pessoas se seguem;
 * o último não tem fim e vai até o final. Um grupo de um membro só é o caso
 * normal e não é grupo nenhum.
 */
export function grupoDoArquivo(apresentadores: Apresentador[], origem: string): MembroDoGrupo[] {
  const membros: MembroDoGrupo[] = []
  for (const p of apresentadores) {
    const a = p.arquivos.find((x) => x.origem === origem)
    if (!a) continue
    membros.push({
      apresentadorId: p.id,
      arquivoId: a.id,
      nome: p.nome || 'sem nome',
      indice: membros.length,
      inicio: 0,
      fim: a.slideFim ?? 0
    })
  }
  let anterior = 0
  for (const m of membros) {
    m.inicio = anterior + 1
    anterior = m.fim > anterior ? m.fim : anterior
  }
  return membros
}

/**
 * O grupo a que este apresentador pertence, ou null se ele não divide deck com
 * ninguém — que é o normal. Devolve também a posição dele, que dá a cor.
 */
export function grupoDoApresentador(
  apresentadores: Apresentador[],
  p: Apresentador
): { membros: MembroDoGrupo[]; eu: MembroDoGrupo } | null {
  for (const a of p.arquivos) {
    const membros = grupoDoArquivo(apresentadores, a.origem)
    if (membros.length < 2) continue
    const eu = membros.find((m) => m.apresentadorId === p.id)
    if (eu) return { membros, eu }
  }
  return null
}

export function liberados(p: Apresentador): Arquivo[] {
  return p.arquivos.filter((a) => a.liberado)
}

interface Loja {
  carregado: boolean
  tela: Tela
  telaAnterior: Tela
  modal: Modal
  aviso: string | null
  // Última remoção que ainda pode voltar. `rotulo` é o texto do aviso que a
  // anunciou: o botão só aparece enquanto esse aviso é o que está na tela.
  desfazer: { rotulo: string; apresentador: Apresentador; indice: number } | null
  aberto: string | null
  // Quem os cartões da Operação mostram; null = quem está no palco. Não vai para o disco.
  selecionado: string | null

  evento: { nome: string }
  config: Config
  palco: { indice: number; entrouEm: string | null }
  apresentadores: Apresentador[]

  iniciar: () => Promise<void>
  irPara: (t: Tela) => void
  alternarConfig: () => void
  fecharModal: () => void
  mostrarAviso: (texto: string) => void
  limparAviso: () => void
  alternarLinha: (apresentadorId: string) => void

  definirNomeEvento: (nome: string) => void
  definirConfig: (parcial: Partial<Config>) => void
  definirModoCollect: (m: ModoCollect) => void

  adicionarApresentador: (nome?: string) => string
  /** Um apresentador por arquivo legível, com nome e horário tirados do nome dele. */
  criarPorArquivos: (inspecionados: ArquivoInspecionado[]) => void
  renomear: (apresentadorId: string, nome: string) => void
  definirInicio: (apresentadorId: string, texto: string) => void
  definirDuracao: (apresentadorId: string, minutos: number) => void
  remover: (apresentadorId: string) => void
  desfazerRemocao: () => void
  chamarProximo: () => void
  voltarApresentador: () => void
  definirPalco: (apresentadorId: string) => void
  /** Só mostra a pessoa: não mexe no palco nem em relógio. */
  selecionar: (id: string) => void
  /** Zera todos os tempos e volta ao primeiro. Quem pede confirmação é a tela. */
  reiniciarEvento: () => void

  receberArquivos: (apresentadorId: string, inspecionados: ArquivoInspecionado[]) => void
  // Passo interno de receberArquivos: coloca na linha os que não têm conflito.
  entrarArquivos: (apresentadorId: string, validos: ArquivoInspecionado[]) => void
  alternarLiberado: (apresentadorId: string, arquivoId: string) => void
  definirFimDoTrecho: (apresentadorId: string, arquivoId: string, fim: number) => void
  removerArquivo: (apresentadorId: string, arquivoId: string) => void
  resolverConflito: (manterEntrando: boolean) => void
  /** `escolhaId`: id do arquivo que o novo substitui; `null` = é outro arquivo. */
  resolverVersao: (escolhaId: string | null) => void
  /** Devolve ao palco uma versão guardada; as outras do grupo ficam guardadas. */
  usarVersao: (apresentadorId: string, arquivoId: string) => void
  novoEvento: () => void

  /** Preparo das imagens de cada PDF, por id do arquivo. Vem do main; não é salvo no evento. */
  preparos: Record<string, EstadoPreparo>
  preVoos: Record<string, PreVoo>
  analisar: (arquivoId: string, caminho: string) => Promise<void>
  /** Deste computador, agora. Nunca vai para o disco: ver comum/fontes.ts. */
  fontesInstaladas: ReadonlySet<string> | null
  atualizarFontes: () => Promise<void>

  visor: EstadoVisor
  caminhoDe: (arquivoId: string) => Promise<string>
  /** A capa da versão gravada; o main resolve cache, collect e origem. */
  capaDe: (arquivoId: string) => Promise<{ url: string; definitiva: boolean } | null>
  abrirNoVisor: (apresentadorId: string, arquivoId: string) => Promise<void>
  dispararArquivo: (arquivoId: string) => Promise<void>
  comandarVisor: (comando: ComandoVisor) => Promise<void>

  statusMonitor: StatusMonitor
  ligarMonitor: () => Promise<void>
  desligarMonitor: () => Promise<void>
  atualizarStatusMonitor: () => Promise<void>

  coletando: boolean
  rodarCollect: () => Promise<void>
  reconferir: () => Promise<void>
  abrirPastaDoEvento: () => Promise<void>
}

/**
 * O que o painel precisa e o OSCPoint não sabe: quem está no palco, quem vem
 * depois, e quais slides do deck atual têm vídeo — isso sai do pré-voo, porque
 * o OSCPoint só fala do slide em que a apresentação está agora.
 */
export function derivarContexto(s: {
  evento: { nome: string }
  palco: { indice: number; entrouEm: string | null }
  apresentadores: Apresentador[]
  preVoos: Record<string, PreVoo>
}): ContextoMonitor {
  const atual = s.apresentadores[s.palco.indice]
  const proximo = s.apresentadores[s.palco.indice + 1]
  // O painel segue o deck do PowerPoint; PDF fica de fora (vai para o visor).
  const doPalco = atual ? atual.arquivos.filter((a) => a.liberado) : []
  const versao = escolherArquivoDoMonitor(doPalco)
  const pv = versao ? s.preVoos[versao.id] : undefined

  // Os dois nomes entram no mapa: o operador pode abrir tanto o original quanto
  // a cópia do collect, que depois de um conflito de versão têm nomes diferentes.
  const donos: Record<string, string> = {}
  const anotarDono = (nome: string, quem: string): void => {
    if (!nome || !quem) return
    const chave = nome.toLowerCase()
    const antes = donos[chave]
    // Um deck de painel tem três donos. Guardar só o último faria o painel
    // apontar a pessoa errada com toda a confianca do mundo.
    donos[chave] = antes ? (antes.includes(quem) ? antes : `${antes}, ${quem}`) : quem
  }
  for (const p of s.apresentadores) {
    for (const a of p.arquivos) {
      if (!a.liberado) continue
      anotarDono(a.nomeArquivo, p.nome)
      anotarDono(a.nomeNoCollect, p.nome)
    }
  }

  const grupo = versao ? grupoDoArquivo(s.apresentadores, versao.origem) : []
  const meu = grupo.find((m) => m.arquivoId === versao?.id)
  const dividido = grupo.length > 1

  return {
    evento: s.evento.nome,
    apresentador: atual?.nome ?? '',
    proximoApresentador: proximo?.nome ?? '',
    horario: proximo ? hhmm(proximo.inicioMin) : '',
    arquivoEsperado: versao?.nomeArquivo ?? '',
    arquivoNoCollect: versao?.nomeNoCollect ?? '',
    donos,
    // Num deck de um dono só não existe trecho: a faixa fica zerada e o painel
    // não mostra nada a respeito.
    faixaInicio: dividido ? (meu?.inicio ?? 0) : 0,
    faixaFim: dividido ? (meu?.fim ?? 0) : 0,
    trechos: dividido
      ? grupo.map((m) => ({ nome: m.nome, inicio: m.inicio, fim: m.fim }))
      : [],
    nomes: s.apresentadores.map((p) => p.nome || 'sem nome'),
    cueNoPalco: atual ? s.palco.indice + 1 : 0,
    slidesComVideo: pv?.slidesComVideo ?? [],
    palcoEntrouEm: s.palco.entrouEm,
    palcoDuracaoMin: atual?.duracaoMin ?? 0
  }
}

/** Aplica uma transformação em todos os arquivos de todos os apresentadores. */
function mapearArquivos(
  apresentadores: Apresentador[],
  transformar: (a: Arquivo) => Arquivo
): Apresentador[] {
  return apresentadores.map((p) => ({ ...p, arquivos: p.arquivos.map(transformar) }))
}

function estadoParaDisco(s: Loja): EstadoEvento {
  return {
    versaoSchema: 3,
    evento: s.evento,
    config: s.config,
    palco: s.palco,
    apresentadores: s.apresentadores,
    preVoos: s.preVoos
  }
}

let timerSalvar: ReturnType<typeof setTimeout> | null = null

/**
 * Autosave com debounce: digitar um nome não deve gerar uma gravação por tecla,
 * mas nada pode ficar mais de um segundo só na memória.
 */
function agendarSalvamento(obter: () => Loja): void {
  if (timerSalvar) clearTimeout(timerSalvar)
  timerSalvar = setTimeout(() => {
    const s = obter()
    if (!s.carregado) return
    void window.zangado.salvarEstado(estadoParaDisco(s))
  }, 800)
}

export const usarLoja = create<Loja>((set, get) => {
  const mudar = (parcial: Partial<Loja>): void => {
    const antes = get()
    set(parcial as never)
    const depois = get()
    // O palco mudou (outra pessoa, ou o relógio disparou/parou): os cartões voltam a segui-lo.
    if (
      antes.apresentadores[antes.palco.indice]?.id !== depois.apresentadores[depois.palco.indice]?.id ||
      antes.palco.entrouEm !== depois.palco.entrouEm
    ) {
      set({ selecionado: null })
    }
    agendarSalvamento(get)
  }

  const passarPalco = (indice: number): void => {
    const s = get()
    mudar({
      ...trocarPalco(s.apresentadores, s.palco, indice, Date.now()),
      aberto: s.apresentadores[indice].id
    })
  }

  return {
    carregado: false,
    // Abre na montagem: é onde se decide nome, horário, ordem e arquivos.
    // Operação é para o dia do evento, quando só falta dar o play.
    tela: 'montagem',
    telaAnterior: 'montagem',
    modal: null,
    aviso: null,
    desfazer: null,
    aberto: null,
    selecionado: null,

    evento: { nome: '' },
    config: CONFIG_PADRAO,
    palco: { indice: 0, entrouEm: null },
    apresentadores: [],
    preVoos: {},
    preparos: {},
    fontesInstaladas: null,
    statusMonitor: STATUS_PARADO,
    visor: VISOR_FECHADO,

    async iniciar() {
      // As fontes junto, e não depois: senão a tela abriria com o aviso de
      // palpite e trocaria pelo certo na frente do operador.
      const [salvo] = await Promise.all([window.zangado.carregarEstado(), get().atualizarFontes()])
      if (salvo) {
        set({
          carregado: true,
          evento: salvo.evento,
          config: { ...CONFIG_PADRAO, ...salvo.config },
          palco: salvo.palco,
          apresentadores: salvo.apresentadores,
          preVoos: salvo.preVoos ?? {},
          aberto: salvo.apresentadores[salvo.palco.indice]?.id ?? null
        })
        // Grava o estado ja normalizado. Sem isto, uma migracao (portas do
        // OSCPoint, campos de schema novo) so iria para o disco quando o
        // operador mexesse em alguma coisa — e ate la o arquivo diria uma coisa
        // e o app estaria usando outra.
        agendarSalvamento(get)

        // PDF: todos são lidos de novo ao abrir o evento — os que ainda não
        // tinham pré-voo, os que deram erro e os trocados no disco. O main guarda
        // a leitura por data e tamanho, então o que não mudou sai rápido. Pela
        // cópia do collect, se existe: a origem pode ter sido um pen drive.
        for (const a of salvo.apresentadores.flatMap((p) => p.arquivos)) {
          if (!ehPdf(a.nomeArquivo)) continue
          void get()
            .caminhoDe(a.id)
            .catch(() => '')
            .then((caminho) => get().analisar(a.id, caminho || a.origem))
        }

        // O evento pode ter ficado parado enquanto alguém mexia na pasta.
        // Conferir o disco na abertura evita começar o dia com uma tela mentindo.
        await get().reconferir()
      } else {
        set({ carregado: true })
      }
    },

    irPara: (t) => set({ tela: t }),

    alternarConfig() {
      const s = get()
      if (s.tela === 'config') set({ tela: s.telaAnterior })
      else set({ telaAnterior: s.tela, tela: 'config' })
    },

    fecharModal() {
      const { modal } = get()
      // Fechar um conflito descarta o atual e a fila; avisa quantos ficaram de fora.
      if (modal?.tipo === 'conflito') {
        set({ modal: null, aviso: avisoDeCancelamento(1 + modal.fila.length, 'repetido') })
      } else if (modal?.tipo === 'versao') {
        set({ modal: null, aviso: avisoDeCancelamento(1 + modal.fila.length, 'versao') })
      } else {
        set({ modal: null })
      }
    },
    mostrarAviso: (texto) => set({ aviso: texto }),
    limparAviso: () => set({ aviso: null, desfazer: null }),

    alternarLinha: (apresentadorId) =>
      set({ aberto: get().aberto === apresentadorId ? null : apresentadorId }),

    definirNomeEvento: (nome) => mudar({ evento: { nome } }),
    definirConfig(parcial) {
      mudar({ config: { ...get().config, ...parcial } })
      // O monitor já está no ar com a configuração de quando ligou: o que muda
      // aqui e vale na hora precisa chegar a ele.
      if (get().statusMonitor.ligado && ('controleRemoto' in parcial || 'companionUrl' in parcial)) {
        void window.zangado.monitorAjustar({
          controleRemoto: get().config.controleRemoto,
          companionUrl: get().config.companionUrl
        })
      }
    },
    definirModoCollect: (m) => mudar({ config: { ...get().config, modoCollect: m } }),

    adicionarApresentador(nome) {
      const anteriores = get().apresentadores
      const ultimo = anteriores[anteriores.length - 1]
      const novo: Apresentador = {
        id: id(),
        nome: nome ?? '',
        inicioMin: ultimo ? ultimo.inicioMin + ultimo.duracaoMin + 5 : 9 * 60,
        duracaoMin: ultimo ? ultimo.duracaoMin : 30,
        arquivos: []
      }
      mudar({ apresentadores: [...anteriores, novo], aberto: novo.id })
      return novo.id
    },

    criarPorArquivos(inspecionados) {
      const s = get()
      const validos = inspecionados.filter((a) => !a.erro)
      const ilegiveis = inspecionados.length - validos.length

      const todos = [...s.apresentadores]
      const criados = validos.map((arquivo) => {
        const { nome, inicioMin } = lerNomeDoArquivo(arquivo.nomeArquivo)
        // Sem horário no nome, vale a mesma regra do "Adicionar apresentador".
        const ultimo = todos[todos.length - 1]
        const novo: Apresentador = {
          id: id(),
          nome,
          inicioMin: inicioMin ?? (ultimo ? ultimo.inicioMin + ultimo.duracaoMin + 5 : 9 * 60),
          duracaoMin: ultimo ? ultimo.duracaoMin : 30,
          arquivos: []
        }
        todos.push(novo)
        return { apresentadorId: novo.id, arquivo }
      })

      if (criados.length > 0) {
        const r = ordenarPorInicio(todos, s.palco)
        mudar({
          apresentadores: r.apresentadores,
          // Numa lista que estava vazia não há quem seguir: o palco fica no primeiro do dia.
          palco: s.apresentadores.length > 0 ? r.palco : s.palco
        })
        // Pessoa recém-criada não tem arquivo, então nenhum modal abre aqui.
        for (const c of criados) get().receberArquivos(c.apresentadorId, [c.arquivo])
      }

      const partes: string[] = []
      if (criados.length > 0) {
        partes.push(
          `${criados.length} ${criados.length === 1 ? 'apresentador criado' : 'apresentadores criados'}.`
        )
      }
      if (ilegiveis > 0) {
        partes.push(
          ilegiveis === 1 ? '1 arquivo não pôde ser lido.' : `${ilegiveis} arquivos não puderam ser lidos.`
        )
      }
      if (partes.length > 0) set({ aviso: partes.join(' ') })
    },

    renomear: (apresentadorId, nome) =>
      mudar({
        apresentadores: get().apresentadores.map((p) =>
          p.id === apresentadorId ? { ...p, nome } : p
        )
      }),

    definirInicio(apresentadorId, texto) {
      const minutos = paraMinutos(texto)
      if (minutos === null) return
      const s = get()
      const editados = s.apresentadores.map((p) =>
        p.id === apresentadorId ? { ...p, inicioMin: minutos } : p
      )
      const r = ordenarPorInicio(editados, s.palco)
      // Apresentadores e palco juntos: um só `mudar`, um só salvamento.
      mudar({ apresentadores: r.apresentadores, palco: r.palco })
      const eu = r.mudaram.find((m) => m.id === apresentadorId)
      if (eu) {
        set({
          aviso: `${eu.nome || 'Apresentador sem nome'} passou para o nº ${eu.para}, pela ordem dos horários.`
        })
      } else if (r.mudaram.length > 0) {
        set({ aviso: 'A lista foi reorganizada pela ordem dos horários.' })
      }
    },

    definirDuracao: (apresentadorId, minutos) =>
      mudar({
        apresentadores: get().apresentadores.map((p) =>
          p.id === apresentadorId ? { ...p, duracaoMin: minutos } : p
        )
      }),

    remover(apresentadorId) {
      const anteriores = get().apresentadores
      const indice = anteriores.findIndex((p) => p.id === apresentadorId)
      if (indice < 0) return
      const { restantes, removido: apresentador, palco } = removerDaLista(
        anteriores,
        get().palco,
        indice,
        Date.now()
      )
      const rotulo = avisoDeRemocao(apresentador.nome)
      mudar({
        apresentadores: restantes,
        palco,
        aberto: get().aberto === apresentadorId ? null : get().aberto,
        selecionado: get().selecionado === apresentadorId ? null : get().selecionado,
        // Substitui o anterior: só a última remoção volta.
        desfazer: { rotulo, apresentador, indice },
        aviso: rotulo
      })
    },

    desfazerRemocao() {
      const { desfazer, apresentadores } = get()
      if (!desfazer) return
      const comEle = inserirNaPosicao(apresentadores, desfazer.apresentador, desfazer.indice)
      mudar({
        apresentadores: comEle,
        // Ancora em quem está no palco agora, não em quem estava ao remover.
        palco: ancorarPalco(apresentadores, comEle, get().palco),
        desfazer: null,
        aviso: null
      })
    },

    voltarApresentador() {
      const s = get()
      if (s.palco.indice <= 0) {
        set({ aviso: 'Já está no primeiro apresentador.' })
        return
      }
      const indice = s.palco.indice - 1
      passarPalco(indice)
      set({ aviso: `Voltou para ${s.apresentadores[indice].nome || 'o apresentador anterior'}.` })
    },

    definirPalco(apresentadorId) {
      const s = get()
      const indice = s.apresentadores.findIndex((p) => p.id === apresentadorId)
      if (indice < 0) return
      // Mesmo apresentador e relógio já andando: clique sem efeito, para não
      // zerar o cronômetro de quem está falando por um clique sem querer.
      //
      // Mas com o relógio parado o clique é justamente para começar a contar. O
      // primeiro do dia nasce no índice 0 sem nunca ter passado por um comando,
      // e antes disso ele era o único que nunca ganhava cronômetro.
      if (indice === s.palco.indice && s.palco.entrouEm) return
      passarPalco(indice)
      set({ aviso: `${s.apresentadores[indice].nome || 'Apresentador'} está no palco.` })
    },

    chamarProximo() {
      const s = get()
      if (s.palco.indice >= s.apresentadores.length - 1) {
        set({ aviso: 'Era o último apresentador do dia.' })
        return
      }
      const indice = s.palco.indice + 1
      passarPalco(indice)
      set({ aviso: `${s.apresentadores[indice].nome || 'Apresentador'} entrou no palco.` })
    },

    selecionar: (id) => set({ selecionado: id }),

    reiniciarEvento() {
      const { apresentadores, desfazer } = get()
      const zerado = zerarTempos(apresentadores)
      mudar({
        ...zerado,
        aberto: zerado.apresentadores[0]?.id ?? null,
        selecionado: null,
        // Quem foi removido e ainda pode voltar também volta zerado.
        desfazer: desfazer && {
          ...desfazer,
          apresentador: zerarTempos([desfazer.apresentador]).apresentadores[0]
        }
      })
      set({ aviso: 'Evento reiniciado: os tempos foram zerados.' })
    },

    receberArquivos(apresentadorId, inspecionados) {
      const s = get()
      const alvo = s.apresentadores.find((p) => p.id === apresentadorId)
      if (!alvo) return

      const validos = inspecionados.filter((a) => !a.erro)
      const comProblema = inspecionados.filter((a) => a.erro)
      if (validos.length === 0) {
        set({
          aviso: comProblema[0]?.erro
            ? `Não deu para trazer o arquivo: ${comProblema[0].erro}`
            : 'Nenhum arquivo utilizável foi solto aqui.'
        })
        return
      }

      // Conflito: o arquivo que entra tem o mesmo nome de um que já está aqui.
      // Quem decide qual é a versão final é o operador, não o app — só ele sabe
      // se o palestrante mandou a versão boa ou reenviou uma cópia velha.
      // Só os repetidos esperam a decisão; os demais entram agora, senão soltar
      // vários arquivos com um repetido no meio perdia o resto.
      const { livres, conflitantes } = separarConflitos(alvo.arquivos, validos)

      // Nome novo, mas uma apresentação pode ser a nova versão de outra que já
      // está liberada. Só apresentação pergunta: o resto entra já, esteja onde
      // estiver no drop. As apresentações vão uma a uma, na ordem, com o estado
      // de agora: o que o operador escolheu para a primeira vale para os
      // candidatos da segunda. As sem candidato entram na hora, para a
      // seguinte já enxergá-las.
      const outros = livres.filter((l) => l.tipo !== 'apresentacao')
      const decks = livres.filter((l) => l.tipo === 'apresentacao')
      if (outros.length > 0) get().entrarArquivos(apresentadorId, outros)
      for (let i = 0; i < decks.length; i++) {
        const livre = decks[i]
        const atual = get().apresentadores.find((p) => p.id === apresentadorId)!
        const candidatos = candidatosDeVersao(atual.arquivos, livre)
        if (candidatos.length === 0) {
          get().entrarArquivos(apresentadorId, [livre])
          continue
        }
        // Só um modal por vez: os repetidos vão no fim da fila e passam pela
        // separação de novo quando a vez deles chegar (primeiro as versões,
        // depois os repetidos). Nada fica de fora.
        set({
          modal: {
            tipo: 'versao',
            apresentadorId,
            entrando: livre,
            candidatos,
            fila: [...decks.slice(i + 1), ...conflitantes]
          }
        })
        return
      }
      if (conflitantes.length > 0) {
        const [primeiro, ...fila] = conflitantes
        // Lê de novo: se o repetido colide com um livre do mesmo drop, o
        // "existente" só passou a existir agora, ao entrar acima.
        const naLinha = get()
          .apresentadores.find((p) => p.id === apresentadorId)!
          .arquivos
        const existente = arquivoRepetido(naLinha, primeiro.nomeArquivo)!
        set({ modal: { tipo: 'conflito', apresentadorId, entrando: primeiro, existente, fila } })
      }
    },

    entrarArquivos(apresentadorId, validos) {
      const s = get()
      const alvo = s.apresentadores.find((p) => p.id === apresentadorId)
      if (!alvo) return

      const novasVersoes = validos.map(novoArquivo)
      const gruposNovos = new Set(novasVersoes.map((a) => a.grupo))

      mudar({
        aberto: apresentadorId,
        apresentadores: s.apresentadores.map((p) =>
          p.id !== apresentadorId
            ? p
            : {
                ...p,
                arquivos: [
                  ...novasVersoes,
                  // Chegou versao nova: a anterior do mesmo grupo sai do palco,
                  // mas continua na linha e continua indo para o collect.
                  ...p.arquivos.map((a) =>
                    gruposNovos.has(a.grupo) ? { ...a, liberado: false } : a
                  )
                ]
              }
        )
      })

      // O pre-voo abre o .pptx em segundo plano: e o que pega video linkado,
      // fonte estranha e 4:3 antes de virar problema no palco.
      for (const a of novasVersoes) {
        if (temPreVoo(a)) void get().analisar(a.id, a.origem)
      }

      const quantos = validos.length
      const jaDeOutro = novasVersoes
        .flatMap((a) =>
          grupoDoArquivo(s.apresentadores, a.origem)
            .filter((m) => m.apresentadorId !== apresentadorId)
            .map((m) => m.nome)
        )
        .filter((n, i, todos) => todos.indexOf(n) === i)

      set({
        aviso: jaDeOutro.length
          ? `Grupo com ${jaDeOutro.join(', ')} — mesmo arquivo. Diga onde termina o trecho ` +
            `de cada um para o monitor avisar a hora da troca.`
          : `${quantos} ${quantos === 1 ? 'arquivo entrou' : 'arquivos entraram'} em ` +
            `${alvo.nome || 'apresentador sem nome'} — ainda fora do collect.`
      })
    },

    alternarLiberado(apresentadorId, arquivoId) {
      mudar({
        apresentadores: get().apresentadores.map((p) =>
          p.id !== apresentadorId
            ? p
            : { ...p, arquivos: alternarVersao(p.arquivos, arquivoId) }
        )
      })
    },

    removerArquivo(apresentadorId, arquivoId) {
      const s = get()
      const alvo = s.apresentadores.find((p) => p.id === apresentadorId)
      const arquivo = alvo?.arquivos.find((a) => a.id === arquivoId)
      const restantes = (alvo?.arquivos ?? []).filter((a) => a.id !== arquivoId)

      // Se saiu o unico liberado do grupo, o proximo assume — senao o grupo
      // inteiro sumiria da operacao sem ninguem perceber.
      const grupoOrfao =
        arquivo && !restantes.some((a) => a.grupo === arquivo.grupo && a.liberado)
      const ajustados = restantes.map((a, i) =>
        grupoOrfao && a.grupo === arquivo!.grupo && restantes.findIndex((x) => x.grupo === a.grupo) === i
          ? { ...a, liberado: true }
          : a
      )

      mudar({
        apresentadores: s.apresentadores.map((p) =>
          p.id !== apresentadorId ? p : { ...p, arquivos: ajustados }
        ),
        preVoos: Object.fromEntries(
          Object.entries(s.preVoos).filter(([chave]) => chave !== arquivoId)
        )
      })
      set({ aviso: arquivo ? `${arquivo.nomeArquivo} saiu da linha.` : 'Arquivo removido.' })
    },

    /**
     * Em que slide termina a parte desta pessoa. Zero apaga: um trecho sem fim
     * vai até onde o próximo começar, ou até o final do deck.
     */
    definirFimDoTrecho(apresentadorId, arquivoId, fim) {
      const s = get()
      mudar({
        apresentadores: s.apresentadores.map((p) =>
          p.id !== apresentadorId
            ? p
            : {
                ...p,
                arquivos: p.arquivos.map((a) =>
                  a.id !== arquivoId
                    ? a
                    : { ...a, slideFim: fim > 0 ? Math.trunc(fim) : undefined }
                )
              }
        )
      })
    },

    resolverConflito(manterEntrando) {
      const s = get()
      if (s.modal?.tipo !== 'conflito') return
      const { apresentadorId, entrando, existente, fila } = s.modal

      const chegando = novoArquivo(entrando)
      const arquivos = resolverRepetido(
        s.apresentadores.find((p) => p.id === apresentadorId)!.arquivos,
        chegando,
        existente.id,
        manterEntrando
      )
      // O nome com _vN que a perdedora recebeu, para o aviso.
      const perdedora = arquivos.find((a) => a.id === (manterEntrando ? existente.id : chegando.id))!

      mudar({
        modal: null,
        aberto: apresentadorId,
        apresentadores: s.apresentadores.map((p) =>
          p.id !== apresentadorId ? p : { ...p, arquivos }
        )
      })
      if (temPreVoo(chegando)) void get().analisar(chegando.id, chegando.origem)
      set({
        aviso: manterEntrando
          ? `Versão final definida. A anterior vai para a pasta como ${perdedora.nomeNoCollect}.`
          : `Mantida a versão que já estava. A nova entra como ${perdedora.nomeNoCollect}.`
      })
      // Próximo repetido do mesmo drop: reabre o modal para ele.
      if (fila.length > 0) get().receberArquivos(apresentadorId, fila)
    },

    resolverVersao(escolhaId) {
      const s = get()
      if (s.modal?.tipo !== 'versao') return
      const { apresentadorId, entrando, candidatos, fila } = s.modal
      const alvo = candidatos.find((c) => c.id === escolhaId)

      if (!alvo) {
        // "Outro arquivo": entra como grupo próprio, pelo caminho de sempre.
        set({ modal: null })
        get().entrarArquivos(apresentadorId, [entrando])
      } else {
        const chegando = novoArquivo(entrando)
        mudar({
          modal: null,
          aberto: apresentadorId,
          apresentadores: s.apresentadores.map((p) =>
            p.id !== apresentadorId
              ? p
              : { ...p, arquivos: comoNovaVersao(p.arquivos, chegando, alvo) }
          )
        })
        if (temPreVoo(chegando)) void get().analisar(chegando.id, chegando.origem)
        set({
          aviso: `${chegando.nomeArquivo} entrou como nova versão de ${alvo.nomeArquivo}. A anterior ficou guardada.`
        })
      }
      // Próximos do drop: candidatos recalculados com o estado de agora.
      if (fila.length > 0) get().receberArquivos(apresentadorId, fila)
    },

    usarVersao(apresentadorId, arquivoId) {
      const s = get()
      const arquivo = s.apresentadores.find((p) => p.id === apresentadorId)?.arquivos.find((a) => a.id === arquivoId)
      if (!arquivo) return
      mudar({
        apresentadores: s.apresentadores.map((p) =>
          p.id !== apresentadorId ? p : { ...p, arquivos: aplicarUsarVersao(p.arquivos, arquivoId) }
        )
      })
      set({ aviso: `${arquivo.nomeArquivo} voltou ao palco; as outras versões ficaram guardadas.` })
    },

    novoEvento() {
      mudar({
        modal: null,
        tela: 'montagem',
        aberto: null,
        evento: { nome: '' },
        palco: { indice: 0, entrouEm: null },
        apresentadores: []
      })
      set({ aviso: 'Evento zerado. O estado salvo foi apagado.' })
    },

    async analisar(arquivoId, caminho) {
      // Deck compartilhado entre apresentadores é o mesmo arquivo em disco. Ler
      // um .pptx de 90 MB de novo para chegar ao mesmo resultado não ajuda
      // ninguém — e na montagem de um painel isso aconteceria a cada nome.
      // PDF sempre pergunta ao main: o mesmo caminho pode ter sido regravado, e
      // o main já guarda a leitura por data e tamanho do arquivo.
      const s = get()
      const gemeo = ehPdf(caminho)
        ? undefined
        : s.apresentadores
            .flatMap((p) => p.arquivos)
            .find((a) => a.origem === caminho && a.id !== arquivoId && s.preVoos[a.id])
      if (gemeo) {
        const pronto = s.preVoos[gemeo.id]
        mudar({ preVoos: { ...s.preVoos, [arquivoId]: { ...pronto, arquivoId } } })
        return
      }
      const resultado = await window.zangado.preVoo(arquivoId, caminho)
      const depois = get()
      // Tirado da linha enquanto era lido: não deixa pré-voo órfão.
      if (!depois.apresentadores.some((p) => p.arquivos.some((a) => a.id === arquivoId))) return
      // Prazo estourado (máquina ocupada) não apaga o que já se sabia do arquivo.
      const anterior = depois.preVoos[arquivoId]
      if (resultado.erro === ERRO_PRAZO_PDF && anterior && !anterior.erro) return
      mudar({ preVoos: { ...depois.preVoos, [arquivoId]: resultado } })
    },

    async atualizarFontes() {
      const lista = await window.zangado.fontesInstaladas().catch(() => null)
      set({ fontesInstaladas: lista && new Set(lista) })
    },

    /**
     * Nunca a origem: a cópia do collect. Quem decide é o main, que é quem sabe
     * montar o caminho do destino e olhar se ele está lá.
     */
    async caminhoDe(arquivoId) {
      return window.zangado.caminhoDeAbertura(estadoParaDisco(get()), arquivoId)
    },

    async capaDe(arquivoId) {
      return window.zangado.miniatura(estadoParaDisco(get()), arquivoId)
    },

    async dispararArquivo(arquivoId) {
      const arquivo = get()
        .apresentadores.flatMap((p) => p.arquivos)
        .find((a) => a.id === arquivoId)
      if (!arquivo) return
      const caminho = await get().caminhoDe(arquivoId)
      const erro = await window.zangado.abrirComSO(caminho || arquivo.origem)
      set({
        aviso: erro
          ? `Não deu para abrir ${arquivo.nomeArquivo}: ${erro}`
          : `Abrindo ${arquivo.nomeArquivo}`
      })
    },

    /**
     * PDF e imagem vão para a janela do público em vez do programa do sistema.
     * A lista inteira do apresentador vai junto: assim o "próximo" do operador
     * anda entre os stills dele sem precisar voltar na linha e clicar de novo.
     */
    async abrirNoVisor(apresentadorId, arquivoId) {
      const p = get().apresentadores.find((x) => x.id === apresentadorId)
      const alvo = p?.arquivos.find((a) => a.id === arquivoId)
      if (!p || !alvo) return
      const lista = liberados(p).filter((a) => a.tipo === 'imagem' || a.tipo === 'documento')
      const indice = Math.max(0, lista.findIndex((a) => a.id === arquivoId))
      const caminhos = await Promise.all(lista.map((a) => get().caminhoDe(a.id)))
      const visor = await window.zangado.visorAbrir(caminhos.filter((c) => c), indice)
      set({
        visor,
        aviso: visor.noSegundoMonitor
          ? `${alvo.nomeArquivo} no monitor da plateia.`
          : `${alvo.nomeArquivo} aberto — só existe um monitor, então a janela não foi para tela cheia.`
      })
    },

    async comandarVisor(comando) {
      set({ visor: await window.zangado.visorComando(comando) })
    },

    async ligarMonitor() {
      const status = await window.zangado.monitorIniciar(get().config)
      set({
        statusMonitor: status,
        aviso: status.ligado
          ? `Monitor no ar em ${status.url} — abra esse endereço na TV do backstage.`
          : (status.erro ?? 'Não foi possível ligar o monitor.')
      })
      if (status.ligado) await window.zangado.monitorContexto(derivarContexto(get()))
    },

    async desligarMonitor() {
      const status = await window.zangado.monitorParar()
      set({ statusMonitor: status, aviso: 'Monitor desligado.' })
    },

    async atualizarStatusMonitor() {
      set({ statusMonitor: await window.zangado.monitorStatus() })
    },

    coletando: false,

    async rodarCollect() {
      const s = get()
      if (s.coletando) return
      // Sem nome, toda pasta de evento vira a mesma "Evento sem nome" e os
      // apresentadores de dias diferentes se misturam num monte so. Ja aconteceu.
      if (!s.evento.nome.trim()) {
        set({ aviso: 'Dê um nome ao evento antes de coletar — é ele que nomeia a pasta.' })
        return
      }
      set({ coletando: true, aviso: 'Copiando…' })

      const r = await window.zangado.coletar(estadoParaDisco(s))

      if (r.erroGeral) {
        set({ coletando: false, aviso: r.erroGeral })
        return
      }

      const agora = new Date().toISOString()
      const falhou = new Set(
        r.resultados.filter((x) => x.acao === 'falhou').map((x) => x.arquivoId)
      )
      const passou = new Set(
        r.resultados.filter((x) => x.acao !== 'falhou').map((x) => x.arquivoId)
      )

      mudar({
        coletando: false,
        apresentadores: mapearArquivos(get().apresentadores, (a) =>
          passou.has(a.id)
            ? { ...a, coletadoEm: a.coletadoEm ?? agora }
            : falhou.has(a.id)
              ? { ...a, coletadoEm: null }
              : a
        )
      })

      const partes: string[] = []
      if (r.copiados > 0) partes.push(`${r.copiados} copiado${r.copiados === 1 ? '' : 's'}`)
      if (r.mantidos > 0) partes.push(`${r.mantidos} já estava${r.mantidos === 1 ? '' : 'm'} lá`)
      if (r.aposentados.length > 0) partes.push(`${r.aposentados.length} movido(s) para _removidos`)

      if (r.falhas > 0) {
        const primeira = r.resultados.find((x) => x.acao === 'falhou')
        set({
          aviso:
            `${r.falhas} ${r.falhas === 1 ? 'arquivo falhou' : 'arquivos falharam'}` +
            (primeira ? ` — ${primeira.nomeArquivo}: ${primeira.erro}` : '') +
            (partes.length > 0 ? `. ${partes.join(', ')}.` : '')
        })
      } else {
        set({
          aviso:
            partes.length > 0
              ? `Collect concluído — ${partes.join(', ')}.`
              : 'Nada a copiar: a pasta já está em dia.'
        })
      }
    },

    /**
     * Confere o disco em vez de confiar na nossa própria contabilidade. Se o
     * operador mexeu na pasta pela mão, é isto que devolve a verdade para a tela.
     */
    async reconferir() {
      const s = get()
      if (!s.config.dirCollect.trim() || s.apresentadores.length === 0) return

      const situacao = await window.zangado.auditar(estadoParaDisco(s))
      if (situacao.length === 0) return
      const porId = new Map(situacao.map((e) => [e.arquivoId, e]))

      // A lista de agora, não a de antes da auditoria: palco, remoções e edições
      // feitas enquanto o disco era lido não podem ser desfeitas aqui.
      const antes = get().apresentadores
      const depois = mapearArquivos(antes, (a) => {
        const e = porId.get(a.id)
        if (!e) return a
        if (e.integro) return a.coletadoEm ? a : { ...a, coletadoEm: new Date().toISOString() }
        return a.coletadoEm === null ? a : { ...a, coletadoEm: null }
      })

      const mudouAlgo = JSON.stringify(antes) !== JSON.stringify(depois)
      if (mudouAlgo) mudar({ apresentadores: depois })
    },

    async abrirPastaDoEvento() {
      const erro = await window.zangado.abrirPastaDoEvento(estadoParaDisco(get()))
      if (erro) set({ aviso: erro })
    }
  }
})

window.zangado.aoPreparo((preparos) => usarLoja.setState({ preparos }))

/**
 * Os PDFs são preparados a cada mudança que importa: evento aberto, arquivo que
 * entra, versão trocada, Collect, palco ou seleção. Um só lugar olha o estado,
 * em vez de um pedido em cada ação; repetir é barato, o que está pronto fica.
 */
let ultimoPreparo = ''
function pedirPreparo(forcar = false): void {
  const s = usarLoja.getState()
  if (!s.carregado) return
  const { ids, prioridadeId } = pedidoDePreparo(s.apresentadores, s.palco.indice, s.selecionado, s.preparos)
  // O que muda o caminho que o main vai abrir entra na chave.
  const arquivos = s.apresentadores.flatMap((p) => p.arquivos)
  const chave = JSON.stringify([
    ids.map((id) => {
      const a = arquivos.find((x) => x.id === id)!
      return [id, a.origem, a.nomeNoCollect, a.coletadoEm]
    }),
    prioridadeId,
    s.config.dirCollect,
    s.coletando
  ])
  if (chave === ultimoPreparo && !forcar) return
  ultimoPreparo = chave
  void window.zangado.prepararPdfs(estadoParaDisco(s), ids, prioridadeId)
}
usarLoja.subscribe(() => pedirPreparo())
// Arquivo regravado por fora: ao voltar para a janela, o main confere data e tamanho.
window.addEventListener('focus', () => pedirPreparo(true))
