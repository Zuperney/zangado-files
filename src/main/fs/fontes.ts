import { open, readdir, type FileHandle } from 'node:fs/promises'
import { extname, join } from 'node:path'

/**
 * Quais fontes existem nesta máquina.
 *
 * O nome sai de dentro do arquivo da fonte, e não do registro do Windows: lá o
 * que está escrito é "Calibri Light Italic (TrueType)", que teria de ser
 * adivinhado de volta para "Calibri Light" — e é pela família que o PowerPoint
 * cita a fonte. O formato é binário, pequeno e estável desde os anos 90, então
 * ler à mão custa menos do que uma dependência.
 *
 * Só o cabeçalho e duas tabelas são lidos. Uma fonte chinesa passa fácil de
 * vinte megabytes, e o nome dela cabe em um kilobyte.
 */

const EXT_FONTE = new Set(['.ttf', '.otf', '.ttc', '.otc'])

/** Nenhuma tabela de nomes chega perto disto; acima, o arquivo está estragado. */
const LIMITE_TABELA = 4 * 1024 * 1024

/**
 * O Windows entrega nomes de fonte com no máximo 31 letras, e é o nome cortado
 * que vai parar dentro do deck: "Bahnschrift SemiBold SemiConden".
 */
const LIMITE_NOME = 31

/**
 * O PowerPoint enxerga mais do que o Windows. O Office traz fontes só dele numa
 * pasta privada e baixa outras da nuvem quando um deck pede — nenhuma das duas
 * aparece em Windows\Fonts, e sem olhar ali o aviso sairia à toa.
 */
