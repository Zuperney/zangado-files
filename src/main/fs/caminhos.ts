import { access, stat, constants } from 'node:fs/promises'
import { extname } from 'node:path'
import type { ArquivoInspecionado, EstadoCaminho, TipoArquivo } from '../../comum/tipos.js'

/**
 * Um caminho UNC fora do ar (\\servidor\pasta) pode deixar o fs.access pendurado
 * por dezenas de segundos. Como essa checagem alimenta a interface, ela nunca
 * pode bloquear: toda chamada corre contra um relógio curto.
 */
const LIMITE_MS = 1500

function comLimite<T>(promessa: Promise<T>, ms: number): Promise<T | typeof EXPIROU> {
  return Promise.race([
    promessa,
    new Promise<typeof EXPIROU>((resolver) => setTimeout(() => resolver(EXPIROU), ms))
  ])
}

const EXPIROU = Symbol('expirou')

export async function conferirCaminho(caminho: string): Promise<EstadoCaminho> {
  if (!caminho || !caminho.trim()) {
    return { existe: false, gravavel: false, expirou: false, erro: 'Caminho não definido' }
  }

  const existe = await comLimite(
    access(caminho, constants.F_OK).then(
      () => true,
      () => false
    ),
    LIMITE_MS
  )

  if (existe === EXPIROU) {
    return { existe: false, gravavel: false, expirou: true, erro: 'O caminho não respondeu a tempo' }
  }
  if (!existe) {
    return { existe: false, gravavel: false, expirou: false, erro: 'Caminho não encontrado' }
  }

  const gravavel = await comLimite(
    access(caminho, constants.W_OK).then(
      () => true,
      () => false
    ),
    LIMITE_MS
  )

  if (gravavel === EXPIROU) {
    return { existe: true, gravavel: false, expirou: true, erro: 'O caminho não respondeu a tempo' }
  }
  return { existe: true, gravavel, expirou: false }
}

const POR_EXTENSAO: Record<string, TipoArquivo> = {
  '.pptx': 'apresentacao',
  '.ppt': 'apresentacao',
  '.pptm': 'apresentacao',
  '.ppsx': 'apresentacao',
  '.key': 'apresentacao',
  '.odp': 'apresentacao',
  '.pdf': 'documento',
  '.docx': 'documento',
  '.doc': 'documento',
  '.png': 'imagem',
  '.jpg': 'imagem',
  '.jpeg': 'imagem',
  '.gif': 'imagem',
  '.bmp': 'imagem',
  '.webp': 'imagem',
  '.svg': 'imagem',
  '.tif': 'imagem',
  '.tiff': 'imagem',
  '.mp4': 'video',
  '.mov': 'video',
  '.wmv': 'video',
  '.avi': 'video',
  '.mkv': 'video',
  '.m4v': 'video'
}

export function tipoDoArquivo(nome: string): TipoArquivo {
  return POR_EXTENSAO[extname(nome).toLowerCase()] ?? 'outro'
}

export async function inspecionar(caminhos: string[]): Promise<ArquivoInspecionado[]> {
  const resultado: ArquivoInspecionado[] = []
  for (const caminho of caminhos) {
    const nomeArquivo = caminho.split(/[\\/]/).pop() ?? caminho
    try {
      const info = await stat(caminho)
      if (info.isDirectory()) {
        resultado.push({
          caminho,
          nomeArquivo,
          tipo: 'outro',
          tamanho: 0,
          mtime: info.mtime.toISOString(),
          erro: 'É uma pasta, não um arquivo'
        })
        continue
      }
      resultado.push({
        caminho,
        nomeArquivo,
        tipo: tipoDoArquivo(nomeArquivo),
        tamanho: info.size,
        mtime: info.mtime.toISOString()
      })
    } catch (e) {
      resultado.push({
        caminho,
        nomeArquivo,
        tipo: 'outro',
        tamanho: 0,
        mtime: new Date().toISOString(),
        erro: e instanceof Error ? e.message : 'Não foi possível ler o arquivo'
      })
    }
  }
  return resultado
}
