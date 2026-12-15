import type { Arquivo } from './tipos.js'

/**
 * A versão que está valendo no grupo: a liberada. Sem nenhuma liberada o grupo
 * está guardado e a mais nova serve só para exibir. `grupo` vem da mais nova
 * para a mais velha e nunca é vazio.
 */
export function versaoEmUso(grupo: Arquivo[]): Arquivo {
  return grupo.find((a) => a.liberado) ?? grupo[0]
}

/** 1 para a versão mais antiga, `grupo.length` para a mais nova. */
export function posicaoDaVersao(grupo: Arquivo[], arquivo: Arquivo): number {
  return grupo.length - grupo.indexOf(arquivo)
}

/**
 * Quem pode ser "nova versão" do arquivo que está entrando: a versão em uso de
 * cada grupo que tem uma apresentação liberada. Só apresentação pergunta; PDF e
 * afins entram direto, porque várias versões liberadas deles convivem no palco.
 */
export function candidatosDeVersao(arquivos: Arquivo[], entrando: { tipo: Arquivo['tipo'] }): Arquivo[] {
  if (entrando.tipo !== 'apresentacao') return []
  const grupos = new Map<string, Arquivo[]>()
  for (const a of arquivos) {
    const g = grupos.get(a.grupo)
    if (g) g.push(a)
    else grupos.set(a.grupo, [a])
  }
  const candidatos: Arquivo[] = []
  for (const g of grupos.values()) {
    const emUso = versaoEmUso(g)
    if (emUso.liberado && emUso.tipo === entrando.tipo) candidatos.push(emUso)
  }
  return candidatos
}

/**
 * Põe `novo` na frente do grupo de `alvo`, liberado, e guarda as demais versões
 * desse grupo. `nomeNoCollect` fica como está: o nome é novo, então não há
 * colisão, mas só até o mesmo nome chegar de novo (aí passa pelo conflito).
 */
export function comoNovaVersao(arquivos: Arquivo[], novo: Arquivo, alvo: Arquivo): Arquivo[] {
  const entrou: Arquivo = { ...novo, grupo: alvo.grupo, liberado: true }
  const resto = arquivos.map((a) => (a.grupo === alvo.grupo && a.liberado ? { ...a, liberado: false } : a))
  return [entrou, ...resto]
}

/** Libera a versão pedida e guarda as outras do mesmo grupo. Id desconhecido não muda nada. */
export function usarVersao(arquivos: Arquivo[], arquivoId: string): Arquivo[] {
  const escolhida = arquivos.find((a) => a.id === arquivoId)
  if (!escolhida) return arquivos
  return arquivos.map((a) =>
    a.grupo === escolhida.grupo && a.liberado !== (a.id === arquivoId) ? { ...a, liberado: a.id === arquivoId } : a
  )
}

/**
 * A trava de cada versão: liberada vira guardada (o grupo fica guardado);
 * guardada vira a única em uso do grupo. Assim nunca há duas liberadas no
 * mesmo grupo, de nenhum tipo.
 */
export function alternarVersao(arquivos: Arquivo[], arquivoId: string): Arquivo[] {
  const alvo = arquivos.find((a) => a.id === arquivoId)
  if (!alvo) return arquivos
  if (!alvo.liberado) return usarVersao(arquivos, arquivoId)
  return arquivos.map((a) => (a.id === arquivoId ? { ...a, liberado: false } : a))
}
