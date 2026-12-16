import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { textoDoPreparo } from '../src/comum/preparo.ts'
import type { EstadoPreparo } from '../src/comum/tipos.ts'
import { chaveDoPreparo, criarPreparador, type OpcoesPreparador } from '../src/main/preparoPdf.ts'

const TELA = { largura: 1920, altura: 1080 }

type Resultado = Awaited<ReturnType<OpcoesPreparador['desenhar']>>

/** Um preparador de mentira: relógio falso, arquivos em memória e pasta temporária. */
function montar(t: TestContext, extra: Partial<OpcoesPreparador> = {}) {
  const raiz = mkdtempSync(join(tmpdir(), 'preparo-'))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))

  const m = {
    pasta: join(raiz, 'paginas'),
    assinaturas: new Map([['a.pdf', 'v1'], ['b.pdf', 'v1']]),
    totais: new Map([['a.pdf', 3], ['b.pdf', 2]]),
    /** `caminho:página` de cada desenho pedido, na ordem. */
    desenhos: [] as string[],
    momentos: [] as number[],
    encerramentos: 0,
    relogio: 0,
    /** Roda dentro do desenho; o que devolver substitui a resposta normal. */
    aoDesenhar: (_caminho: string, _pagina: number): Resultado | void => {},
    preparador: undefined as unknown as ReturnType<typeof criarPreparador>,
    /** A pasta da versão atual do arquivo. */
    dir: (caminho: string, assinatura = m.assinaturas.get(caminho)!) =>
      join(m.pasta, chaveDoPreparo(caminho, assinatura, TELA.largura, TELA.altura)),
    novo: () =>
      criarPreparador({
        pasta: m.pasta,
        assinatura: async (c) => m.assinaturas.get(c) ?? null,
        desenhar: async (caminho, pagina) => {
          m.desenhos.push(`${caminho}:${pagina}`)
          m.momentos.push(m.relogio)
          const outro = m.aoDesenhar(caminho, pagina)
          return outro ?? { jpeg: Buffer.from(`${caminho}:${pagina}`), total: m.totais.get(caminho)!, imagemFalhou: false }
        },
        encerrarDocumento: () => {
          m.encerramentos += 1
        },
        espera: async (ms) => {
          m.relogio += ms
          await new Promise((r) => setImmediate(r))
        },
        agora: () => m.relogio,
        aoMudar: () => {},
        ...extra
      })
  }
  m.preparador = m.novo()
  return m
}

test('prepara todas as páginas, grava <n>.jpg e termina \'pronto\'', async (t) => {
  const m = montar(t)
  await m.preparador.pedir(['a.pdf'], null, TELA)

  assert.deepEqual(m.desenhos, ['a.pdf:1', 'a.pdf:2', 'a.pdf:3'])
  assert.deepEqual(readdirSync(m.dir('a.pdf')).sort(), ['1.jpg', '2.jpg', '3.jpg', 'estado.json'])
  assert.equal(readFileSync(join(m.dir('a.pdf'), '2.jpg'), 'utf8'), 'a.pdf:2')
  assert.deepEqual(m.preparador.estados().get('a.pdf'), { situacao: 'pronto', feitas: 3, total: 3, avisos: [] })
  assert.equal(m.preparador.pastaPronta('a.pdf', 'v1', TELA), m.dir('a.pdf'))
  assert.ok(m.encerramentos >= 1, 'a janela é liberada no fim')
})

test('a pasta já vale com o preparo pela metade', async (t) => {
  const m = montar(t)
  let parcial: string | null = 'não perguntou'
  m.aoDesenhar = (_c, pagina) => {
    if (pagina === 1) assert.equal(m.preparador.pastaPronta('a.pdf', 'v1', TELA), null)
    if (pagina === 2) parcial = m.preparador.pastaPronta('a.pdf', 'v1', TELA)
  }
  await m.preparador.pedir(['a.pdf'], null, TELA)
  assert.equal(parcial, m.dir('a.pdf'))
})

