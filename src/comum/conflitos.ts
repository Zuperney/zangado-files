import type { Arquivo } from './tipos.js'
import { versaoEmUso } from './versoes.ts'

/**
 * Separa o que entra direto do que precisa perguntar ao operador. Antes, um
 * único repetido no drop abria o modal e os demais arquivos eram descartados
 * em silêncio; agora só o repetido espera, o resto entra na hora.
 *
 * Conflito é o nome (sem diferenciar maiúsculas) bater com o `grupo` ou com o
 * nome de um arquivo que já está lá: uma nova versão entra no grupo com nome
 * próprio. Dois do mesmo drop com o mesmo nome também
 * conflitam entre si: o primeiro entra livre e o segundo pergunta, senão os
 * dois virariam o mesmo grupo sem ninguém escolher a versão final.
 */
export function separarConflitos<T extends { nomeArquivo: string }>(
  existentes: { grupo: string; nomeArquivo: string }[],
  entrando: T[]
): { livres: T[]; conflitantes: T[] } {
  const vistos = new Set(existentes.flatMap((e) => [e.grupo, e.nomeArquivo.toLowerCase()]))
  const livres: T[] = []
  const conflitantes: T[] = []
  for (const a of entrando) {
    const grupo = a.nomeArquivo.toLowerCase()
    if (vistos.has(grupo)) {
      conflitantes.push(a)
    } else {
      livres.push(a)
      vistos.add(grupo)
    }
  }
  return { livres, conflitantes }
}

/**
 * Com quem o repetido é comparado: entre os arquivos de mesmo nome, o que está
 * no palco (ou o mais novo, se nenhum está). `arquivos` vem do mais novo para o
 * mais velho. Sem nenhum com o nome, vale o grupo.
 */
export function arquivoRepetido(arquivos: Arquivo[], nomeArquivo: string): Arquivo | undefined {
  const nome = nomeArquivo.toLowerCase()
  let iguais = arquivos.filter((a) => a.nomeArquivo.toLowerCase() === nome)
  if (iguais.length === 0) iguais = arquivos.filter((a) => a.grupo === nome)
  return iguais.length > 0 ? versaoEmUso(iguais) : undefined
}

/**
 * Aplica a escolha do modal de conflito. A vencedora fica com o nome original no
 * collect; quem mais disputava esse nome, e a entrante se perder, ganham um
 * `_vN` livre. Manter a que já estava não mexe no palco.
 */
export function resolverRepetido(
  arquivos: Arquivo[],
  chegando: Arquivo,
  existenteId: string,
  manterEntrando: boolean
): Arquivo[] {
  const existente = arquivos.find((a) => a.id === existenteId)
  if (!existente) return arquivos

  const original = chegando.nomeArquivo
  const disputa = original.toLowerCase()
  const base = original.replace(/(\.[^.]+)$/, '')
  const ext = original.slice(base.length)
  const usados = new Set([disputa, ...arquivos.map((a) => a.nomeNoCollect.toLowerCase())])
  let n = arquivos.filter((a) => a.grupo === existente.grupo).length
  const sufixado = (): string => {
    while (usados.has(`${base}_v${n}${ext}`.toLowerCase())) n++
    const nome = `${base}_v${n}${ext}`
    usados.add(nome.toLowerCase())
    return nome
  }

  const antigas = arquivos.map((a) => {
    let nomeNoCollect = a.nomeNoCollect
    if (!manterEntrando && a.id === existenteId) nomeNoCollect = a.nomeArquivo
    else if (nomeNoCollect.toLowerCase() === disputa) nomeNoCollect = sufixado()
    const liberado = manterEntrando && a.grupo === existente.grupo ? false : a.liberado
    // Renomear no destino invalida a cópia anterior.
    const coletadoEm = nomeNoCollect === a.nomeNoCollect ? a.coletadoEm : null
    return { ...a, nomeNoCollect, liberado, coletadoEm }
  })

  const nova: Arquivo = {
    ...chegando,
    // Fica no mesmo grupo do que já estava: são versões da mesma coisa.
    grupo: existente.grupo,
    nomeNoCollect: manterEntrando ? original : sufixado(),
    liberado: manterEntrando
  }
  return [nova, ...antigas]
}

/**
 * Cancelar o modal de conflito (ou clicar fora dele) pula o arquivo atual e
 * toda a fila. Nada some em silêncio: o operador precisa saber quantos ficaram
 * de fora para soltá-los de novo se quiser. No conflito o texto diz que eram
 * repetidos; na pergunta de versão não eram, então não diz.
 */
export function avisoDeCancelamento(restantes: number, motivo: 'repetido' | 'versao'): string {
  if (motivo === 'repetido') {
    return restantes === 1
      ? '1 arquivo repetido não foi trazido.'
      : `${restantes} arquivos repetidos não foram trazidos.`
  }
  return restantes === 1 ? '1 arquivo não foi trazido.' : `${restantes} arquivos não foram trazidos.`
}
