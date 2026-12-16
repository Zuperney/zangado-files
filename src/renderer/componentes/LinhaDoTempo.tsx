import { useMemo } from 'react'
import { conflitosDeHorario } from '../../comum/horario'
import { hhmm, usarLoja } from '../loja'
import { situacaoDe } from '../../comum/situacao'

type Bloco = {
  chave: string
  peso: number
  vao: boolean
  intervalo: boolean
  nome: string
  meta: string
  classe: string
}

/**
 * A régua do dia, igual na Montagem e na Operação. É em minutos de relógio, não
 * em duração: os vãos entre uma palestra e a seguinte ocupam espaço proporcional.
 * Sem isso um intervalo de almoço apareceria do mesmo tamanho de uma troca de
 * cinco minutos.
 */
export function LinhaDoTempo({ className }: { className?: string }): JSX.Element {
  const apresentadores = usarLoja((s) => s.apresentadores)
  const indice = usarLoja((s) => s.palco.indice)
  const preVoos = usarLoja((s) => s.preVoos)
  const instaladas = usarLoja((s) => s.fontesInstaladas)

  const blocos = useMemo(() => {
    const saida: Bloco[] = []
    const conflitos = conflitosDeHorario(apresentadores)

    apresentadores.forEach((p, i) => {
      saida.push({
        chave: p.id,
        peso: Math.max(1, p.duracaoMin),
        vao: false,
        intervalo: false,
        nome: p.nome || 'Sem nome',
        meta: `${hhmm(p.inicioMin)} · ${p.duracaoMin}'`,
        classe: [
          i === indice
            ? 'agora'
            : i < indice
              ? 'passou'
              : situacaoDe(p, preVoos, instaladas).tipo === 'problema'
                ? 'fora'
                : '',
          conflitos.has(p.id) ? 'conflito' : ''
        ].join(' ')
      })

      const seguinte = apresentadores[i + 1]
      if (!seguinte) return
      const vao = seguinte.inicioMin - (p.inicioMin + p.duracaoMin)
      if (vao <= 0) return
      saida.push({
        chave: `${p.id}-vao`,
        peso: vao,
        vao: true,
        intervalo: vao >= 60,
        nome: '',
        meta:
          vao >= 60
            ? `INTERVALO · ${hhmm(p.inicioMin + p.duracaoMin)} → ${hhmm(seguinte.inicioMin)}`
            : '',
        classe: 'vao'
      })
    })

    return saida
  }, [apresentadores, indice, preVoos, instaladas])

  const primeiro = apresentadores[0]
  const ultimo = apresentadores[apresentadores.length - 1]
  const janela = primeiro
    ? `${hhmm(primeiro.inicioMin)} → ${hhmm(ultimo.inicioMin + ultimo.duracaoMin)}`
    : 'sem apresentadores'

  return (
    <div className={`linha-do-tempo-bloco ${className ?? ''}`}>
      <span className="rotulo">Linha do tempo · {janela}</span>
      <div className="linha-do-tempo">
        {blocos.map((b) => (
          <div key={b.chave} className={`bloco ${b.classe}`} style={{ flexGrow: b.peso }}>
            {b.vao ? (
              b.intervalo && <span className="bloco-meta">{b.meta}</span>
            ) : (
              <>
                <span className="bloco-nome">{b.nome}</span>
                <span className="bloco-meta">{b.meta}</span>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
