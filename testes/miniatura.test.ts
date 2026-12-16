import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import {
  abreNoPowerPoint,
  caminhoAceito,
  chaveDaMiniatura,
  criarMiniaturas,
  lerResultadosDoLote,
  miniaturaEmbutida,
  rodarPowerShell,
  type PedidoDeCapa
} from '../src/main/fs/miniatura.ts'
import { pptx, pptxComMiniatura } from './fabrica.ts'

/** Começo de um JPEG de verdade: o conteúdo não importa, só que é o mesmo. */
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9])
const EXPORTADA = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9, 0xff, 0xd9])

let raiz = ''
before(async () => {
  raiz = await mkdtemp(join(tmpdir(), 'zangado-miniatura-'))
})
after(() => rm(raiz, { recursive: true, force: true }))

const dataUrl = (b: Buffer): string => `data:image/jpeg;base64,${b.toString('base64')}`

test('a chave muda com o tamanho e com a data de modificação', () => {
  const base = chaveDaMiniatura('D:\\Eventos\\Ana.pptx', 480, 1000)
  assert.notEqual(base, chaveDaMiniatura('D:\\Eventos\\Ana.pptx', 240, 1000))
  assert.notEqual(base, chaveDaMiniatura('D:\\Eventos\\Ana.pptx', 480, 1001))
  assert.notEqual(base, chaveDaMiniatura('D:\\Eventos\\Bia.pptx', 480, 1000))
  assert.equal(base, chaveDaMiniatura('D:\\Eventos\\Ana.pptx', 480, 1000))
})

test('a chave é um nome de arquivo seguro mesmo com acento, apóstrofo e &', () => {
  const chave = chaveDaMiniatura("C:\\Usuários\\D'Ávila & Cia\\deck: 1.pptx", 480, 1.5)
  assert.match(chave, /^[a-z0-9]+$/)
})

test('a embutida devolve os bytes de docProps/thumbnail.jpeg', async () => {
  const caminho = join(raiz, 'com-miniatura.pptx')
  await writeFile(caminho, pptxComMiniatura(JPEG))
  assert.deepEqual(await miniaturaEmbutida(caminho), JPEG)
})

test('a embutida é null quando o deck não tem miniatura', async () => {
  const caminho = join(raiz, 'sem-miniatura.pptx')
  await writeFile(caminho, pptx(['Arial']))
  assert.equal(await miniaturaEmbutida(caminho), null)
})

test('a embutida é null para arquivo que não é zip', async () => {
  const caminho = join(raiz, 'falso.pptx')
  await writeFile(caminho, 'isto não é um zip')
  assert.equal(await miniaturaEmbutida(caminho), null)
})

test('a embutida é null para arquivo que sumiu', async () => {
  assert.equal(await miniaturaEmbutida(join(raiz, 'nao-existe.pptx')), null)
})

interface Chamadas {
  exportar: string[]
  lotes: number[]
  reduzir: string[]
}

async function servico(
  exportar: Buffer | 'falhou' | null,
  extra: { powerpointAberto?: boolean; agora?: () => number } = {}
): Promise<{
  miniatura: (origem: string) => Promise<string | null>
  pedir: (p: PedidoDeCapa) => Promise<{ url: string; definitiva: boolean } | null>
  pausar: (ms: number) => void
  cache: string
  chamadas: Chamadas
}> {
  const cache = await mkdtemp(join(raiz, 'cache-'))
  const chamadas: Chamadas = { exportar: [], reduzir: [], lotes: [] }
  const servico = criarMiniaturas({
    pastaCache: cache,
    reduzirImagem: async (c) => {
      chamadas.reduzir.push(c)
      return JPEG
    },
    exportarLote: async (origens) => {
      chamadas.exportar.push(...origens)
      chamadas.lotes.push(origens.length)
      return { capas: origens.map(() => exportar), powerpointAberto: extra.powerpointAberto ?? false }
    },
    agora: extra.agora
  })
  const miniatura = async (c: string): Promise<string | null> =>
    (await servico.miniatura(await registro(c)))?.url ?? null
  return { miniatura, pedir: servico.miniatura, pausar: servico.pausar, cache, chamadas }
}