test('reabrir com a mesma versão não desenha de novo', async (t) => {
  const m = montar(t)
  m.aoDesenhar = (_c, pagina) => (pagina === 2 ? { jpeg: Buffer.from('x'), total: 3, imagemFalhou: true } : undefined)
  await m.preparador.pedir(['a.pdf'], null, TELA)
  m.desenhos.length = 0

  const outro = m.novo()
  await outro.pedir(['a.pdf'], null, TELA)

  assert.deepEqual(m.desenhos, [])
  assert.deepEqual(outro.estados().get('a.pdf'), {
    situacao: 'pronto', feitas: 3, total: 3, avisos: [{ pagina: 2, motivo: 'imagem' }]
  })
})

test('cache apagado ou estado.json estragado: prepara de novo', async (t) => {
  const m = montar(t)
  await m.preparador.pedir(['a.pdf'], null, TELA)
  rmSync(m.dir('a.pdf'), { recursive: true })
  m.desenhos.length = 0
  await m.preparador.pedir(['a.pdf'], null, TELA)
  assert.equal(m.desenhos.length, 3)

  // Imagem apagada e estado.json estragado: conferidos ao abrir o app.
  rmSync(join(m.dir('a.pdf'), '2.jpg'))
  m.desenhos.length = 0
  await m.novo().pedir(['a.pdf'], null, TELA)
  assert.equal(m.desenhos.length, 3)

  writeFileSync(join(m.dir('a.pdf'), 'estado.json'), '{"total":3,"avi')
  m.desenhos.length = 0
  await m.novo().pedir(['a.pdf'], null, TELA)
  assert.equal(m.desenhos.length, 3)
})

test('arquivo trocado no meio descarta o que fez e recomeça', async (t) => {
  const m = montar(t)
  const velha = m.dir('a.pdf', 'v1')
  m.aoDesenhar = (_c, pagina) => {
    if (pagina === 2) m.assinaturas.set('a.pdf', 'v2')
  }
  await m.preparador.pedir(['a.pdf'], null, TELA)

  assert.deepEqual(m.desenhos, ['a.pdf:1', 'a.pdf:2', 'a.pdf:1', 'a.pdf:2', 'a.pdf:3'])
  assert.equal(existsSync(velha), false)
  assert.equal(m.preparador.pastaPronta('a.pdf', 'v1', TELA), null)
  assert.equal(m.preparador.pastaPronta('a.pdf', 'v2', TELA), m.dir('a.pdf', 'v2'))
  assert.equal(m.preparador.estados().get('a.pdf')?.situacao, 'pronto')
  assert.ok(m.encerramentos >= 2, 'o documento velho é fechado antes de abrir o novo')
})

test('arquivo que sumiu no meio termina \'sem-preparo\' sem apagar o que já fez', async (t) => {
  const m = montar(t)
  m.aoDesenhar = (_c, pagina) => {
    if (pagina === 2) m.assinaturas.delete('a.pdf')
  }
  await m.preparador.pedir(['a.pdf'], null, TELA)
  assert.equal(m.preparador.estados().get('a.pdf')?.situacao, 'sem-preparo')
  assert.equal(existsSync(join(m.dir('a.pdf', 'v1'), '1.jpg')), true)
})

test('assinatura que falha por um momento não apaga o preparo pronto', async (t) => {
  const m = montar(t)
  await m.preparador.pedir(['a.pdf'], null, TELA)
  m.desenhos.length = 0

  m.assinaturas.delete('a.pdf')
  await m.preparador.pedir(['a.pdf'], null, TELA)
  assert.equal(existsSync(join(m.dir('a.pdf', 'v1'), 'estado.json')), true)

  m.assinaturas.set('a.pdf', 'v1')
  await m.preparador.pedir(['a.pdf'], null, TELA)
  assert.deepEqual(m.desenhos, [])
  assert.equal(m.preparador.estados().get('a.pdf')?.situacao, 'pronto')

  // Sumiu e voltou diferente: aí sim o velho sai.
  m.assinaturas.delete('a.pdf')
  await m.preparador.pedir(['a.pdf'], null, TELA)
  m.assinaturas.set('a.pdf', 'v2')
  await m.preparador.pedir(['a.pdf'], null, TELA)
  assert.equal(existsSync(m.dir('a.pdf', 'v1')), false)
})

