/** Texto do aviso que acompanha o "Desfazer"; nome vazio não deixa a frase torta. */
export function avisoDeRemocao(nome: string): string {
  return `${nome.trim() || 'Apresentador sem nome'} saiu da programação.`
}
