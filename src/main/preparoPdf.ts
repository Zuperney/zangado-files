/**
 * PDF preparado: as páginas viram imagens antes do show.
 *
 * Aqui ficam a chave e a pasta de cada preparo, a fila (uma página por vez,
 * com prioridade e pausa) e a limpeza do cache. Quem desenha a página é quem
 * cria o preparador (`desenhar`): este módulo não importa `electron`, e assim
 * os testes rodam no Node puro.
 *
 * No disco, `<pasta>/<chave>/<n>.jpg` e, só quando o PDF inteiro terminou,
 * `estado.json` com o total e os avisos. As imagens aparecem por renomeação:
 * quem existe está inteira.
 *
 * Falha não é repetida à toa (`pedir` vem a cada clique): o PDF que não deu
 * espera 5 minutos (e é repetido no máximo 2 vezes), e as páginas que falharam num PDF terminado só são tentadas
 * de novo quando o app abre outra vez.
 */

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { EstadoPreparo } from '../comum/tipos.js'

/** Passou disso, saem os preparos antigos que não são do pedido atual. */
export const LIMITE_CACHE_BYTES = 2 * 1024 ** 3
/** Respiro entre uma página e outra, para não competir com o show. */
export const PAUSA_ENTRE_PAGINAS_MS = 100
/** PDF que não deu por prazo, janela ou disco só é tentado de novo depois disto. */
export const ESPERA_APOS_FALHA_MS = 5 * 60_000
/** Depois de tantas repetições sem dar certo, só com o arquivo trocado ou o app reaberto. */
const REPETICOES_APOS_FALHA = 2

/** Só pastas com cara de chave são apagadas na limpeza. */
const NOME_DE_CHAVE = /^[0-9a-f]{40}$/

type Tela = { largura: number; altura: number }
type Aviso = EstadoPreparo['avisos'][number]
type Desenhada = { jpeg: Buffer; total: number; imagemFalhou: boolean } | { erro: 'senha' | 'falha' | 'prazo' }

export interface OpcoesPreparador {
  /** Raiz do cache (`userData/paginas`). */
  pasta: string
  /** Data de modificação e tamanho; `null` se o arquivo não está lá. */
  assinatura(caminho: string): Promise<string | null>
  /** Desenha uma página no tamanho da tela. O prazo por página é de quem desenha. */
  desenhar(caminho: string, pagina: number, largura: number, altura: number): Promise<Desenhada>
  /** Fecha o documento aberto na janela: acabou a fila, ou o próximo é outro. */
  encerrarDocumento(): void
  espera(ms: number): Promise<void>
  agora(): number
  aoMudar(): void
  limiteBytes?: number
}

export interface Preparador {
  /**
   * A lista do que deve estar preparado, na ordem; `prioridade` passa na frente.
   * Termina quando a fila esvazia, e nunca rejeita.
   */
  pedir(caminhos: string[], prioridade: string | null, tela: Tela): Promise<void>
  /** Por caminho. */
  estados(): Map<string, EstadoPreparo>
  /** A pasta das imagens desta versão do arquivo, mesmo pela metade, ou `null`. */
  pastaPronta(caminho: string, assinatura: string, tela: Tela): string | null
  /** Segura a próxima página por `ms`. */
  pausar(ms: number): void
  encerrar(): void
}

export function chaveDoPreparo(caminho: string, assinatura: string, largura: number, altura: number): string {
  return createHash('sha1').update(`${caminho}\n${assinatura}\n${largura}x${altura}`).digest('hex')
}

/** Um PDF do pedido atual e até onde o preparo dele chegou. */
interface Entrada {
  caminho: string
  assinatura: string | null
  tela: Tela
  chave: string
  situacao: EstadoPreparo['situacao']
  /** Próxima página ainda não passada. */
  proxima: number
  /** Páginas que falharam numa sessão anterior e vão ser tentadas de novo. */
  refazer: number[]
  total: number
  avisos: Aviso[]
}