test('arquivo trocado entre um pedido e outro apaga o preparo velho', async (t) => {
  const m = montar(t)
  await m.preparador.pedir(['a.pdf'], null, TELA)
  m.assinaturas.set('a.pdf', 'v2')
  await m.preparador.pedir(['a.pdf'], null, TELA)
  assert.equal(existsSync(m.dir('a.pdf', 'v1')), false)
  assert.equal(m.preparador.pastaPronta('a.pdf', 'v2', TELA), m.dir('a.pdf', 'v2'))
})

test('a prioridade passa na frente entre uma página e outra', async (t) => {
  const m = montar(t)
  let outro: Promise<void> | undefined
  const vistos: EstadoPreparo['situacao'][] = []
  m.aoDesenhar = (caminho, pagina) => {
    if (caminho === 'a.pdf' && pagina === 1) outro = m.preparador.pedir(['a.pdf', 'b.pdf'], 'b.pdf', TELA)
    if (caminho === 'b.pdf') vistos.push(m.preparador.estados().get('a.pdf')!.situacao)
  }
  await m.preparador.pedir(['a.pdf', 'b.pdf'], null, TELA)
  await outro

  assert.deepEqual(m.desenhos, ['a.pdf:1', 'b.pdf:1', 'b.pdf:2', 'a.pdf:2', 'a.pdf:3'])
  assert.deepEqual(vistos, ['na-fila', 'na-fila'])
})

test('o que saiu do pedido não continua sendo preparado', async (t) => {
  const m = montar(t)
  let outro: Promise<void> | undefined
  m.aoDesenhar = (caminho, pagina) => {
    if (caminho === 'a.pdf' && pagina === 1) outro = m.preparador.pedir(['b.pdf'], null, TELA)
  }
  await m.preparador.pedir(['a.pdf'], null, TELA)
  await outro

  assert.deepEqual(m.desenhos, ['a.pdf:1', 'b.pdf:1', 'b.pdf:2'])
  assert.deepEqual([...m.preparador.estados().keys()], ['b.pdf'])
})

test('pausar(3000) segura a próxima página', async (t) => {
  const m = montar(t)
  m.aoDesenhar = (_c, pagina) => {
    if (pagina === 1) m.preparador.pausar(3000)
  }
  await m.preparador.pedir(['a.pdf'], null, TELA)
  assert.ok(m.momentos[1] - m.momentos[0] >= 3000)
  // Sem comando do telão, só a pausa curta.
  const curta = m.momentos[2] - m.momentos[1]
  assert.ok(curta > 0 && curta < 1000, `pausa curta: ${curta}`)
})

test('página que falha vira aviso \'falha\' e as outras seguem; imagemFalhou vira aviso \'imagem\'', async (t) => {
  const m = montar(t)
  m.totais.set('a.pdf', 5)
  m.aoDesenhar = (_c, pagina) => {
    if (pagina === 2) return { erro: 'falha' }
    if (pagina === 3) return { erro: 'prazo' }
    if (pagina === 4) return { jpeg: Buffer.from('x'), total: 5, imagemFalhou: true }
    if (pagina === 5) throw new Error('a janela caiu')
  }
  await m.preparador.pedir(['a.pdf'], null, TELA)

  assert.deepEqual(m.preparador.estados().get('a.pdf'), {
    situacao: 'pronto',
    feitas: 5,
    total: 5,
    avisos: [
      { pagina: 2, motivo: 'falha' },
      { pagina: 3, motivo: 'falha' },
      { pagina: 4, motivo: 'imagem' },
      { pagina: 5, motivo: 'falha' }
    ]
  })
  assert.deepEqual(readdirSync(m.dir('a.pdf')).sort(), ['1.jpg', '4.jpg', 'estado.json'])
})