/** O que o evento gravou do arquivo quando ele entrou: origem, tamanho e data. */
async function registro(origem: string, coletada: string | null = null): Promise<PedidoDeCapa> {
  const info = caminhoAceito(origem) ? await stat(origem).catch(() => null) : null
  return {
    origem,
    tamanho: info?.size ?? 0,
    mtime: (info?.mtime ?? new Date(0)).toISOString(),
    coletada
  }
}

test('imagem vira ela mesma reduzida, sem passar pelo PowerPoint nem pelo cache', async () => {
  const foto = join(raiz, 'foto.PNG')
  await writeFile(foto, 'png')
  const { miniatura, cache, chamadas } = await servico(EXPORTADA)
  assert.equal(await miniatura(foto), dataUrl(JPEG))
  assert.deepEqual(chamadas.reduzir, [foto])
  assert.deepEqual(chamadas.exportar, [])
  assert.deepEqual(await readdir(cache), [])
})

test('PDF sem gerador de capa: null, sem PowerPoint', async () => {
  const pdf = join(raiz, 'deck.pdf')
  await writeFile(pdf, '%PDF')
  const { miniatura, chamadas } = await servico(EXPORTADA)
  assert.equal(await miniatura(pdf), null)
  assert.deepEqual(chamadas.exportar, [])
})

/** Serviço com o gerador de capa de PDF injetado (no app, a janela escondida). */
async function servicoPdf(resposta: Buffer | null): Promise<{
  miniatura: (origem: string) => Promise<{ url: string; definitiva: boolean } | null>
  cache: string
  pedidos: string[]
}> {
  const cache = await mkdtemp(join(raiz, 'cache-pdf-'))
  const pedidos: string[] = []
  const s = criarMiniaturas({
    pastaCache: cache,
    reduzirImagem: async () => JPEG,
    exportarLote: async () => {
      throw new Error('PDF não passa pelo PowerPoint')
    },
    capaDePdf: async (fonte) => {
      pedidos.push(fonte)
      return resposta
    }
  })
  return { miniatura: async (c) => s.miniatura(await registro(c)), cache, pedidos }
}

test('capa de PDF: sai do gerador injetado, entra no cache e a segunda vez vem dele', async () => {
  const pdf = join(raiz, 'capa.PDF')
  await writeFile(pdf, '%PDF-1.7')
  const { miniatura, cache, pedidos } = await servicoPdf(EXPORTADA)
  assert.deepEqual(await miniatura(pdf), { url: dataUrl(EXPORTADA), definitiva: true })
  assert.equal((await readdir(cache)).length, 1)
  assert.deepEqual(await miniatura(pdf), { url: dataUrl(EXPORTADA), definitiva: true })
  assert.deepEqual(pedidos, [pdf])
})

test('capa de PDF que falhou não é pedida de novo na mesma versão', async () => {
  const pdf = join(raiz, 'quebrado.pdf')
  await writeFile(pdf, 'não é pdf')
  const { miniatura, cache, pedidos } = await servicoPdf(null)
  assert.equal(await miniatura(pdf), null)
  assert.equal(await miniatura(pdf), null)
  assert.deepEqual(pedidos, [pdf])
  assert.deepEqual(await readdir(cache), [])
})

test('arquivo que sumiu dá null sem chamar o PowerPoint', async () => {
  const { miniatura, chamadas } = await servico(EXPORTADA)
  assert.equal(await miniatura(join(raiz, 'sumiu.pptx')), null)
  assert.deepEqual(chamadas.exportar, [])
})

