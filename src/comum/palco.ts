import type { Apresentador } from './tipos.js'

export type Palco = { indice: number; entrouEm: string | null }

/**
 * O palco é guardado como índice (formato salvo, não muda), mas quem manda é
 * a pessoa. Remover ou reordenar mexe nos índices; sem reancorar, o palco
 * "pularia" para outro apresentador sem ninguém ter chamado.
 *
 * Se a pessoa continua na lista, o palco a segue e o relógio de entrada vale.
 * Se saiu, o palco fica na posição dela (agora de quem tomou o lugar), presa
 * ao fim da lista, e o relógio zera: o tempo de quem saiu não é do novo.
 */
export function ancorarPalco(antes: Apresentador[], depois: Apresentador[], palco: Palco): Palco {
  if (depois.length === 0) return { indice: 0, entrouEm: null }

  const idNoPalco = antes[palco.indice]?.id
  const novo = idNoPalco === undefined ? -1 : depois.findIndex((p) => p.id === idNoPalco)
  if (novo >= 0) return { indice: novo, entrouEm: palco.entrouEm }

  return { indice: Math.min(palco.indice, depois.length - 1), entrouEm: null }
}

/** Cópia com o item na posição; índice fora da lista é limitado às pontas. */
export function inserirNaPosicao<T>(lista: T[], item: T, indice: number): T[] {
  const i = Math.max(0, Math.min(indice, lista.length))
  return [...lista.slice(0, i), item, ...lista.slice(i)]
}
