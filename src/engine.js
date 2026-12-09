// Motor da Classificação Planejada. Sem dependências; roda no navegador e no Node.
(function (root) {
  'use strict';

  const PARAMS_PADRAO = {
    bonusFora: 40,      // quanto "pesa" jogar fora, na mesma escala da força (pontos/temporada)
    bonusClassico: 20,  // dificuldade extra de clássico (vale para a ordenação)
    empates: 3,         // nº de empates preferido na planejada (inclui os fixos)
    classicoEmCasa: 1,  // regra fixa: clássico em casa vale 1 (null = sem regra fixa)
    metodo: 'classico', // como ordenar a dificuldade: 'classico' (força + mando + clássico) | 'odds' (mercado)
  };

  const pontos = (gp, gc) => (gp > gc ? 3 : gp === gc ? 1 : 0);

  function ehClassico(comp, a, b) {
    return comp.rivais.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  }

  /** Jogos de um time, com perspectiva do time. placares: {n: [gm, gv]} sobrescreve o dataset. */
  function jogosDoTime(comp, timeId, placares = {}) {
    return comp.jogos
      .filter((j) => j.m === timeId || j.v === timeId)
      .map((j) => {
        const casa = j.m === timeId;
        const p = placares[j.n] ?? (j.gm !== null ? [j.gm, j.gv] : null);
        const gp = p ? (casa ? p[0] : p[1]) : null;
        const gc = p ? (casa ? p[1] : p[0]) : null;
        let xp = null;
        if (j.odd) {
          const inv = j.odd.map((o) => 1 / o);
          const tot = inv[0] + inv[1] + inv[2];
          const [ph, pd, pa] = inv.map((x) => x / tot); // remove a margem da casa de apostas
          xp = 3 * (casa ? ph : pa) + pd;
        } else if (j.xpEst) {
          xp = casa ? j.xpEst[0] : j.xpEst[1];
        }
        return {
          n: j.n, r: j.r, data: j.data, casa,
          adv: casa ? j.v : j.m,
          classico: ehClassico(comp, j.m, j.v),
          gp, gc,
          pts: p ? pontos(gp, gc) : null,
          xp, // pontos esperados pelo mercado (null se não houver odds)
        };
      });
  }

  function dificuldade(jogo, forcas, params) {
    // Método odds: a dificuldade vem só do mercado (já embute mando e rivalidade).
    if (params.metodo === 'odds') return (3 - (jogo.xp ?? 1.35)) * 100;
    return (forcas[jogo.adv] ?? 50)
      + (jogo.casa ? 0 : params.bonusFora)
      + (jogo.classico ? params.bonusClassico : 0);
  }

  /**
   * Planejada automática: {n: 0|1|3} somando exatamente a meta (se possível).
   * 1) Regra fixa opcional: clássico em casa vale params.classicoEmCasa (padrão 1, como no artigo).
   * 2) Vitórias: params.vitorias (nº de vitórias da meta, pelo histórico) ou, sem ele, o que sobra da meta
   *    depois dos empates preferidos (params.empates). Vitória em casa é o padrão: as vitórias vão primeiro
   *    para os jogos em casa (do mais fácil ao mais difícil) e só depois para os de fora (idem).
   * 3) O resto da meta vira empates, nos jogos mais fáceis que sobraram (força + mando + clássico); o resto, 0.
   */
  function planejadaAuto(comp, timeId, meta, params = PARAMS_PADRAO, forcas = forcasPadrao(comp)) {
    const jogos = jogosDoTime(comp, timeId);
    const plan = {};
    meta = Math.max(0, Math.min(meta, jogos.length * 3));

    let fixos = 0, empatesFixos = 0;
    const fixa = params.classicoEmCasa;
    if (fixa === 0 || fixa === 1 || fixa === 3) {
      for (const j of jogos) if (j.casa && j.classico && fixos + fixa <= meta) {
        plan[j.n] = fixa; fixos += fixa; if (fixa === 1) empatesFixos++;
      }
    }

    const porDif = (a, b) => dificuldade(a, forcas, params) - dificuldade(b, forcas, params) || a.r - b.r;
    const livres = jogos.filter((j) => !(j.n in plan));
    const L = livres.length;
    const resto = meta - fixos;
    let v = Number.isFinite(params.vitorias)
      ? params.vitorias - (fixa === 3 ? fixos / 3 : 0)
      : Math.floor(Math.max(0, resto - Math.max(0, params.empates - empatesFixos)) / 3);
    v = Math.max(v, Math.ceil((resto - L) / 2)); // empates não cabem nos jogos: precisa de mais vitórias
    v = Math.max(0, Math.min(v, Math.floor(resto / 3), L));
    const e = resto - 3 * v;
    const ordemVit = [...livres.filter((j) => j.casa).sort(porDif), ...livres.filter((j) => !j.casa).sort(porDif)];
    const vitorias = new Set(ordemVit.slice(0, v).map((j) => j.n));
    const sobra = livres.filter((j) => !vitorias.has(j.n)).sort(porDif);
    for (const j of livres) plan[j.n] = vitorias.has(j.n) ? 3 : 0;
    sobra.slice(0, e).forEach((j) => { plan[j.n] = 1; });
    return plan;
  }

  /**
   * Cópia da competição sem as odds de jogos posteriores a ateRodada (para simular "o que se sabia
   * naquela rodada"). Os jogos futuros recebem um xP estimado a partir de uma nota de mercado de cada time:
   * média de (xP do time − média da liga no mesmo mando) nos jogos com odds até ateRodada.
   */
  function semOddsFuturas(comp, ateRodada) {
    const conhecidos = comp.jogos.filter((j) => j.r <= ateRodada && j.odd);
    const xpDe = (j) => {
      const inv = j.odd.map((o) => 1 / o); const t = inv[0] + inv[1] + inv[2];
      const [ph, pd, pa] = inv.map((x) => x / t);
      return [3 * ph + pd, 3 * pa + pd];
    };
    let mH = 0, mA = 0;
    for (const j of conhecidos) { const [h, a] = xpDe(j); mH += h; mA += a; }
    mH = conhecidos.length ? mH / conhecidos.length : 1.6;
    mA = conhecidos.length ? mA / conhecidos.length : 1.1;
    const soma = {}, n = {};
    for (const j of conhecidos) {
      const [h, a] = xpDe(j);
      soma[j.m] = (soma[j.m] ?? 0) + h - mH; n[j.m] = (n[j.m] ?? 0) + 1;
      soma[j.v] = (soma[j.v] ?? 0) + a - mA; n[j.v] = (n[j.v] ?? 0) + 1;
    }
    const nota = (t) => (n[t] ? soma[t] / n[t] : 0);
    const lim = (x) => Math.min(2.95, Math.max(0.05, x));
    return {
      ...comp,
      jogos: comp.jogos.map((j) => (j.r <= ateRodada ? j : {
        ...j, odd: undefined,
        xpEst: [lim(mH + nota(j.m) - nota(j.v)), lim(mA + nota(j.v) - nota(j.m))],
      })),
    };
  }

  function forcasPadrao(comp) {
    return Object.fromEntries(comp.times.map((t) => [t.id, t.forca]));
  }

  /**
   * Relatório de um time.
   * opts: { meta, ateRodada, plan, placares, forcas, params }
   */
  function relatorio(comp, timeId, opts) {
    const { meta, ateRodada, plan, placares = {}, forcas = forcasPadrao(comp), params = PARAMS_PADRAO } = opts;
    const jogos = jogosDoTime(comp, timeId, placares).map((j) => {
      const jogado = j.pts !== null && j.r <= ateRodada;
      const prev = plan[j.n] ?? 0;
      return {
        ...j,
        jogado,
        previsto: prev,
        realizado: jogado ? j.pts : null,
        saldo: jogado ? j.pts - prev : null,
        dif: dificuldade(j, forcas, params),
      };
    });

    const soma = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
    const jogados = jogos.filter((j) => j.jogado);
    const restantes = jogos.filter((j) => !j.jogado);
    const realizado = soma(jogados, (j) => j.realizado);
    const previstoAteAgora = soma(jogados, (j) => j.previsto);
    const previstoTotal = soma(jogos, (j) => j.previsto);
    const previstoRestante = soma(restantes, (j) => j.previsto);
    const saldo = realizado - previstoAteAgora;

    // Para compensar: subir os jogos restantes mais fáceis que não estão planejados como vitória.
    const compensar = [];
    let falta = -saldo;
    if (falta > 0) {
      const candidatos = restantes.filter((j) => j.previsto < 3).sort((a, b) => a.dif - b.dif);
      for (const j of candidatos) {
        if (falta <= 0) break;
        const ganho = 3 - j.previsto;
        compensar.push({ ...j, ganho });
        falta -= ganho;
      }
    }

    // Série acumulada por rodada (para gráfico).
    const serie = [];
    let accR = 0, accP = 0;
    for (let r = 1; r <= comp.rodadas; r++) {
      for (const j of jogos.filter((x) => x.r === r)) {
        accP += j.previsto;
        if (j.jogado) accR += j.realizado;
      }
      serie.push({ r, planejado: accP, realizado: r <= ateRodada ? accR : null });
    }

    return {
      jogos,
      j: jogados.length,
      realizado,
      previstoAteAgora,
      previstoTotal,
      previstoRestante,
      saldo,
      pct: previstoAteAgora ? realizado / previstoAteAgora : null,
      projecao: realizado + previstoRestante,
      faltaParaMeta: Math.max(0, meta - realizado),
      restantes: restantes.length,
      maximoPossivel: realizado + restantes.length * 3,
      compensar,
      compensaFalta: Math.max(0, falta),
      serie,
    };
  }

  /** Classificação planejada de todos os times (planejada automática, mesma meta). */
  function classificacao(comp, opts) {
    const { meta, ateRodada, placares = {}, forcas = forcasPadrao(comp), params = PARAMS_PADRAO, planos = {} } = opts;
    const linhas = comp.times.map((t) => {
      const plan = planos[t.id] ?? planejadaAuto(comp, t.id, meta, params, forcas);
      const rel = relatorio(comp, t.id, { meta, ateRodada, plan, placares, forcas, params });
      return { time: t, ...rel };
    });
    // posição na tabela real (pontos; desempate simplificado: nº de jogos e nome)
    [...linhas].sort((a, b) => b.realizado - a.realizado || a.j - b.j || a.time.nome.localeCompare(b.time.nome))
      .forEach((l, i) => { l.posReal = i + 1; });
    linhas.sort((a, b) => b.saldo - a.saldo || b.realizado - a.realizado);
    linhas.forEach((l, i) => { l.posPlan = i + 1; });
    return linhas;
  }

  /** Última rodada com algum placar. */
  function ultimaRodadaComPlacar(comp, placares = {}) {
    let r = 0;
    for (const j of comp.jogos) if (j.gm !== null || placares[j.n]) r = Math.max(r, j.r);
    return r;
  }

  const api = { PARAMS_PADRAO, pontos, semOddsFuturas, ehClassico, jogosDoTime, dificuldade, planejadaAuto, forcasPadrao, relatorio, classificacao, ultimaRodadaComPlacar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Planejada = api;
})(typeof window !== 'undefined' ? window : globalThis);
