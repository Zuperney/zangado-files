import { app } from 'electron'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { atualizarPreVoo } from '../../comum/fontes.js'
import type { EstadoEvento } from '../../comum/tipos.js'

/**
 * O estado do evento vive num único JSON em %APPDATA%\zangado-files\.
 *
 * A gravação é atômica de propósito: escreve num .tmp e renomeia por cima. Se o
 * notebook de operação cair no meio de um salvamento, o arquivo antigo continua
 * íntegro em vez de virar um JSON truncado — e perder o estado no meio do evento
 * é exatamente o cenário que esse autosave existe para evitar.
 */

export function caminhoDoEstado(): string {
  return join(app.getPath('userData'), 'evento-atual.json')
}

/**
 * O schema 1 separava `versoes` de `extras` no apresentador. O 2 usa uma lista
 * unica, com o campo `grupo` dizendo quem e versao de quem. Migrar em vez de
 * descartar: o operador pode ter um evento montado no arquivo antigo.
 */
export function migrarDe1Para2(dados: Record<string, unknown>): EstadoEvento {
  // Devolve um estado ainda sem os campos do schema 3 — normalizar() completa.
  const apresentadores = (dados.apresentadores as Array<Record<string, unknown>>) ?? []
  return {
    ...(dados as unknown as EstadoEvento),
    versaoSchema: 3,
    apresentadores: apresentadores.map((p) => {
      const antigos = [
        ...((p.versoes as Array<Record<string, unknown>>) ?? []),
        ...((p.extras as Array<Record<string, unknown>>) ?? [])
      ]
      const { versoes: _v, extras: _e, ...resto } = p
      return {
        ...resto,
        arquivos: antigos.map((a) => ({
          ...a,
          grupo: String(a.grupo ?? a.nomeArquivo ?? '').toLowerCase()
        }))
      }
    }) as EstadoEvento['apresentadores']
  }
}

/**
 * Garante os campos que schemas antigos nao tinham. Fazer isso no carregamento,
 * e nao em cada leitura, mantem o resto do app livre de `?? padrao`.
 */
export function normalizar(estado: EstadoEvento): EstadoEvento {
  // As portas 8000/8001 nunca existiram no OSCPoint: eram um palpite meu antes
  // de ver a faixa dele. Quem salvou o estado com elas fica com um monitor mudo,
  // entao trocamos pelos valores de fabrica reais.
  const config =
    estado.config?.oscPortaEscuta === 8000 && estado.config?.oscPortaPowerPoint === 8001
      ? { ...estado.config, oscPortaEscuta: 35550, oscPortaPowerPoint: 35551 }
      : estado.config

  return {
    ...estado,
    config,
    versaoSchema: 3,
    preVoos: Object.fromEntries(
      Object.entries(estado.preVoos ?? {}).map(([id, p]) => [id, atualizarPreVoo(p)])
    ),
    apresentadores: (estado.apresentadores ?? []).map((p) => {
      const vistos = new Set<string>()
      return {
        ...p,
        arquivos: (p.arquivos ?? []).map((a) => {
          const grupo = String(a.grupo ?? a.nomeArquivo ?? '').toLowerCase()
          // Sem informacao previa, o primeiro de cada grupo e o que vale:
          // e a versao mais recente, que e o que iria para o palco.
          const primeiroDoGrupo = !vistos.has(grupo)
          vistos.add(grupo)
          return { ...a, grupo, liberado: a.liberado ?? primeiroDoGrupo }
        })
      }
    })
  }
}

export async function carregar(): Promise<EstadoEvento | null> {
  try {
    const bruto = await readFile(caminhoDoEstado(), 'utf8')
    const dados = JSON.parse(bruto) as Record<string, unknown>
    const versao = dados?.versaoSchema
    if (versao === 1) return normalizar(migrarDe1Para2(dados))
    if (versao === 2 || versao === 3) return normalizar(dados as unknown as EstadoEvento)
    return null
  } catch {
    // Sem arquivo, ilegível ou de um schema que não conhecemos: começa limpo.
    return null
  }
}

export async function salvar(estado: EstadoEvento): Promise<void> {
  const destino = caminhoDoEstado()
  const temporario = `${destino}.tmp`
  await mkdir(dirname(destino), { recursive: true })
  await writeFile(temporario, JSON.stringify(estado, null, 2), 'utf8')
  await rename(temporario, destino)
}