/** O `estado.json` de um preparo terminado e com as imagens no lugar, ou `null`. */
function lerPronto(dir: string): { total: number; avisos: Aviso[] } | null {
  try {
    const { total, avisos } = JSON.parse(readFileSync(join(dir, 'estado.json'), 'utf8')) as Record<string, unknown>
    if (typeof total !== 'number' || !Number.isInteger(total) || total < 1 || !Array.isArray(avisos)) return null
    const lista = avisos as Aviso[]
    const falhas = new Set(lista.filter((a) => a.motivo === 'falha').map((a) => a.pagina))
    for (let n = 1; n <= total; n++) {
      if (!falhas.has(n) && !existsSync(join(dir, `${n}.jpg`))) return null
    }
    return { total, avisos: lista }
  } catch {
    return null
  }
}

export function criarPreparador(op: OpcoesPreparador): Preparador {
  let entradas = new Map<string, Entrada>()
  let prioridade: string | null = null
  let pedidos = 0
  let pausaAte = 0
  let encerrado = false
  let rodando: Promise<void> | null = null
  /** Chave do documento que a janela tem aberto. */
  let aberto: string | null = null
  /** Há o que conferir no limite de disco: ao abrir o app e depois de gravar. */
  let porLimpar = true
  /** Por chave, o que não deu nesta sessão. `definitivo`: só muda se o arquivo mudar. */
  const falhas = new Map<string, { quando: number; vezes: number; definitivo: boolean }>()
  /** Chaves cujo `estado.json` foi gravado nesta sessão: as falhas dele já foram tentadas. */
  const gravadas = new Set<string>()
  /** Por caminho, a última assinatura lida e a chave dela. */
  const vistos = new Map<string, { assinatura: string; chave: string }>()

  const avisar = (): void => {
    try {
      op.aoMudar()
    } catch {
      // Quem escuta não derruba a fila.
    }
  }

  const soltar = (): void => {
    if (aberto === null) return
    aberto = null
    try {
      op.encerrarDocumento()
    } catch {
      // Janela que já se foi.
    }
  }

  const apagar = (chave: string): Promise<void> =>
    rm(join(op.pasta, chave), { recursive: true, force: true }).catch(() => undefined)

  const assinaturaDe = async (caminho: string): Promise<string | null> => {
    try {
      return await op.assinatura(caminho)
    } catch {
      return null
    }
  }

  /** A entrada ainda está no pedido atual? */
  const vale = (e: Entrada): boolean => !encerrado && entradas.get(e.caminho) === e

  const falta = (e: Entrada): boolean => e.situacao === 'na-fila' || e.situacao === 'preparando'

  /**
   * A pasta da versão anterior, se o arquivo agora é outro. Sem assinatura (o
   * arquivo sumiu por um momento, um antivírus segurando) nada se apaga.
   */
  function versaoVelha(caminho: string, assinatura: string | null): string | null {
    const antes = vistos.get(caminho)
    return assinatura !== null && antes && antes.assinatura !== assinatura ? antes.chave : null
  }

  function novaEntrada(caminho: string, assinatura: string | null, tela: Tela): Entrada {
    const base = { caminho, assinatura, tela, proxima: 1, refazer: [], total: 0, avisos: [] }
    if (assinatura === null) return { ...base, chave: vistos.get(caminho)?.chave ?? '', situacao: 'sem-preparo' }
    const chave = chaveDoPreparo(caminho, assinatura, tela.largura, tela.altura)
    vistos.set(caminho, { assinatura, chave })
    const falha = falhas.get(chave)
    if (falha && (falha.definitivo || op.agora() - falha.quando < ESPERA_APOS_FALHA_MS)) {
      return { ...base, chave, situacao: 'sem-preparo' }
    }
    const pronto = lerPronto(join(op.pasta, chave))
    if (!pronto) return { ...base, chave, situacao: 'na-fila' }
    const { total, avisos } = pronto
    const refazer = gravadas.has(chave) ? [] : avisos.filter((a) => a.motivo === 'falha').map((a) => a.pagina)
    return {
      ...base,
      chave,
      situacao: refazer.length ? 'na-fila' : 'pronto',
      proxima: total + 1,
      refazer,
      total,
      avisos
    }
  }

  function escolher(): Entrada | undefined {
    const primeira = prioridade === null ? undefined : entradas.get(prioridade)
    if (primeira && falta(primeira)) return primeira
    return [...entradas.values()].find(falta)
  }

  function desistir(e: Entrada, definitivo: boolean): void {
    e.situacao = 'sem-preparo'
    const vezes = (falhas.get(e.chave)?.vezes ?? 0) + 1
    falhas.set(e.chave, { quando: op.agora(), vezes, definitivo: definitivo || vezes > REPETICOES_APOS_FALHA })
    avisar()
  }

  /**
   * O arquivo continua o mesmo? Se mudou (copiado por cima, apagado), joga fora
   * o que foi feito e a entrada recomeça com a versão nova.
   */
  async function confere(e: Entrada): Promise<boolean> {
    const atual = await assinaturaDe(e.caminho)
    if (!vale(e)) return false
    if (atual === e.assinatura) return true
    const velha = versaoVelha(e.caminho, atual)
    if (velha) await apagar(velha)
    if (!vale(e)) return false
    Object.assign(e, novaEntrada(e.caminho, atual, e.tela))
    avisar()
    return false
  }

  async function prepararPagina(e: Entrada): Promise<void> {
    if (!(await confere(e))) return
    if (aberto !== e.chave) soltar()
    aberto = e.chave

    const n = e.refazer[0] ?? e.proxima
    // Janela que caiu não é defeito do PDF: conta como prazo.
    let r: Desenhada
    try {
      r = await op.desenhar(e.caminho, n, e.tela.largura, e.tela.altura)
    } catch {
      r = { erro: 'prazo' }
    }
    // Também depois: o arquivo pode ter mudado enquanto a página era desenhada.
    if (!vale(e) || !(await confere(e))) return

    const dir = join(op.pasta, e.chave)
    try {
      let aviso: Aviso['motivo'] | null = null
      if ('erro' in r) {
        // Sem a primeira página não há total: não há o que preparar.
        if (r.erro === 'senha' || e.total === 0 && n === 1) return desistir(e, r.erro !== 'prazo')
        aviso = 'falha'
      } else {
        if (e.total === 0) e.total = r.total
        porLimpar = true
        await mkdir(dir, { recursive: true })
        const temporario = join(dir, `${n}.tmp`)
        await writeFile(temporario, r.jpeg)
        await rename(temporario, join(dir, `${n}.jpg`))
        if (!vale(e)) return
        if (r.imagemFalhou) aviso = 'imagem'
      }
      e.avisos = e.avisos.filter((a) => a.pagina !== n)
      if (aviso) e.avisos.push({ pagina: n, motivo: aviso })
      e.avisos.sort((a, b) => a.pagina - b.pagina)
      if (e.refazer.length) e.refazer.shift()
      else e.proxima = n + 1
      if (!e.refazer.length && e.proxima > e.total) {
        // Síncrono: não há como `encerrar` entrar no meio.
        const temporario = join(dir, 'estado.tmp')
        writeFileSync(temporario, JSON.stringify({ total: e.total, avisos: e.avisos }))
        renameSync(temporario, join(dir, 'estado.json'))
        gravadas.add(e.chave)
        e.situacao = 'pronto'
      }
      avisar()
    } catch {
      // Disco cheio ou pasta sem escrita: o telão desenha na hora.
      await rm(join(dir, `${n}.tmp`), { force: true }).catch(() => undefined)
      desistir(e, false)
    }
  }

  /** Acima do limite, apaga da mais antiga para a mais nova o que não é do pedido atual. */
  async function limpar(): Promise<void> {
    try {
      const pastas: { nome: string; bytes: number; quando: number }[] = []
      for (const item of await readdir(op.pasta, { withFileTypes: true })) {
        if (!item.isDirectory() || !NOME_DE_CHAVE.test(item.name)) continue
        const dir = join(op.pasta, item.name)
        let bytes = 0
        for (const arquivo of await readdir(dir)) bytes += (await stat(join(dir, arquivo))).size
        pastas.push({ nome: item.name, bytes, quando: (await stat(dir)).mtimeMs })
      }
      let soma = pastas.reduce((s, p) => s + p.bytes, 0)
      const limite = op.limiteBytes ?? LIMITE_CACHE_BYTES
      for (const p of pastas.sort((a, b) => a.quando - b.quando)) {
        if (soma <= limite) break
        if ([...entradas.values()].some((e) => e.chave === p.nome)) continue
        await apagar(p.nome)
        soma -= p.bytes
      }
    } catch {
      // Cache que ainda não existe, ou que não dá para ler: fica como está.
    }
  }

  async function trabalhar(): Promise<void> {
    try {
      while (!encerrado) {
        if (op.agora() < pausaAte) {
          await op.espera(pausaAte - op.agora())
          continue
        }
        const e = escolher()
        if (!e) {
          soltar()
          if (!porLimpar) break
          porLimpar = false
          await limpar()
          continue
        }
        if (e.situacao !== 'preparando') {
          for (const outra of entradas.values()) if (outra.situacao === 'preparando') outra.situacao = 'na-fila'
          e.situacao = 'preparando'
          avisar()
        }
        await prepararPagina(e)
        if (!encerrado && escolher()) await op.espera(PAUSA_ENTRE_PAGINAS_MS)
      }
    } catch {
      // Imprevisto: larga a janela; o próximo pedido retoma a fila.
      soltar()
    } finally {
      // Sem `await` depois da última olhada na fila: um pedido novo não se perde.
      rodando = null
    }
  }

  return {
    async pedir(caminhos, primeiro, tela) {
      if (encerrado) return
      const meu = ++pedidos
      prioridade = primeiro
      const assinaturas = await Promise.all(caminhos.map(assinaturaDe))
      if (encerrado) return
      // Chegou um pedido mais novo enquanto lia o disco: vale o dele.
      if (meu !== pedidos) return rodando ?? undefined

      const novas = new Map<string, Entrada>()
      const velhas: string[] = []
      caminhos.forEach((caminho, i) => {
        const assinatura = assinaturas[i]
        const antes = entradas.get(caminho)
        const mesma =
          antes &&
          assinatura !== null &&
          antes.assinatura === assinatura &&
          antes.tela.largura === tela.largura &&
          antes.tela.altura === tela.altura
        // Do pronto só se confere o estado.json (cache apagado); as imagens, ao abrir o app.
        if (mesma && (falta(antes) || (antes.situacao === 'pronto' && existsSync(join(op.pasta, antes.chave, 'estado.json'))))) {
          novas.set(caminho, antes)
          return
        }
        const velha = versaoVelha(caminho, assinatura)
        if (velha) velhas.push(velha)
        novas.set(caminho, novaEntrada(caminho, assinatura, { ...tela }))
      })
      entradas = novas
      avisar()
      await Promise.all(velhas.map(apagar))
      rodando ??= Promise.resolve().then(trabalhar)
      return rodando
    },

    estados() {
      return new Map(
        [...entradas.values()].map((e) => [
          e.caminho,
          { situacao: e.situacao, feitas: e.proxima - 1, total: e.total, avisos: [...e.avisos] }
        ])
      )
    },

    pastaPronta(caminho, assinatura, tela) {
      const dir = join(op.pasta, chaveDoPreparo(caminho, assinatura, tela.largura, tela.altura))
      try {
        return statSync(dir).isDirectory() ? dir : null
      } catch {
        return null
      }
    },

    pausar(ms) {
      pausaAte = Math.max(pausaAte, op.agora() + ms)
    },

    encerrar() {
      encerrado = true
      soltar()
    }
  }
}
