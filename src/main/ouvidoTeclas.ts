import { spawn, type ChildProcess } from 'node:child_process'
import { cueDoCodigo } from '../comum/passador.js'

/**
 * O LED de cue mostra se o apresentador está apertando o passador, mesmo com o
 * PowerPoint em foco. Um ajudante do Windows só LÊ o estado das setas e de
 * PageUp/PageDown (GetAsyncKeyState): não segura a tecla, que segue para quem
 * está em foco, e não olha nenhuma outra. Nada é gravado.
 */
const SCRIPT = [
  "Add-Type -Namespace Z -Name T -MemberDefinition '[DllImport(\"user32.dll\")] public static extern short GetAsyncKeyState(int k);'",
  '$antes = @{}; $n = 0',
  "[Console]::Out.WriteLine('pronto'); [Console]::Out.Flush()",
  'while ($true) {',
  '  foreach ($k in 33,34,37,38,39,40) {',
  '    $v = [Z.T]::GetAsyncKeyState($k); $baixa = ($v -band 0x8000) -ne 0',
  '    if (-not $antes[$k] -and ($baixa -or ($v -band 1))) { [Console]::Out.WriteLine($k); [Console]::Out.Flush() }',
  '    $antes[$k] = $baixa',
  '  }',
  // Se o app sumir sem avisar, o ajudante sai sozinho.
  '  if (++$n -ge 100) { $n = 0; if (-not (Get-Process -Id PAI -ErrorAction SilentlyContinue)) { break } }',
  '  Start-Sleep -Milliseconds 20',
  '}'
].join('\n')

let ajudante: ChildProcess | null = null
let pronto = false

export function lendoTeclas(): boolean {
  return pronto
}

export function ouvirTeclas(aoCue: (lado: 'proximo' | 'anterior') => void): void {
  if (process.platform !== 'win32' || ajudante) return
  const filho = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', SCRIPT.replace('PAI', String(process.pid))],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
  )
  ajudante = filho
  let resto = ''
  filho.stdout?.on('data', (dados: Buffer) => {
    const linhas = (resto + dados.toString()).split('\n')
    resto = linhas.pop() ?? ''
    for (const linha of linhas) {
      if (linha.trim() === 'pronto') pronto = true
      const lado = cueDoCodigo(Number(linha.trim()))
      if (lado) aoCue(lado)
    }
  })
  const acabou = (): void => {
    pronto = false
    if (ajudante === filho) ajudante = null
  }
  filho.on('exit', acabou)
  filho.on('error', acabou)
}

export function pararDeOuvirTeclas(): void {
  ajudante?.kill()
  ajudante = null
  pronto = false
}
