import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { preVoo } from '../src/main/fs/previo.ts'
import { pptx } from './fabrica.ts'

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
