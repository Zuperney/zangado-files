import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  candidatosDeVersao,
  comoNovaVersao,
  posicaoDaVersao,
  alternarVersao,
  usarVersao,
  versaoEmUso
} from '../src/comum/versoes.ts'
import type { Arquivo } from '../src/comum/tipos.ts'

let n = 0
function arq(o: Partial<Arquivo> = {}): Arquivo {
  n++
  return {
    id: o.id ?? `v${n}`,
    grupo: o.grupo ?? `arquivo${n}.pptx`,
    origem: 'C:\\x.pptx',
    nomeArquivo: 'x.pptx',
    nomeNoCollect: 'x.pptx',
    tipo: 'apresentacao',
    tamanho: 1,
    mtime: '2026-12-15T10:00:00.000Z',
    trazidoEm: '2026-12-15T10:00:00.000Z',
    coletadoEm: null,
    liberado: true,
    ...o
  } as Arquivo
}

test('versaoEmUso: devolve a liberada mesmo quando é a antiga', () => {
  const nova = arq({ id: 'nova', grupo: 'g', liberado: false })
  const velha = arq({ id: 'velha', grupo: 'g', liberado: true })
  assert.equal(versaoEmUso([nova, velha]).id, 'velha')
})

test('versaoEmUso: sem nenhuma liberada devolve a mais nova', () => {
  const nova = arq({ id: 'nova', grupo: 'g', liberado: false })
  const velha = arq({ id: 'velha', grupo: 'g', liberado: false })
  assert.equal(versaoEmUso([nova, velha]).id, 'nova')
})

test('posicaoDaVersao: 1 é a mais antiga, total é a mais nova', () => {
  const g = [arq({ id: 'c' }), arq({ id: 'b' }), arq({ id: 'a' })]
  assert.deepEqual(g.map((a) => posicaoDaVersao(g, a)), [3, 2, 1])
})

test('candidatosDeVersao: pessoa com um deck liberado tem um candidato', () => {
  const deck = arq({ id: 'd', grupo: 'a.pptx' })
  assert.deepEqual(candidatosDeVersao([deck], { tipo: 'apresentacao' }).map((a) => a.id), ['d'])
})

test('candidatosDeVersao: deck guardado não é candidato', () => {
  assert.deepEqual(candidatosDeVersao([arq({ liberado: false })], { tipo: 'apresentacao' }), [])
})

test('candidatosDeVersao: só PDF liberado e entrando apresentação: vazio', () => {
  assert.deepEqual(candidatosDeVersao([arq({ tipo: 'documento' })], { tipo: 'apresentacao' }), [])
})

test('candidatosDeVersao: entrando PDF não pergunta', () => {
  assert.deepEqual(candidatosDeVersao([arq()], { tipo: 'documento' }), [])
})

test('candidatosDeVersao: dois decks liberados de grupos diferentes, na ordem', () => {
  const a = arq({ id: 'a', grupo: 'a.pptx' })
  const b = arq({ id: 'b', grupo: 'b.pptx' })
  assert.deepEqual(candidatosDeVersao([a, b], { tipo: 'apresentacao' }).map((x) => x.id), ['a', 'b'])
})

test('candidatosDeVersao: devolve a versão em uso, não a mais nova', () => {
  const nova = arq({ id: 'nova', grupo: 'g', liberado: false })
  const velha = arq({ id: 'velha', grupo: 'g', liberado: true })
  assert.deepEqual(candidatosDeVersao([nova, velha], { tipo: 'apresentacao' }).map((x) => x.id), ['velha'])
})

test('comoNovaVersao: novo na frente, no grupo do alvo, liberado; antiga guardada; outro grupo intacto', () => {
  const alvo = arq({ id: 'alvo', grupo: 'g', liberado: true })
  const outro = arq({ id: 'outro', grupo: 'h', liberado: true })
  const novo = arq({ id: 'novo', grupo: 'novo.pptx', nomeNoCollect: 'novo.pptx', liberado: false })
  const r = comoNovaVersao([alvo, outro], novo, alvo)
  assert.deepEqual(r.map((a) => a.id), ['novo', 'alvo', 'outro'])
  assert.equal(r[0].grupo, 'g')
  assert.equal(r[0].liberado, true)
  assert.equal(r[0].nomeNoCollect, 'novo.pptx')
  assert.equal(r[1].liberado, false)
  assert.equal(r[2], outro)
})

test('comoNovaVersao: entra na frente das versões do grupo, mesmo se o alvo é antigo', () => {
  const nova = arq({ id: 'nova', grupo: 'g', liberado: false })
  const velha = arq({ id: 'velha', grupo: 'g', liberado: true })
  const novo = arq({ id: 'novo', grupo: 'x.pptx' })
  const r = comoNovaVersao([nova, velha], novo, velha)
  assert.deepEqual(r.map((a) => [a.id, a.liberado]), [['novo', true], ['nova', false], ['velha', false]])
})

test('usarVersao: liberar a antiga guarda a mais nova', () => {
  const nova = arq({ id: 'nova', grupo: 'g', liberado: true })
  const velha = arq({ id: 'velha', grupo: 'g', liberado: false })
  const r = usarVersao([nova, velha], 'velha')
  assert.deepEqual(r.map((a) => [a.id, a.liberado]), [['nova', false], ['velha', true]])
})

test('usarVersao: não mexe em outro grupo', () => {
  const a = arq({ id: 'a', grupo: 'g', liberado: false })
  const b = arq({ id: 'b', grupo: 'h', liberado: true })
  const r = usarVersao([a, b], 'a')
  assert.equal(r[1], b)
})

test('usarVersao: id desconhecido devolve a lista igual', () => {
  const lista = [arq(), arq()]
  assert.deepEqual(usarVersao(lista, 'nada'), lista)
})

test('alternarVersao: liberar uma antiga guarda a mais nova liberada', () => {
  const v3 = arq({ id: 'a3', grupo: 'g', liberado: true })
  const v2 = arq({ id: 'a2', grupo: 'g', liberado: false })
  const v1 = arq({ id: 'a1', grupo: 'g', liberado: false })
  const outro = arq({ id: 'o', grupo: 'h', liberado: true })
  const r = alternarVersao([v3, v2, v1, outro], 'a1')
  assert.deepEqual(r.map((a) => a.liberado), [false, false, true, true])
})

test('alternarVersao: desliberar a versão em uso deixa o grupo guardado', () => {
  const v2 = arq({ id: 'b2', grupo: 'g', liberado: true })
  const v1 = arq({ id: 'b1', grupo: 'g', liberado: false })
  const outro = arq({ id: 'o2', grupo: 'h', liberado: true })
  const r = alternarVersao([v2, v1, outro], 'b2')
  assert.deepEqual(r.map((a) => a.liberado), [false, false, true])
})

test('alternarVersao: liberar a única versão guardada funciona', () => {
  const v1 = arq({ id: 'c1', grupo: 'g', liberado: false })
  assert.equal(alternarVersao([v1], 'c1')[0].liberado, true)
})

test('alternarVersao: id desconhecido não muda nada', () => {
  const lista = [arq({ id: 'd1', grupo: 'g', liberado: true })]
  assert.deepEqual(alternarVersao(lista, 'nada'), lista)
})
