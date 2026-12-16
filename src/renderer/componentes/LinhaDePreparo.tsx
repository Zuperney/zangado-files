import { Icone } from './Icone'
import { usarLoja } from '../loja'
import { textoDoPreparo } from '../../comum/preparo'

/** O texto do preparo deste arquivo. Vazio: nada a mostrar (não é PDF, ou nem começou). */
export function usarPreparo(arquivoId: string): { texto: string; atencao: boolean } {
  const estado = usarLoja((s) => s.preparos[arquivoId])
  return estado ? textoDoPreparo(estado) : { texto: '', atencao: false }
}

/** "Preparando 5 de 12", "Pronto para o telão" ou o selo de atenção da página com defeito. */
export function LinhaDePreparo({ arquivoId }: { arquivoId: string }): JSX.Element | null {
  const { texto, atencao } = usarPreparo(arquivoId)
  if (!texto) return null
  return (
    <span className={`preparo ${atencao ? 'atencao' : ''}`}>
      {atencao && <Icone.Alerta tamanho={12} />}
      {texto}
    </span>
  )
}
