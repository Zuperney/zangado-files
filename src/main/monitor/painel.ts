/**
 * A página que roda na TV do backstage. É servida como string única, sem build
 * e sem nenhum recurso externo: o notebook de operação pode estar sem internet,
 * e a TV costuma ser um navegador qualquer numa rede isolada.
 *
 * Lida de longe: nomes e números grandes, e um estado de "sem sinal" que é
 * impossível confundir com um número válido.
 */
export const PAGINA_PAINEL = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Zangado — Monitor</title>
<style>
  :root {
    --fundo: #0e1015; --superficie: #171a22; --linha: #262b36;
    --texto: #dce0e8; --medio: #99a0b0; --fraco: #666e80; --apagado: #3f4654;
    --azul: #2680eb; --verde: #35c26e; --vermelho: #e05252; --ambar: #f2a93e;
    /* Cores de apresentador num deck dividido. Mesmas do app, e longe do ambar
       e do verde de proposito: identidade nao pode ser confundida com estado. */
    --grupo-1: #5b8def; --grupo-2: #48c1a8; --grupo-3: #b083e8;
    --grupo-4: #e06a9e; --grupo-5: #6fc3e8; --grupo-6: #9db85c;
    --fonte: "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;
    --mono: "Cascadia Mono",Consolas,monospace;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; background: var(--fundo); color: var(--texto);
    font-family: var(--fonte); height: 100vh; display: flex; flex-direction: column;
    overflow: hidden; -webkit-font-smoothing: antialiased;
  }
  header {
    display: flex; align-items: center; gap: 24px; padding: 0 clamp(20px,3vw,56px);
    height: clamp(60px,8vh,96px); border-bottom: 1px solid var(--linha); flex-shrink: 0;
  }
  .evento { font-size: clamp(15px,1.6vw,24px); font-weight: 600; color: var(--medio);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sinal {
    margin-left: auto; display: flex; align-items: center; gap: 10px;
    padding: 8px 18px; border-radius: 999px; border: 1px solid;
    font-family: var(--mono); font-size: clamp(11px,1.1vw,17px);
    font-weight: 600; letter-spacing: .09em; white-space: nowrap;
  }
  .sinal .bolinha { width: .8em; height: .8em; border-radius: 50%; background: currentColor; flex-shrink: 0; }
  .sinal.on { color: var(--verde); border-color: rgba(53,194,110,.34); background: rgba(53,194,110,.1); }
  .sinal.off { color: var(--vermelho); border-color: rgba(224,82,82,.42); background: rgba(224,82,82,.12); }
  .sinal.espera { color: var(--ambar); border-color: rgba(242,169,62,.42); background: rgba(242,169,62,.12); }
  /* O trecho so muda de cor quando a apresentacao sai dele: no caso normal ele
     e informacao de canto, nao alarme. */
  .tile.fora-do-trecho { border-color: rgba(242,169,62,.55); background: rgba(242,169,62,.1); }
  .tile.fora-do-trecho .sub { color: var(--ambar); font-weight: 600; }

  main { flex: 1; min-height: 0; display: flex; flex-direction: column;
    gap: clamp(16px,2.4vh,40px); padding: clamp(18px,3vh,46px) clamp(20px,3vw,56px); }

  .rotulo { font-size: clamp(12px,1.4vw,25px); font-weight: 700;
    letter-spacing: .2em; text-transform: uppercase; color: var(--ambar); }
  .palco-nome { font-size: clamp(34px,8.2vw,126px); font-weight: 700;
    letter-spacing: -.035em; line-height: 1; overflow: hidden;
    text-overflow: ellipsis; white-space: nowrap; }
  .palco-nome.vazio { color: var(--apagado); font-weight: 400; letter-spacing: -.01em; }

  .faixa-palco { display: flex; align-items: flex-end; gap: clamp(16px,3vw,48px); min-width: 0; }
  .cronometro { margin-left: auto; text-align: right; flex-shrink: 0; }
  .crono-rotulo { font-size: clamp(10px,1.2vw,20px); font-weight: 600;
    letter-spacing: .15em; text-transform: uppercase; color: var(--fraco); }
  .crono-valor { font-family: var(--mono); font-size: clamp(30px,6vw,92px);
    font-weight: 600; line-height: 1.05; letter-spacing: -.02em; }
  .crono-valor.estourou { color: var(--vermelho); }
  .crono-valor.reta { color: var(--ambar); }
  .crono-valor.parado { color: var(--apagado); }
  .crono-previsto { font-family: var(--mono); font-size: clamp(11px,1.3vw,21px); color: var(--fraco); }
  .no-slide { font-family: var(--mono); }

  .tiles { display: grid; grid-template-columns: 1fr 1fr 1.15fr; gap: clamp(10px,1.5vw,28px); }
  .tile { background: var(--superficie); border: 1px solid var(--linha);
    border-radius: clamp(8px,1vw,18px); padding: clamp(12px,2vh,32px) clamp(14px,2vw,36px);
    display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .tile.destaque { background: rgba(242,169,62,.09); border-color: rgba(242,169,62,.42); }
  .tile.apagado { opacity: .45; }
  .tile-rotulo { font-size: clamp(10px,1.25vw,22px); font-weight: 600;
    letter-spacing: .15em; text-transform: uppercase; color: var(--fraco);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tile.destaque .tile-rotulo { color: var(--ambar); font-weight: 700; }
  .num { font-family: var(--mono); font-size: clamp(48px,11.5vw,186px);
    font-weight: 600; line-height: 1; letter-spacing: -.03em; }
  .num.secundario { color: var(--medio); }
  .num.ambar { color: var(--ambar); }
  .num.apagado { color: var(--apagado); }
  .sub { font-size: clamp(13px,1.9vw,30px); font-weight: 500; color: #b08a4e; }

  .barra-wrap { margin-top: auto; display: flex; flex-direction: column; gap: clamp(8px,1.4vh,18px); }
  .barra { display: flex; align-items: flex-end; gap: 3px; height: clamp(22px,4vh,44px); }
  .barra i { flex: 1; border-radius: 2px; background: #1f232c; height: 50%; }
  .barra i.passou { background: #191d25; }
  .barra i.video { background: var(--verde); height: 78%; }
  .barra i.video.passou { background: rgba(53,194,110,.3); height: 66%; }
  .barra i.agora { background: var(--ambar); height: 100%; }
  .legenda { display: flex; flex-wrap: wrap; gap: clamp(12px,2vw,32px);
    font-size: clamp(10px,1.15vw,18px); color: var(--fraco); }
  .legenda span { display: flex; align-items: center; gap: 9px; }
  .legenda b { width: 18px; height: 11px; border-radius: 2px; display: inline-block; }

  footer { display: flex; align-items: center; gap: 20px; padding: 0 clamp(20px,3vw,56px);
    height: clamp(44px,7vh,84px); border-top: 1px solid var(--linha); flex-shrink: 0;
    font-family: var(--mono); font-size: clamp(11px,1.3vw,21px); color: var(--fraco); }
  footer .arquivo { color: var(--medio); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  footer .dir { margin-left: auto; white-space: nowrap; }
  .divergente { color: var(--vermelho); }
</style>
</head>
<body>
<header>
  <div class="evento" id="evento">—</div>
  <div class="sinal espera" id="sinal"><span class="bolinha"></span><span id="sinal-txt">LIGANDO…</span></div>
</header>

<main>
  <div class="faixa-palco">
    <div style="min-width:0">
      <div class="rotulo">No palco</div>
      <div class="palco-nome vazio" id="palco">sem apresentador</div>
    </div>
    <div class="cronometro" id="crono-caixa">
      <div class="crono-rotulo" id="crono-rotulo">Tempo de palco</div>
      <div class="crono-valor" id="crono">--:--</div>
      <div class="crono-previsto" id="crono-previsto"></div>
    </div>
  </div>

  <div class="tiles">
    <div class="tile" id="t-slide">
      <div class="tile-rotulo">Slide atual</div>
      <div class="num" id="slide">—</div>
      <div class="sub" id="trecho"></div>
    </div>
    <div class="tile">
      <div class="tile-rotulo">Total de slides</div>
      <div class="num secundario" id="total">—</div>
    </div>
    <div class="tile destaque" id="t-video">
      <div class="tile-rotulo" id="video-rotulo">Próximo com vídeo</div>
      <div style="display:flex;align-items:baseline;gap:clamp(10px,1.6vw,26px);min-width:0">
        <div class="num ambar" id="video">—</div>
        <div class="sub" id="video-sub"></div>
      </div>
    </div>
  </div>

  <div class="barra-wrap">
    <div class="barra" id="barra"></div>
    <div class="legenda" id="legenda-grupo" style="display:none"></div>
    <div class="legenda">
      <span><b style="background:var(--ambar)"></b> slide atual</span>
      <span><b style="background:var(--verde)"></b> slide com vídeo</span>
      <span><b style="background:rgba(53,194,110,.3)"></b> vídeo já passado</span>
    </div>
  </div>
</main>

<footer>
  <span class="arquivo" id="arquivo">—</span>
  <span class="no-slide" id="no-slide"></span>
  <span class="dir" id="proximo"></span>
</footer>

<script>
(function () {
  var el = function (id) { return document.getElementById(id) }
  var barraAtual = ''

  function tempo(ms) {
    if (ms == null || ms < 0) return ''
    var s = Math.round(ms / 1000)
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
  }

  function relogio(ms) {
    if (ms == null || ms < 0) return '--:--'
    var s = Math.floor(ms / 1000)
    var h = Math.floor(s / 3600)
    var m = Math.floor((s % 3600) / 60)
    var seg = s % 60
    var base = String(m).padStart(2, '0') + ':' + String(seg).padStart(2, '0')
    return h > 0 ? h + ':' + base : base
  }

  function pintar(d) {
    el('evento').textContent = d.evento || '—'

    var palco = el('palco')
    palco.textContent = d.apresentador || 'sem apresentador'
    palco.className = 'palco-nome' + (d.apresentador ? '' : ' vazio')

    var sinal = el('sinal'), txt = el('sinal-txt')
    if (!d.conectado) {
      sinal.className = 'sinal off'
      txt.textContent = d.segundosSemSinal != null
        ? 'SEM SINAL · ' + d.segundosSemSinal + ' s'
        : 'SEM SINAL'
    } else if (d.estadoShow === 'running') {
      sinal.className = 'sinal on'; txt.textContent = 'APRESENTANDO'
    } else if (d.estadoShow === 'paused') {
      sinal.className = 'sinal espera'; txt.textContent = 'PAUSADO'
    } else {
      sinal.className = 'sinal espera'; txt.textContent = 'POWERPOINT ABERTO'
    }

    // Fora do slideshow nao existe slide atual: mostrar o ultimo numero seria
    // pior que mostrar nada, porque parece que a apresentacao esta rodando.
    var vivo = d.conectado && d.slideAtual != null
    el('slide').textContent = vivo ? d.slideAtual : '—'
    el('slide').className = 'num' + (vivo ? '' : ' apagado')
    el('t-slide').className = 'tile' + (vivo ? '' : ' apagado')

    // Deck dividido entre varios apresentadores: o painel avisa quando a
    // apresentacao sai do trecho de quem esta no palco. E o unico jeito de o
    // operador saber que chegou a hora de trocar sem contar slide na mao.
    var trecho = el('trecho')
    var temFaixa = d.faixaInicio > 0 || d.faixaFim > 0
    var ini = d.faixaInicio > 0 ? d.faixaInicio : 1
    var fim = d.faixaFim > 0 ? d.faixaFim : null
    if (!temFaixa) {
      trecho.textContent = ''
      el('t-slide').classList.remove('fora-do-trecho')
    } else {
      var passou = vivo && fim != null && d.slideAtual > fim
      var antes = vivo && d.slideAtual < ini
      el('t-slide').classList.toggle('fora-do-trecho', passou || antes)
      if (passou) {
        trecho.textContent =
          'passou do trecho de ' + (d.apresentador || 'quem está no palco') +
          (d.proximoApresentador ? ' — chame ' + d.proximoApresentador : '')
      } else if (antes) {
        trecho.textContent = 'ainda antes do trecho (começa no ' + ini + ')'
      } else {
        trecho.textContent = 'trecho ' + ini + (fim ? '–' + fim : ' em diante')
      }
    }

    var total = d.totalVisiveis != null ? d.totalVisiveis : d.totalSlides
    el('total').textContent = total != null ? total : '—'

    // Quando ha video tocando, a contagem regressiva vale mais que o proximo.
    if (d.midiaEstado === 'playing' && d.midiaRestanteMs != null) {
      el('video-rotulo').textContent = 'Vídeo tocando · falta'
      el('video').textContent = tempo(d.midiaRestanteMs)
      el('video-sub').textContent = ''
    } else {
      el('video-rotulo').textContent = 'Próximo com vídeo'
      el('video').textContent = vivo && d.proximoVideo != null ? d.proximoVideo : '—'
      el('video-sub').textContent =
        vivo && d.proximoVideo != null
          ? (d.distanciaVideo === 1 ? 'é o próximo' : 'daqui a ' + d.distanciaVideo)
          : (vivo && d.slidesComVideo.length ? 'nenhum até o fim' : '')
    }

    var n = total || d.slidesComVideo.reduce(function (m, v) { return Math.max(m, v) }, 0)
    var trechosChave = d.trechos.map(function (t) { return t.nome + t.inicio + '-' + t.fim }).join('|')
    var chave = n + '|' + d.slideAtual + '|' + d.slidesComVideo.join(',') + '|' + trechosChave
    if (chave !== barraAtual) {
      barraAtual = chave

      // De quem e cada slide, quando o deck e dividido. A barra vira o mapa da
      // divisao: da para ver onde cada um entra sem ler numero nenhum.
      var dono = []
      for (var t = 0; t < d.trechos.length; t++) {
        var ate = d.trechos[t].fim > 0 ? d.trechos[t].fim : n
        for (var s = d.trechos[t].inicio; s <= ate; s++) dono[s] = t
      }

      var html = ''
      for (var i = 1; i <= n; i++) {
        var c = []
        var temVideo = d.slidesComVideo.indexOf(i) >= 0
        var agora = d.slideAtual === i
        if (temVideo) c.push('video')
        if (d.slideAtual != null && i < d.slideAtual) c.push('passou')
        if (agora) c.push('agora')
        // Video e slide atual mandam na cor: sao estado, e estado ganha de
        // identidade. A cor do apresentador pinta o resto.
        var estilo = ''
        if (!temVideo && !agora && dono[i] != null) {
          estilo = ' style="background:var(--grupo-' + ((dono[i] % 6) + 1) + ');opacity:' +
            (d.slideAtual != null && i < d.slideAtual ? '.3' : '.62') + '"'
        }
        html += '<i class="' + c.join(' ') + '"' + estilo + '></i>'
      }
      el('barra').innerHTML = html

      var leg = el('legenda-grupo')
      if (d.trechos.length > 1) {
        var lh = ''
        for (var g = 0; g < d.trechos.length; g++) {
          var faixa = d.trechos[g].inicio + '–' + (d.trechos[g].fim > 0 ? d.trechos[g].fim : n || '')
          lh += '<span><b style="background:var(--grupo-' + ((g % 6) + 1) + ')"></b>' +
            d.trechos[g].nome + ' · ' + faixa + '</span>'
        }
        leg.innerHTML = lh
        leg.style.display = ''
      } else {
        leg.innerHTML = ''
        leg.style.display = 'none'
      }
    }

    var arq = el('arquivo')
    // "(none)" com o PowerPoint aberto quase sempre significa Modo de Exibicao
    // Protegido: o arquivo abre num processo isolado que nao expoe nada ao
    // OSCPoint. Dizer isso vale muito mais que mostrar "slide 0".
    var oculto = d.conectado && (d.apresentacao === '(none)' || d.apresentacao === '')
    if (d.suplementoAusente) {
      // Nao e "sem sinal": e "nao tem ninguem do outro lado". A porta fechada
      // quase sempre quer dizer que o suplemento morreu no arranque porque
      // outra instancia do PowerPoint ja estava com ela — e o PowerPoint abre
      // sem a faixa do OSCPoint sem dizer uma palavra.
      arq.className = 'arquivo divergente'
      arq.textContent =
        'O OSCPoint não está escutando. O suplemento não carregou — feche TODAS as janelas do ' +
        'PowerPoint (confira se não sobrou POWERPNT no Gerenciador de Tarefas) e abra de novo.'
    } else if (oculto) {
      arq.className = 'arquivo divergente'
      arq.textContent =
        'O PowerPoint não está expondo a apresentação — provavelmente Modo de Exibição Protegido. ' +
        'Clique em "Habilitar Edição" e reabra a apresentação.'
    } else if (d.divergenciaArquivo) {
      arq.className = 'arquivo divergente'
      // Quem olha a TV do backstage pensa em pessoa, nao em nome de arquivo.
      // Quando o deck aberto e de alguem da lista, dizer de quem e resolve a
      // duvida na hora: ou o operador esqueceu de passar o palco, ou abriram o
      // arquivo errado — e o nome diz qual dos dois.
      arq.textContent = d.donoDaApresentacao
        ? 'ATENÇÃO: o PowerPoint está com o arquivo de ' + d.donoDaApresentacao +
          ' — no palco está ' + (d.apresentador || 'ninguém')
        : 'ATENÇÃO: no PowerPoint está "' + d.apresentacao +
          '", que não é de ninguém da lista'
    } else {
      arq.className = 'arquivo'
      arq.textContent = d.apresentacao || d.arquivoEsperado || '—'
    }

    // O mesmo aviso na pilula do topo: e o primeiro lugar que o operador olha.
    if (d.suplementoAusente) {
      sinal.className = 'sinal off'
      txt.textContent = 'SUPLEMENTO NÃO CARREGOU'
    } else if (oculto) {
      sinal.className = 'sinal espera'
      txt.textContent = 'EXIBIÇÃO PROTEGIDA'
    }

    // O OSCPoint nao expoe o cronometro do modo apresentador, entao este tempo
    // e contado do momento em que o operador colocou a pessoa no palco. A
    // vantagem e saber o previsto e poder dizer que estourou.
    var crono = el('crono')
    if (d.palcoDecorridoMs == null) {
      crono.textContent = '--:--'
      crono.className = 'crono-valor parado'
      // Dizer "ninguem no palco" com o nome da pessoa logo acima e contraditorio:
      // o que falta e alguem ter apertado o comeco, nao o apresentador.
      el('crono-previsto').textContent = d.apresentador
        ? 'cronômetro não iniciado'
        : 'ninguém no palco'
    } else {
      crono.textContent = relogio(d.palcoDecorridoMs)
      var previsto = d.palcoPrevistoMs
      var estourou = previsto > 0 && d.palcoDecorridoMs > previsto
      var reta = previsto > 0 && !estourou && d.palcoDecorridoMs > previsto * 0.85
      crono.className = 'crono-valor' + (estourou ? ' estourou' : reta ? ' reta' : '')
      el('crono-previsto').textContent = previsto > 0
        ? (estourou
            ? '+' + relogio(d.palcoDecorridoMs - previsto) + ' além dos ' + Math.round(previsto / 60000) + ' min'
            : 'de ' + Math.round(previsto / 60000) + ' min')
        : 'sem tempo previsto'
    }

    el('no-slide').textContent =
      vivo && d.tempoNoSlideMs != null && d.tempoNoSlideMs > 20000
        ? 'no mesmo slide há ' + relogio(d.tempoNoSlideMs)
        : ''

    el('proximo').textContent = d.proximoApresentador
      ? 'próximo ' + (d.horario ? d.horario + ' ' : '') + d.proximoApresentador
      : ''
  }

  // EventSource reconecta sozinho se o app fechar e abrir de novo — util quando
  // a TV fica ligada o dia inteiro e o operador reinicia o Zangado.
  var fonte = new EventSource('/eventos')
  fonte.onmessage = function (ev) {
    try { pintar(JSON.parse(ev.data)) } catch (e) {}
  }
  fonte.onerror = function () {
    var sinal = el('sinal')
    sinal.className = 'sinal off'
    el('sinal-txt').textContent = 'ZANGADO OFFLINE'
  }
})()
</script>
</body>
</html>`
