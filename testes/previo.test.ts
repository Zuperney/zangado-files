import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { preVoo } from '../src/main/fs/previo.ts'
import { pptx, pptxComCore } from './fabrica.ts'

let raiz = ''
before(async () => {
  raiz = await mkdtemp(join(tmpdir(), 'zangado-previo-'))
})
after(() => rm(raiz, { recursive: true, force: true }))

test('separa as fontes que viajam no deck das que dependem do computador', async () => {
  const caminho = join(raiz, 'deck.pptx')
  await writeFile(caminho, pptx(['Arial', 'Gotham', 'Lobster'], ['Lobster']))
  const r = await preVoo('id1', caminho)
  assert.equal(r.erro, undefined)
  assert.equal(r.totalSlides, 1)
  assert.deepEqual(r.fontes, ['Arial', 'Gotham', 'Lobster'])
  assert.deepEqual(r.fontesExternas, ['Arial', 'Gotham'])
})

test('o resultado salvo não traz veredito sobre fonte: isso depende do computador', async () => {
  const caminho = join(raiz, 'incomum.pptx')
  await writeFile(caminho, pptx(['Gotham']))
  assert.deepEqual((await preVoo('id2', caminho)).achados, [])
})

const core = (criado: string): string =>
  '<cp:coreProperties xmlns:dcterms="http://purl.org/dc/terms/">' +
  `<dcterms:created xsi:type="dcterms:W3CDTF">${criado}</dcterms:created>` +
  '<dcterms:modified xsi:type="dcterms:W3CDTF">2025-02-01T09:00:00Z</dcterms:modified>' +
  '</cp:coreProperties>'

test('lê a data de criação de dentro do arquivo (docProps/core.xml)', async () => {
  const caminho = join(raiz, 'criado.pptx')
  await writeFile(caminho, pptxComCore(core('2024-03-05T14:20:00Z')))
  assert.equal((await preVoo('id3', caminho)).criadoEm, '2024-03-05T14:20:00Z')
})

test('sem core.xml, ou com data ilegível, não inventa data', async () => {
  const sem = join(raiz, 'sem-core.pptx')
  await writeFile(sem, pptx(['Arial']))
  assert.equal((await preVoo('id4', sem)).criadoEm, undefined)

  const ruim = join(raiz, 'data-ruim.pptx')
  await writeFile(ruim, pptxComCore(core('ontem à tarde')))
  assert.equal((await preVoo('id5', ruim)).criadoEm, undefined)
})
