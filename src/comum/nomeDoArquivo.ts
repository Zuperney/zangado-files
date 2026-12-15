/**
 * "14h20", "14h", "14:20", "1420h" e "14-20h". Número sem "h" nem ":" não é
 * horário: "Congresso 2026" é só nome.
 */
const HORA = String.raw`(?:\d{1,2}h(?:\d{2})?|\d{1,2}:\d{2}h?|\d{1,2}-?\d{2}h)`
// "-" e "–" só separam com espaço dos dois lados: "Aula 1-2h" é intervalo, não horário.
const SEPARADOR = String.raw`(?:\s+[-–]\s+|\s*_\s*)`

const NO_FIM = new RegExp(`^(?<nome>.+?)${SEPARADOR}(?<hora>${HORA})$`, 'i')
const NO_COMECO = new RegExp(`^(?<hora>${HORA})${SEPARADOR}(?<nome>.+)$`, 'i')
const SO_HORA = new RegExp(`^(?<hora>${HORA})$`, 'i')

/** Minutos desde a meia-noite, ou null se passar de 23:59. */
function emMinutos(hora: string): number | null {
  const digitos = hora.replace(/\D/g, '')
  // Com até dois dígitos é hora cheia; acima disso os dois últimos são minutos.
  const h = Number(digitos.length > 2 ? digitos.slice(0, -2) : digitos)
  const m = digitos.length > 2 ? Number(digitos.slice(-2)) : 0
  return h <= 23 && m <= 59 ? h * 60 + m : null
}

/**
 * Nome do apresentador e horário de início tirados do nome do arquivo. O
 * horário só vale no começo ou no fim, separado por "-", "–" ou "_"; fora
 * disso, o nome do arquivo (sem extensão) fica como está.
 */
export function lerNomeDoArquivo(nomeArquivo: string): { nome: string; inicioMin: number | null } {
  const base = nomeArquivo.replace(/\.[a-z0-9]{1,5}$/i, '').trim()
  const achado = NO_FIM.exec(base) ?? NO_COMECO.exec(base) ?? SO_HORA.exec(base)
  const inicioMin = achado?.groups ? emMinutos(achado.groups.hora) : null
  if (inicioMin === null) return { nome: base, inicioMin: null }
  // Arquivo chamado só "14h20": o horário também serve de nome.
  return { nome: achado?.groups?.nome?.trim() || base, inicioMin }
}