test('a capa exportada vai para o cache e a segunda vez sai dele', async () => {
  const deck = join(raiz, 'exporta.pptx')
  await writeFile(deck, pptxComMiniatura(JPEG))
  const { miniatura, cache, chamadas } = await servico(EXPORTADA)
  assert.equal(await miniatura(deck), dataUrl(EXPORTADA))
  const r = await registro(deck)
  assert.deepEqual(await readdir(cache), [`${chaveDaMiniatura(deck, r.tamanho, Date.parse(r.mtime))}.jpg`])
  assert.equal(await miniatura(deck), dataUrl(EXPORTADA))
  assert.deepEqual(chamadas.exportar, [deck])
})

test('PowerPoint ocupado: usa a embutida, não guarda no cache e tenta de novo depois', async () => {
  const deck = join(raiz, 'embutida.pptx')
  await writeFile(deck, pptxComMiniatura(JPEG))
  const { miniatura, cache, chamadas } = await servico(null)
  assert.equal(await miniatura(deck), dataUrl(JPEG))
  assert.deepEqual(await readdir(cache), [])
  // O segundo pedido é outro lote: não tentado não entra no cache negativo.
  assert.equal(await miniatura(deck), dataUrl(JPEG))
  assert.equal(chamadas.exportar.length, 2)
})

test('sem exportação e sem embutida, null', async () => {
  const deck = join(raiz, 'nada.pptx')
  await writeFile(deck, pptx(['Arial']))
  const { miniatura } = await servico(null)
  assert.equal(await miniatura(deck), null)
})

test('exportação que lança erro cai na embutida e o app segue', async () => {
  const deck = join(raiz, 'erro.pptx')
  await writeFile(deck, pptxComMiniatura(JPEG))
  const cache = await mkdtemp(join(raiz, 'cache-'))
  const { miniatura } = criarMiniaturas({
    pastaCache: cache,
    reduzirImagem: async () => null,
    exportarLote: async () => {
      throw new Error('PowerPoint travou')
    }
  })
  assert.equal((await miniatura(await registro(deck)))?.url, dataUrl(JPEG))
})

test('pedidos juntos viram um lote só, e o mesmo arquivo pedido duas vezes exporta uma vez', async (t) => {
  const decks = await Promise.all(
    ['a', 'b', 'c'].map(async (n) => {
      const c = join(raiz, `lote-${n}.pptx`)
      await writeFile(c, pptx(['Arial']))
      return c
    })
  )
  const { pedir, chamadas } = await servico(EXPORTADA)

  // O serviço dispara o lote num setTimeout(0), e cada pedido chega quando o
  // disco dele responde. O teste segura esses disparos até os três decks estarem
  // na fila: o resultado não depende de qual disco foi mais rápido.
  const disparos: Array<() => void> = []
  const real = globalThis.setTimeout
  const falso = t.mock.method(globalThis, 'setTimeout', ((f: () => void, ms?: number) =>
    ms === 0 ? disparos.push(f) : real(f, ms)) as unknown as typeof setTimeout)

  let pedidos = 0
  const todos = Promise.all(
    [...decks, decks[0]].map(async (d) => {
      const p = await registro(d)
      pedidos++
      return (await pedir(p))?.url
    })
  )
  const limite = Date.now() + 10_000
  while ((disparos.length < 3 || pedidos < 4) && Date.now() < limite) {
    await new Promise((r) => setImmediate(r))
  }
  falso.mock.restore()
  assert.equal(disparos.length, 3)
  assert.deepEqual(chamadas.lotes, [])
  disparos.forEach((f) => f())

  assert.deepEqual(await todos, [1, 2, 3, 4].map(() => dataUrl(EXPORTADA)))
  assert.deepEqual(chamadas.lotes, [3])
})

const noWindows = process.platform === 'win32'

