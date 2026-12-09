// Integração com a API pública de placares da ESPN. Usado pelo script de atualização (Node)
// e pela página (completa resultados ao abrir). Sem dependências.
(function (root) {
  'use strict';

  const BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';

  // Nome na ESPN (normalizado) → nome na nossa base (normalizado), quando diferem.
  const ALIAS = {
    'vasco da gama': 'vasco',
    'red bull bragantino': 'bragantino',
    'caxias do sul': 'caxias',
    'sao jose rs': 'sao jose',
    'sao luiz rs': 'sao luiz',
    'noroeste': 'noroeste',
    'primavera sp': 'primavera',
    'guarany de bage': 'guarany de bage',
    'athletico paranaense': 'athletico pr',
    'atletico mineiro': 'atletico mg',
    'brasil pelotas': 'brasil de pelotas',
    'juventus sp': 'juventus',
    'inter limeira': 'inter de limeira',
    'operario pr': 'operario pr',
    'america mineiro': 'america mg',
  };

  function normalizar(s) {
    let n = String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').trim()
      .replace(/^(ec|ae|sc|fc|ca|se|cr|ce) /, '');
    return ALIAS[n] ?? n;
  }

  /** Mapa nomeESPN → id do time, para os times da competição. */
  function casarTimes(comp, nomesEspn) {
    const porNome = {};
    for (const t of comp.times) {
      porNome[normalizar(t.nome)] = t.id;
      porNome[normalizar(t.id)] = t.id;
    }
    // Times com nome "A" na base e "A-RS"/"Red Bull A" na ESPN também casam pelo nome contido.
    const mapa = {}, semPar = [];
    for (const nome of nomesEspn) {
      const n = normalizar(nome);
      let id = porNome[n];
      if (!id) {
        const cand = comp.times.filter((t) => { const b = normalizar(t.nome); return n.startsWith(b + ' ') || b.startsWith(n + ' '); });
        if (cand.length === 1) id = cand[0].id;
      }
      if (id) mapa[nome] = id; else semPar.push(nome);
    }
    return { mapa, semPar };
  }

  /** Eventos de um dia (AAAAMMDD) no formato simples {id, data, mandante, visitante, gm, gv, encerrado}. */
  async function buscarDia(liga, dia, fetchFn = fetch) {
    const r = await fetchFn(`${BASE}/${liga}/scoreboard?dates=${dia}`);
    if (!r.ok) throw new Error(`ESPN ${liga} ${dia}: HTTP ${r.status}`);
    const j = await r.json();
    return (j.events ?? []).map((e) => {
      const c = e.competitions[0];
      const casa = c.competitors.find((x) => x.homeAway === 'home');
      const fora = c.competitors.find((x) => x.homeAway === 'away');
      const enc = !!e.status?.type?.completed;
      return {
        id: e.id, data: e.date, mandante: casa.team.displayName, visitante: fora.team.displayName,
        gm: enc ? Number(casa.score) : null, gv: enc ? Number(fora.score) : null, encerrado: enc,
      };
    });
  }

  /**
   * Aplica eventos da ESPN na competição (altera comp.jogos). Regras:
   * - um jogo nosso casa com o evento de mesmo espnId; senão, com o primeiro evento do mesmo confronto
   *   (mandante × visitante) que ainda não tem espnId; se esse jogo já tem placar, só com data a até 3 dias. Com tabela provisória, o confronto casa nos
   *   dois sentidos e o mando oficial é adotado.
   * - eventos que não casam (mata-mata que repete confronto já casado, times de fora) são ignorados.
   * - se a tabela era provisória e todos os jogos ganharam data oficial, as rodadas são recalculadas
   *   pela ordem dos jogos de cada time e a tabela deixa de ser provisória.
   * Devolve {placares, datas, mandosTrocados, ignorados, semPar, tabelaOficial}.
   */
  function aplicar(comp, eventos) {
    const res = { placares: 0, datas: 0, mandosTrocados: 0, ignorados: 0, semPar: [], tabelaOficial: false };
    const { mapa, semPar } = casarTimes(comp, [...new Set(eventos.flatMap((e) => [e.mandante, e.visitante]))]);
    res.semPar = semPar;
    const porEspn = new Map(comp.jogos.filter((j) => j.espn).map((j) => [j.espn, j]));
    for (const e of [...eventos].sort((a, b) => a.data.localeCompare(b.data))) {
      const m = mapa[e.mandante], v = mapa[e.visitante];
      if (!m || !v) { res.ignorados++; continue; }
      let jogo = porEspn.get(e.id);
      if (!jogo) {
        // Jogo já com placar só casa se a data for próxima (evita que mata-mata sobrescreva a fase de pontos).
        const livre = (j) => !j.espn && (j.gm === null || !j.data || Math.abs(Date.parse(j.data) - Date.parse(e.data.slice(0, 10))) <= 3 * 864e5);
        jogo = comp.jogos.find((j) => livre(j) && j.m === m && j.v === v)
          ?? (comp.tabelaProvisoria ? comp.jogos.find((j) => livre(j) && j.m === v && j.v === m) : undefined);
        if (!jogo) { res.ignorados++; continue; }
        jogo.espn = e.id;
        porEspn.set(e.id, jogo);
      }
      if (jogo.m !== m) { jogo.m = m; jogo.v = v; res.mandosTrocados++; }
      const data = e.data.slice(0, 10);
      if (jogo.data !== data) { jogo.data = data; res.datas++; }
      if (e.encerrado && (jogo.gm !== e.gm || jogo.gv !== e.gv)) { jogo.gm = e.gm; jogo.gv = e.gv; res.placares++; }
      // Fontes com rodada oficial (Dados Futebol) a informam; a ESPN não.
      if (e.rodada && jogo.r !== e.rodada) { jogo.r = e.rodada; res.rodadas = (res.rodadas ?? 0) + 1; }
    }
    if (comp.tabelaProvisoria && comp.jogos.every((j) => j.espn)) {
      if (!eventos.every((e) => e.rodada)) { // sem rodada oficial: estima pela ordem dos jogos de cada time
        const ord = [...comp.jogos].sort((a, b) => a.data.localeCompare(b.data) || a.n - b.n);
        const cont = {};
        for (const j of ord) {
          cont[j.m] = (cont[j.m] ?? 0) + 1; cont[j.v] = (cont[j.v] ?? 0) + 1;
          j.r = Math.max(cont[j.m], cont[j.v]);
        }
      }
      comp.tabelaProvisoria = false;
      res.tabelaOficial = true;
    }
    return res;
  }

  /** Lista de dias AAAAMMDD entre duas datas ISO (inclusive). */
  function dias(de, ate) {
    const out = [];
    const d = new Date(`${de.slice(0, 10)}T12:00:00Z`), f = new Date(`${ate.slice(0, 10)}T12:00:00Z`);
    while (d <= f) { out.push(d.toISOString().slice(0, 10).replace(/-/g, '')); d.setUTCDate(d.getUTCDate() + 1); }
    return out;
  }

  const api = { BASE, normalizar, casarTimes, buscarDia, aplicar, dias };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Espn = api;
})(typeof window !== 'undefined' ? window : globalThis);
