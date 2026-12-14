// View 6, Map: where companies are headquartered, as bubbles or by state.
import * as U from '../util.js';
const d3 = window.d3, topojson = window.topojson;
const cfg = { mode: 'bubbles', state: null };

export default async function map(el, app) {
  const { D, S } = app;
  const us = await (app.cache.us || (app.cache.us = d3.json('vendor/states-10m.json')));
  if (app.S.view !== 'map') return;
  el.innerHTML = '';
  const states = topojson.feature(us, us.objects.states).features;
  const cos = D.companies.filter(c => app.active(c.sector)).map(c => Object.assign({ rr: app.retRange(c.ticker) }, c));
  const usCos = cos.filter(c => c.hqCountry === 'US'), abroad = cos.filter(c => c.hqCountry !== 'US');
  const byState = d3.rollup(usCos, v => ({ n: v.length, size: d3.sum(v, c => c.size), list: v, ret: d3.median(v, c => c.rr) }), c => c.hqRegion);
  const q = Math.max(.1, d3.quantile(cos.map(c => Math.abs(c.rr ?? 0)).sort(d3.ascending), .8));
  const col = d3.scaleLinear([-q, 0, q], ['#d9482b', '#f1efea', '#2166ac']).clamp(true), qs = U.pct0(q, 0);
  const span = `${d3.timeFormat('%b %Y')(D.wDates[S.range[0]])} to ${d3.timeFormat('%b %Y')(D.wDates[S.range[1]])}`;

  const grid = d3.select(el).append('div').attr('class', 'grid').style('grid-template-columns', 'minmax(0,1.7fr) minmax(0,1fr)');
  const p1 = U.panel(grid.node(), 'Where S&P 500 companies are headquartered', `${usCos.length} companies in the United States. Color is the return over ${span}. Click a state to see its companies.`);
  const ctl = p1.append('div').attr('class', 'controls');
  [['bubbles', 'Company bubbles'], ['states', 'State totals']].forEach(([k, l]) => ctl.append('button').attr('class', cfg.mode === k ? 'on' : null).text(l).on('click', () => { cfg.mode = k; app.update({}); }));
  if (cfg.state) ctl.append('button').text(`Clear ${cfg.state}`).on('click', () => { cfg.state = null; app.update({}); });
  const lg = ctl.append('span').attr('class', 'legend');
  lg.append('span').text('−' + qs); lg.append('span').attr('class', 'bar').style('background', 'linear-gradient(90deg,#d9482b,#f1efea,#2166ac)'); lg.append('span').text(`+${qs} return, ${cfg.mode === 'bubbles' ? 'bubble area is ' + D.sizeLabel.toLowerCase() : 'median of the state'}`);
  const a = U.svgIn(p1, 500);
  const proj = d3.geoAlbersUsa().fitSize([a.w, a.h], { type: 'FeatureCollection', features: states }), path = d3.geoPath(proj);
  const pick = name => { cfg.state = cfg.state === name ? null : name; app.update({}); };
  a.svg.selectAll('path.st').data(states).join('path').attr('class', 'st').attr('d', path)
    .attr('fill', d => { const s = byState.get(d.properties.name); return cfg.mode === 'states' ? (s && s.ret != null ? col(s.ret) : '#f4f5f2') : (cfg.state === d.properties.name ? '#dbe6fb' : '#eef0f3'); })
    .attr('stroke', d => cfg.state === d.properties.name ? '#14213d' : '#fff').attr('stroke-width', d => cfg.state === d.properties.name ? 2 : 1).style('cursor', 'pointer')
    .on('mousemove', (e, d) => { const s = byState.get(d.properties.name); U.tip(e, `<b>${d.properties.name}</b><br>${s ? s.n : 0} companies<br>${D.sizeLabel}: ${U.money(s ? s.size : 0)}<br>Median return in range: ${s ? U.pct(s.ret) : 'n/a'}`); })
    .on('mouseleave', U.untip).on('click', (e, d) => pick(d.properties.name));
  a.svg.selectAll('path.st').filter(d => cfg.state === d.properties.name).raise();
  if (cfg.mode === 'states') {
    a.svg.selectAll('text.n').data(states.filter(d => byState.has(d.properties.name))).join('text').attr('transform', d => `translate(${path.centroid(d)})`).attr('text-anchor', 'middle').attr('font-size', 10.5).attr('font-weight', 600).attr('pointer-events', 'none').text(d => byState.get(d.properties.name).n);
  } else {
    const r = d3.scaleSqrt([0, d3.max(usCos, c => c.size)], [2, 26]);
    const pts = usCos.map(c => ({ c, p: proj([c.hqLon, c.hqLat]) })).filter(d => d.p).sort((p, q) => q.c.size - p.c.size);
    a.svg.selectAll('circle').data(pts).join('circle').attr('cx', d => d.p[0]).attr('cy', d => d.p[1]).attr('r', d => r(d.c.size))
      .attr('fill', d => d.c.rr == null ? '#bbb' : col(d.c.rr)).attr('fill-opacity', d => !cfg.state || d.c.hqRegion === cfg.state ? .85 : .2)
      .attr('stroke', d => S.tickers.includes(d.c.ticker) ? '#111' : '#5b6779').attr('stroke-width', d => S.tickers.includes(d.c.ticker) ? 2 : .5).style('cursor', 'pointer')
      .on('mousemove', (e, d) => U.tip(e, `<b>${d.c.ticker}</b> ${d.c.name}<br>${d.c.hqCity}, ${d.c.hqRegion}${d.c.hqPrecision === 'state' ? ' (placed at state level)' : ''}<br>${D.sizeLabel}: ${U.money(d.c.size)}<br>Return in range: ${U.pct(d.c.rr)}`))
      .on('mouseleave', U.untip).on('click', (e, d) => app.select(d.c.ticker, true));
  }

  const right = grid.append('div').attr('class', 'grid').style('align-content', 'start');
  const rank = [...byState].map(([k, v]) => ({ k, ...v })).sort((p, q) => q.n - p.n).slice(0, 12);
  const p2 = U.panel(right.node(), 'States with the most headquarters', 'Number of companies. Click a bar to select the state.');
  const b = U.svgIn(p2, 18 * rank.length + 6), mb = { l: 110, r: 30 };
  const bx = d3.scaleLinear([0, d3.max(rank, d => d.n) || 1], [mb.l, b.w - mb.r]), by = d3.scaleBand(rank.map(d => d.k), [2, b.h - 2]).padding(.18);
  const g = b.svg.selectAll('g').data(rank).join('g').style('cursor', 'pointer').on('click', (e, d) => pick(d.k));
  g.append('text').attr('x', mb.l - 6).attr('y', d => by(d.k) + by.bandwidth() / 2 + 4).attr('text-anchor', 'end').attr('font-size', 11).attr('font-weight', d => d.k === cfg.state ? 700 : 400).text(d => d.k);
  g.append('rect').attr('x', mb.l).attr('y', d => by(d.k)).attr('height', by.bandwidth()).attr('width', d => bx(d.n) - mb.l).attr('fill', d => d.k === cfg.state ? '#14213d' : '#9fb0c9');
  g.append('text').attr('x', d => bx(d.n) + 4).attr('y', d => by(d.k) + by.bandwidth() / 2 + 4).attr('font-size', 10.5).text(d => d.n);

  const scope = cfg.state ? (byState.get(cfg.state)?.list || []) : usCos;
  const p3 = U.panel(right.node(), `Sector mix, ${cfg.state || 'all US headquarters'}`, `${scope.length} companies, share by count.`);
  const mix = d3.rollups(scope, v => v.length, c => c.sector).sort((p, q) => q[1] - p[1]);
  const c3 = U.svgIn(p3, 30); let acc = 0; const tot = scope.length || 1, cw = c3.w;
  c3.svg.selectAll('rect').data(mix).join('rect').attr('x', d => { const x0 = acc; acc += d[1] / tot * cw; return x0; }).attr('width', d => Math.max(0, d[1] / tot * cw - 1)).attr('height', 26).attr('fill', d => U.sectorColor(d[0]))
    .on('mousemove', (e, d) => U.tip(e, `<b>${d[0]}</b><br>${d[1]} companies, ${U.pct0(d[1] / tot, 0)}`)).on('mouseleave', U.untip);
  p3.append('div').attr('class', 'legend').selectAll('span').data(mix.slice(0, 6)).join('span').html(d => `<i style="display:inline-block;width:9px;height:9px;background:${U.sectorColor(d[0])}"></i> ${U.short(d[0])} ${d[1]}`);
  const box = p3.append('div').attr('class', 'scroll').style('max-height', '150px').style('margin-top', '6px');
  const tb = box.append('table').attr('class', 't'); tb.append('tr').html('<th>Company</th><th>City</th><th class="num">In range</th>');
  scope.slice().sort((p, q) => q.size - p.size).slice(0, cfg.state ? 100 : 12).forEach(c => { const tr = tb.append('tr').attr('class', 'row').on('click', () => app.select(c.ticker, true));
    tr.append('td').html(`<b>${c.ticker}</b> <span class="hint">${c.name.slice(0, 20)}</span>`); tr.append('td').text(c.hqCity); tr.append('td').attr('class', 'num ' + U.cls(c.rr)).text(U.pct(c.rr, 0)); });

  const p4 = U.panel(right.node(), `Headquartered outside the United States (${abroad.length})`, 'Listed here so they are not silently dropped from the map.');
  const box2 = p4.append('div').attr('class', 'scroll').style('max-height', '130px'); const t2 = box2.append('table').attr('class', 't');
  abroad.sort((p, q) => q.size - p.size).forEach(c => { const tr = t2.append('tr').attr('class', 'row').on('click', () => app.select(c.ticker, true));
    tr.append('td').html(`<b>${c.ticker}</b> <span class="hint">${c.name.slice(0, 22)}</span>`); tr.append('td').text(`${c.hqCity}, ${c.hqRegion}`); tr.append('td').attr('class', 'num ' + U.cls(c.rr)).text(U.pct(c.rr, 0)); });
}