test('senha ou estragado termina \'sem-preparo\' e não tenta de novo na mesma versão', async (t) => {
  for (const erro of ['senha', 'falha'] as const) {
    const m = montar(t)
    m.aoDesenhar = (caminho) => (caminho === 'a.pdf' ? { erro } : undefined)
    await m.preparador.pedir(['a.pdf', 'b.pdf'], null, TELA)
    await m.preparador.pedir(['a.pdf', 'b.pdf'], null, TELA)

    assert.deepEqual(m.desenhos, ['a.pdf:1', 'b.pdf:1', 'b.pdf:2'], erro)
    assert.equal(m.preparador.estados().get('a.pdf')?.situacao, 'sem-preparo')
    assert.equal(m.preparador.pastaPronta('a.pdf', 'v1', TELA), null)

    m.assinaturas.set('a.pdf', 'v2')
    m.aoDesenhar = () => {}
    await m.preparador.pedir(['a.pdf'], null, TELA)
    assert.equal(m.preparador.estados().get('a.pdf')?.situacao, 'pronto')
  }
})

test('prazo ou janela caída na primeira página só tenta de novo depois de 5 minutos', async (t) => {
  for (const falhar of [
    (): Resultado => ({ erro: 'prazo' }),
    (): Resultado => {
      throw new Error('a janela caiu')
    }
  ]) {
    const m = montar(t)
    m.aoDesenhar = falhar
    await m.preparador.pedir(['a.pdf'], null, TELA)
    assert.equal(m.preparador.estados().get('a.pdf')?.situacao, 'sem-preparo')

    m.aoDesenhar = () => {}
    m.desenhos.length = 0
    await m.preparador.pedir(['a.pdf'], null, TELA)
    // Sair do pedido e voltar não zera a espera.
    await m.preparador.pedir([], null, TELA)
    await m.preparador.pedir(['a.pdf'], null, TELA)
    assert.deepEqual(m.desenhos, [])

    m.relogio += 5 * 60_000
    await m.preparador.pedir(['a.pdf'], null, TELA)
    assert.equal(m.preparador.estados().get('a.pdf')?.situacao, 'pronto')
  }
})

test('páginas que falharam são refeitas só ao abrir o app, e os avisos de imagem ficam', async (t) => {
  const m = montar(t)
  m.totais.set('a.pdf', 4)
  m.aoDesenhar = (_c, pagina) => {
    if (pagina === 2) return { erro: 'prazo' }
    if (pagina === 3) return { jpeg: Buffer.from('x'), total: 4, imagemFalhou: true }
    if (pagina === 4) return { erro: 'falha' }
  }
  await m.preparador.pedir(['a.pdf'], null, TELA)
  m.desenhos.length = 0
  m.relogio += 60 * 60_000
  await m.preparador.pedir(['a.pdf'], null, TELA)
  assert.deepEqual(m.desenhos, [])

  m.aoDesenhar = (_c, pagina) => (pagina === 4 ? { erro: 'falha' } : undefined)
  const outro = m.novo()
  await outro.pedir(['a.pdf'], null, TELA)
  await outro.pedir(['a.pdf'], null, TELA)

  assert.deepEqual(m.desenhos, ['a.pdf:2', 'a.pdf:4'])
  const esperado = {
    situacao: 'pronto', feitas: 4, total: 4,
    avisos: [{ pagina: 3, motivo: 'imagem' }, { pagina: 4, motivo: 'falha' }]
  }
  assert.deepEqual(outro.estados().get('a.pdf'), esperado)
  const gravado = JSON.parse(readFileSync(join(m.dir('a.pdf'), 'estado.json'), 'utf8'))
  assert.deepEqual(gravado, { total: 4, avisos: esperado.avisos })
})

