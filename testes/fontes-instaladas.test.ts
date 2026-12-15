import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { fontesInstaladas } from '../src/main/fs/fontes.ts'
import { colecao, fonte } from './fabrica.ts'

let raiz = ''
before(async () => {
  raiz = await mkdtemp(join(tmpdir(), 'zangado-fontes-'))
})
after(() => rm(raiz, { recursive: true, force: true }))

async function pasta(nome: string, arquivos: Record<string, Buffer>): Promise<string> {
  const p = join(raiz, nome)
  for (const [arquivo, dados] of Object.entries(arquivos)) {
    await mkdir(join(p, arquivo, '..'), { recursive: true })
    await writeFile(join(p, arquivo), dados)
  }
  return p
}

test('lê o nome da família de um .ttf e de um .otf', async () => {
  const p = await pasta('simples', {
    'a.ttf': fonte([{ id: 1, texto: 'Montserrat SemiBold' }]),
    'b.OTF': fonte([{ id: 1, texto: 'Gotham' }])
  })
  assert.deepEqual(await fontesInstaladas([p]), ['gotham', 'montserrat semibold'])
})

test('lê todas as fontes de uma coleção .ttc', async () => {
  const p = await pasta('colecao', {
    'cambria.ttc': colecao([[{ id: 1, texto: 'Cambria' }], [{ id: 1, texto: 'Cambria Math' }]])
  })
  assert.deepEqual(await fontesInstaladas([p]), ['cambria', 'cambria math'])
})

test('aceita o nome completo, que é como alguns decks citam a fonte', async () => {
  const p = await pasta('completo', {
    'a.ttf': fonte([
      { id: 1, texto: 'Gotham' },
      { id: 4, texto: 'Gotham Bold' }
    ])
  })
  assert.deepEqual(await fontesInstaladas([p]), ['gotham', 'gotham bold'])
})

test('fonte variável vale pela família e por cada peso que ela carrega', async () => {
  // É assim que o Google Fonts entrega a Montserrat variável: o nome 1 é o do
  // peso mais fino, e a família de verdade só aparece no nome 16.
  const p = await pasta('variavel', {
    'Montserrat[wght].ttf': fonte(
      [
        { id: 1, texto: 'Montserrat Thin' },
        { id: 16, texto: 'Montserrat' },
        { id: 256, texto: 'Regular' },
        { id: 257, texto: 'SemiBold' }
      ],
      [256, 257]
    )
  })
  assert.deepEqual(await fontesInstaladas([p]), [
    'montserrat',
    'montserrat semibold',
    'montserrat thin'
  ])
})

test('uma fonte fixa não responde pela família inteira', async () => {
  // Só o SemiBold instalado não faz a "Montserrat" comum existir.
  const p = await pasta('fixa', {
    'a.ttf': fonte([
      { id: 1, texto: 'Montserrat SemiBold' },
      { id: 16, texto: 'Montserrat' }
    ])
  })
  assert.deepEqual(await fontesInstaladas([p]), ['montserrat semibold'])
})

test('lê o nome gravado só no formato Macintosh', async () => {
  const p = await pasta('mac', {
    'a.ttf': fonte([{ id: 1, texto: 'Código', plataforma: 1 }])
  })
  assert.deepEqual(await fontesInstaladas([p]), ['código'])
})

test('entra nas subpastas, que é como o Office guarda as fontes da nuvem', async () => {
  const p = await pasta('nuvem', {
    'Aptos/24070977685.ttf': fonte([{ id: 1, texto: 'Aptos' }])
  })
  assert.deepEqual(await fontesInstaladas([p]), ['aptos'])
})

test('arquivo estragado ou que não é fonte não derruba a leitura', async () => {
  const p = await pasta('ruim', {
    'boa.ttf': fonte([{ id: 1, texto: 'Boa' }]),
    'cortada.ttf': fonte([{ id: 1, texto: 'Cortada' }]).subarray(0, 20),
    'vazia.ttf': Buffer.alloc(0),
    'desktop.ini': Buffer.from('[x]')
  })
  assert.deepEqual(await fontesInstaladas([p]), ['boa'])
})

test('pasta que não existe é ignorada', async () => {
  const p = await pasta('existe', { 'a.ttf': fonte([{ id: 1, texto: 'Uma' }]) })
  assert.deepEqual(await fontesInstaladas([join(raiz, 'nao-existe'), p]), ['uma'])
})

test('sem nenhuma fonte legível devolve null, e não uma lista vazia', async () => {
  // Lista vazia diria "falta tudo"; null diz "não consegui olhar".
  assert.equal(await fontesInstaladas([join(raiz, 'nao-existe')]), null)
})

test('enxerga a fonte instalada depois da primeira leitura', async () => {
  const p = await pasta('depois', { 'a.ttf': fonte([{ id: 1, texto: 'Antes' }]) })
  assert.deepEqual(await fontesInstaladas([p]), ['antes'])
  await writeFile(join(p, 'b.ttf'), fonte([{ id: 1, texto: 'Depois' }]))
  assert.deepEqual(await fontesInstaladas([p]), ['antes', 'depois'])
})

test('nome longo também vale cortado em 31 letras, como o Windows entrega ao PowerPoint', async () => {
  const p = await pasta('longo', {
    'a.ttf': fonte([{ id: 1, texto: 'Bahnschrift SemiBold SemiCondensed' }])
  })
  assert.deepEqual(await fontesInstaladas([p]), [
    'bahnschrift semibold semiconden',
    'bahnschrift semibold semicondensed'
  ])
})

test('peso de fonte variável vale nas duas ordens em que o Windows o escreve', async () => {
  // A Segoe UI Variable guarda "Light Display" e o Windows mostra "Display Light".
  const p = await pasta('ordem', {
    'SegUIVar.ttf': fonte(
      [
        { id: 1, texto: 'Segoe V' },
        { id: 256, texto: 'Light Display' },
        { id: 257, texto: 'Regular Display' }
      ],
      [256, 257]
    )
  })
  assert.deepEqual(await fontesInstaladas([p]), [
    'segoe v',
    'segoe v display',
    'segoe v display light',
    'segoe v light display'
  ])
})
