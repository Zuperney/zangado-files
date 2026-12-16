import assert from 'node:assert/strict'
import { test } from 'node:test'
import { criarQuadroProximo, proximoDoAlvo, type Proximo } from '../src/main/proximoVisor.ts'

const ehPdf = (c: string): boolean => c.endsWith('.pdf')

test('proximoDoAlvo: PDF vai para a página seguinte do mesmo arquivo', () => {
  assert.deepEqual(proximoDoAlvo({ lista: ['a.pdf'], indice: 0, pagina: 3 }, ehPdf, 0), {
    caminho: 'a.pdf',
    pdf: true,
    pagina: 4
  })
})

test('proximoDoAlvo: imagem vai para a seguinte da lista; na última não há próximo', () => {
  const lista = ['1.png', '2.jpg', 'c.pdf']
  assert.deepEqual(proximoDoAlvo({ lista, indice: 0, pagina: 1 }, ehPdf, 0), { caminho: '2.jpg', pdf: false, pagina: 1 })
  assert.deepEqual(proximoDoAlvo({ lista, indice: 1, pagina: 1 }, ehPdf, 0), { caminho: 'c.pdf', pdf: true, pagina: 1 })
  assert.equal(proximoDoAlvo({ lista: ['1.png', '2.png'], indice: 1, pagina: 1 }, ehPdf, 0), null)
  assert.equal(proximoDoAlvo(null, ehPdf, 0), null)
})

test('proximoDoAlvo: na última página do PDF não há próximo', () => {
  const na = (pagina: number, total: number): Proximo | null =>
    proximoDoAlvo({ lista: ['a.pdf', 'b.png'], indice: 0, pagina }, ehPdf, total)
  assert.equal(na(8, 8), null)
  assert.deepEqual(na(3, 8), { caminho: 'a.pdf', pdf: true, pagina: 4 })
  // Total ainda não contado: anda.
  assert.deepEqual(na(3, 0), { caminho: 'a.pdf', pdf: true, pagina: 4 })
})

function servico(inicial: Proximo | null) {
  let atual = inicial
  const desenhos: string[] = []
  const pendentes: Array<(u: string | null) => void> = []
  const q = criarQuadroProximo({
    proximo: () => atual,
    renderizar: (p) => {
      desenhos.push(`${p.caminho}#${p.pagina}`)
      return new Promise((r) => pendentes.push((u) => r(u ? { url: u, completo: true } : null)))
    },
    tempoLimiteMs: 50
  })
  return {
    q,
    desenhos,
    pendentes,
    mudar: (p: Proximo | null) => {
      atual = p
    }
  }
}

const esperar = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms))

test('criarQuadroProximo: o mesmo próximo desenha uma vez só', async () => {
  const s = servico({ caminho: 'a.pdf', pdf: true, pagina: 2 })
  const p1 = s.q.pedir()
  const p2 = s.q.pedir()
  await esperar()
  s.pendentes[0]('data:1')
  assert.deepEqual(await p1, { url: 'data:1' })
  assert.deepEqual(await p2, { url: 'data:1' })
  assert.deepEqual(await s.q.pedir(), { url: 'data:1' })
  assert.deepEqual(s.desenhos, ['a.pdf#2'])
})

test('criarQuadroProximo: um desenho por vez, e o que ficou velho na fila é pulado', async () => {
  const s = servico({ caminho: 'a.pdf', pdf: true, pagina: 2 })
  const p1 = s.q.pedir()
  await esperar()
  s.mudar({ caminho: 'a.pdf', pdf: true, pagina: 3 })
  const p2 = s.q.pedir()
  s.mudar({ caminho: 'a.pdf', pdf: true, pagina: 4 })
  const p3 = s.q.pedir()
  await esperar()
  assert.deepEqual(s.desenhos, ['a.pdf#2'])
  s.pendentes[0]('data:2')
  assert.deepEqual(await p1, { url: 'data:2' })
  assert.equal(await p2, null)
  await esperar()
  assert.deepEqual(s.desenhos, ['a.pdf#2', 'a.pdf#4'])
  s.pendentes[1]('data:4')
  assert.deepEqual(await p3, { url: 'data:4' })
})

test('criarQuadroProximo: sem próximo devolve null sem desenhar', async () => {
  const s = servico(null)
  assert.equal(await s.q.pedir(), null)
  assert.deepEqual(s.desenhos, [])
})

test('criarQuadroProximo: desenho pendurado vira null e libera a fila', async () => {
  const s = servico({ caminho: 'a.pdf', pdf: true, pagina: 2 })
  assert.equal(await s.q.pedir(), null)
  s.mudar({ caminho: 'a.pdf', pdf: true, pagina: 3 })
  const p = s.q.pedir()
  await esperar()
  s.pendentes[1]('data:3')
  assert.deepEqual(await p, { url: 'data:3' })
})

test('criarQuadroProximo: esquecer (visor fechado) descarta o guardado e o que estava desenhando', async () => {
  const s = servico({ caminho: 'a.pdf', pdf: true, pagina: 2 })
  const p = s.q.pedir()
  await esperar()
  s.q.esquecer()
  s.pendentes[0]('data:velho')
  assert.equal(await p, null)
  const de_novo = s.q.pedir()
  await esperar()
  assert.equal(s.desenhos.length, 2)
  s.pendentes[1]('data:novo')
  assert.deepEqual(await de_novo, { url: 'data:novo' })
})

test('quadroUniforme: uma cor só (página ainda não desenhada) é uniforme; com conteúdo, não', async () => {
  const { quadroUniforme } = await import('../src/main/proximoVisor.ts')
  const largura = 48
  const altura = 27
  const liso = new Uint8Array(largura * altura * 4).fill(255)
  assert.equal(quadroUniforme(liso, largura, altura), true)
  const comTexto = liso.slice()
  // um bloco escuro no meio, como uma linha de texto
  for (let y = 10; y < 17; y++) for (let x = 10; x < 38; x++) comTexto.set([0, 0, 0, 255], (y * largura + x) * 4)
  assert.equal(quadroUniforme(comTexto, largura, altura), false)
  assert.equal(quadroUniforme(new Uint8Array(0), 0, 0), true)
})

test('criarQuadroProximo: desenho incompleto aparece, mas não fica guardado', async () => {
  const desenhos: number[] = []
  let completo = false
  const q = criarQuadroProximo({
    proximo: () => ({ caminho: 'a.pdf', pdf: true, pagina: 2 }),
    renderizar: async () => {
      desenhos.push(1)
      return { url: completo ? 'data:ok' : 'data:talvez', completo }
    }
  })
  assert.deepEqual(await q.pedir(), { url: 'data:talvez' })
  completo = true
  assert.deepEqual(await q.pedir(), { url: 'data:ok' })
  assert.deepEqual(await q.pedir(), { url: 'data:ok' })
  assert.equal(desenhos.length, 2)
})

test('criarQuadroProximo: arquivo trocado no disco não devolve o próximo guardado', async () => {
  let versao = '1:100'
  let desenhos = 0
  const q = criarQuadroProximo({
    proximo: () => ({ caminho: 'a.pdf', pdf: true, pagina: 2, versao }),
    renderizar: async () => ({ url: `data:${++desenhos}`, completo: true })
  })
  assert.deepEqual(await q.pedir(), { url: 'data:1' })
  assert.deepEqual(await q.pedir(), { url: 'data:1' })
  versao = '2:200'
  assert.deepEqual(await q.pedir(), { url: 'data:2' })
})
