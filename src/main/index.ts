import { app, BrowserWindow, desktopCapturer, dialog, ipcMain, nativeImage, screen, shell } from 'electron'
import { stat } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { conferirCaminho, inspecionar } from './fs/caminhos.js'
import { auditar, caminhoDeAbertura, coletar, itemDoPlano, raizDoEvento } from './fs/collect.js'
import { caminhoDoEstado, carregar, salvar } from './fs/estado.js'
import { fontesInstaladas } from './fs/fontes.js'
import { abreNoPowerPoint, caminhoAceito, criarMiniaturas, LARGURA_DA_MINIATURA } from './fs/miniatura.js'
import { preVoo } from './fs/previo.js'
import { criarLimitador, estadosPorArquivo } from './avisoDePreparo.js'
import { criarPreparador, type Preparador } from './preparoPdf.js'
import { criarLeitorPdf, preVooDeErroPdf, preVooDePdf } from './analisePdf.js'
import * as monitor from './monitor/servidor.js'
import { lendoTeclas, ouvirTeclas, pararDeOuvirTeclas } from './ouvidoTeclas.js'
import { comandoDaTecla, destinoDoPassador, type TeclaDoPassador } from '../comum/passador.js'
import { ALTURA_DO_QUADRO, LARGURA_DO_QUADRO, criarCapturaAoVivo } from './capturaTela.js'
import {
  abrirVisor,
  comandarVisor,
  definirTeclaDoTelao,
  visorDesde,
  desenharPaginaPreparada,
  encerrarPaginaPreparada,
  tamanhoDoTelao,
  usarPreparador,
  estadoVisor,
  encerrarLeituras,
  fecharVisor,
  lerPdfEscondido,
  quadroDoVisor,
  quadroProximo,
  registrarEsquemaPdf,
  servirPdf
} from './visor.js'
import type { ComandoVisor, Config, ContextoMonitor, EstadoEvento, PreVoo } from '../comum/tipos.js'

/** Quanto tempo sem gerar capas nem preparar PDFs depois que o app abre um deck no PowerPoint. */
const PAUSA_AO_ABRIR_DECK_MS = 5 * 60_000
/** Respiro do preparo depois de uma troca de slide no PowerPoint. */
const PAUSA_APOS_SLIDE_MS = 3000

const aqui = join(fileURLToPath(import.meta.url), '..')

let janela: BrowserWindow | null = null

function criarJanela(): void {
  janela = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    // Evita o flash branco entre abrir a janela e a primeira pintura.
    backgroundColor: '#14171E',
    // Barra de título nativa escura com os controles dentro do nosso cabeçalho,
    // como num console de vídeo. A altura tem que bater com --alt-barra.
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#10131A',
      symbolColor: '#99A0B0',
      height: 52
    },
    webPreferences: {
      preload: join(aqui, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  janela.on('ready-to-show', () => janela?.show())

  // Fechar a janela do operador fecha o visor junto. Sem isto sobraria uma
  // janela preta em tela cheia no monitor da plateia, sem moldura e sem
  // controle nenhum — e o app nem sairia, porque ainda haveria uma janela viva.
  janela.on('closed', () => {
    fecharVisor()
    encerrarLeituras()
    pararDeOuvirTeclas()
    janela = null
  })

  // O estado do evento vive no renderer, entao um comando que chega pela rede
  // e so repassado para la — quem decide o que fazer com ele e a loja.
  monitor.definirTratadorDeComando((comando) => {
    janela?.webContents.send('comando-remoto', comando)
  })

  janela.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    janela.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    janela.loadFile(join(aqui, '../renderer/index.html'))
  }
}

/** Data de modificação e tamanho do PDF; caminho relativo ou de rede não é lido. */
async function assinaturaDoPdf(caminho: string): Promise<string | null> {
  if (!caminhoAceito(caminho)) return null
  const info = await stat(caminho)
  return info.isFile() ? `${info.mtimeMs}:${info.size}` : null
}