/** PIDs de powershell.exe vivos agora. */
function pidsDoPowerShell(): Set<number> {
  const saida = execFileSync('tasklist', ['/FI', 'IMAGENAME eq powershell.exe', '/FO', 'CSV', '/NH'], {
    encoding: 'latin1'
  })
  return new Set(
    saida
      .split(/\r?\n/)
      .map((l) => Number(l.split('","')[1]))
      .filter((n) => Number.isInteger(n) && n > 0)
  )
}

test('o PowerShell recebe os dados por variável de ambiente, não pelo script', { skip: !noWindows }, async () => {
  const script = '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Write-Output $env:ZANGADO_TESTE'
  const r = await rodarPowerShell(script,{ ZANGADO_TESTE: "D'Ávila & $(x)" }, 20_000)
  assert.equal(r.codigo, 0)
  assert.equal(r.saida.trim(), "D'Ávila & $(x)")
})

test('PowerShell que trava é encerrado pelo tempo limite e não sobra processo', { skip: !noWindows }, async () => {
  const inicio = Date.now()
  const r = await rodarPowerShell('Start-Sleep -Seconds 60', {}, 1500)
  assert.equal(r.estourou, true)
  assert.ok(Date.now() - inicio < 15_000)
  assert.ok(r.pid && r.pid > 0)
  assert.equal(pidsDoPowerShell().has(r.pid), false)
})

test('deck que falhou não é exportado de novo nesta sessão (cache negativo)', async () => {
  const deck = join(raiz, 'falha.pptx')
  await writeFile(deck, pptxComMiniatura(JPEG))
  const { miniatura, cache, chamadas } = await servico('falhou')
  assert.equal(await miniatura(deck), dataUrl(JPEG))
  assert.equal(await miniatura(deck), dataUrl(JPEG))
  assert.deepEqual(chamadas.exportar, [deck])
  assert.deepEqual(await readdir(cache), [])
})

test('deck que falhou e depois mudou é tentado de novo', async () => {
  const deck = join(raiz, 'falha-muda.pptx')
  await writeFile(deck, pptxComMiniatura(JPEG))
  const { miniatura, chamadas } = await servico('falhou')
  await miniatura(deck)
  const { utimes } = await import('node:fs/promises')
  await utimes(deck, new Date(), new Date(Date.now() + 60_000))
  await miniatura(deck)
  assert.equal(chamadas.exportar.length, 2)
})

test('com o PowerPoint aberto, não tenta de novo por 60 s', async () => {
  const deck = join(raiz, 'aberto.pptx')
  await writeFile(deck, pptxComMiniatura(JPEG))
  let agora = 1_000_000
  const { miniatura, chamadas } = await servico(null, { powerpointAberto: true, agora: () => agora })
  assert.equal(await miniatura(deck), dataUrl(JPEG))
  agora += 59_000
  assert.equal(await miniatura(deck), dataUrl(JPEG))
  assert.equal(chamadas.exportar.length, 1)
  agora += 2_000
  await miniatura(deck)
  assert.equal(chamadas.exportar.length, 2)
})

test('caminho aceito: só absoluto com letra de unidade', () => {
  assert.equal(caminhoAceito('C:\\Eventos\\Ana.pptx'), true)
  assert.equal(caminhoAceito('d:/Eventos/Ana.pptx'), true)
  assert.equal(caminhoAceito('Ana.pptx'), false)
  assert.equal(caminhoAceito('..\\Ana.pptx'), false)
  assert.equal(caminhoAceito('\\\\servidor\\pasta\\Ana.pptx'), false)
  assert.equal(caminhoAceito('//servidor/pasta/Ana.pptx'), false)
  assert.equal(caminhoAceito('\\\\?\\C:\\Ana.pptx'), false)
  assert.equal(caminhoAceito('\\Eventos\\Ana.pptx'), false)
  assert.equal(caminhoAceito('C:Ana.pptx'), false)
  assert.equal(caminhoAceito(42 as unknown as string), false)
})

