import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import yauzl from 'yauzl'

/**
 * Miniatura do primeiro slide.
 *
 * Ordem de tentativa para cada origem:
 *   1. imagem (jpg/png): o próprio arquivo, reduzido;
 *   2. cache em disco (`<pastaCache>/<chave>.jpg`);
 *   3. exportação pelo PowerPoint, que grava no cache;
 *   4. a miniatura que o PowerPoint embute no .pptx — pequena e às vezes
 *      desatualizada, por isso NÃO vai para o cache: na próxima vez tenta-se
 *      exportar de novo;
 *   5. null (a interface mostra o selo da extensão).
 * PDF não tem capa.
 *
 * O módulo não importa `electron`: a pasta de cache e o redutor de imagem vêm
 * por parâmetro, e assim os testes rodam no Node puro.
 */

export const LARGURA_DA_MINIATURA = 480
const TEMPO_LIMITE_MS = 60_000

const EXT_IMAGEM = new Set(['.jpg', '.jpeg', '.png'])
const EXT_POWERPOINT = new Set(['.pptx', '.pptm', '.ppsx', '.ppt', '.pps'])

/** Nome de arquivo do cache: muda se o arquivo, o tamanho ou a data mudarem. */
export function chaveDaMiniatura(origem: string, tamanho: number, mtimeMs: number): string {
  return createHash('sha1').update(`${origem}\n${tamanho}\n${mtimeMs}`).digest('hex')
}

/** Os bytes de `docProps/thumbnail.jpeg`, ou null se não houver ou não for zip. */
export function miniaturaEmbutida(caminho: string): Promise<Buffer | null> {
  return new Promise((resolver) => {
    yauzl.open(caminho, { lazyEntries: true, autoClose: false }, (erro, zip) => {
      if (erro || !zip) {
        resolver(null)
        return
      }
      const terminar = (r: Buffer | null): void => {
        zip.close()
        resolver(r)
      }
      zip.on('error', () => terminar(null))
      zip.on('end', () => terminar(null))
      zip.on('entry', (entrada: yauzl.Entry) => {
        if (entrada.fileName.replace(/\\/g, '/').toLowerCase() !== 'docprops/thumbnail.jpeg') {
          zip.readEntry()
          return
        }
        zip.openReadStream(entrada, (e, fluxo) => {
          if (e || !fluxo) {
            terminar(null)
            return
          }
          const pedacos: Buffer[] = []
          fluxo.on('data', (d: Buffer) => pedacos.push(d))
          fluxo.on('error', () => terminar(null))
          fluxo.on('end', () => terminar(pedacos.length > 0 ? Buffer.concat(pedacos) : null))
        })
      })
      zip.readEntry()
    })
  })
}

export interface ResultadoPowerShell {
  codigo: number | null
  saida: string
  estourou: boolean
  pid: number | undefined
}

const POWERSHELL = join(
  process.env.SystemRoot ?? 'C:\\Windows',
  'System32',
  'WindowsPowerShell',
  'v1.0',
  'powershell.exe'
)

/**
 * Roda um script FIXO no PowerShell. Dados variáveis (caminhos, números) vão
 * só por `env`, nunca colados no texto do script — assim nada de um nome de
 * arquivo vira comando. Estourado o tempo, a árvore do processo é encerrada
 * pelo PID.
 */