/** O preparo das imagens dos PDFs: a interface pede a lista e ouve o andamento. */
function registrarPreparo(): Preparador {
  /** Por caminho, os ids de arquivo do último pedido. */
  let ids = new Map<string, string[]>()
  let ultimo: { caminhos: string[]; prioridade: string | null } | null = null
  let pedidos = 0

  const preparos = () => estadosPorArquivo(preparador.estados(), ids)
  const preparador = criarPreparador({
    pasta: join(app.getPath('userData'), 'paginas'),
    assinatura: assinaturaDoPdf,
    desenhar: desenharPaginaPreparada,
    encerrarDocumento: encerrarPaginaPreparada,
    espera: (ms) => new Promise((r) => setTimeout(r, ms)),
    agora: Date.now,
    // No máximo 4 avisos por segundo.
    aoMudar: criarLimitador(() => {
      if (janela && !janela.isDestroyed()) janela.webContents.send('preparo-mudou', preparos())
    }, 250)
  })
  usarPreparador(preparador)

  /** A promessa do preparador só termina com a fila vazia: ninguém espera por ela. */
  const pedir = (): void => {
    if (ultimo) void preparador.pedir(ultimo.caminhos, ultimo.prioridade, tamanhoDoTelao())
  }

  ipcMain.handle('preparar-pdfs', async (_e, estado: EstadoEvento, arquivoIds: string[], prioridadeId: string | null) => {
    const meu = ++pedidos
    const abertos = await Promise.all(
      arquivoIds.map(async (id) => {
        try {
          const caminho = await caminhoDeAbertura(estado, id)
          return extname(caminho).toLowerCase() === '.pdf' && caminhoAceito(caminho) ? { id, caminho } : null
        } catch {
          return null
        }
      })
    )
    // Chegou um pedido mais novo enquanto procurava os arquivos: vale o dele.
    if (meu !== pedidos) return
    const novos = new Map<string, string[]>()
    let prioridade: string | null = null
    for (const a of abertos) {
      if (!a) continue
      novos.set(a.caminho, [...(novos.get(a.caminho) ?? []), a.id])
      if (a.id === prioridadeId) prioridade = a.caminho
    }
    ids = novos
    ultimo = { caminhos: [...novos.keys()], prioridade }
    pedir()
  })
  ipcMain.handle('preparos', () => preparos())

  // Segunda tela ligada, trocada ou com outra escala: o tamanho das imagens é outro.
  screen.on('display-added', pedir)
  screen.on('display-removed', pedir)
  screen.on('display-metrics-changed', pedir)

  // Com o PowerPoint no telão, cada troca de slide também segura o preparo.
  monitor.definirAoTrocarSlide(() => preparador.pausar(PAUSA_APOS_SLIDE_MS))
  return preparador
}