test('erro ao gravar não é tentado a cada pedido', async (t) => {
  const m = montar(t)
  writeFileSync(m.pasta, 'ocupado')
  await m.preparador.pedir(['a.pdf'], null, TELA)
  m.desenhos.length = 0
  await m.preparador.pedir(['a.pdf'], null, TELA)
  await m.preparador.pedir(['a.pdf'], null, TELA)
  assert.deepEqual(m.desenhos, [])
})

test('espera que falha não trava a fila nem faz o pedido rejeitar', async (t) => {
  let quebrar = true
  const m = montar(t, {
    espera: async () => {
      if (quebrar) throw new Error('sem relógio')
    }
  })
  await assert.doesNotReject(m.preparador.pedir(['a.pdf'], null, TELA))
  quebrar = false
  await m.preparador.pedir(['a.pdf'], null, TELA)
  assert.equal(m.preparador.estados().get('a.pdf')?.situacao, 'pronto')
})

test('assinatura que estoura na hora não faz o pedido rejeitar', async (t) => {
  const m = montar(t, {
    assinatura: () => {
      throw new Error('disco fora')
    }
  })
  await assert.doesNotReject(m.preparador.pedir(['a.pdf'], null, TELA))
  assert.equal(m.preparador.estados().get('a.pdf')?.situacao, 'sem-preparo')
})

test('pedido sem novidade não relê as imagens nem varre o cache', async (t) => {
  const m = montar(t, { limiteBytes: 1500 })
  await m.preparador.pedir(['a.pdf'], null, TELA)
  const alheia = join(m.pasta, 'a'.repeat(40))
  mkdirSync(alheia)
  writeFileSync(join(alheia, '1.jpg'), Buffer.alloc(5000))
  rmSync(join(m.dir('a.pdf'), '2.jpg'))
  m.desenhos.length = 0

  await m.preparador.pedir(['a.pdf'], null, TELA)

  assert.deepEqual(m.desenhos, [])
  assert.equal(existsSync(alheia), true)
})

test('erro ao gravar termina \'sem-preparo\' sem rejeitar', async (t) => {
  const m = montar(t)
  // Um arquivo no lugar da pasta do cache: nada se grava lá dentro.
  writeFileSync(m.pasta, 'ocupado')
  await assert.doesNotReject(m.preparador.pedir(['a.pdf', 'b.pdf'], null, TELA))
  assert.equal(m.preparador.estados().get('a.pdf')?.situacao, 'sem-preparo')
  assert.equal(m.preparador.estados().get('b.pdf')?.situacao, 'sem-preparo')
  assert.deepEqual(m.desenhos, ['a.pdf:1', 'b.pdf:1'])
})

test('encerrar no meio não deixa estado.json de pronto', async (t) => {
  const m = montar(t)
  m.aoDesenhar = (_c, pagina) => {
    if (pagina === 2) m.preparador.encerrar()
  }
  await m.preparador.pedir(['a.pdf', 'b.pdf'], null, TELA)

  assert.deepEqual(m.desenhos, ['a.pdf:1', 'a.pdf:2'])
  assert.deepEqual(readdirSync(m.dir('a.pdf')), ['1.jpg'])
  assert.ok(m.encerramentos >= 1)
  await m.preparador.pedir(['a.pdf'], null, TELA)
  assert.equal(m.desenhos.length, 2)
})

test('limite de disco apaga primeiro as pastas fora do pedido atual, da mais antiga', async (t) => {
  const m = montar(t, { limiteBytes: 1500 })
  const antiga = (letra: string, dia: number): string => {
    const dir = join(m.pasta, letra.repeat(40))
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, '1.jpg'), Buffer.alloc(1000))
    const quando = new Date(2026, 0, dia)
    utimesSync(dir, quando, quando)
    return dir
  }
  const meio = antiga('b', 2)
  const velha = antiga('a', 1)
  const nova = antiga('c', 3)

  await m.preparador.pedir(['a.pdf'], null, TELA)

  assert.equal(existsSync(velha), false)
  assert.equal(existsSync(meio), false)
  assert.equal(existsSync(nova), true)
  assert.equal(existsSync(m.dir('a.pdf')), true)
})

