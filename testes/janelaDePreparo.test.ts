import assert from 'node:assert/strict'
import { test } from 'node:test'
import { criarDesenhista, type JanelaDePreparo } from '../src/main/janelaDePreparo.ts'

const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms))
const JPEG = Buffer.from('jpeg').toString('base64')

interface Falsa extends JanelaDePreparo {
  caminho: string
  fechada: boolean
  avisar(m: string): void
  cair(): void
}

/** Janelas de mentira; `responder` diz o que cada chamada devolve. */
function montar(responder: (j: Falsa, pagina: number) => Promise<unknown>, prazo = 50) {
  const janelas: Falsa[] = []
  const desenhista = criarDesenhista((caminho) => {
    let ouvir: (m: string) => void = () => {}
    let morrer = () => {}
    const janela: Falsa = {
      caminho,
      fechada: false,
      executar: (pagina) => responder(janela, pagina),
      aoAvisar: (cb) => (ouvir = cb),
      morta: new Promise<void>((r) => (morrer = r)),
      fechar() {
        janela.fechada = true
        morrer()
      },
      avisar: (m) => ouvir(m),
      cair: () => morrer()
    }
    janelas.push(janela)
    return janela
  }, prazo)
  return { desenhista, janelas }
}

const ok = async () => ({ jpeg: JPEG, total: 3 })

test('desenhista: devolve o JPEG e reaproveita a janela do mesmo documento', async () => {
  const { desenhista, janelas } = montar(ok)
  assert.deepEqual(await desenhista.desenhar('a.pdf', 1, 10, 10), { jpeg: Buffer.from('jpeg'), total: 3, imagemFalhou: false })
  await desenhista.desenhar('a.pdf', 2, 10, 10)
  assert.equal(janelas.length, 1)
  await desenhista.desenhar('b.pdf', 1, 10, 10)
  assert.equal(janelas.length, 2)
  assert.equal(janelas[0].fechada, true)
  desenhista.encerrarDocumento()
  assert.equal(janelas[1].fechada, true)
})

test('desenhista: imagem que não abriu marca só a página em que o aviso veio', async () => {
  const { desenhista } = montar(async (j, pagina) => {
    if (pagina === 1) j.avisar('Warning: Unable to decode image "img_p0_1": "erro".')
    else j.avisar('Warning: outra coisa')
    return { jpeg: JPEG, total: 2 }
  })
  assert.equal((await desenhista.desenhar('a.pdf', 1, 10, 10) as { imagemFalhou: boolean }).imagemFalhou, true)
  assert.equal((await desenhista.desenhar('a.pdf', 2, 10, 10) as { imagemFalhou: boolean }).imagemFalhou, false)
})

test('desenhista: página travada vira prazo, a janela é destruída e a próxima abre outra', async () => {
  const { desenhista, janelas } = montar((_j, pagina) => (pagina === 2 ? new Promise(() => {}) : ok()))
  await desenhista.desenhar('a.pdf', 1, 10, 10)
  assert.deepEqual(await desenhista.desenhar('a.pdf', 2, 10, 10), { erro: 'prazo' })
  assert.equal(janelas[0].fechada, true)
  assert.equal('jpeg' in (await desenhista.desenhar('a.pdf', 3, 10, 10)), true)
  assert.equal(janelas.length, 2)
})

test('desenhista: janela que cai ou script que rejeita também resolvem com prazo', async () => {
  const caiu = montar((j) => {
    j.cair()
    return new Promise(() => {})
  }, 60_000)
  assert.deepEqual(await caiu.desenhista.desenhar('a.pdf', 1, 10, 10), { erro: 'prazo' })
  assert.equal(caiu.janelas[0].fechada, true)
  const rejeita = montar(() => Promise.reject(new Error('x')))
  assert.deepEqual(await rejeita.desenhista.desenhar('a.pdf', 1, 10, 10), { erro: 'prazo' })
})

test('desenhista: erro da página passa adiante; resposta sem sentido é falha', async () => {
  for (const [resposta, erro] of [
    [{ erro: 'senha' }, 'senha'],
    [{ erro: 'falha' }, 'falha'],
    [null, 'falha'],
    [{ jpeg: '', total: 1 }, 'falha']
  ] as const) {
    const { desenhista } = montar(async () => resposta)
    assert.deepEqual(await desenhista.desenhar('a.pdf', 1, 10, 10), { erro })
  }
})

test('desenhista: janela que não abre é prazo; encerrado, não abre mais nenhuma', async () => {
  const quebrado = criarDesenhista(() => {
    throw new Error('sem janela')
  })
  assert.deepEqual(await quebrado.desenhar('a.pdf', 1, 10, 10), { erro: 'prazo' })

  const { desenhista, janelas } = montar(() => new Promise(() => {}), 60_000)
  const pendente = desenhista.desenhar('a.pdf', 1, 10, 10)
  await dorme(5)
  desenhista.encerrar()
  assert.deepEqual(await pendente, { erro: 'prazo' })
  assert.deepEqual(await desenhista.desenhar('a.pdf', 1, 10, 10), { erro: 'prazo' })
  assert.equal(janelas.length, 1)
})

test('desenhista: janela que morre entre duas páginas não estraga a página seguinte', async () => {
  const { desenhista, janelas } = montar((j) => (j.fechada ? new Promise(() => {}) : ok()))
  await desenhista.desenhar('a.pdf', 1, 10, 10)
  janelas[0].cair()
  janelas[0].fechada = true
  await dorme(5)
  assert.equal('jpeg' in (await desenhista.desenhar('a.pdf', 2, 10, 10)), true)
  assert.equal(janelas.length, 2)
})
