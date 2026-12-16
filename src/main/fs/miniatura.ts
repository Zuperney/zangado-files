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

const TASKKILL = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe')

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
        spawn(TASKKILL, ['/PID', String(filho.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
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
 *   - instância visível ou com apresentação = de alguém: sai (código 3), e no
 *     meio do lote para antes do próximo deck;
 *   - fecha só as apresentações que ele mesmo abriu;
 *   - `Quit()` só se não sobrou apresentação nenhuma e a instância continua
 *     invisível (ninguém está usando).
 * Decks vêm de terceiros: macros desligadas à força e nenhum alerta, com os
 * valores anteriores restaurados no fim (a instância pode ter virado do operador).
 * Um script exporta um LOTE de decks numa só sessão do PowerPoint: o `Quit()`
 * às vezes leva ~40 s para o processo sair, e pagar isso por deck tornaria
 * um evento de 12 apresentadores uma espera de minutos.
 * Cada deck deixa marcas (`.iniciado`, `.falhou`) para o Node saber, mesmo
 * depois de um travamento, o que ficou pronto, o que travou e o que nem começou.
 * O PID do PowerPoint criado fica num arquivo, para limpar depois se travar.
 */
const SCRIPT_EXPORTAR = `
$ErrorActionPreference = 'Stop'
$d = [System.IO.File]::ReadAllText($env:ZANGADO_MINIATURA, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
if (Get-Process -Name POWERPNT -ErrorAction SilentlyContinue) { exit 3 }
$app = New-Object -ComObject PowerPoint.Application
if ($app.Visible -ne 0 -or $app.Presentations.Count -gt 0) {
  [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($app)
  exit 3
}
$seguranca = $app.AutomationSecurity
$alertas = $app.DisplayAlerts
$app.AutomationSecurity = 3
$app.DisplayAlerts = 1
$nosso = Get-Process -Name POWERPNT -ErrorAction SilentlyContinue | Select-Object -First 1
if ($nosso) { [System.IO.File]::WriteAllText($d.pid, "$($nosso.Id) $($nosso.StartTime.ToFileTimeUtc())") }
$ocupado = $false
try {
  foreach ($item in $d.itens) {
    if ($app.Visible -ne 0 -or $app.Presentations.Count -gt 0) { $ocupado = $true; break }
    [System.IO.File]::WriteAllText($item.iniciado, '')
    $apresentacao = $null
    try {
      $apresentacao = $app.Presentations.Open($item.copia, -1, 0, 0)
      $largura = [double]$apresentacao.PageSetup.SlideWidth
      $altura = [double]$apresentacao.PageSetup.SlideHeight
      $h = [int][Math]::Round([double]$d.largura * $altura / $largura)
      $apresentacao.Slides.Item(1).Export($item.destino, 'JPG', [int]$d.largura, $h)
    } catch {
      [System.IO.File]::WriteAllText($item.falhou, '')
    } finally {
      if ($apresentacao -ne $null) { try { $apresentacao.Close() } catch {} }
    }
  }
} finally {
  try { $app.AutomationSecurity = $seguranca; $app.DisplayAlerts = $alertas } catch {}
  if ($app.Presentations.Count -eq 0 -and $app.Visible -eq 0) { $app.Quit() }
}
if ($ocupado) { exit 3 }
exit 0
`

/**
 * Depois de um travamento: encerra o PowerPoint que o script criou, conferindo
 * PID e hora de início (o PID pode ter sido reaproveitado) e só se ele não tem
 * janela — se tiver, o operador abriu algo nele e é dele agora.
 */
const SCRIPT_LIMPAR = `
$p = Get-Process -Id ([int]$env:ZANGADO_PID) -ErrorAction SilentlyContinue
if ($p -and $p.Name -eq 'POWERPNT' -and $p.StartTime.ToFileTimeUtc() -eq [long]$env:ZANGADO_INICIO -and $p.MainWindowHandle -eq 0) {
  Stop-Process -Id $p.Id -Force
}
`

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
 * Por deck: a capa; `'falhou'` (tentou e não saiu — não tentar de novo nesta
 * sessão); ou null (nem tentou — fica para outra vez).
 */
export type CapaDoLote = Buffer | 'falhou' | null

export interface ResultadoLote {
  capas: CapaDoLote[]
  /** O script desistiu porque o PowerPoint estava (ou ficou) aberto. */
  powerpointAberto: boolean
}

export interface MarcasDoDeck {
  destino: string
  iniciado: string
  falhou: string
}

/** Como o script terminou. */
export type FimDoLote = 'ok' | 'ocupado' | 'estourou' | 'erro'

const existe = (c: string): Promise<boolean> =>
  stat(c).then(
    () => true,
    () => false
  )

/**
 * Lê o que cada deck deixou na pasta. Uma capa pronta vale mesmo se o lote
 * estourou o tempo; o deck que começou e não terminou é o que travou.
 */
export async function lerResultadosDoLote(itens: MarcasDoDeck[], fim: FimDoLote): Promise<CapaDoLote[]> {
  return Promise.all(
    itens.map(async (i): Promise<CapaDoLote> => {
      const capa = await readFile(i.destino).catch(() => null)
      if (capa && capa.length > 0) return capa
      if ((await existe(i.falhou)) || (await existe(i.iniciado))) return 'falhou'
      // Nem começou: só é falha se o script quebrou por conta própria.
      return fim === 'erro' || fim === 'ok' ? 'falhou' : null
    })
  )
}

/**
 * Exporta o primeiro slide de CÓPIAS temporárias dos decks, numa só sessão do
 * PowerPoint. Devolve um resultado por origem, na mesma ordem.
 */
export async function exportarLotePeloPowerPoint(
  origens: string[],
  largura: number,
  tempoLimiteMs = TEMPO_LIMITE_MS
): Promise<ResultadoLote> {
  const nada: ResultadoLote = { capas: origens.map(() => null), powerpointAberto: false }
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
    const itens = await Promise.all(
      origens.map(async (origem, i) => {
        const copia = join(pasta, `deck${i}${extname(origem).toLowerCase()}`)
        const marcas: MarcasDoDeck = {
          destino: join(pasta, `capa${i}.jpg`),
          iniciado: join(pasta, `capa${i}.iniciado`),
          falhou: join(pasta, `capa${i}.falhou`)
        }
        return copyFile(origem, copia)
          .then(() => ({ copia, ...marcas }))
          .catch(() => null)
      })
    )
    const validos = itens.filter((i) => i !== null)
    if (validos.length === 0) return { capas: origens.map(() => 'falhou'), powerpointAberto: false }
    const arquivoPid = join(pasta, 'powerpoint.pid')
    const dados = join(pasta, 'dados.json')
    await writeFile(dados, JSON.stringify({ largura, pid: arquivoPid, itens: validos }), 'utf8')

    const r = await rodarPowerShell(SCRIPT_EXPORTAR, { ZANGADO_MINIATURA: dados }, tempoLimiteMs)
    const nosso = await lerPid(arquivoPid)
    let fim: FimDoLote
    if (r.estourou) {
      fim = 'estourou'
      if (nosso) {
        await rodarPowerShell(SCRIPT_LIMPAR, { ZANGADO_PID: nosso.pid, ZANGADO_INICIO: nosso.inicio }, 15_000)
      } else {
        // Sem PID anotado não há como saber qual POWERPNT é nosso: não mata nenhum.
        console.warn('[miniatura] PowerPoint travou antes de anotar o PID; nenhum processo foi encerrado')
      }
    } else {
      fim = r.codigo === 0 ? 'ok' : r.codigo === 3 ? 'ocupado' : 'erro'
      ultimoPowerPoint = nosso
    }
    const lidos = await lerResultadosDoLote(validos, fim)
    let n = 0
    return {
      capas: itens.map((i) => (i ? lidos[n++] : 'falhou')),
      powerpointAberto: fim === 'ocupado'
    }
  } catch {
    return nada
  } finally {
    // As cópias saem sempre — com sucesso, erro ou tempo estourado.
    await rm(pasta, { recursive: true, force: true }).catch(() => undefined)
  }
}

/** Um deck só; atalho para o lote. */
export async function exportarPeloPowerPoint(origem: string, largura: number): Promise<Buffer | null> {
  const capa = (await exportarLotePeloPowerPoint([origem], largura)).capas[0]
  return capa instanceof Buffer ? capa : null
}

/** Quantos decks no máximo por sessão do PowerPoint (cabe nos 60 s com folga). */
const TAMANHO_DO_LOTE = 10
/** Depois de achar o PowerPoint aberto, quanto tempo sem tentar de novo. */
const PAUSA_COM_POWERPOINT_ABERTO_MS = 60_000

/**
 * Só caminho absoluto com letra de unidade (`C:\...`). Recusa relativo, UNC
 * (`\\servidor\...`, que faria o Windows falar com a rede) e `\\?\`.
 */
export function caminhoAceito(caminho: unknown): caminho is string {
  return typeof caminho === 'string' && /^[a-zA-Z]:[\\/]/.test(caminho) && !caminho.includes('\0')
}

export interface OpcoesMiniaturas {
  pastaCache: string
  /** Lê a imagem e devolve um JPEG com essa largura (ou menor). */
  reduzirImagem: (caminho: string, largura: number) => Promise<Buffer | null>
  /** Troca o PowerPoint nos testes. Um resultado por origem, na mesma ordem. */
  exportarLote?: (origens: string[], largura: number) => Promise<ResultadoLote>
  largura?: number
  /** Relógio, trocável nos testes. */
  agora?: () => number
}

const comoDataUrl = (b: Buffer): string => `data:image/jpeg;base64,${b.toString('base64')}`

/**
 * Devolve a função `miniatura(origem)`. As exportações passam por uma fila
 * única: um lote por vez, e o que chegar durante um lote vai no seguinte.
 */
export function criarMiniaturas(opcoes: OpcoesMiniaturas): (origem: string) => Promise<string | null> {
  const largura = opcoes.largura ?? LARGURA_DA_MINIATURA
  const exportarLote = opcoes.exportarLote ?? exportarLotePeloPowerPoint
  const agora = opcoes.agora ?? Date.now
  const emAndamento = new Map<string, Promise<string | null>>()
  const pendentes: Array<{ origem: string; entregar: (c: CapaDoLote) => void }> = []
  /** Chaves (arquivo + data) que já falharam nesta sessão. */
  const falhas = new Set<string>()
  let pausaAte = 0
  let exportando = false

  const pausado = (): boolean => agora() < pausaAte

  async function bombear(): Promise<void> {
    if (exportando || pendentes.length === 0) return
    exportando = true
    const lote = pendentes.splice(0, TAMANHO_DO_LOTE)
    let capas: CapaDoLote[] = []
    if (!pausado()) {
      const r = await exportarLote(
        lote.map((p) => p.origem),
        largura
      ).catch((): ResultadoLote => ({ capas: [], powerpointAberto: false }))
      capas = r.capas
      if (r.powerpointAberto) pausaAte = agora() + PAUSA_COM_POWERPOINT_ABERTO_MS
    }
    lote.forEach((p, i) => p.entregar(capas[i] ?? null))
    exportando = false
    void bombear()
  }

  const naFila = (origem: string): Promise<CapaDoLote> =>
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

    const chave = chaveDaMiniatura(origem, largura, info.mtimeMs)
    const noCache = join(opcoes.pastaCache, `${chave}.jpg`)
    const guardada = await readFile(noCache).catch(() => null)
    if (guardada) return comoDataUrl(guardada)

    if (!falhas.has(chave) && !pausado()) {
      const exportada = await naFila(origem)
      if (exportada instanceof Buffer) {
        await mkdir(opcoes.pastaCache, { recursive: true })
          .then(() => writeFile(noCache, exportada))
          .catch(() => undefined)
        return comoDataUrl(exportada)
      }
      if (exportada === 'falhou') falhas.add(chave)
    }

    const embutida = await miniaturaEmbutida(origem)
    return embutida ? comoDataUrl(embutida) : null
  }

  return (origem) => {
    if (!caminhoAceito(origem)) return Promise.resolve(null)
    const atual = emAndamento.get(origem)
    if (atual) return atual
    const nova = gerar(origem)
      .catch(() => null)
      .finally(() => emAndamento.delete(origem))
    emAndamento.set(origem, nova)
    return nova
  }
}
