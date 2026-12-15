import { useEffect, useState } from 'react'

/**
 * O relógio da tela: devolve `Date.now()` e atualiza de segundo em segundo.
 * Só anda enquanto `ativo` — parado, não agenda nada nem renderiza à toa
 * (ex.: ninguém no palco, ou o apresentador ainda não começou).
 */
export function useAgora(ativo: boolean): number {
  const [agora, definirAgora] = useState(() => Date.now())

  useEffect(() => {
    if (!ativo) return
    // Atualiza já ao ativar: o valor guardado pode ter ficado velho enquanto parado.
    definirAgora(Date.now())
    const id = setInterval(() => definirAgora(Date.now()), 1000)
    return () => clearInterval(id)
  }, [ativo])

  return agora
}
