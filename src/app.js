// Interface do simulador. Depende de window.COMPETICOES (data/*.js) e window.Planejada (engine.js).
(function () {
  'use strict';
  const P = window.Planejada;
  const COMPS = window.COMPETICOES;
  const CHAVE = 'classificacao-planejada.v1';
  const $ = (s) => document.querySelector(s);

  // ---------- estado ----------
  const padrao = () => ({
    comp: Object.keys(COMPS)[0],
    time: null,
    metaId: 'titulo',
    modo: 'auto',
    ateRodada: null,
    aba: 'time',
    porComp: {}, // compId -> { metas:{id:pts}, params, forcas:{}, placares:{n:[a,b]}, manual:{"time|meta":{n:v}} }
  });

  let st = carregar();

  function carregar() {
    try {
      const s = JSON.parse(localStorage.getItem(CHAVE));
      if (s && COMPS[s.comp]) return Object.assign(padrao(), s);
    } catch (e) { /* ignora */ }
    return padrao();
  }
  function salvar() {
    try { localStorage.setItem(CHAVE, JSON.stringify(st)); } catch (e) { /* ignora */ }
  }

  const comp = () => COMPS[st.comp];
  function cfg() {
    const c = comp();
    st.porComp[c.id] ??= {};
    const x = st.porComp[c.id];
    // v2: metas pelo histórico. Dados salvos antes disso voltam aos valores novos.
    if (x.metasVersao !== 2) { x.metas = {}; x.metasVersao = 2; }
    for (const m of c.metas) x.metas[m.id] ??= m.pontos;
    x.params ??= { ...P.PARAMS_PADRAO, empates: c.empatesPadrao ?? P.PARAMS_PADRAO.empates };
    x.forcas ??= P.forcasPadrao(c);
    x.placares ??= {};
    x.manual ??= {};
    return x;
  }
  const meta = () => cfg().metas[st.metaId];
  // parâmetros da planejada + nº de vitórias da meta escolhida (quando a competição o define pelo histórico)
  const paramsMeta = () => ({ ...cfg().params, vitorias: comp().metas.find((m) => m.id === st.metaId)?.vitorias });
  const nomeTime = (id) => comp().times.find((t) => t.id === id)?.nome ?? id;
  const siglaTime = (id) => comp().times.find((t) => t.id === id)?.sigla ?? id;
  const chaveManual = (time) => `${time}|${st.metaId}`;

  function planoAuto(time) {
    const x = cfg();
    return P.planejadaAuto(comp(), time, meta(), paramsMeta(), x.forcas);
  }
  function planoDoTime(time) {
    if (st.modo === 'manual') {
      const x = cfg();
      const k = chaveManual(time);
      if (time === st.time) {
        x.manual[k] ??= planoAuto(time);
        return x.manual[k];
      }
      if (x.manual[k]) return x.manual[k];
    }
    return planoAuto(time);
  }
  function opts(time) {
    const x = cfg();
    return { meta: meta(), ateRodada: st.ateRodada, plan: planoDoTime(time), placares: x.placares, forcas: x.forcas, params: x.params };
  }

  // ---------- formatação ----------
  const fmt = (v) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1).replace('.', ','));
  const sinal = (n) => (n > 0.049 ? '+' : '') + fmt(n);
  const pct = (p) => (p === null ? '—' : `${Math.round(p * 100)}%`);
  const classeSaldo = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : 'zero');
  const icone = (v) => (v >= 2 ? '▲' : v >= 1 ? '▬' : '▼');
  const classeVal = (v) => (v >= 2 ? 'v3' : v >= 1 ? 'v1' : 'v0');
  const dataBR = (d) => (d ? d.split('-').reverse().slice(0, 2).join('/') : '');

  // ---------- controles ----------
  const anoDe = (x) => x.id.match(/\d{4}/)?.[0] ?? 'Outros';
  function montarControles() {
    const c = comp();
    // Primeiro o ano (mais recente primeiro); depois os campeonatos daquele ano, Brasileiro antes de Estaduais.
    const ano = anoDe(c);
    const anos = [...new Set(Object.values(COMPS).map(anoDe))].sort((a, b) => b.localeCompare(a));
    $('#sel-ano').innerHTML = anos.map((a) => `<option value="${a}">${a}</option>`).join('');
    $('#sel-ano').value = ano;
    const doAno = Object.values(COMPS).filter((x) => anoDe(x) === ano).sort((a, b) => a.id.localeCompare(b.id));
    $('#sel-comp').innerHTML = [['Brasileiro', true], ['Estaduais', false]].map(([tipo, br]) => {
      const lista = doAno.filter((x) => x.id.startsWith('br-') === br);
      return lista.length ? `<optgroup label="${tipo}">${lista.map((x) => `<option value="${x.id}">${x.nome}</option>`).join('')}</optgroup>` : '';
    }).join('');
    $('#sel-comp').value = c.id;
    if (!st.time || !c.times.some((t) => t.id === st.time)) st.time = c.times[0].id;
    $('#sel-time').innerHTML = c.times.map((t) => `<option value="${t.id}">${t.nome}</option>`).join('');
    $('#sel-time').value = st.time;
    $('#sel-meta').innerHTML = c.metas.map((m) => `<option value="${m.id}">${m.nome}</option>`).join('');
    if (!c.metas.some((m) => m.id === st.metaId)) st.metaId = c.metas[0].id;
    $('#sel-meta').value = st.metaId;
    $('#inp-meta-pts').value = meta();
    $('#sel-modo').value = st.modo;
    const temOdds = c.jogos.some((j) => j.odd);
    const optOdds = $('#sel-metodo option[value=odds]');
    optOdds.disabled = !temOdds;
    optOdds.textContent = temOdds ? 'Odds (ordem pelo mercado)' : 'Odds (sem odds neste campeonato)';
    if (!temOdds && cfg().params.metodo === 'odds') cfg().params.metodo = 'classico';
    $('#sel-metodo').value = cfg().params.metodo ?? 'classico';
    const rng = $('#rng-rodada');
    rng.max = c.rodadas;
    if (st.ateRodada === null) st.ateRodada = P.ultimaRodadaComPlacar(c, cfg().placares);
    rng.value = st.ateRodada;
    $('#lbl-rodada').textContent = st.ateRodada;
    $('#fonte').textContent = `Dados: ${c.fonte}. Força: ${c.forcaFonte}.${c.rodadaEstimada ? ' Rodada estimada pela ordem dos jogos de cada time.' : ''}`;
    const avisos = [];
    if (c.formato) avisos.push(`<strong>Fórmula:</strong> ${c.formato}.`);
    if (c.tabelaProvisoria) {
      avisos.push(`<strong>Tabela oficial ainda não divulgada</strong>${c.inicio ? ` (início previsto em ${c.inicio.split('-').reverse().join('/')})` : ''}. `
        + (c.avisoTabela ?? (c.jogos.length === c.times.length * (c.times.length - 1)
          ? 'Os confrontos (cada adversário em casa e fora) já são os definitivos e a planejada por adversário vale; a ordem das rodadas é provisória.'
          : 'Os adversários já são os definitivos; a ordem das rodadas e os mandos são provisórios, então a planejada pode mudar quando a tabela sair.')));
    }
    $('#aviso-comp').innerHTML = avisos.length ? `<p class="aviso-comp">${avisos.join('<br>')}</p>` : '';
    document.querySelectorAll('.abas button').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === st.aba));
    document.querySelectorAll('.aba').forEach((s) => { s.hidden = s.id !== `aba-${st.aba}`; });
  }

  // ---------- aba Time ----------
  function renderTime() {
    const rel = P.relatorio(comp(), st.time, opts(st.time));
    const plano = planoDoTime(st.time);
    const somaPlano = Object.values(plano).reduce((a, b) => a + b, 0);

    // linhas por adversário (estilo do artigo)
    const porAdv = {};
    for (const j of rel.jogos) {
      porAdv[j.adv] ??= { adv: j.adv, classico: j.classico, casa: null, fora: null, dif: 0 };
      porAdv[j.adv][j.casa ? 'casa' : 'fora'] = j;
      porAdv[j.adv].dif += j.dif;
    }
    const linhas = Object.values(porAdv).sort((a, b) => a.dif - b.dif);
    const manual = st.modo === 'manual';

    const celPrev = (j) => j ? `<td class="prev ${classeVal(j.previsto)} ${manual ? 'editavel' : ''}" data-n="${j.n}" title="Rodada ${j.r}${manual ? ' — clique para alterar' : ''}">${icone(j.previsto)} ${fmt(j.previsto)}</td>` : '<td></td>';
    const celReal = (j) => {
      if (!j) return '<td></td>';
      if (!j.jogado) return `<td class="real pendente" title="Rodada ${j.r} — ${dataBR(j.data)}">·</td>`;
      return `<td class="real ${classeVal(j.realizado)}" title="Rodada ${j.r}: ${j.gp}×${j.gc}">${icone(j.realizado)} ${j.realizado}</td>`;
    };
    const saldoLinha = (l) => {
      const s = [l.casa, l.fora].filter((j) => j && j.jogado);
      if (!s.length) return '<td class="saldo"></td>';
      const v = s.reduce((a, j) => a + j.saldo, 0);
      return `<td class="saldo ${classeSaldo(v)}">${sinal(v)}</td>`;
    };
    const soma = (f) => rel.jogos.filter(f).reduce((a, j) => a + j.previsto, 0);
    const somaR = (f) => rel.jogos.filter((j) => j.jogado && f(j)).reduce((a, j) => a + j.realizado, 0);

    const avisoManual = manual && Math.abs(somaPlano - meta()) > 0.05
      ? `<p class="aviso">A planejada manual soma <strong>${fmt(somaPlano)}</strong> pontos; a meta é <strong>${meta()}</strong>.</p>` : '';

    $('#aba-time').innerHTML = `
      <div class="kpis">
        ${kpi('Pontos', rel.realizado, `${rel.j} jogos`)}
        ${kpi('Previsto até aqui', fmt(rel.previstoAteAgora), 'pela planejada')}
        ${kpi('Saldo', sinal(rel.saldo), 'realizado − previsto', classeSaldo(rel.saldo))}
        ${kpi('Atual', pct(rel.pct), 'do que deveria ter feito', rel.pct === null ? '' : rel.pct >= 1 ? 'pos' : 'neg')}
        ${kpi('Projeção', fmt(rel.projecao), `se cumprir o resto (meta ${meta()})`, rel.projecao >= meta() - 0.05 ? 'pos' : 'neg')}
        ${kpi('Precisa', rel.faltaParaMeta, `em ${rel.restantes} jogos (${rel.restantes ? Math.round(rel.faltaParaMeta / (rel.restantes * 3) * 100) : 0}% aprov.)`)}
      </div>
      ${avisoManual}
      <div class="duas-colunas">
        <div>
          <h2>${nomeTime(st.time)} — planejada para ${meta()} pontos</h2>
          <table class="planejada">
            <thead>
              <tr><th></th><th colspan="2">Previstos</th><th colspan="2">Realizados</th><th></th></tr>
              <tr><th>Adversário</th><th>Casa</th><th>Fora</th><th>Casa</th><th>Fora</th><th>Saldo</th></tr>
            </thead>
            <tbody>
              ${linhas.map((l) => `<tr>
                <td class="adv">${nomeTime(l.adv)}${l.classico ? ' <span class="tag">clássico</span>' : ''}</td>
                ${celPrev(l.casa)}${celPrev(l.fora)}${celReal(l.casa)}${celReal(l.fora)}${saldoLinha(l)}
              </tr>`).join('')}
            </tbody>
            <tfoot>
              <tr><td>Total</td><td>${fmt(soma((j) => j.casa))}</td><td>${fmt(soma((j) => !j.casa))}</td>
                <td>${somaR((j) => j.casa)}</td><td>${somaR((j) => !j.casa)}</td>
                <td class="${classeSaldo(rel.saldo)}">${sinal(rel.saldo)}</td></tr>
              <tr class="atual"><td>Até aqui</td><td>${fmt(soma((j) => j.jogado && j.casa))}</td><td>${fmt(soma((j) => j.jogado && !j.casa))}</td>
                <td>${somaR((j) => j.casa)}</td><td>${somaR((j) => !j.casa)}</td><td>${pct(rel.pct)}</td></tr>
            </tfoot>
          </table>
          <p class="nota">Ordenado do adversário mais fácil para o mais difícil. ▲ vitória (3) · ▬ empate (1) · ▼ derrota (0). Passe o mouse para ver rodada e placar.</p>
        </div>
        <div>
          <h2>Realizado × planejado</h2>
          ${grafico(rel.serie)}
          <h2>Para compensar</h2>
          ${compensar(rel)}
          ${manual ? '<button id="btn-auto">Recomeçar planejada manual a partir da automática</button>' : ''}
        </div>
      </div>`;

    ligarGrafico(rel.serie);

    if (manual) {
      document.querySelectorAll('#aba-time td.editavel').forEach((td) => td.addEventListener('click', () => {
        const n = td.dataset.n;
        const v = plano[n] ?? 0;
        plano[n] = v >= 2 ? 1 : v >= 0.5 ? 0 : 3;
        salvar(); render();
      }));
      $('#btn-auto').addEventListener('click', () => {
        cfg().manual[chaveManual(st.time)] = planoAuto(st.time);
        salvar(); render();
      });
    }
  }

  // Liga o hover do gráfico (chamado depois de renderizar a aba Time).
  function ligarGrafico(serie) {
    const svg = document.querySelector('#aba-time svg.grafico');
    if (!svg) return;
    const W = 460, H = 220, m = { l: 34, r: 10, t: 10, b: 24 };
    const maxR = serie.length;
    const maxY = Math.max(meta(), ...serie.map((s) => Math.max(s.planejado, s.realizado ?? 0)), 1);
    const x = (r) => m.l + (r / maxR) * (W - m.l - m.r);
    const y = (v) => H - m.b - (v / maxY) * (H - m.t - m.b);
    const g = svg.querySelector('.hover');
    const dica = svg.parentElement.querySelector('.dica');
    const mostrar = (rect) => {
      const s = serie[Number(rect.dataset.r) - 1];
      g.setAttribute('visibility', 'visible');
      g.querySelector('.guia').setAttribute('x1', x(s.r)); g.querySelector('.guia').setAttribute('x2', x(s.r));
      const pp = g.querySelector('.pt-plan'); pp.setAttribute('cx', x(s.r)); pp.setAttribute('cy', y(s.planejado));
      const pr = g.querySelector('.pt-real');
      pr.style.display = s.realizado === null ? 'none' : '';
      if (s.realizado !== null) { pr.setAttribute('cx', x(s.r)); pr.setAttribute('cy', y(s.realizado)); }
      const saldo = s.realizado === null ? null : s.realizado - s.planejado;
      dica.innerHTML = `<strong>Rodada ${s.r}</strong>
        <span><i class="sw plan"></i>Planejado: <b>${fmt(s.planejado)}</b></span>
        ${s.realizado === null ? '<span class="nota">ainda não disputada</span>'
          : `<span><i class="sw real"></i>Realizado: <b>${s.realizado}</b></span><span>Saldo: <b class="${classeSaldo(saldo)}">${sinal(saldo)}</b></span>`}`;
      dica.hidden = false;
      // posiciona a dica (em px reais do SVG), sem sair da área
      const bx = svg.getBoundingClientRect();
      const px = (x(s.r) / W) * bx.width;
      const esquerda = px > bx.width * 0.6;
      dica.style.left = esquerda ? '' : `${px + 12}px`;
      dica.style.right = esquerda ? `${bx.width - px + 12}px` : '';
      dica.style.top = `${(m.t / H) * bx.height + 4}px`;
    };
    svg.querySelectorAll('.faixa').forEach((rect) => rect.addEventListener('mouseenter', () => mostrar(rect)));
    svg.addEventListener('mouseleave', () => { g.setAttribute('visibility', 'hidden'); dica.hidden = true; });
  }

  function kpi(rot, val, det, cls = '') {
    return `<div class="kpi"><span class="rot">${rot}</span><span class="val ${cls}">${val}</span><span class="det">${det}</span></div>`;
  }

  function compensar(rel) {
    if (rel.restantes === 0) return '<p class="nota">Temporada encerrada.</p>';
    if (rel.saldo >= 0) {
      return `<p class="ok">Saldo ${sinal(rel.saldo)}: em dia com a planejada. Basta cumprir os ${fmt(rel.previstoRestante)} pontos previstos nos ${rel.restantes} jogos restantes.</p>`;
    }
    const itens = rel.compensar.map((j) => `<li>
        <span class="rd">R${j.r}</span> ${j.casa ? 'vs' : '@'} <strong>${nomeTime(j.adv)}</strong>
        <span class="muda">${fmt(j.previsto)} → 3</span> <span class="pos">+${fmt(j.ganho)}</span>
      </li>`).join('');
    const resto = rel.compensaFalta > 0
      ? `<p class="aviso">Mesmo vencendo todos os jogos restantes não planejados como vitória, faltam ${rel.compensaFalta} pontos para zerar o saldo.</p>` : '';
    return `<p>Saldo <strong class="neg">${sinal(rel.saldo)}</strong>. Os jogos restantes mais fáceis em que a planejada <em>não</em> previa vitória:</p>
      <ol class="compensar">${itens}</ol>${resto}`;
  }

  function grafico(serie) {
    const W = 460, H = 220, m = { l: 34, r: 10, t: 10, b: 24 };
    const maxR = serie.length;
    const maxY = Math.max(meta(), ...serie.map((s) => Math.max(s.planejado, s.realizado ?? 0)), 1);
    const x = (r) => m.l + ((r) / maxR) * (W - m.l - m.r);
    const y = (v) => H - m.b - (v / maxY) * (H - m.t - m.b);
    const linha = (k) => {
      const pts = [[0, 0], ...serie.filter((s) => s[k] !== null).map((s) => [s.r, s[k]])];
      return pts.map(([r, v], i) => `${i ? 'L' : 'M'}${x(r).toFixed(1)},${y(v).toFixed(1)}`).join('');
    };
    const ticksY = [0, Math.round(maxY / 2), maxY];
    const ticksX = [1, 10, 19, 28, maxR].filter((v, i, a) => a.indexOf(v) === i && v <= maxR);
    // Faixas invisíveis por rodada: ao passar o mouse, mostra guia, pontos e a dica com os valores.
    const larg = (W - m.l - m.r) / maxR;
    const faixas = serie.map((s) => `<rect class="faixa" data-r="${s.r}" x="${(x(s.r) - larg / 2).toFixed(1)}" y="${m.t}" width="${larg.toFixed(1)}" height="${H - m.t - m.b}"/>`).join('');
    return `<div class="grafico-wrap"><svg class="grafico" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pontos acumulados: realizado e planejado">
      ${ticksY.map((v) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" class="grade"/><text x="${m.l - 6}" y="${y(v) + 4}" class="eixo" text-anchor="end">${v}</text>`).join('')}
      ${ticksX.map((r) => `<text x="${x(r)}" y="${H - 6}" class="eixo" text-anchor="middle">${r}</text>`).join('')}
      <line x1="${x(st.ateRodada)}" x2="${x(st.ateRodada)}" y1="${m.t}" y2="${H - m.b}" class="marcador"/>
      <path d="${linha('planejado')}" class="l-plan"/>
      <path d="${linha('realizado')}" class="l-real"/>
      <g class="hover" visibility="hidden">
        <line class="guia" y1="${m.t}" y2="${H - m.b}"/>
        <circle class="pt-plan" r="4"/><circle class="pt-real" r="4"/>
      </g>
      ${faixas}
    </svg><div class="dica" hidden></div></div>
    <p class="legenda"><span class="sw plan"></span>Planejado <span class="sw real"></span>Realizado <span class="nota">· eixo X = rodada</span></p>`;
  }

  // ---------- aba Jogos ----------
  function renderJogos() {
    const x = cfg();
    const rel = P.relatorio(comp(), st.time, opts(st.time));
    const jogos = [...rel.jogos].sort((a, b) => a.r - b.r || a.n - b.n);
    let acum = 0; // saldo acumulado: acima (+) ou abaixo (−) da planejada até cada jogo
    $('#aba-jogos').innerHTML = `
      <h2>Jogos do ${nomeTime(st.time)}</h2>
      <p class="nota">Edite um placar para simular ou corrigir. Placares em <span class="editado-amostra">amarelo</span> foram editados por você e ficam salvos neste navegador.</p>
      <table class="jogos">
        <thead><tr><th>Rod.</th><th>Data</th><th>Mandante</th><th>Placar</th><th>Visitante</th><th>xP odds</th><th>Previsto</th><th>Realizado</th><th>Saldo</th><th title="Soma dos saldos até este jogo">Acumulado</th></tr></thead>
        <tbody>${jogos.map((j) => {
          if (j.jogado) acum += j.saldo;
          const jogo = comp().jogos.find((g) => g.n === j.n);
          const p = x.placares[j.n] ?? (jogo.gm !== null ? [jogo.gm, jogo.gv] : ['', '']);
          const ed = x.placares[j.n] ? 'editado' : '';
          const fora = j.r > st.ateRodada ? 'futuro' : '';
          return `<tr class="${fora}">
            <td>${j.r}</td><td>${dataBR(j.data)}</td>
            <td class="${jogo.m === st.time ? 'eu' : ''}">${nomeTime(jogo.m)}</td>
            <td class="placar ${ed}"><input type="number" min="0" data-n="${j.n}" data-lado="0" value="${p[0]}"> × <input type="number" min="0" data-n="${j.n}" data-lado="1" value="${p[1]}"></td>
            <td class="${jogo.v === st.time ? 'eu' : ''}">${nomeTime(jogo.v)}</td>
            <td class="nota">${j.xp === null ? '' : j.xp.toFixed(2).replace('.', ',')}</td>
            <td class="${classeVal(j.previsto)}">${fmt(j.previsto)}</td>
            <td>${j.jogado ? j.realizado : ''}</td>
            <td class="${j.jogado ? classeSaldo(j.saldo) : ''}">${j.jogado ? sinal(j.saldo) : ''}</td>
            <td class="acum ${j.jogado ? classeSaldo(acum) : ''}">${j.jogado ? `${acum > 0 ? '▲' : acum < 0 ? '▼' : '='} ${sinal(acum)}` : ''}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>`;
    document.querySelectorAll('#aba-jogos input').forEach((inp) => inp.addEventListener('change', () => {
      const n = inp.dataset.n;
      const ins = document.querySelectorAll(`#aba-jogos input[data-n="${n}"]`);
      const a = ins[0].value, b = ins[1].value;
      if (a === '' && b === '') delete x.placares[n];
      else if (a !== '' && b !== '') x.placares[n] = [Number(a), Number(b)];
      else return;
      salvar(); render();
    }));
  }

  // ---------- aba Classificação ----------
  function renderClassif() {
    const x = cfg();
    const planos = {};
    if (st.modo === 'manual') for (const t of comp().times) {
      const k = chaveManual(t.id);
      if (x.manual[k]) planos[t.id] = x.manual[k];
    }
    const cl = P.classificacao(comp(), { meta: meta(), ateRodada: st.ateRodada, placares: x.placares, forcas: x.forcas, params: paramsMeta(), planos });
    // Com grupos (ex.: Gauchão), a classificação é por grupo; a posição "Tabela" também.
    const grupos = comp().grupos ?? { '': comp().times.map((t) => t.id) };
    const tabelas = Object.entries(grupos).map(([nomeG, ids]) => {
      const ls = cl.filter((l) => ids.includes(l.time.id));
      [...ls].sort((a, b) => b.realizado - a.realizado || a.j - b.j || a.time.nome.localeCompare(b.time.nome)).forEach((l, i) => { l.posG = i + 1; });
      return `${nomeG ? `<h3>${nomeG}</h3>` : ''}
      <table class="classif">
        <thead><tr><th>#</th><th>Time</th><th>Pts</th><th>J</th><th>Previsto</th><th>Saldo</th><th>Atual</th><th>Projeção</th><th>Tabela</th><th>Dif.</th></tr></thead>
        <tbody>${ls.map((l, i) => {
          const d = l.posG - (i + 1);
          return `<tr class="${l.time.id === st.time ? 'eu' : ''}" data-time="${l.time.id}">
            <td>${i + 1}</td><td class="adv">${l.time.nome}</td><td>${l.realizado}</td><td>${l.j}</td>
            <td>${fmt(l.previstoAteAgora)}</td><td class="${classeSaldo(l.saldo)}">${sinal(l.saldo)}</td>
            <td>${pct(l.pct)}</td><td>${fmt(l.projecao)}</td><td>${l.posG}º</td>
            <td class="${classeSaldo(d)}">${d === 0 ? '=' : (d > 0 ? '▲' : '▼') + Math.abs(d)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>`;
    }).join('');
    $('#aba-classif').innerHTML = `
      <h2>Classificação planejada — rodada ${st.ateRodada}, meta ${meta()}</h2>
      <p class="nota">Ordenada pelo saldo (realizado − previsto). "Tabela" é a posição por pontos (desempate simplificado). Todos com a planejada automática${st.modo === 'manual' ? ', exceto times com planejada manual' : ''}.</p>
      ${tabelas}`;
    document.querySelectorAll('#aba-classif tbody tr').forEach((tr) => tr.addEventListener('click', () => {
      st.time = tr.dataset.time; st.aba = 'time'; salvar(); render();
    }));
  }

  // ---------- aba Regras ----------
  function renderRegras() {
    const x = cfg();
    const c = comp();
    $('#aba-regras').innerHTML = `
      <div class="duas-colunas">
        <div>
          <h2>Como a planejada automática é montada</h2>
          <ol class="explica">
            <li>Clássico em casa recebe um valor fixo (no artigo, empate = 1).</li>
            <li><strong>Vitórias</strong>: cada meta tem um número de vitórias${c.metas.some((m) => m.vitorias) ? ` (${c.metas.filter((m) => m.vitorias).map((m) => `${m.nome}: ${m.vitorias}`).join('; ')})` : ' (sem número definido: o que sobra da meta depois dos empates preferidos)'}. Vitória em casa é o padrão: elas vão primeiro para os jogos em casa, do mais fácil ao mais difícil, e só depois para os de fora.</li>
            <li>O resto da meta vira <strong>empates (1)</strong>, nos jogos mais fáceis que sobraram; os demais são derrota (0). A soma é exatamente a meta.</li>
            <li>Dificuldade = força do adversário + peso de jogar fora + peso de clássico.</li>
          </ol>
          <p class="nota"><strong>Método odds:</strong> a ordem de dificuldade (passo 2) vem do mercado — pontos esperados = 3 × chance de vitória + chance de empate, pela média das odds de fechamento — em vez da força + pesos. A distribuição continua 3/1/0 somando a meta. Os pesos abaixo só valem para o método clássico.</p>
          <div class="form">
            <label>Peso de jogar fora <input type="number" data-p="bonusFora" value="${x.params.bonusFora}"></label>
            <label>Peso de clássico <input type="number" data-p="bonusClassico" value="${x.params.bonusClassico}"></label>
            <label title="Só vale para metas sem número de vitórias definido">Empates preferidos <input type="number" min="0" data-p="empates" value="${x.params.empates}"></label>
            <label>Clássico em casa vale
              <select data-p="classicoEmCasa">
                ${[['1', '1 (empate)'], ['3', '3 (vitória)'], ['0', '0 (derrota)'], ['', 'sem regra fixa']].map(([v, t]) =>
                  `<option value="${v}" ${String(x.params.classicoEmCasa ?? '') === v ? 'selected' : ''}>${t}</option>`).join('')}
              </select>
            </label>
          </div>
          <h2>Metas (pontos)</h2>
          <div class="form">
            ${c.metas.map((m) => `<label>${m.nome} <input type="number" data-meta="${m.id}" value="${x.metas[m.id]}"></label>`).join('')}
          </div>
          <h2>Clássicos cadastrados</h2>
          <p class="nota">${c.rivais.map(([a, b]) => `${siglaTime(a)}×${siglaTime(b)}`).join(' · ')}</p>
          <button id="btn-regras-padrao">Restaurar regras padrão</button>
        </div>
        <div>
          <h2>Força dos times</h2>
          <p class="nota">${c.forcaFonte}. Quanto maior, mais difícil o adversário.</p>
          <div class="form forcas">
            ${[...c.times].sort((a, b) => x.forcas[b.id] - x.forcas[a.id]).map((t) =>
              `<label>${t.nome} <input type="number" data-forca="${t.id}" value="${x.forcas[t.id]}"></label>`).join('')}
          </div>
        </div>
      </div>`;
    const num = (v) => (v === '' ? null : Number(v));
    document.querySelectorAll('#aba-regras [data-p]').forEach((el) => el.addEventListener('change', () => {
      x.params[el.dataset.p] = num(el.value); salvar(); render();
    }));
    document.querySelectorAll('#aba-regras [data-meta]').forEach((el) => el.addEventListener('change', () => {
      x.metas[el.dataset.meta] = Number(el.value); salvar(); render();
    }));
    document.querySelectorAll('#aba-regras [data-forca]').forEach((el) => el.addEventListener('change', () => {
      x.forcas[el.dataset.forca] = Number(el.value); salvar(); render();
    }));
    $('#btn-regras-padrao').addEventListener('click', () => {
      x.params = { ...P.PARAMS_PADRAO, empates: c.empatesPadrao ?? P.PARAMS_PADRAO.empates };
      x.forcas = P.forcasPadrao(c);
      x.metas = Object.fromEntries(c.metas.map((m) => [m.id, m.pontos]));
      salvar(); render();
    });
  }

  // ---------- resultados ao vivo (ESPN) ----------
  // Completa, em memória, os resultados saídos depois da última atualização gravada nos dados.
  // Só para a competição aberta, em andamento, no máximo 10 dias; consultas guardadas por 15 min.
  const aoVivo = {};
  const hojeISO = () => new URLSearchParams(location.search).get('hoje') ?? new Date().toISOString().slice(0, 10);
  const somaDiasISO = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

  async function completarAoVivo() {
    const c = comp();
    const cfgE = c.espn;
    if (!cfgE || !window.Espn || aoVivo[c.id]?.estado === 'buscando') return;
    const hoje = hojeISO();
    if (hoje < cfgE.inicio || hoje > somaDiasISO(cfgE.fim, 3)) return;
    const ultima = c.jogos.filter((j) => j.gm !== null && j.data).map((j) => j.data).sort().pop();
    let de = [cfgE.inicio, ultima ?? cfgE.inicio, somaDiasISO(hoje, -10)].sort().pop();
    const ate = hoje < cfgE.fim ? hoje : cfgE.fim;
    if (de > ate) return;

    const chave = `cp.espn.${c.id}.${de}.${ate}`;
    aoVivo[c.id] = { estado: 'buscando' };
    renderAoVivo();
    try {
      let cache = null;
      try { cache = JSON.parse(sessionStorage.getItem(chave)); } catch (e) { /* ignora */ }
      let eventos;
      if (cache && Date.now() - cache.t < 15 * 60 * 1000) eventos = cache.eventos;
      else {
        eventos = [];
        for (const d of Espn.dias(de, ate)) eventos.push(...await Espn.buscarDia(cfgE.liga, d));
        try { sessionStorage.setItem(chave, JSON.stringify({ t: Date.now(), eventos })); } catch (e) { /* ignora */ }
      }
      const rodadaAntes = P.ultimaRodadaComPlacar(c, cfg().placares);
      const res = Espn.aplicar(c, eventos);
      if (st.comp === c.id && st.ateRodada === rodadaAntes) st.ateRodada = P.ultimaRodadaComPlacar(c, cfg().placares);
      aoVivo[c.id] = { estado: 'ok', placares: res.placares, hora: new Date() };
    } catch (err) {
      aoVivo[c.id] = { estado: 'erro', msg: err.message };
    }
    render();
  }

  function renderAoVivo() {
    const a = aoVivo[st.comp];
    const el = $('#ao-vivo');
    if (!a) { el.textContent = ''; return; }
    const hh = a.hora ? a.hora.toTimeString().slice(0, 5) : '';
    el.textContent = a.estado === 'buscando' ? 'Consultando resultados recentes na ESPN…'
      : a.estado === 'erro' ? 'Não foi possível consultar a ESPN agora; mostrando os dados gravados.'
      : a.placares ? `Ao vivo: ${a.placares} resultado(s) da ESPN incluído(s) às ${hh}.`
      : `Ao vivo: conferido na ESPN às ${hh}, sem resultados novos.`;
    el.className = `ao-vivo ${a.estado}`;
  }

  // ---------- render geral ----------
  function render() {
    montarControles();
    ({ time: renderTime, jogos: renderJogos, classif: renderClassif, regras: renderRegras })[st.aba]();
    renderAoVivo();
  }

  // ---------- eventos fixos ----------
  function trocarComp(id) {
    // lembra time, meta e rodada de cada campeonato, e o último campeonato aberto de cada ano
    st.porCompSel ??= {};
    st.porCompSel[st.comp] = { time: st.time, metaId: st.metaId, ateRodada: st.ateRodada };
    st.compDoAno ??= {};
    st.compDoAno[anoDe(comp())] = st.comp;
    st.comp = id;
    const s = st.porCompSel[st.comp] ?? {};
    st.time = s.time ?? null; st.metaId = s.metaId ?? comp().metas[0].id; st.ateRodada = s.ateRodada ?? null;
    salvar(); render(); completarAoVivo();
  }
  $('#sel-comp').addEventListener('change', (e) => trocarComp(e.target.value));
  $('#sel-ano').addEventListener('change', (e) => {
    const ano = e.target.value;
    const lembrado = st.compDoAno?.[ano];
    const doAno = Object.values(COMPS).filter((x) => anoDe(x) === ano).sort((a, b) => a.id.localeCompare(b.id));
    trocarComp(lembrado && COMPS[lembrado] ? lembrado : doAno[0].id);
  });
  $('#sel-time').addEventListener('change', (e) => { st.time = e.target.value; salvar(); render(); });
  $('#sel-meta').addEventListener('change', (e) => { st.metaId = e.target.value; salvar(); render(); });
  $('#inp-meta-pts').addEventListener('change', (e) => { cfg().metas[st.metaId] = Number(e.target.value); salvar(); render(); });
  $('#sel-modo').addEventListener('change', (e) => { st.modo = e.target.value; salvar(); render(); });
  $('#sel-metodo').addEventListener('change', (e) => { cfg().params.metodo = e.target.value; salvar(); render(); });
  $('#rng-rodada').addEventListener('input', (e) => { st.ateRodada = Number(e.target.value); salvar(); render(); });
  document.querySelectorAll('.abas button').forEach((b) => b.addEventListener('click', () => { st.aba = b.dataset.aba; salvar(); render(); }));

  $('#btn-exportar').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(st, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `classificacao-planejada-${st.comp}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('#inp-importar').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const s = JSON.parse(await f.text());
      if (!COMPS[s.comp]) throw new Error('campeonato desconhecido');
      st = Object.assign(padrao(), s); salvar(); render();
    } catch (err) { alert(`Arquivo inválido: ${err.message}`); }
    e.target.value = '';
  });
  $('#btn-resetar').addEventListener('click', () => {
    if (!confirm('Apagar placares editados, planejadas manuais e regras alteradas deste navegador?')) return;
    localStorage.removeItem(CHAVE); st = padrao(); render();
  });

  render();
  completarAoVivo();
  window.App = { completarAoVivo }; // para depuração
})();