test('caminho UNC nem chega ao disco nem ao PowerPoint', async () => {
  const { miniatura, chamadas } = await servico(EXPORTADA)
  // registro() não faz stat em caminho recusado.
  assert.equal(await miniatura('\\\\servidor\\pasta\\Ana.pptx'), null)
  assert.equal(await miniatura('relativo.png'), null)
  assert.deepEqual(chamadas.exportar, [])
  assert.deepEqual(chamadas.reduzir, [])
})

test('tempo estourado: guarda as capas prontas, o deck travado falha e o resto fica para depois', async () => {
  const pasta = await mkdtemp(join(raiz, 'lote-'))
  const itens = [0, 1, 2].map((i) => ({
    destino: join(pasta, `capa${i}.jpg`),
    iniciado: join(pasta, `capa${i}.iniciado`),
    falhou: join(pasta, `capa${i}.falhou`)
  }))
  await writeFile(itens[0].iniciado, '')
  await writeFile(itens[0].destino, EXPORTADA)
  await writeFile(itens[1].iniciado, '')
  const r = await lerResultadosDoLote(itens, 'estourou')
  assert.deepEqual(r, [EXPORTADA, 'falhou', null])
})

test('PowerPoint aberto no meio do lote: o que não foi feito fica para depois', async () => {
  const pasta = await mkdtemp(join(raiz, 'lote-'))
  const itens = [0, 1].map((i) => ({
    destino: join(pasta, `capa${i}.jpg`),
    iniciado: join(pasta, `capa${i}.iniciado`),
    falhou: join(pasta, `capa${i}.falhou`)
  }))
  await writeFile(itens[0].iniciado, '')
  await writeFile(itens[0].falhou, '')
  assert.deepEqual(await lerResultadosDoLote(itens, 'ocupado'), ['falhou', null])
})

test('script que quebrou: nada exportado vira falha', async () => {
  const pasta = await mkdtemp(join(raiz, 'lote-'))
  const itens = [{
    destino: join(pasta, 'capa0.jpg'),
    iniciado: join(pasta, 'capa0.iniciado'),
    falhou: join(pasta, 'capa0.falhou')
  }]
  assert.deepEqual(await lerResultadosDoLote(itens, 'erro'), ['falhou'])
})

test('a chave depende do tamanho do arquivo, não da largura da capa', async () => {
  const deck = join(raiz, 'chave.pptx')
  await writeFile(deck, pptxComMiniatura(JPEG))
  const { pedir, cache } = await servico(EXPORTADA)
  const r = await registro(deck)
  await pedir(r)
  assert.deepEqual(await readdir(cache), [`${chaveDaMiniatura(deck, r.tamanho, Date.parse(r.mtime))}.jpg`])
})

test('capa no cache sai mesmo com a origem sumida ou em rede, sem tocar nela', async () => {
  const { pedir, cache, chamadas } = await servico(EXPORTADA)
  const pedido: PedidoDeCapa = {
    origem: '\\\\servidor\\pasta\\Ana.pptx',
    tamanho: 1234,
    mtime: '2026-12-01T10:00:00.000Z',
    coletada: null
  }
  await mkdir(cache, { recursive: true })
  await writeFile(join(cache, `${chaveDaMiniatura(pedido.origem, 1234, Date.parse(pedido.mtime))}.jpg`), EXPORTADA)
  assert.deepEqual(await pedir(pedido), { url: dataUrl(EXPORTADA), definitiva: true })
  assert.deepEqual(chamadas.exportar, [])
})

test('origem trocada por outro arquivo no mesmo caminho: sem capa, sem PowerPoint', async () => {
  const deck = join(raiz, 'trocado.pptx')
  await writeFile(deck, pptxComMiniatura(JPEG))
  const r = await registro(deck)
  await writeFile(deck, pptxComMiniatura(Buffer.concat([JPEG, JPEG])))
  const { pedir, chamadas } = await servico(EXPORTADA)
  assert.equal(await pedir(r), null)
  assert.deepEqual(chamadas.exportar, [])
})

