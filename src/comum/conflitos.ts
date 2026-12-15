/**
 * Separa o que entra direto do que precisa perguntar ao operador. Antes, um
 * único repetido no drop abria o modal e os demais arquivos eram descartados
 * em silêncio; agora só o repetido espera, o resto entra na hora.
 *
 * Conflito é o nome (sem diferenciar maiúsculas) bater com o `grupo` de um
 * arquivo que já está lá. Dois do mesmo drop com o mesmo nome também
 * conflitam entre si: o primeiro entra livre e o segundo pergunta, senão os
 * dois virariam o mesmo grupo sem ninguém escolher a versão final.
 */
export function separarConflitos<T extends { nomeArquivo: string }>(
  existentes: { grupo: string }[],
  entrando: T[]
): { livres: T[]; conflitantes: T[] } {
  const vistos = new Set(existentes.map((e) => e.grupo))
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