export function pastasDeFontes(): string[] {
  const { WINDIR, LOCALAPPDATA, ProgramFiles } = process.env
  const office = (raiz: string): string =>
    join(raiz, 'Microsoft Office', 'root', 'VFS', 'Fonts', 'private')

  const pastas = [join(WINDIR ?? 'C:\\Windows', 'Fonts')]
  if (LOCALAPPDATA) {
    pastas.push(
      join(LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts'),
      join(LOCALAPPDATA, 'Microsoft', 'FontCache', '4', 'CloudFonts')
    )
  }
  if (ProgramFiles) pastas.push(office(ProgramFiles))
  if (process.env['ProgramFiles(x86)']) pastas.push(office(process.env['ProgramFiles(x86)']))
  return pastas
}

async function ler(arquivo: FileHandle, posicao: number, tamanho: number): Promise<Buffer> {
  if (tamanho > LIMITE_TABELA) throw new Error('tabela grande demais')
  const b = Buffer.alloc(tamanho)
  const { bytesRead } = await arquivo.read(b, 0, tamanho, posicao)
  if (bytesRead < tamanho) throw new Error('arquivo cortado')
  return b
}

/** A tabela `name`: id do nome → o mesmo nome em cada idioma que a fonte traz. */
function lerNomes(b: Buffer): Map<number, Set<string>> {
  const nomes = new Map<number, Set<string>>()
  const textos = b.readUInt16BE(4)
  for (let i = 0; i < b.readUInt16BE(2); i++) {
    const r = 6 + i * 12
    const inicio = textos + b.readUInt16BE(r + 10)
    const bytes = b.subarray(inicio, inicio + b.readUInt16BE(r + 8))
    // Plataforma 1 é o Macintosh, um byte por letra; as outras são UTF-16BE.
    const texto =
      b.readUInt16BE(r) === 1
        ? bytes.toString('latin1')
        : Buffer.from(bytes.subarray(0, bytes.length & ~1)).swap16().toString('utf16le')
    const limpo = texto.trim().toLowerCase()
    if (!limpo) continue
    const id = b.readUInt16BE(r + 6)
    nomes.set(id, (nomes.get(id) ?? new Set()).add(limpo))
  }
  return nomes
}

/** A tabela `fvar`: ids dos nomes dos pesos que uma fonte variável carrega. */
function lerInstancias(b: Buffer): number[] {
  const inicio = b.readUInt16BE(4) + b.readUInt16BE(8) * b.readUInt16BE(10)
  const passo = b.readUInt16BE(14)
  return Array.from({ length: b.readUInt16BE(12) }, (_, i) => b.readUInt16BE(inicio + i * passo))
}

async function nomesDaFonte(arquivo: FileHandle, base: number): Promise<string[]> {
  const quantas = (await ler(arquivo, base, 12)).readUInt16BE(4)
  const indice = await ler(arquivo, base + 12, quantas * 16)
  const tabelas = new Map<string, Buffer>()
  for (let i = 0; i < quantas; i++) {
    const tag = indice.toString('latin1', i * 16, i * 16 + 4)
    if (tag !== 'name' && tag !== 'fvar') continue
    tabelas.set(
      tag,
      await ler(arquivo, indice.readUInt32BE(i * 16 + 8), indice.readUInt32BE(i * 16 + 12))
    )
  }

  const name = tabelas.get('name')
  if (!name) return []
  const nomes = lerNomes(name)
  const de = (id: number): string[] => [...(nomes.get(id) ?? [])]
  const achados = [...de(1), ...de(4)]

  // O nome 16 é a família inteira. Numa fonte fixa ele não serve de prova: ter
  // só a Montserrat SemiBold não faz a Montserrat comum existir. Na variável
  // serve, porque todos os pesos moram no mesmo arquivo.
  const fvar = tabelas.get('fvar')
  if (fvar) {
    const familias = nomes.has(16) ? de(16) : de(1)
    achados.push(...familias)
    for (const id of lerInstancias(fvar)) {
      for (const peso of de(id)) {
        // "Regular" o Windows omite. E a ordem varia: a Segoe UI Variable guarda
        // "Light Display", mas aparece nos programas como "Display Light".
        const partes = peso.split(' ').filter((x) => x && x !== 'regular')
        if (partes.length === 0) continue
        const invertido = [partes[partes.length - 1], ...partes.slice(0, -1)]
        for (const f of familias) {
          achados.push([f, ...partes].join(' '), [f, ...invertido].join(' '))
        }
      }
    }
  }
  return achados
}

async function nomesDoArquivo(caminho: string): Promise<string[]> {
  const arquivo = await open(caminho, 'r')
  try {
    const cabecalho = await ler(arquivo, 0, 12)
    if (cabecalho.toString('latin1', 0, 4) !== 'ttcf') return await nomesDaFonte(arquivo, 0)

    // Coleção: um arquivo com várias fontes, cada uma no seu offset.
    const quantas = cabecalho.readUInt32BE(8)
    const offsets = await ler(arquivo, 12, quantas * 4)
    const achados: string[] = []
    for (let i = 0; i < quantas; i++) {
      achados.push(...(await nomesDaFonte(arquivo, offsets.readUInt32BE(i * 4))))
    }
    return achados
  } finally {
    await arquivo.close()
  }
}

/**
 * O conteúdo de um arquivo de fonte não muda; o que muda é quais existem. Com
 * isto, perguntar de novo a cada volta à janela custa só listar as pastas.
 */
const jaLidas = new Map<string, string[]>()

/**
 * Famílias disponíveis, em minúsculas. Devolve `null` quando não deu para ler
 * nenhuma: uma lista vazia diria que falta tudo, e a verdade é "não sei".
 */
export async function fontesInstaladas(pastas = pastasDeFontes()): Promise<string[] | null> {
  const achadas = new Set<string>()
  for (const pasta of pastas) {
    const arquivos = await readdir(pasta, { recursive: true }).catch(() => [] as string[])
    await Promise.all(
      arquivos
        .filter((a) => EXT_FONTE.has(extname(a).toLowerCase()))
        .map(async (a) => {
          const caminho = join(pasta, a)
          let nomes = jaLidas.get(caminho)
          if (!nomes) {
            // Fonte estragada ou em uso não fica guardada: pode dar certo depois.
            nomes = await nomesDoArquivo(caminho).catch(() => undefined)
            if (!nomes) return
            jaLidas.set(caminho, nomes)
          }
          for (const n of nomes) {
            achadas.add(n)
            achadas.add(n.slice(0, LIMITE_NOME).trim())
          }
        })
    )
  }
  return achadas.size > 0 ? [...achadas].sort() : null
}
