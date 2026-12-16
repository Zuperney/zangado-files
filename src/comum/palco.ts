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

/** Quanto a pessoa já usou: o relógio correndo, se é ela no palco, ou o guardado. */
export function decorridoMs(p: Apresentador, noPalco: boolean, palco: Palco, agoraMs: number): number {
  const inicio = noPalco && palco.entrouEm ? Date.parse(palco.entrouEm) : NaN
  return Number.isNaN(inicio) ? (p.usadoMs ?? 0) : Math.max(0, agoraMs - inicio)
}

/**
 * Passa o palco: guarda o tempo de quem sai e põe quem entra com o relógio
 * atrasado pelo que já usou. Assim `entrouEm` continua sendo a única conta, e o
 * painel do backstage mostra o mesmo que o app sem saber de nada disso.
 */
export function trocarPalco(
  apresentadores: Apresentador[],
  palco: Palco,
  novoIndice: number,
  agoraMs: number
): { apresentadores: Apresentador[]; palco: Palco } {
  if (!apresentadores[novoIndice]) return { apresentadores, palco }
  const guardados = apresentadores.map((p, i) =>
    i === palco.indice && palco.entrouEm
      ? { ...p, usadoMs: decorridoMs(p, true, palco, agoraMs) }
      : p
  )
  const entrouEm = new Date(agoraMs - (guardados[novoIndice].usadoMs ?? 0)).toISOString()
  return { apresentadores: guardados, palco: { indice: novoIndice, entrouEm } }
}

/** Evento do começo: ninguém usou tempo, palco no primeiro e relógio parado. */
export function zerarTempos(apresentadores: Apresentador[]): {
  apresentadores: Apresentador[]
  palco: { indice: 0; entrouEm: null }
} {
  return {
    apresentadores: apresentadores.map(({ usadoMs: _, ...p }) => p),
    palco: { indice: 0, entrouEm: null }
  }
}

/**
 * Tira da lista. Quem sai falando leva o tempo junto, para o "Desfazer"
 * devolver; quem assume o lugar não herda nada.
 */
export function removerDaLista(
  antes: Apresentador[],
  palco: Palco,
  indice: number,
  agoraMs: number
): { restantes: Apresentador[]; removido: Apresentador; palco: Palco } {
  const alvo = antes[indice]
  const removido =
    indice === palco.indice && palco.entrouEm
      ? { ...alvo, usadoMs: decorridoMs(alvo, true, palco, agoraMs) }
      : alvo
  const restantes = antes.filter((p) => p.id !== alvo.id)
  return { restantes, removido, palco: ancorarPalco(antes, restantes, palco) }
}