test('limite de disco nunca apaga o que é do pedido atual', async (t) => {
  const m = montar(t, { limiteBytes: 1 })
  await m.preparador.pedir(['a.pdf', 'b.pdf'], null, TELA)
  assert.equal(existsSync(m.dir('a.pdf')), true)
  assert.equal(existsSync(m.dir('b.pdf')), true)
})

test('chave muda com caminho, assinatura ou tela', () => {
  const base = chaveDoPreparo('a.pdf', 'v1', 1920, 1080)
  assert.match(base, /^[0-9a-f]{40}$/)
  assert.equal(chaveDoPreparo('a.pdf', 'v1', 1920, 1080), base)
  for (const outra of [
    chaveDoPreparo('b.pdf', 'v1', 1920, 1080),
    chaveDoPreparo('a.pdf', 'v2', 1920, 1080),
    chaveDoPreparo('a.pdf', 'v1', 3840, 1080),
    chaveDoPreparo('a.pdf', 'v1', 1920, 2160)
  ]) {
    assert.notEqual(outra, base)
  }
})

test('textoDoPreparo devolve os quatro textos das Global Constraints', () => {
  const e = (x: Partial<EstadoPreparo>): EstadoPreparo => ({ situacao: 'pronto', feitas: 12, total: 12, avisos: [], ...x })
  assert.deepEqual(textoDoPreparo(e({ situacao: 'preparando', feitas: 5 })), { texto: 'Preparando 5 de 12', atencao: false })
  assert.deepEqual(textoDoPreparo(e({})), { texto: 'Pronto para o telão', atencao: false })
  assert.deepEqual(textoDoPreparo(e({ avisos: [{ pagina: 3, motivo: 'imagem' }] })), {
    texto: 'Confira a página 3: uma imagem não abriu', atencao: true
  })
  assert.deepEqual(textoDoPreparo(e({ avisos: [{ pagina: 3, motivo: 'falha' }] })), {
    texto: 'A página 3 não abriu', atencao: true
  })
  assert.deepEqual(
    textoDoPreparo(e({ avisos: [{ pagina: 3, motivo: 'falha' }, { pagina: 4, motivo: 'imagem' }, { pagina: 9, motivo: 'falha' }] })),
    { texto: 'A página 3 não abriu e mais 2', atencao: true }
  )
  // Sem nada a dizer: na fila, ainda sem total, ou sem preparo (o pré-voo já avisa).
  assert.deepEqual(textoDoPreparo(e({ situacao: 'na-fila', feitas: 0 })), { texto: '', atencao: false })
  assert.deepEqual(textoDoPreparo(e({ situacao: 'preparando', feitas: 0, total: 0 })), { texto: '', atencao: false })
  assert.deepEqual(textoDoPreparo(e({ situacao: 'sem-preparo', feitas: 0, total: 0 })), { texto: '', atencao: false })
})

test('falha que não é definitiva só é repetida 2 vezes por sessão; arquivo trocado zera a conta', async (t) => {
  const m = montar(t)
  m.aoDesenhar = () => ({ erro: 'prazo' })
  for (let i = 0; i < 6; i++) {
    await m.preparador.pedir(['a.pdf'], null, TELA)
    m.relogio += 5 * 60_000
  }
  assert.deepEqual(m.desenhos, ['a.pdf:1', 'a.pdf:1', 'a.pdf:1'])
  assert.equal(m.preparador.estados().get('a.pdf')?.situacao, 'sem-preparo')

  m.assinaturas.set('a.pdf', 'v2')
  m.aoDesenhar = () => {}
  await m.preparador.pedir(['a.pdf'], null, TELA)
  assert.equal(m.preparador.estados().get('a.pdf')?.situacao, 'pronto')
})
