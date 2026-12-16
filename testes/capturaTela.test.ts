import assert from 'node:assert/strict'
import { test } from 'node:test'
import { criarCapturaAoVivo, escolherTela, type DependenciasDaCaptura } from '../src/main/capturaTela.ts'

const PRINCIPAL = { id: 1, principal: true }
const SECUNDARIA = { id: 2, principal: false }

test('escolherTela: uma tela só não tem tela do público', () => {
  assert.equal(escolherTela([PRINCIPAL], 1), null)
  assert.equal(escolherTela([], 1), null)
})

test('escolherTela: duas telas, a que não é do operador', () => {
  assert.equal(escolherTela([PRINCIPAL, SECUNDARIA], 1), 2)
})

test('escolherTela: operador na secundária fica com a primária', () => {
  assert.equal(escolherTela([PRINCIPAL, SECUNDARIA], 2), 1)
})

test('escolherTela: três telas, nunca a do operador, de preferência uma secundária', () => {
  const telas = [PRINCIPAL, SECUNDARIA, { id: 3, principal: false }]
  assert.equal(escolherTela(telas, 1), 2)
  assert.equal(escolherTela(telas, 2), 3)
})

/** Dependências falsas: duas telas, operador na principal, sem visor. */
function falsas(m: Partial<DependenciasDaCaptura> = {}) {
  const pedidas: number[] = []
  let relogio = 0
  const dep: DependenciasDaCaptura = {
    quadroDoVisor: async () => null,
    telas: () => [PRINCIPAL, SECUNDARIA],
    telaDoOperador: () => 1,
    quadroDaTela: async (id) => {
      pedidas.push(id)
      return `data:image/jpeg;base64,tela${id}`
    },
    agora: () => relogio,
    ...m
  }
  return { dep, pedidas, avancar: (ms: number) => (relogio += ms) }
}

test('captura: a outra tela, nunca a do operador', async () => {
  const { dep, pedidas } = falsas()
  assert.deepEqual(await criarCapturaAoVivo(dep)(), { url: 'data:image/jpeg;base64,tela2' })
  assert.deepEqual(pedidas, [2])
})

test('captura: com o visor aberto, a foto do visor e nenhuma tela', async () => {
  const { dep, pedidas } = falsas({ quadroDoVisor: async () => 'data:image/jpeg;base64,visor' })
  assert.deepEqual(await criarCapturaAoVivo(dep)(), { url: 'data:image/jpeg;base64,visor' })
  assert.deepEqual(pedidas, [])
})

test('captura: um monitor só diz uma-tela sem capturar nada', async () => {
  const { dep, pedidas } = falsas({ telas: () => [PRINCIPAL] })
  assert.deepEqual(await criarCapturaAoVivo(dep)(), { motivo: 'uma-tela' })
  assert.deepEqual(pedidas, [])
})

test('captura: sistema sem a tela, ou com erro, vira falha', async () => {
  assert.deepEqual(await criarCapturaAoVivo(falsas({ quadroDaTela: async () => null }).dep)(), { motivo: 'falha' })
  const erro = falsas({
    quadroDaTela: async () => {
      throw new Error('getSources')
    }
  })
  assert.deepEqual(await criarCapturaAoVivo(erro.dep)(), { motivo: 'falha' })
})

test('captura: segunda tela desconectada no meio passa a uma-tela', async () => {
  let telas = [PRINCIPAL, SECUNDARIA]
  const f = falsas({ telas: () => telas })
  const quadro = criarCapturaAoVivo(f.dep)
  assert.ok('url' in (await quadro()))
  telas = [PRINCIPAL]
  f.avancar(500)
  assert.deepEqual(await quadro(), { motivo: 'uma-tela' })
})

test('captura: pedidos sobrepostos recebem a mesma captura', async () => {
  let soltar: (v: string) => void = () => {}
  const f = falsas({
    quadroDaTela: (id) => {
      f.pedidas.push(id)
      return new Promise((r) => (soltar = r))
    }
  })
  const quadro = criarCapturaAoVivo(f.dep)
  const a = quadro()
  const b = quadro()
  await new Promise((r) => setImmediate(r))
  soltar('data:x')
  assert.deepEqual(await a, { url: 'data:x' })
  assert.deepEqual(await b, { url: 'data:x' })
  assert.deepEqual(f.pedidas, [2])
})

test('captura: captura pendurada vira falha no tempo limite e não trava as seguintes', async () => {
  const soltar: ((v: string) => void)[] = []
  const f = falsas({
    tempoLimiteMs: 30,
    quadroDaTela: (id) => {
      f.pedidas.push(id)
      return new Promise((r) => soltar.push(r))
    }
  })
  const quadro = criarCapturaAoVivo(f.dep)
  assert.deepEqual(await quadro(), { motivo: 'falha' })

  // A seguinte sai de novo e é a que vale, mesmo que a velha responda depois.
  f.avancar(500)
  const nova = quadro()
  await new Promise((r) => setImmediate(r))
  assert.equal(f.pedidas.length, 2)
  soltar[0]('data:velho')
  soltar[1]('data:novo')
  assert.deepEqual(await nova, { url: 'data:novo' })
  await new Promise((r) => setImmediate(r))
  assert.deepEqual(await quadro(), { url: 'data:novo' })
})

test('captura: no máximo 2 por segundo', async () => {
  const f = falsas()
  const quadro = criarCapturaAoVivo(f.dep)
  await quadro()
  f.avancar(200)
  await quadro()
  f.avancar(200)
  await quadro()
  assert.equal(f.pedidas.length, 1)
  f.avancar(100)
  await quadro()
  assert.equal(f.pedidas.length, 2)
})
