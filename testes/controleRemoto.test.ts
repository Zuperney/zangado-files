import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { build } from 'esbuild'

// O servidor importa os próprios módulos com extensão .js: empacota para rodar.
const saida = join(mkdtempSync(join(tmpdir(), 'zf-servidor-')), 'servidor.mjs')
await build({ entryPoints: ['src/main/monitor/servidor.ts'], outfile: saida, bundle: true, platform: 'node', format: 'esm', logLevel: 'silent' })
const { ajustar, iniciar, parar } = (await import(pathToFileURL(saida).href)) as typeof import('../src/main/monitor/servidor.ts')

const portaLivre = (): Promise<number> =>
  new Promise((ok) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number }
      s.close(() => ok(port))
    })
  })

test('desligar o controle remoto vale na hora, com o monitor ligado', async () => {
  const painel = await portaLivre()
  const status = await iniciar({
    oscPortaEscuta: await portaLivre(), oscHostPowerPoint: '127.0.0.1', oscPortaPowerPoint: await portaLivre(),
    portaPainel: painel, controleRemoto: true, companionUrl: ''
  })
  try {
    assert.equal(status.ligado, true)
    const chamar = (): Promise<number> => fetch(`http://127.0.0.1:${painel}/api/proximo`).then((r) => r.status)
    assert.equal(await chamar(), 200)
    ajustar({ controleRemoto: false })
    assert.equal(await chamar(), 403)
    ajustar({ controleRemoto: true })
    assert.equal(await chamar(), 200)
  } finally {
    await parar()
  }
})
