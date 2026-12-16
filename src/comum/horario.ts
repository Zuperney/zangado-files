import { ancorarPalco } from './palco.ts'
import type { Palco } from './palco.ts'
import type { Apresentador } from './tipos.js'

export type Mudanca = { id: string; nome: string; de: number; para: number }

/**
 * A lista segue o horário de início. A ordenação é estável (Array.sort é
 * estável): dois com o mesmo horário não trocam de lugar entre si. O palco é
 * guardado como índice, então reancora na pessoa: quem está falando continua
 * falando, com o mesmo relógio de entrada, mesmo que o número dela mude.
 * `de`/`para` são posições 1-based; só entra em `mudaram` quem trocou de número.
 */
export function ordenarPorInicio(
  antes: Apresentador[],
  palco: Palco
): { apresentadores: Apresentador[]; palco: Palco; mudaram: Mudanca[] } {
  const apresentadores = [...antes].sort((a, b) => a.inicioMin - b.inicioMin)
  const mudaram: Mudanca[] = []
  apresentadores.forEach((p, i) => {
    const de = antes.indexOf(p) + 1
    if (de !== i + 1) mudaram.push({ id: p.id, nome: p.nome, de, para: i + 1 })
  })
  return { apresentadores, palco: ancorarPalco(antes, apresentadores, palco), mudaram }
}

export type Conflito = { comNome: string; minutos: number }

/**
 * Quem começa antes de alguém que já estava falando terminar (inclusive no mesmo
 * horário). Compara com o que termina mais tarde entre os anteriores, então uma
 * fala longa aparece contra todos os que ela cobre. É só aviso.
 */
export function conflitosDeHorario(
  lista: Pick<Apresentador, 'id' | 'nome' | 'inicioMin' | 'duracaoMin'>[]
): Map<string, Conflito> {
  const conflitos = new Map<string, Conflito>()
  let fim = -Infinity
  let dono = ''
  for (const p of [...lista].sort((a, b) => a.inicioMin - b.inicioMin)) {
    if (p.inicioMin < fim) conflitos.set(p.id, { comNome: dono, minutos: fim - p.inicioMin })
    if (p.inicioMin + p.duracaoMin > fim) {
      fim = p.inicioMin + p.duracaoMin
      dono = p.nome
    }
  }
  return conflitos
}

export function textoDoConflito(c: Conflito): string {
  return `Começa ${c.minutos} min antes de ${c.comNome || 'quem vem antes'} terminar`
}
