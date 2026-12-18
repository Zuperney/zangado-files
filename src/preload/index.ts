import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { ComandoRemoto, EstadoPreparo, ZangadoApi } from '../comum/tipos.js'

/**
 * A ponte entre a interface e o sistema de arquivos.
 *
 * `caminhosDe` é a razão de o Zangado Files ser um app desktop e não um site.
 * Até o Electron 31 dava para ler `File.path` direto no renderer; isso foi
 * removido no 32, e o caminho real agora só sai de `webUtils.getPathForFile`,
 * que existe apenas aqui no preload. Sem isso, um arquivo arrastado chega como
 * conteúdo anônimo e o app perde a noção de onde ele mora — que é justamente o
 * que precisamos guardar até a hora do collect.
 */
const api: ZangadoApi = {
  caminhosDe(arquivos) {
    return Array.from(arquivos)
      .map((a) => {
        try {
          return webUtils.getPathForFile(a)
        } catch {
          return ''
        }
      })
      .filter((c) => c.length > 0)
  },

  inspecionar: (caminhos) => ipcRenderer.invoke('inspecionar', caminhos),
  abrirComSO: (caminho) => ipcRenderer.invoke('abrir-com-so', caminho),
  abrirPasta: (caminho) => ipcRenderer.invoke('abrir-pasta', caminho),
  conferirCaminho: (caminho) => ipcRenderer.invoke('conferir-caminho', caminho),
  escolherPasta: (titulo, inicial) => ipcRenderer.invoke('escolher-pasta', titulo, inicial),
  escolherArquivos: () => ipcRenderer.invoke('escolher-arquivos'),
  carregarEstado: () => ipcRenderer.invoke('carregar-estado'),
  salvarEstado: (estado) => ipcRenderer.invoke('salvar-estado', estado),
  caminhoDoEstado: () => ipcRenderer.invoke('caminho-do-estado'),
  coletar: (estado) => ipcRenderer.invoke('coletar', estado),
  auditar: (estado) => ipcRenderer.invoke('auditar', estado),
  abrirPastaDoEvento: (estado) => ipcRenderer.invoke('abrir-pasta-do-evento', estado),
  preVoo: (arquivoId, caminho) => ipcRenderer.invoke('pre-voo', arquivoId, caminho),
  fontesInstaladas: () => ipcRenderer.invoke('fontes-instaladas'),
  miniatura: (estado, arquivoId) => ipcRenderer.invoke('miniatura', estado, arquivoId),
  monitorIniciar: (config) => ipcRenderer.invoke('monitor-iniciar', config),
  monitorParar: () => ipcRenderer.invoke('monitor-parar'),
  monitorAjustar: (parcial) => ipcRenderer.invoke('monitor-ajustar', parcial),
  monitorStatus: () => ipcRenderer.invoke('monitor-status'),
  monitorContexto: (contexto) => ipcRenderer.invoke('monitor-contexto', contexto),
  monitorLog: () => ipcRenderer.invoke('monitor-log'),
  monitorDados: () => ipcRenderer.invoke('monitor-dados'),
  monitorLimparLog: () => ipcRenderer.invoke('monitor-limpar-log'),
  monitorReligar: () => ipcRenderer.invoke('monitor-religar'),
  caminhoDeAbertura: (estado, arquivoId) =>
    ipcRenderer.invoke('caminho-de-abertura', estado, arquivoId),
  visorAbrir: (caminhos, indice) => ipcRenderer.invoke('visor-abrir', caminhos, indice),
  visorComando: (comando) => ipcRenderer.invoke('visor-comando', comando),
  visorEstado: () => ipcRenderer.invoke('visor-estado'),
  quadroAoVivo: () => ipcRenderer.invoke('quadro-ao-vivo'),
  quadroProximo: () => ipcRenderer.invoke('quadro-proximo'),

  prepararPdfs: (estado, arquivoIds, prioridadeId) =>
    ipcRenderer.invoke('preparar-pdfs', estado, arquivoIds, prioridadeId),
  preparos: () => ipcRenderer.invoke('preparos'),
  aoPreparo(cb) {
    const ouvinte = (_e: unknown, preparos: Record<string, EstadoPreparo>): void => cb(preparos)
    ipcRenderer.on('preparo-mudou', ouvinte)
    return () => ipcRenderer.off('preparo-mudou', ouvinte)
  },

  passador: (comando) => ipcRenderer.invoke('passador', comando),
  cueLendo: () => ipcRenderer.invoke('cue-lendo'),
  aoCue(cb) {
    const ouvinte = (_e: unknown, lado: 'proximo' | 'anterior'): void => cb(lado)
    ipcRenderer.on('cue', ouvinte)
    return () => ipcRenderer.off('cue', ouvinte)
  },
  aoVisorMudar(cb) {
    const ouvinte = (_e: unknown, estado: Parameters<typeof cb>[0]): void => cb(estado)
    ipcRenderer.on('visor-mudou', ouvinte)
    return () => ipcRenderer.off('visor-mudou', ouvinte)
  },

  aoComando(cb) {
    const ouvinte = (_e: unknown, comando: ComandoRemoto): void => cb(comando)
    ipcRenderer.on('comando-remoto', ouvinte)
    return () => ipcRenderer.off('comando-remoto', ouvinte)
  }
}

contextBridge.exposeInMainWorld('zangado', api)
