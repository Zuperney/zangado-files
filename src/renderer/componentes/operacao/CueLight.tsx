import { useEffect, useState } from 'react'

const ACESO_MS = 1000

/**
 * O cue light na tela do operador: a luz acende a cada toque do passador, para
 * saber que o apresentador está mesmo apertando. Clicar avança ou volta.
 */
export function CueLight(): JSX.Element {
  // O número muda a cada toque: reinicia o tempo aceso no mesmo lado.
  const [toque, definirToque] = useState<{ lado: 'proximo' | 'anterior'; n: number } | null>(null)
  const [lendo, definirLendo] = useState(true)

  useEffect(() => window.zangado.aoCue((lado) => definirToque((t) => ({ lado, n: (t?.n ?? 0) + 1 }))), [])

  useEffect(() => {
    // O ajudante leva um instante para subir: confere depois, e de tempos em tempos.
    const relogio = setInterval(() => void window.zangado.cueLendo().then(definirLendo), 5000)
    return () => clearInterval(relogio)
  }, [])

  const [aceso, definirAceso] = useState<'proximo' | 'anterior' | null>(null)
  useEffect(() => {
    if (!toque) return
    definirAceso(toque.lado)
    const apagar = setTimeout(() => definirAceso(null), ACESO_MS)
    return () => clearTimeout(apagar)
  }, [toque])

  const botao = (lado: 'proximo' | 'anterior', seta: string, texto: string): JSX.Element => (
    <button
      className={`cue-luz ${lado} ${aceso === lado ? 'acesa' : ''}`}
      onClick={() => void window.zangado.passador(lado)}
      title={`${texto} o slide`}
    >
      <span className="cue-seta" aria-hidden="true">{seta}</span>
      {texto}
    </button>
  )

  return (
    <div className="cue-light" role="group" aria-label="Cue light">
      {botao('anterior', '◀', 'Voltar')}
      {botao('proximo', '▶', 'Avançar')}
      {!lendo && <p className="mon-aviso cue-sem">Sem leitura do teclado: a luz não acende.</p>}
    </div>
  )
}
