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
