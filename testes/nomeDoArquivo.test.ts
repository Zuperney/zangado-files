import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lerNomeDoArquivo } from '../src/comum/nomeDoArquivo.ts'

const casos: [string, string, number | null][] = [
  ['Ana Beatriz - 14h20.pptx', 'Ana Beatriz', 860],
  ['14h20 - Ana Beatriz.pptx', 'Ana Beatriz', 860],
  ['Ana Beatriz_14h.pdf', 'Ana Beatriz', 840],
  ['Ana - 1420h.pptx', 'Ana', 860],
  ['Ana - 14-20h.pptx', 'Ana', 860],
  ['14-20h - Ana.pptx', 'Ana', 860],
  ['Ana – 9h05.pptx', 'Ana', 545],
  ['Ana - 14:20.pptx', 'Ana', 860],
  ['Ana - 00h.pptx', 'Ana', 0],
  ['Ana - 23H59.pptx', 'Ana', 1439],
  ['Ana Souza.pptx', 'Ana Souza', null],
  ['Congresso 2026.pptx', 'Congresso 2026', null],
  ['Aula 3 - 25h.pptx', 'Aula 3 - 25h', null],
  ['Ana - 14h60.pptx', 'Ana - 14h60', null],
  ['Turma - 2026.pptx', 'Turma - 2026', null],
  ['14h20.pptx', '14h20', 860],
  ['Aula 1-2h.pptx', 'Aula 1-2h', null],
  ['Ana - 1-2h.pptx', 'Ana - 1-2h', null]
]

for (const [arquivo, nome, inicioMin] of casos) {
  test(`lê nome e horário de "${arquivo}"`, () => {
    assert.deepEqual(lerNomeDoArquivo(arquivo), { nome, inicioMin })
  })
}
