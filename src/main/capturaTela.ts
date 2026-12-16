/**
 * O slide ao vivo: uma foto pequena do que a plateia está vendo, para a tela de
 * Operação.
 *
 * Duas fontes, nesta ordem:
 *   1. o visor do app (PDF e imagem), quando está aberto — foto da própria
 *      janela, que é exatamente o que vai para o telão;
 *   2. senão, a outra tela (o PowerPoint em apresentação, por exemplo), pelo
 *      capturador de tela do sistema.
 *
 * A tela onde está a janela do operador nunca é a escolhida: com um monitor só
 * a resposta é "uma-tela", e a interface diz isso em vez de mostrar o próprio
 * rundown dentro do rundown — ou, pior, um e-mail aberto do lado.
 *
 * Nada vai para o disco: a foto sai daqui como data URL JPEG e morre na tela.
 *
 * O módulo não importa `electron`: as telas, o visor e o capturador vêm por
 * parâmetro, e assim os testes rodam no Node puro.
 */

export type QuadroAoVivo = { url: string } | { motivo: 'uma-tela' | 'falha' }

export interface TelaConhecida {
  id: number
  principal: boolean
}

/** Largura e altura máximas do quadro: baixa resolução de propósito. */
export const LARGURA_DO_QUADRO = 480
export const ALTURA_DO_QUADRO = 270
/** No máximo 2 quadros por segundo, venha o pedido de onde vier. */
export const INTERVALO_MINIMO_MS = 500

/**
 * A tela do público: qualquer uma que não seja a do operador, de preferência a
 * secundária (é onde o visor abre). Uma tela só, ou nenhuma além da do
 * operador, dá `null`.
 */
export function escolherTela(telas: TelaConhecida[], janelaId: number): number | null {
  const outras = telas.filter((t) => t.id !== janelaId)
  if (outras.length === 0 || telas.length < 2) return null
  return (outras.find((t) => !t.principal) ?? outras[0]).id
}

export interface DependenciasDaCaptura {
  /** Data URL do visor, se ele estiver aberto; `null` se não estiver. */
  quadroDoVisor(): Promise<string | null>
  /** Todas as telas conectadas agora. */
  telas(): TelaConhecida[]
  /** A tela onde está a janela do operador; `null` se não há janela. */
  telaDoOperador(): number | null
  /** Data URL da tela pedida, ou `null` se o sistema não a entregou. */
  quadroDaTela(id: number): Promise<string | null>
  agora?: () => number
  tempoLimiteMs?: number
}

/**
 * Captura que não volta nesse tempo vira 'falha'. Sem isto, um capturePage ou
 * getSources pendurado deixaria o último quadro na tela como se fosse o de agora.
 */
export const TEMPO_LIMITE_MS = 3000

/**
 * O serviço de captura. Pedidos que chegam com outro ainda em andamento recebem
 * a mesma resposta (nunca duas capturas ao mesmo tempo), e pedidos a menos de
 * meio segundo do último começo recebem o último quadro.
 */
export function criarCapturaAoVivo(dep: DependenciasDaCaptura): () => Promise<QuadroAoVivo> {
  const agora = dep.agora ?? Date.now
  let emAndamento: Promise<QuadroAoVivo> | null = null
  let ultimo: { em: number; quadro: QuadroAoVivo } | null = null
  let geracao = 0
  let avisou = false
  // Uma linha no log na primeira falha basta: a 2 pedidos por segundo, repetir
  // só enterraria o resto.
  const avisar = (motivo: unknown): void => {
    if (avisou) return
    avisou = true
    console.warn('Slide ao vivo: a captura falhou.', motivo)
  }

  async function capturar(): Promise<QuadroAoVivo> {
    try {
      const doVisor = await dep.quadroDoVisor()
      if (doVisor) return { url: doVisor }

      const operador = dep.telaDoOperador()
      if (operador == null) return { motivo: 'falha' }
      const alvo = escolherTela(dep.telas(), operador)
      if (alvo == null) return { motivo: 'uma-tela' }

      const url = await dep.quadroDaTela(alvo)
      return url ? { url } : { motivo: 'falha' }
    } catch (e) {
      avisar(e)
      return { motivo: 'falha' }
    }
  }

  return () => {
    if (emAndamento) return emAndamento
    if (ultimo && agora() - ultimo.em < INTERVALO_MINIMO_MS) return Promise.resolve(ultimo.quadro)

    const em = agora()
    const minha = ++geracao
    let relogio: ReturnType<typeof setTimeout> | undefined
    const limite = new Promise<QuadroAoVivo>((r) => {
      relogio = setTimeout(() => {
        avisar(`sem resposta em ${dep.tempoLimiteMs ?? TEMPO_LIMITE_MS} ms`)
        r({ motivo: 'falha' })
      }, dep.tempoLimiteMs ?? TEMPO_LIMITE_MS)
    })
    // Quem responde depois do limite não aparece nem destrava ninguém: a
    // corrida já foi decidida e a geração já é outra.
    emAndamento = Promise.race([capturar(), limite]).then((quadro) => {
      clearTimeout(relogio)
      if (minha === geracao) {
        ultimo = { em, quadro }
        emAndamento = null
      }
      return quadro
    })
    return emAndamento
  }
}
