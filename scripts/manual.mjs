// Junta manual/paginas/*.html num único manual/index.html, que abre com dois cliques.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
const raiz = new URL('../manual/', import.meta.url)
const ler = (n) => readFileSync(new URL(n, raiz), 'utf8')
const secoes = JSON.parse(ler('secoes.json'))
const versao = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
const problemas = []
const paginas = secoes.flatMap((s) => s.paginas.map((slug) => {
  const arq = `paginas/${slug}.html`
  if (!existsSync(new URL(arq, raiz))) { problemas.push('falta ' + arq); return null }
  const html = ler(arq).trim()
  const titulo = html.match(/<h1[^>]*>(.*?)<\/h1>/s)?.[1].replace(/<[^>]+>/g, '').trim()
  if (!titulo) problemas.push('sem <h1>: ' + arq)
  return { slug, secao: s.titulo, titulo: titulo ?? slug, html }
})).filter(Boolean)
const slugs = new Set(paginas.map((p) => p.slug))
for (const p of paginas) {
  for (const [, img] of p.html.matchAll(/src="(img\/[^"]+)"/g)) if (!existsSync(new URL(img, raiz))) problemas.push(`${p.slug}: imagem inexistente ${img}`)
  for (const [, alvo, ancora] of p.html.matchAll(/href="#\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?"/g)) {
    if (!slugs.has(alvo)) problemas.push(`${p.slug}: link para página inexistente ${alvo}`)
    else if (ancora && !paginas.find((x) => x.slug === alvo).html.includes(`id="${ancora}"`)) problemas.push(`${p.slug}: âncora inexistente ${alvo}/${ancora}`)
  }
}
const dados = JSON.stringify({ secoes, paginas }).replace(/</g, '\\u003c')
const saida = ler('modelo.html').replaceAll('{{VERSAO}}', versao).replace('{{DADOS}}', () => dados)
writeFileSync(new URL('index.html', raiz), saida)
console.log(`${paginas.length} páginas, ${Math.round(saida.length / 1024)} KB`)
if (problemas.length) { console.log(problemas.join('\n')); process.exitCode = 1 }