export function rodarPowerShell(
  script: string,
  env: Record<string, string>,
  tempoLimiteMs: number
): Promise<ResultadoPowerShell> {
  return new Promise((resolver) => {
    const codificado = Buffer.from(script, 'utf16le').toString('base64')
    let filho: ReturnType<typeof spawn>
    try {
      filho = spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-EncodedCommand', codificado], {
        env: { ...process.env, ...env },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      })
    } catch {
      resolver({ codigo: null, saida: '', estourou: false, pid: undefined })
      return
    }
    let saida = ''
    let estourou = false
    filho.stdout?.setEncoding('utf8')
    filho.stdout?.on('data', (d: string) => (saida += d))
    filho.stderr?.resume()
    const relogio = setTimeout(() => {
      estourou = true
      if (filho.pid) {
        // /T leva junto o que o script tiver aberto como filho; /F não pergunta.
        spawn('taskkill', ['/PID', String(filho.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
      } else {
        filho.kill()
      }
    }, tempoLimiteMs)
    filho.on('error', () => {
      clearTimeout(relogio)
      resolver({ codigo: null, saida, estourou, pid: filho.pid })
    })
    filho.on('close', (codigo) => {
      clearTimeout(relogio)
      resolver({ codigo, saida, estourou, pid: filho.pid })
    })
  })
}

/**
 * O PowerPoint é instância única: se o operador abrir o PowerPoint enquanto as
 * capas são geradas, ele cai na MESMA instância que o script criou. Por isso:
 *   - com qualquer POWERPNT já aberto, nem começa (código 3);
 *   - fecha só as apresentações que ele mesmo abriu;
 *   - `Quit()` só se não sobrou apresentação nenhuma e a instância continua
 *     invisível (ninguém está usando).
 * Um script exporta um LOTE de decks numa só sessão do PowerPoint: o `Quit()`
 * às vezes leva ~40 s para o processo sair, e pagar isso por deck tornaria
 * um evento de 12 apresentadores uma espera de minutos.
 * O PID do PowerPoint criado fica num arquivo, para limpar depois se travar.
 */
const SCRIPT_EXPORTAR = `
$ErrorActionPreference = 'Stop'
$d = [System.IO.File]::ReadAllText($env:ZANGADO_MINIATURA, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
if (Get-Process -Name POWERPNT -ErrorAction SilentlyContinue) { exit 3 }
$app = New-Object -ComObject PowerPoint.Application
# Visível = alguém abriu o PowerPoint entre a conferência e aqui: é dele.
if ($app.Visible -ne 0) { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($app); exit 3 }
$nosso = Get-Process -Name POWERPNT -ErrorAction SilentlyContinue | Select-Object -First 1
if ($nosso) { [System.IO.File]::WriteAllText($d.pid, "$($nosso.Id) $($nosso.StartTime.ToFileTimeUtc())") }
try {
  foreach ($item in $d.itens) {
    $apresentacao = $null
    try {
      $apresentacao = $app.Presentations.Open($item.copia, -1, 0, 0)
      $largura = [double]$apresentacao.PageSetup.SlideWidth
      $altura = [double]$apresentacao.PageSetup.SlideHeight
      $h = [int][Math]::Round([double]$d.largura * $altura / $largura)
      $apresentacao.Slides.Item(1).Export($item.destino, 'JPG', [int]$d.largura, $h)
    } catch {
    } finally {
      if ($apresentacao -ne $null) { try { $apresentacao.Close() } catch {} }
    }
  }
} finally {
  if ($app.Presentations.Count -eq 0 -and $app.Visible -eq 0) { $app.Quit() }
}
exit 0
`

/**
 * Depois de um travamento: encerra o PowerPoint que o script criou, conferindo
 * PID e hora de início (o PID pode ter sido reaproveitado) e só se ele não tem
 * janela — se tiver, o operador abriu algo nele e é dele agora.
 */
const SCRIPT_LIMPAR = `
if ($env:ZANGADO_PID) {
  $p = Get-Process -Id ([int]$env:ZANGADO_PID) -ErrorAction SilentlyContinue
  if ($p -and $p.Name -eq 'POWERPNT' -and $p.StartTime.ToFileTimeUtc() -eq [long]$env:ZANGADO_INICIO -and $p.MainWindowHandle -eq 0) {
    Stop-Process -Id $p.Id -Force
  }
} else {
  # Travou antes de anotar o PID (no New-Object). O script só começa sem
  # nenhum POWERPNT aberto, então um sem janela nascido depois dele é nosso.
  Get-Process -Name POWERPNT -ErrorAction SilentlyContinue |
    Where-Object { $_.StartTime.ToFileTimeUtc() -ge [long]$env:ZANGADO_DESDE -and $_.MainWindowHandle -eq 0 } |
    ForEach-Object { Stop-Process -Id $_.Id -Force }
}
`

/** Agora, no formato FILETIME do Windows (centésimos de microssegundo desde 1601). */
const filetimeAgora = (): string => String((BigInt(Date.now()) + 11_644_473_600_000n) * 10_000n)

/**
 * Antes do próximo lote: se o PowerPoint do lote anterior ainda está saindo,
 * o script veria um POWERPNT aberto e desistiria. Espera o que NÓS abrimos
 * (mesmo PID e hora de início) sair, com teto.
 */
const SCRIPT_ESPERAR = `
$fim = (Get-Date).AddSeconds([int]$env:ZANGADO_SEGUNDOS)
while ((Get-Date) -lt $fim) {
  $p = Get-Process -Id ([int]$env:ZANGADO_PID) -ErrorAction SilentlyContinue
  if (-not $p -or $p.StartTime.ToFileTimeUtc() -ne [long]$env:ZANGADO_INICIO) { exit 0 }
  Start-Sleep -Milliseconds 500
}
exit 1
`

interface PowerPointNosso {
  pid: string
  inicio: string
}

/** O último PowerPoint que o script abriu, para esperar ele sair. */
let ultimoPowerPoint: PowerPointNosso | null = null

async function lerPid(arquivo: string): Promise<PowerPointNosso | null> {
  const [pid, inicio] = (await readFile(arquivo, 'utf8').catch(() => '')).trim().split(' ')
  return /^\d+$/.test(pid ?? '') && /^\d+$/.test(inicio ?? '') ? { pid, inicio } : null
}

/**
 * Exporta o primeiro slide de CÓPIAS temporárias dos decks, numa só sessão do
 * PowerPoint. Devolve um resultado por origem, na mesma ordem (null = não deu).
 */
export async function exportarLotePeloPowerPoint(
  origens: string[],
  largura: number,
  tempoLimiteMs = TEMPO_LIMITE_MS
): Promise<Array<Buffer | null>> {
  const nada = origens.map(() => null)
  if (process.platform !== 'win32' || origens.length === 0) return nada
  if (ultimoPowerPoint) {
    const { pid, inicio } = ultimoPowerPoint
    ultimoPowerPoint = null
    await rodarPowerShell(
      SCRIPT_ESPERAR,
      { ZANGADO_PID: pid, ZANGADO_INICIO: inicio, ZANGADO_SEGUNDOS: String(Math.ceil(tempoLimiteMs / 1000)) },
      tempoLimiteMs + 10_000
    )
  }
  const pasta = await mkdtemp(join(tmpdir(), 'zangado-capa-'))
  try {
    // Nomes neutros na pasta temporária: o nome do arquivo original não vai
    // nem para o disco do PowerPoint.
    const itens: Array<{ copia: string; destino: string } | null> = await Promise.all(
      origens.map(async (origem, i) => {
        const copia = join(pasta, `deck${i}${extname(origem).toLowerCase()}`)
        return copyFile(origem, copia)
          .then(() => ({ copia, destino: join(pasta, `capa${i}.jpg`) }))
          .catch(() => null)
      })
    )
    const validos = itens.filter((i) => i !== null)
    if (validos.length === 0) return nada
    const arquivoPid = join(pasta, 'powerpoint.pid')
    const dados = join(pasta, 'dados.json')
    await writeFile(dados, JSON.stringify({ largura, pid: arquivoPid, itens: validos }), 'utf8')

    const desde = filetimeAgora()
    const r = await rodarPowerShell(SCRIPT_EXPORTAR, { ZANGADO_MINIATURA: dados }, tempoLimiteMs)
    const nosso = await lerPid(arquivoPid)
    if (r.estourou) {
      await rodarPowerShell(
        SCRIPT_LIMPAR,
        nosso
          ? { ZANGADO_PID: nosso.pid, ZANGADO_INICIO: nosso.inicio }
          : { ZANGADO_PID: '', ZANGADO_DESDE: desde },
        15_000
      )
      return nada
    }
    ultimoPowerPoint = nosso
    if (r.codigo !== 0) return nada
    return await Promise.all(itens.map((i) => (i ? readFile(i.destino).catch(() => null) : null)))
  } catch {
    return nada
  } finally {
    // As cópias saem sempre — com sucesso, erro ou tempo estourado.
    await rm(pasta, { recursive: true, force: true }).catch(() => undefined)
  }
}

/** Um deck só; atalho para o lote. */
export async function exportarPeloPowerPoint(origem: string, largura: number): Promise<Buffer | null> {
  return (await exportarLotePeloPowerPoint([origem], largura))[0]
}

/** Quantos decks no máximo por sessão do PowerPoint (cabe nos 60 s com folga). */
const TAMANHO_DO_LOTE = 10

export interface OpcoesMiniaturas {
  pastaCache: string
  /** Lê a imagem e devolve um JPEG com essa largura (ou menor). */
  reduzirImagem: (caminho: string, largura: number) => Promise<Buffer | null>
  /** Troca o PowerPoint nos testes. Um resultado por origem, na mesma ordem. */
  exportarLote?: (origens: string[], largura: number) => Promise<Array<Buffer | null>>
  largura?: number
}

const comoDataUrl = (b: Buffer): string => `data:image/jpeg;base64,${b.toString('base64')}`

/**
 * Devolve a função `miniatura(origem)`. As exportações passam por uma fila
 * única: um lote por vez, e o que chegar durante um lote vai no seguinte.
 */
export function criarMiniaturas(opcoes: OpcoesMiniaturas): (origem: string) => Promise<string | null> {
  const largura = opcoes.largura ?? LARGURA_DA_MINIATURA
  const exportarLote = opcoes.exportarLote ?? exportarLotePeloPowerPoint
  const emAndamento = new Map<string, Promise<string | null>>()
  const pendentes: Array<{ origem: string; entregar: (b: Buffer | null) => void }> = []
  let exportando = false

  async function bombear(): Promise<void> {
    if (exportando || pendentes.length === 0) return
    exportando = true
    const lote = pendentes.splice(0, TAMANHO_DO_LOTE)
    const resultados = await exportarLote(
      lote.map((p) => p.origem),
      largura
    ).catch(() => [] as Array<Buffer | null>)
    lote.forEach((p, i) => p.entregar(resultados[i] ?? null))
    exportando = false
    void bombear()
  }

  const naFila = (origem: string): Promise<Buffer | null> =>
    new Promise((entregar) => {
      pendentes.push({ origem, entregar })
      // Deixa o resto do lote chegar (a interface pede várias capas de uma vez).
      setTimeout(() => void bombear(), 0)
    })

  async function gerar(origem: string): Promise<string | null> {
    const ext = extname(origem).toLowerCase()
    if (EXT_IMAGEM.has(ext)) {
      const reduzida = await opcoes.reduzirImagem(origem, largura).catch(() => null)
      return reduzida ? comoDataUrl(reduzida) : null
    }
    if (!EXT_POWERPOINT.has(ext)) return null

    const info = await stat(origem).catch(() => null)
    if (!info?.isFile()) return null

    const noCache = join(opcoes.pastaCache, `${chaveDaMiniatura(origem, largura, info.mtimeMs)}.jpg`)
    const guardada = await readFile(noCache).catch(() => null)
    if (guardada) return comoDataUrl(guardada)

    const exportada = await naFila(origem)
    if (exportada) {
      await mkdir(opcoes.pastaCache, { recursive: true })
        .then(() => writeFile(noCache, exportada))
        .catch(() => undefined)
      return comoDataUrl(exportada)
    }

    const embutida = await miniaturaEmbutida(origem)
    return embutida ? comoDataUrl(embutida) : null
  }

  return (origem) => {
    const atual = emAndamento.get(origem)
    if (atual) return atual
    const nova = gerar(origem)
      .catch(() => null)
      .finally(() => emAndamento.delete(origem))
    emAndamento.set(origem, nova)
    return nova
  }
}
