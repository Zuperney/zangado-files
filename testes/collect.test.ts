import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, readFile, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { caminhoDeAbertura, coletar, planejar } from '../src/main/fs/collect.ts'
import type { Apresentador, Arquivo, EstadoEvento } from '../src/comum/tipos.ts'

const MTIME = '2026-01-01T10:00:00.000Z'

function arquivo(id: string, origem: string, nome: string, extra: Partial<Arquivo> = {}): Arquivo {
  return {
    id, grupo: nome.toLowerCase(), origem, nomeArquivo: nome, nomeNoCollect: nome, tipo: 'apresentacao',
    tamanho: 3, mtime: MTIME, trazidoEm: MTIME, coletadoEm: null, liberado: true, ...extra
  }
}
const pessoa = (id: string, nome: string, arquivos: Arquivo[]): Apresentador =>
  ({ id, nome, inicioMin: 600, duracaoMin: 30, arquivos })
const evento = (dirCollect: string, apresentadores: Apresentador[], modo: 'incremental' | 'completo' = 'incremental'): EstadoEvento => ({
  versaoSchema: 3, evento: { nome: 'Teste' }, palco: { indice: 0, entrouEm: null }, apresentadores,
  config: { dirCollect, mediaDesk: '', modoCollect: modo, oscPortaEscuta: 1, oscHostPowerPoint: '', oscPortaPowerPoint: 2, portaPainel: 3, controleRemoto: true, companionUrl: '' }
})
async function origem(pasta: string, nome: string, conteudo: string): Promise<string> {
  await mkdir(pasta, { recursive: true })
  const caminho = join(pasta, nome)
  await writeFile(caminho, conteudo)
  await utimes(caminho, new Date(MTIME), new Date(MTIME))
  return caminho
}
const existe = (c: string): Promise<boolean> => stat(c).then(() => true, () => false)

test('dois apresentadores com o mesmo nome dividem a pasta sem se sobrescrever', async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'zf-'))
  const a = await origem(join(raiz, 'o1'), 'palestra.pptx', 'AAA')
  const b = await origem(join(raiz, 'o2'), 'palestra.pptx', 'BBB')
  const estado = evento(join(raiz, 'c'), [
    pessoa('1', 'Ana', [arquivo('a', a, 'palestra.pptx')]),
    pessoa('2', 'ana', [arquivo('b', b, 'palestra.pptx')])
  ])
  const destinos = planejar(estado).itens.map((i) => i.destino)
  assert.equal(new Set(destinos).size, 2)
  const r = await coletar(estado)
  assert.equal(r.falhas, 0)
  const pasta = join(raiz, 'c', 'Teste', 'Ana')
  assert.deepEqual((await readdir(pasta)).sort(), ['palestra.pptx', 'palestra_2.pptx'])
  assert.equal(await readFile(join(pasta, 'palestra.pptx'), 'utf8'), 'AAA')
  assert.equal(await readFile(join(pasta, 'palestra_2.pptx'), 'utf8'), 'BBB')
})

test('o mesmo arquivo para quem fala duas vezes vai para um destino só', async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'zf-'))
  const a = await origem(join(raiz, 'o'), 'palestra.pptx', 'AAA')
  const estado = evento(join(raiz, 'c'), [
    pessoa('1', 'Ana', [arquivo('a', a, 'palestra.pptx')]),
    pessoa('2', 'Ana', [arquivo('b', a, 'palestra.pptx')])
  ])
  const destinos = planejar(estado).itens.map((i) => i.destino)
  assert.equal(destinos[0], destinos[1])
})

test('modo completo: mudar só as maiúsculas do nome não manda a pasta para _removidos', async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'zf-'))
  const a = await origem(join(raiz, 'o'), 'x.pptx', 'AAA')
  const antes = evento(join(raiz, 'c'), [pessoa('1', 'ana beatriz', [arquivo('a', a, 'x.pptx')])], 'completo')
  await coletar(antes)
  const depois = evento(join(raiz, 'c'), [pessoa('1', 'Ana Beatriz', [arquivo('a', a, 'x.pptx')])], 'completo')
  const r = await coletar(depois)
  assert.deepEqual(r.aposentados, [])
  assert.equal(r.falhas, 0)
  assert.equal(await existe(join(raiz, 'c', 'Teste', '_removidos')), false)
  assert.equal(await readFile(join(raiz, 'c', 'Teste', 'ana beatriz', 'x.pptx'), 'utf8'), 'AAA')
})

test('arquivo novo de mesmo nome abre o original até ser copiado, e a cópia depois', async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'zf-'))
  const velho = await origem(join(raiz, 'o1'), 'x.pptx', 'VELHO')
  await coletar(evento(join(raiz, 'c'), [pessoa('1', 'Ana', [arquivo('v', velho, 'x.pptx')])]))
  const novo = await origem(join(raiz, 'o2'), 'x.pptx', 'NOVO-MAIOR')
  const estado = evento(join(raiz, 'c'), [pessoa('1', 'Ana', [arquivo('n', novo, 'x.pptx', { tamanho: 10 })])])
  assert.equal(await caminhoDeAbertura(estado, 'n'), novo)
  await coletar(estado)
  estado.apresentadores[0].arquivos[0].coletadoEm = MTIME
  assert.equal(await caminhoDeAbertura(estado, 'n'), planejar(estado).itens[0].destino)
})

test('copiar por cima de um arquivo diferente guarda o antigo em _removidos', async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'zf-'))
  const velho = await origem(join(raiz, 'o1'), 'x.pptx', 'VELHO')
  await coletar(evento(join(raiz, 'c'), [pessoa('1', 'Ana', [arquivo('v', velho, 'x.pptx')])]))
  const novo = await origem(join(raiz, 'o2'), 'x.pptx', 'NOVO-MAIOR')
  await coletar(evento(join(raiz, 'c'), [pessoa('1', 'Ana', [arquivo('n', novo, 'x.pptx', { tamanho: 10 })])]))
  const quarentena = join(raiz, 'c', 'Teste', '_removidos')
  const carimbos = await readdir(quarentena)
  assert.equal(carimbos.length, 1)
  const guardados = await readdir(join(quarentena, carimbos[0]))
  assert.equal(guardados.length, 1)
  assert.equal(await readFile(join(quarentena, carimbos[0], guardados[0]), 'utf8'), 'VELHO')
  assert.equal(await readFile(join(raiz, 'c', 'Teste', 'Ana', 'x.pptx'), 'utf8'), 'NOVO-MAIOR')
})
