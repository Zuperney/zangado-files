/**
 * Empurra o rundown para dentro do Companion como variáveis customizadas.
 *
 * É o que dá nome dinâmico aos botões: em vez de o operador reescrever o texto
 * de cada tecla quando o rundown muda, o botão mostra `$(internal:custom_
 * zangado_ap_3)` e o Zangado mantém o valor atualizado.
 *
 * Uma limitação confirmada na máquina, não suposta: a API do Companion **só
 * define o valor de uma variável que já existe**. `POST` numa variável não
 * criada devolve 404 e não cria nada. Por isso o app não tenta criar — ele diz
 * quais criar, uma vez, e depois só mantém os valores.
 */

const TEMPO_MS = 1500

/** O que já foi empurrado, para não mandar POST do que não mudou. */
let ultimo = new Map<string, string>()
let avisadoQueNaoExiste = new Set<string>()

export function esquecerVariaveis(): void {
  ultimo = new Map()
  avisadoQueNaoExiste = new Set()
}

export interface ResultadoEmpurrao {
  enviadas: number
  inexistentes: string[]
  erro: string | null
}

async function definirUma(
  base: string,
  nome: string,
  valor: string
): Promise<'ok' | 'inexistente' | 'erro'> {
  const url = `${base.replace(/\/+$/, '')}/api/custom-variable/${encodeURIComponent(nome)}/value?value=${encodeURIComponent(valor)}`
  try {
    const controle = new AbortController()
    const relogio = setTimeout(() => controle.abort(), TEMPO_MS)
    const r = await fetch(url, { method: 'POST', signal: controle.signal })
    clearTimeout(relogio)
    if (r.status === 404) return 'inexistente'
    return r.ok ? 'ok' : 'erro'
  } catch {
    return 'erro'
  }
}

/**
 * Manda só o que mudou. Num rundown de quinze nomes, reempurrar tudo a cada
 * troca de palco seriam dezesseis POST por clique — e o Companion não é um
 * servidor, é um programa de palco rodando na mesma máquina.
 */
export async function empurrar(
  base: string,
  valores: Record<string, string>
): Promise<ResultadoEmpurrao> {
  const inexistentes: string[] = []
  let enviadas = 0
  let erro: string | null = null

  for (const [nome, valor] of Object.entries(valores)) {
    if (ultimo.get(nome) === valor) continue
    const r = await definirUma(base, nome, valor)
    if (r === 'ok') {
      ultimo.set(nome, valor)
      enviadas += 1
      avisadoQueNaoExiste.delete(nome)
    } else if (r === 'inexistente') {
      // Não guardamos no cache: se a variável for criada depois, o próximo
      // empurrão acerta sozinho, sem ninguém reiniciar nada.
      if (!avisadoQueNaoExiste.has(nome)) {
        avisadoQueNaoExiste.add(nome)
        inexistentes.push(nome)
      }
    } else {
      erro = 'O Companion não respondeu.'
      break
    }
  }

  return { enviadas, inexistentes, erro }
}

/** Os nomes que o operador precisa criar no Companion, na ordem em que aparecem. */
export function nomesDeVariaveis(quantosApresentadores: number): string[] {
  const fixas = ['zangado_evento', 'zangado_palco', 'zangado_proximo', 'zangado_cue']
  const porCue = Array.from({ length: quantosApresentadores }, (_, i) => `zangado_ap_${i + 1}`)
  return [...fixas, ...porCue]
}