function registrarIpc(): void {
  const preparador = registrarPreparo()
  // PDF: capa e pré-voo saem da mesma leitura, numa janela escondida, uma por vez.
  // Caminho relativo ou de rede não é lido.
  const leitorPdf = criarLeitorPdf({
    assinatura: assinaturaDoPdf,
    ler: (caminho) => lerPdfEscondido(caminho, LARGURA_DA_MINIATURA)
  })

  // Capa do primeiro slide. O cache fica fora do evento salvo: é só derivado.
  const miniaturas = criarMiniaturas({
    pastaCache: join(app.getPath('userData'), 'miniaturas'),
    reduzirImagem: async (caminho, largura) => {
      const imagem = nativeImage.createFromPath(caminho)
      if (imagem.isEmpty()) return null
      const grande = imagem.getSize().width > largura
      return (grande ? imagem.resize({ width: largura, quality: 'good' }) : imagem).toJPEG(80)
    },
    capaDePdf: async (caminho) => {
      const r = await leitorPdf.ler(caminho)
      // Prazo: lança, para a capa ser pedida de novo depois (não vira falha).
      if (r.erro === 'prazo') throw new Error('prazo')
      return r.erro ? null : r.capa
    }
  })

  async function preVooDoArquivo(arquivoId: string, caminho: string): Promise<PreVoo> {
    if (extname(caminho).toLowerCase() !== '.pdf') return preVoo(arquivoId, caminho)
    const r = await leitorPdf.ler(caminho)
    return r.erro ? preVooDeErroPdf(arquivoId, basename(caminho), r.erro) : preVooDePdf(arquivoId, basename(caminho), r)
  }

  ipcMain.handle('inspecionar', (_e, caminhos: string[]) => inspecionar(caminhos))

  ipcMain.handle('conferir-caminho', (_e, caminho: string) => conferirCaminho(caminho))

  // shell.openPath devolve string vazia em caso de sucesso e a mensagem de erro
  // caso contrário — repassamos como está para a interface decidir o que dizer.
  ipcMain.handle('abrir-com-so', (_e, caminho: string) => {
    // O deck do palco não pode cair na instância que gera capas: o PowerPoint é
    // um só. Enquanto o operador usa o que o app abriu, nada de exportar.
    // O preparo dos PDFs também espera: o PowerPoint passa a ser o telão.
    if (abreNoPowerPoint(caminho)) {
      miniaturas.pausar(PAUSA_AO_ABRIR_DECK_MS)
      preparador.pausar(PAUSA_AO_ABRIR_DECK_MS)
    }
    return shell.openPath(caminho)
  })

  ipcMain.handle('abrir-pasta', async (_e, caminho: string) => {
    const estado = await conferirCaminho(caminho)
    if (!estado.existe) return estado.erro ?? 'Caminho não encontrado'
    return shell.openPath(caminho)
  })

  ipcMain.handle('escolher-pasta', async (_e, titulo: string, inicial?: string) => {
    if (!janela) return null
    const r = await dialog.showOpenDialog(janela, {
      title: titulo,
      defaultPath: inicial || undefined,
      properties: ['openDirectory', 'createDirectory']
    })
    return r.canceled || r.filePaths.length === 0 ? null : r.filePaths[0]
  })

  ipcMain.handle('escolher-arquivos', async () => {
    if (!janela) return []
    const r = await dialog.showOpenDialog(janela, {
      title: 'Escolher arquivos do apresentador',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Apresentações e mídia', extensions: ['pptx', 'ppt', 'pptm', 'ppsx', 'pdf', 'key', 'odp', 'png', 'jpg', 'jpeg', 'mp4', 'mov'] },
        { name: 'Todos os arquivos', extensions: ['*'] }
      ]
    })
    return r.canceled ? [] : r.filePaths
  })

  ipcMain.handle('carregar-estado', () => carregar())
  ipcMain.handle('salvar-estado', (_e, estado: EstadoEvento) => salvar(estado))
  ipcMain.handle('caminho-do-estado', () => caminhoDoEstado())

  ipcMain.handle('monitor-iniciar', (_e, config: Config) =>
    monitor.iniciar({
      oscPortaEscuta: config.oscPortaEscuta,
      oscHostPowerPoint: config.oscHostPowerPoint,
      oscPortaPowerPoint: config.oscPortaPowerPoint,
      portaPainel: config.portaPainel,
      controleRemoto: config.controleRemoto !== false,
      companionUrl: config.companionUrl ?? ''
    })
  )
  ipcMain.handle('monitor-ajustar', (_e, parcial: { controleRemoto?: boolean; companionUrl?: string }) =>
    monitor.ajustar(parcial)
  )
  ipcMain.handle('monitor-parar', async () => {
    await monitor.parar()
    return monitor.status()
  })
  ipcMain.handle('monitor-status', () => monitor.status())
  ipcMain.handle('monitor-contexto', (_e, c: ContextoMonitor) => monitor.definirContexto(c))
  ipcMain.handle('monitor-log', () => monitor.lerLog())
  ipcMain.handle('monitor-dados', () => monitor.dadosDoPainel())
  ipcMain.handle('monitor-limpar-log', () => monitor.limparLog())
  ipcMain.handle('monitor-religar', () => monitor.religar())

  ipcMain.handle('caminho-de-abertura', (_e, estado: EstadoEvento, arquivoId: string) =>
    caminhoDeAbertura(estado, arquivoId)
  )

  ipcMain.handle('visor-abrir', (_e, caminhos: string[], indice: number) =>
    abrirVisor(caminhos, indice)
  )
  ipcMain.handle('visor-comando', (_e, comando: ComandoVisor) => comandarVisor(comando))
  ipcMain.handle('visor-estado', () => estadoVisor())

  // Passador de slides: a tecla vai para o que entrou por último no telão. O
  // estado do visor volta para a interface, que mostra a página certa.
  async function passar(comando: TeclaDoPassador): Promise<void> {
    const destino = destinoDoPassador(visorDesde(), monitor.showDesde())
    if (destino === 'powerpoint') monitor.passarNoShow(comando)
    else if (destino === 'visor') {
      const estado = await comandarVisor(comando)
      if (janela && !janela.isDestroyed()) janela.webContents.send('visor-mudou', estado)
    }
  }
  ipcMain.handle('passador', (_e, comando: TeclaDoPassador) => passar(comando))
  ipcMain.handle('cue-lendo', () => lendoTeclas())
  ouvirTeclas((lado) => {
    if (janela && !janela.isDestroyed()) janela.webContents.send('cue', lado)
  })
  definirTeclaDoTelao((tecla) => {
    const comando = comandoDaTecla(tecla)
    if (comando) void passar(comando)
  })
  // O próximo do PDF (ou da sequência de imagens), pedido só quando o visor muda.
  ipcMain.handle('quadro-proximo', () => quadroProximo())

  // O slide ao vivo da Operação. Uma captura por vez e no máximo 2 por segundo
  // (o serviço garante); com a janela minimizada não captura nada.
  const quadroAoVivo = criarCapturaAoVivo({
    quadroDoVisor: () => quadroDoVisor(LARGURA_DO_QUADRO),
    telas: () => {
      const principal = screen.getPrimaryDisplay().id
      return screen.getAllDisplays().map((d) => ({ id: d.id, principal: d.id === principal }))
    },
    telaDoOperador: () =>
      janela && !janela.isDestroyed() ? screen.getDisplayMatching(janela.getBounds()).id : null,
    quadroDaTela: async (id) => {
      const fontes = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: LARGURA_DO_QUADRO, height: ALTURA_DO_QUADRO }
      })
      // Só pela identificação da tela: sem ela não há como saber qual é a do
      // operador, e adivinhar pela ordem poderia mostrar justamente a dele.
      const fonte = fontes.find((f) => f.display_id === String(id))
      if (!fonte || fonte.thumbnail.isEmpty()) return null
      return `data:image/jpeg;base64,${fonte.thumbnail.toJPEG(70).toString('base64')}`
    }
  })
  ipcMain.handle('quadro-ao-vivo', () =>
    janela && !janela.isDestroyed() && !janela.isMinimized() ? quadroAoVivo() : { motivo: 'pausada' }
  )

  ipcMain.handle('pre-voo', (_e, arquivoId: string, caminho: string) => preVooDoArquivo(arquivoId, caminho))
  ipcMain.handle('fontes-instaladas', () => fontesInstaladas())

  // A capa da versão GRAVADA no evento: a chave vem do que foi registrado na
  // entrada, e para gerar vale a cópia do collect ou a origem, se ainda baterem.
  // Caminho relativo ou UNC não é lido (o serviço confere).
  ipcMain.handle('miniatura', (_e, estado: EstadoEvento, arquivoId: string) => {
    let item: ReturnType<typeof itemDoPlano>
    try {
      item = itemDoPlano(estado, arquivoId)
    } catch {
      return null
    }
    if (!item) return null
    const { arquivo, destino } = item
    return miniaturas.miniatura({
      origem: arquivo.origem,
      tamanho: arquivo.tamanho,
      mtime: arquivo.mtime,
      coletada: destino
    })
  })

  ipcMain.handle('coletar', (_e, estado: EstadoEvento) => coletar(estado))
  ipcMain.handle('auditar', (_e, estado: EstadoEvento) => auditar(estado))
  ipcMain.handle('abrir-pasta-do-evento', async (_e, estado: EstadoEvento) => {
    if (!estado.config.dirCollect.trim()) return 'Diretório de collect não definido'
    const raiz = raizDoEvento(estado)
    const situacao = await conferirCaminho(raiz)
    if (!situacao.existe) return 'A pasta do evento ainda não foi criada — rode o Collect primeiro'
    return shell.openPath(raiz)
  })
}

/**
 * Uma instancia so, sempre.
 *
 * Duas janelas do Zangado abertas ao mesmo tempo gravariam o mesmo
 * evento-atual.json uma por cima da outra e disputariam as portas do monitor —
 * e o operador so descobriria no meio do evento, com metade das versoes sumindo
 * do estado. Abrir de novo passa a significar "traga a janela para a frente".
 */
// O protocolo da página do PDF no visor tem que existir antes do `ready`.
registrarEsquemaPdf()

const travaDeInstancia = app.requestSingleInstanceLock()

if (!travaDeInstancia) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!janela) return
    if (janela.isMinimized()) janela.restore()
    janela.show()
    janela.focus()
  })

  app.whenReady().then(() => {
    servirPdf()
    registrarIpc()
    criarJanela()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) criarJanela()
    })
  })

  app.on('before-quit', () => {
    fecharVisor()
    encerrarLeituras()
    void monitor.parar()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