test('origem sumida: gera a partir da cópia do collect, com a chave da origem', async () => {
  const deck = join(raiz, 'vai-sumir.pptx')
  const copia = join(raiz, 'collect-vai-sumir.pptx')
  await writeFile(deck, pptxComMiniatura(JPEG))
  await writeFile(copia, pptxComMiniatura(JPEG))
  const r = { ...(await registro(deck)), coletada: copia }
  await rm(deck)
  const { pedir, chamadas, cache } = await servico(EXPORTADA)
  assert.deepEqual(await pedir(r), { url: dataUrl(EXPORTADA), definitiva: true })
  assert.deepEqual(chamadas.exportar, [copia])
  assert.deepEqual(await readdir(cache), [`${chaveDaMiniatura(deck, r.tamanho, Date.parse(r.mtime))}.jpg`])
})

test('cópia do collect diferente do registrado: usa a origem, se ela ainda bate', async () => {
  const deck = join(raiz, 'origem-ok.pptx')
  const copia = join(raiz, 'collect-velha.pptx')
  await writeFile(deck, pptxComMiniatura(JPEG))
  await writeFile(copia, 'outra versão')
  const { pedir, chamadas } = await servico(EXPORTADA)
  await pedir({ ...(await registro(deck)), coletada: copia })
  assert.deepEqual(chamadas.exportar, [deck])
})

test('a embutida não é definitiva; a exportada e a imagem são', async () => {
  const deck = join(raiz, 'definitiva.pptx')
  await writeFile(deck, pptxComMiniatura(JPEG))
  const foto = join(raiz, 'definitiva.jpg')
  await writeFile(foto, 'jpg')
  const sem = await servico(null)
  assert.deepEqual(await sem.pedir(await registro(deck)), { url: dataUrl(JPEG), definitiva: false })
  assert.deepEqual(await sem.pedir(await registro(foto)), { url: dataUrl(JPEG), definitiva: true })
  const com = await servico(EXPORTADA)
  assert.equal((await com.pedir(await registro(deck)))?.definitiva, true)
})

test('pausado (o app abriu uma apresentação): não exporta até a pausa acabar', async () => {
  const deck = join(raiz, 'pausa.pptx')
  await writeFile(deck, pptxComMiniatura(JPEG))
  let agora = 5_000_000
  const { miniatura, pausar, chamadas } = await servico(EXPORTADA, { agora: () => agora })
  pausar(5 * 60_000)
  assert.equal(await miniatura(deck), dataUrl(JPEG))
  assert.deepEqual(chamadas.exportar, [])
  agora += 5 * 60_000 + 1
  assert.equal(await miniatura(deck), dataUrl(EXPORTADA))
  assert.deepEqual(chamadas.exportar, [deck])
})

test('abre no PowerPoint: só as extensões de apresentação', () => {
  assert.equal(abreNoPowerPoint('C:\\a\\Deck.PPTX'), true)
  assert.equal(abreNoPowerPoint('C:\\a\\Deck.ppsx'), true)
  assert.equal(abreNoPowerPoint('C:\\a\\Deck.pdf'), false)
  assert.equal(abreNoPowerPoint('http://localhost:8080'), false)
})

test('capa de PDF: gerador que lança (prazo) não fica anotado como falha', async () => {
  const pdf = join(raiz, 'lento.pdf')
  await writeFile(pdf, '%PDF-1.7')
  const cache = await mkdtemp(join(raiz, 'cache-pdf-'))
  let n = 0
  const s = criarMiniaturas({
    pastaCache: cache,
    reduzirImagem: async () => JPEG,
    capaDePdf: async () => {
      n++
      if (n === 1) throw new Error('prazo')
      return EXPORTADA
    }
  })
  assert.equal(await s.miniatura(await registro(pdf)), null)
  assert.deepEqual(await s.miniatura(await registro(pdf)), { url: dataUrl(EXPORTADA), definitiva: true })
  assert.equal(n, 2)
})
