import { copyFile, mkdir, readdir, rename, stat, unlink, utimes } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import type {
  Apresentador,
  Arquivo,
  EstadoEvento,
  EstadoNoCollect,
  ResultadoArquivo,
  ResultadoCollect
} from '../../comum/tipos.js'

/**
 * O Collect não é "copiar arquivos". É reconciliar a pasta do evento com o
 * estado do app — e fazer isso quantas vezes for preciso durante o dia, porque
 * versão nova chega depois do ensaio, nome de apresentador é corrigido, e
 * arquivo é substituído em cima da hora.
 */

const PROIBIDOS = /[<>:"/\\|?*]/g
const RESERVADOS = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i

/** O Windows recusa uma lista de caracteres e de nomes em pastas. */
export function nomeSeguro(bruto: string, reserva: string): string {
  // Caracteres de controle saem por codepoint, nao por regex: um NUL
  // literal dentro do fonte e fragil e parece corrupcao para quem le depois.
  const semControle = Array.from(bruto ?? '')
    .filter((c) => c.charCodeAt(0) >= 32)
    .join('')
  let n = semControle.replace(PROIBIDOS, '-').trim()
  // Ponto ou espaço no fim some silenciosamente no Windows e vira outra pasta.
  n = n.replace(/[. ]+$/, '')
  if (!n) return reserva
  if (RESERVADOS.test(n)) return `${n}_`
  return n.length > 120 ? n.slice(0, 120).trim() : n
}

interface ItemPlano {
  arquivo: Arquivo
  apresentador: Apresentador
  pasta: string
  destino: string
  nomeFinal: string
}

interface Plano {
  raizEvento: string
  itens: ItemPlano[]
  /** Pastas que o plano usa, em minúsculas (o Windows não distingue) — tudo fora disso, na raiz do evento, é órfão. */
  pastasEsperadas: Set<string>
}

/** O mesmo arquivo de origem, não só o mesmo nome. */
function mesmoArquivo(a: Arquivo, b: Arquivo): boolean {
  return (
    a.origem.toLowerCase() === b.origem.toLowerCase() && a.tamanho === b.tamanho && a.mtime === b.mtime
  )
}

export function planejar(estado: EstadoEvento): Plano {
  const raizEvento = join(
    estado.config.dirCollect,
    nomeSeguro(estado.evento.nome, 'Evento sem nome')
  )

  const itens: ItemPlano[] = []
  const pastasEsperadas = new Set<string>()
  // Quem tem o mesmo nome (maiúsculas à parte) fica na mesma pasta: em geral é a
  // mesma pessoa falando duas vezes. A grafia que vale é a da primeira.
  const grafia = new Map<string, string>()
  // O que já ocupa cada nome dentro de cada pasta, para dois arquivos diferentes
  // de mesmo nome não se sobrescreverem.
  const ocupados = new Map<string, Map<string, Arquivo>>()

  estado.apresentadores.forEach((p, i) => {
    const bruto = nomeSeguro(p.nome, `Apresentador ${String(i + 1).padStart(2, '0')}`)
    const chave = bruto.toLowerCase()
    if (!grafia.has(chave)) grafia.set(chave, bruto)
    const pastaNome = grafia.get(chave)!
    const pasta = join(raizEvento, pastaNome)
    pastasEsperadas.add(chave)
    const nomes = ocupados.get(chave) ?? new Map<string, Arquivo>()
    ocupados.set(chave, nomes)

    for (const arquivo of p.arquivos) {
      const desejado = arquivo.nomeNoCollect || arquivo.nomeArquivo
      const ext = extname(desejado)
      const base = desejado.slice(0, desejado.length - ext.length)
      let nomeFinal = desejado
      for (let n = 2; ; n++) {
        const dono = nomes.get(nomeFinal.toLowerCase())
        if (!dono) {
          nomes.set(nomeFinal.toLowerCase(), arquivo)
          break
        }
        if (mesmoArquivo(dono, arquivo)) break
        nomeFinal = `${base}_${n}${ext}`
      }
      itens.push({ arquivo, apresentador: p, pasta, destino: join(pasta, nomeFinal), nomeFinal })
    }
  })

  return { raizEvento, itens, pastasEsperadas }
}

/**
 * Tira a "marca da web" do arquivo copiado.
 *
 * Todo arquivo baixado ou recebido por e-mail ganha um fluxo alternativo
 * `Zone.Identifier` no NTFS. O PowerPoint ve essa marca e abre o arquivo em
 * Modo de Exibicao Protegido — um processo isolado que NAO expoe a apresentacao
 * ao modelo de objetos. Na pratica: o OSCPoint responde "(none)", o monitor
 * mostra slide 0, e o operador nao faz ideia do porque.
 *
 * Como o collect ja esta copiando o arquivo para uma pasta que o operador
 * controla, tirar a marca aqui e o momento certo. Falhar nao e problema: o
 * arquivo continua valido, so abre protegido.
 */
async function tirarMarcaDaWeb(destino: string): Promise<void> {
  try {
    await unlink(`${destino}:Zone.Identifier`)
  } catch {
    /* nao tinha marca, ou o sistema de arquivos nao tem fluxos alternativos */
  }
}

/** Tolerância no mtime: sistemas de arquivo diferentes arredondam diferente. */
const TOLERANCIA_MS = 2000

async function estaIgual(destino: string, arquivo: Arquivo): Promise<boolean> {
  try {
    const info = await stat(destino)
    if (info.size !== arquivo.tamanho) return false
    const alvo = new Date(arquivo.mtime).getTime()
    return Math.abs(info.mtimeMs - alvo) <= TOLERANCIA_MS
  } catch {
    return false
  }
}

/**
 * Não basta confiar no nosso próprio `coletadoEm`: o operador pode ter mexido na
 * pasta pela mão, apagado algo ou trocado um arquivo por fora. A auditoria olha
 * o disco e é ela que decide quem está "fora do collect".
 */
export async function auditar(estado: EstadoEvento): Promise<EstadoNoCollect[]> {
  if (!estado.config.dirCollect.trim()) return []
  const plano = planejar(estado)
  const saida: EstadoNoCollect[] = []

  for (const item of plano.itens) {
    let presente = false
    try {
      const info = await stat(item.destino)
      presente = info.isFile()
    } catch {
      presente = false
    }
    saida.push({
      arquivoId: item.arquivo.id,
      destino: item.destino,
      presente,
      integro: presente ? await estaIgual(item.destino, item.arquivo) : false
    })
  }

  return saida
}

function mensagemDeErro(e: unknown, origem: string): string {
  const codigo = (e as NodeJS.ErrnoException)?.code
  if (codigo === 'EBUSY' || codigo === 'EPERM') {
    return 'Arquivo em uso — feche o PowerPoint (ou quem estiver com ele aberto) e rode de novo'
  }
  if (codigo === 'ENOENT') return `A origem sumiu: ${origem}`
  if (codigo === 'ENOSPC') return 'Sem espaço em disco no destino'
  if (codigo === 'EACCES') return 'Sem permissão de escrita no destino'
  return e instanceof Error ? e.message : 'Falha desconhecida ao copiar'
}

/**
 * No modo completo, o que sobrou da estrutura não é apagado: vai para
 * `_removidos/<carimbo>/`. Apagar arquivo de palestrante no meio de um evento é
 * irreversível, e o ganho de "limpar de vez" não paga o risco.
 */
async function aposentarOrfaos(plano: Plano): Promise<string[]> {
  const aposentados: string[] = []
  const carimbo = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const quarentena = join(plano.raizEvento, '_removidos', carimbo)

  const mover = async (de: string, nome: string): Promise<void> => {
    await mkdir(quarentena, { recursive: true })
    await rename(de, join(quarentena, nome))
    aposentados.push(de)
  }

  let pastas: string[]
  try {
    const entradas = await readdir(plano.raizEvento, { withFileTypes: true })
    pastas = entradas.filter((e) => e.isDirectory()).map((e) => e.name)
  } catch {
    return aposentados
  }

  for (const nome of pastas) {
    if (nome === '_removidos') continue
    if (!plano.pastasEsperadas.has(nome.toLowerCase())) {
      // Pasta inteira sem dono — típico de apresentador renomeado ou removido.
      try {
        await mover(join(plano.raizEvento, nome), nome)
      } catch {
        /* se não der para mover, deixa quieto: nada é perdido */
      }
      continue
    }

    const esperados = new Set(
      plano.itens
        .filter((i) => basename(i.pasta).toLowerCase() === nome.toLowerCase())
        .map((i) => i.nomeFinal.toLowerCase())
    )

    try {
      const dentro = await readdir(join(plano.raizEvento, nome), { withFileTypes: true })
      for (const entrada of dentro) {
        if (!entrada.isFile()) continue
        if (esperados.has(entrada.name.toLowerCase())) continue
        try {
          await mover(join(plano.raizEvento, nome, entrada.name), `${nome} - ${entrada.name}`)
        } catch {
          /* idem */
        }
      }
    } catch {
      /* pasta ilegível: segue o baile */
    }
  }

  return aposentados
}

/**
 * Um arquivo diferente ocupa o lugar do que vai chegar: o de agora vai para
 * `_removidos` em vez de ser sobrescrito. Se a origem dele já foi embora (o pen
 * drive do palestrante), esta é a única cópia que existe.
 */
async function guardarAntigo(plano: Plano, item: ItemPlano): Promise<void> {
  const carimbo = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const quarentena = join(plano.raizEvento, '_removidos', carimbo)
  await mkdir(quarentena, { recursive: true })
  const ext = extname(item.nomeFinal)
  const base = `${basename(item.pasta)} - ${item.nomeFinal.slice(0, item.nomeFinal.length - ext.length)}`
  let alvo = join(quarentena, base + ext)
  for (let n = 2; await stat(alvo).then(() => true, () => false); n++) alvo = join(quarentena, `${base} (${n})${ext}`)
  await rename(item.destino, alvo)
}

export async function coletar(estado: EstadoEvento): Promise<ResultadoCollect> {
  const comecou = Date.now()
  const vazio: ResultadoCollect = {
    raizEvento: '',
    resultados: [],
    aposentados: [],
    copiados: 0,
    mantidos: 0,
    falhas: 0,
    duracaoMs: 0
  }

  if (!estado.config.dirCollect.trim()) {
    return { ...vazio, erroGeral: 'Defina o diretório de collect em Configurações.' }
  }

  // A interface ja barra, mas o motor tambem recusa: um evento sem nome jogaria
  // os apresentadores numa pasta generica junto com os de todos os outros dias.
  if (!estado.evento.nome.trim()) {
    return { ...vazio, erroGeral: 'O evento precisa de um nome antes do Collect.' }
  }

  const plano = planejar(estado)
  const completo = estado.config.modoCollect === 'completo'
  const resultados: ResultadoArquivo[] = []

  try {
    await mkdir(plano.raizEvento, { recursive: true })
  } catch (e) {
    return {
      ...vazio,
      raizEvento: plano.raizEvento,
      erroGeral: `Não foi possível criar a pasta do evento: ${mensagemDeErro(e, plano.raizEvento)}`,
      duracaoMs: Date.now() - comecou
    }
  }

  for (const item of plano.itens) {
    const base = {
      arquivoId: item.arquivo.id,
      apresentador: item.apresentador.nome,
      nomeArquivo: item.arquivo.nomeArquivo,
      destino: item.destino
    }

    try {
      // No modo incremental, arquivo idêntico no destino não é recopiado. Num
      // deck de 90 MB isso é a diferença entre um clique instantâneo e uma
      // espera no meio do evento.
      if (!completo && (await estaIgual(item.destino, item.arquivo))) {
        resultados.push({ ...base, acao: 'mantido' })
        continue
      }

      const jaExistia = await stat(item.destino).then(
        () => true,
        () => false
      )

      await mkdir(item.pasta, { recursive: true })
      if (jaExistia && !(await estaIgual(item.destino, item.arquivo))) await guardarAntigo(plano, item)
      await copyFile(item.arquivo.origem, item.destino)

      // Antes do utimes: remover o fluxo alternativo mexe na data de escrita.
      await tirarMarcaDaWeb(item.destino)

      // Preserva o mtime da origem para a auditoria conseguir comparar depois,
      // mesmo que o pen drive do palestrante já tenha ido embora.
      const quando = new Date(item.arquivo.mtime)
      if (!Number.isNaN(quando.getTime())) {
        try {
          await utimes(item.destino, quando, quando)
        } catch {
          /* alguns sistemas de arquivo recusam: não é motivo para falhar */
        }
      }

      resultados.push({ ...base, acao: jaExistia ? 'atualizado' : 'copiado' })
    } catch (e) {
      resultados.push({ ...base, acao: 'falhou', erro: mensagemDeErro(e, item.arquivo.origem) })
    }
  }

  const aposentados = completo ? await aposentarOrfaos(plano) : []

  return {
    raizEvento: plano.raizEvento,
    resultados,
    aposentados,
    copiados: resultados.filter((r) => r.acao === 'copiado' || r.acao === 'atualizado').length,
    mantidos: resultados.filter((r) => r.acao === 'mantido').length,
    falhas: resultados.filter((r) => r.acao === 'falhou').length,
    duracaoMs: Date.now() - comecou
  }
}

/** O arquivo e onde a cópia dele fica no collect (existindo ou não). */
export function itemDoPlano(
  estado: EstadoEvento,
  arquivoId: string
): { arquivo: Arquivo; destino: string } | undefined {
  return planejar(estado).itens.find((i) => i.arquivo.id === arquivoId)
}

/**
 * O caminho por onde o arquivo deve ser aberto no dia do evento.
 *
 * Sempre a cópia do collect quando ela existe, nunca a origem. A origem é o pen
 * drive do palestrante, a pasta de downloads, o anexo do e-mail — e é justamente
 * ela que carrega a marca da web que joga o PowerPoint no Modo de Exibição
 * Protegido, onde o OSC não enxerga nada. Tirar a marca na cópia não adianta
 * nada se o botão do operador continua abrindo o original.
 */
export async function caminhoDeAbertura(
  estado: EstadoEvento,
  arquivoId: string
): Promise<string> {
  const item = itemDoPlano(estado, arquivoId)
  if (!item) return ''
  try {
    // A cópia só vale se é deste arquivo: um de mesmo nome que chegou depois e
    // ainda não foi copiado deixaria a cópia do anterior no lugar.
    if ((await stat(item.destino)).isFile() && (item.arquivo.coletadoEm || (await estaIgual(item.destino, item.arquivo)))) {
      return item.destino
    }
  } catch {
    /* ainda não coletado, ou alguém mexeu na pasta */
  }
  return item.arquivo.origem
}

export function raizDoEvento(estado: EstadoEvento): string {
  return planejar(estado).raizEvento
}
