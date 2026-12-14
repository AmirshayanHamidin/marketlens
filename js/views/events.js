// View 7, Events and Anomalies: replay a market event, compare sectors, and track unusual days.
import * as U from '../util.js';
const d3 = window.d3;
const cfg = { ev: 'covid2020', week: null };

export default function events(el, app) {
  const { D, S } = app, E = D.events, ev = E.events.find(e => e.id === cfg.ev);
  const rows = E.rows.filter(r => r.event === cfg.ev), mk = rows.find(r => r.sector === 'Market'), secRows = rows.filter(r => r.sector !== 'Market');
  const top = d3.select(el).append('div').attr('class', 'grid').style('grid-template-columns', 'minmax(0,1.5fr) minmax(0,1fr)');

  const p1 = U.panel(top.node(), `${ev.name}: the index from peak to recovery`,
    `The market fell ${U.pct0(-mk.drop)} in ${mk.daysToTrough} days and took ${mk.daysToRecover ?? 'more than the available'} days to get back to its peak. ${S.sectors.size ? 'Selected sectors are drawn in color.' : 'Pick sectors above to overlay them.'}`);
  const ctl = p1.append('div').attr('class', 'controls');
  E.events.forEach(e => ctl.append('button').attr('class', e.id === cfg.ev ? 'on' : null).text(e.name).on('click', () => { cfg.ev = e.id; app.update({}); }));
  const i0 = D.market.dates.indexOf(D.market.dates.find(d => d >= ev.start)), i1 = D.market.dates.findLastIndex(d => d <= ev.end);
  const dates = D.mDates.slice(i0, i1 + 1), base = D.market.dates.indexOf(mk.peakDate);
  const norm = arr => arr.slice(i0, i1 + 1).map(v => 100 * v / arr[base]);
  const lines = [{ s: 'Market', v: norm(D.market.index) }, ...D.sectors.filter(s => S.sectors.has(s)).map(s => ({ s, v: norm(D.market.sectors[s]) }))];
  const a = U.svgIn(p1, 300), m = { l: 44, r: 12, t: 16, b: 22 };
  const x = d3.scaleTime([dates[0], dates.at(-1)], [m.l, a.w - m.r]);
  const y = d3.scaleLinear([d3.min(lines, l => d3.min(l.v)) - 3, d3.max(lines, l => d3.max(l.v)) + 3], [a.h - m.b, m.t]);
  U.axes(a.svg, x, y, a.w, a.h, m, { yLabel: 'Index, peak = 100', xTicks: 8 });
  const pd = U.parseDate(mk.peakDate), td = U.parseDate(mk.troughDate), rd = mk.recoveryDate ? U.parseDate(mk.recoveryDate) : null;
  a.svg.append('rect').attr('x', x(pd)).attr('width', x(td) - x(pd)).attr('y', m.t).attr('height', a.h - m.b - m.t).attr('fill', '#d9482b').attr('opacity', .12);
  if (rd && rd <= dates.at(-1)) a.svg.append('rect').attr('x', x(td)).attr('width', x(rd) - x(td)).attr('y', m.t).attr('height', a.h - m.b - m.t).attr('fill', '#2166ac').attr('opacity', .08);
  a.svg.append('line').attr('x1', m.l).attr('x2', a.w - m.r).attr('y1', y(100)).attr('y2', y(100)).attr('stroke', '#14213d').attr('stroke-dasharray', '3,3');
  a.svg.selectAll('path.l').data(lines).join('path').attr('d', l => d3.line().x((d, i) => x(dates[i])).y(d => y(d))(l.v)).attr('fill', 'none')
    .attr('stroke', l => l.s === 'Market' ? '#14213d' : U.sectorColor(l.s)).attr('stroke-width', l => l.s === 'Market' ? 2.2 : 1.4);
  const mv = lines[0].v, at = d => mv[Math.max(0, d3.bisector(q => q).left(dates, d))];
  [[pd, 'Peak', U.fmtDate(pd)], [td, `Trough ${U.pct(mk.drop, 0)}`, U.fmtDate(td)], ...(rd && rd <= dates.at(-1) ? [[rd, 'Recovered', U.fmtDate(rd)]] : [])].forEach(([d, t1, t2], k) => {
    a.svg.append('circle').attr('cx', x(d)).attr('cy', y(at(d))).attr('r', 5).attr('fill', '#fff').attr('stroke', '#14213d').attr('stroke-width', 2);
    const ty = k === 1 ? y(at(d)) + 18 : y(at(d)) - 22;
    a.svg.append('text').attr('x', x(d) + (k === 1 ? 8 : 0)).attr('y', ty).attr('text-anchor', k === 1 ? 'start' : 'middle').attr('font-size', 11).attr('font-weight', 700).text(t1);
    a.svg.append('text').attr('x', x(d) + (k === 1 ? 8 : 0)).attr('y', ty + 12).attr('text-anchor', k === 1 ? 'start' : 'middle').attr('font-size', 10).attr('class', 'muted').text(t2);
  });

  const p2 = U.panel(top.node(), 'Which sectors were hit hardest and slowest to recover?', 'Each dot is a sector. Right means a deeper fall, up means a slower recovery.');
  const b = U.svgIn(p2, 330), mb = { l: 48, r: 20, t: 12, b: 32 };
  const maxRec = d3.max(secRows, r => r.daysToRecover) || 100, yv = r => r.daysToRecover ?? maxRec * 1.12;
  const bx = d3.scaleLinear([0, d3.max(secRows, r => -r.drop) * 1.08], [mb.l, b.w - mb.r]), by = d3.scaleLinear([0, maxRec * 1.18], [b.h - mb.b, mb.t]);
  U.axes(b.svg, bx, by, b.w, b.h, mb, { xFmt: '.0%', xLabel: 'Fall from peak to trough', yLabel: 'Days from trough back to the peak', xTicks: 6 });
  const lab = U.dodge(secRows.map(r => ({ r, y: by(yv(r)) })), 12);
  const g = b.svg.selectAll('g.pt').data(lab).join('g').attr('class', 'pt').attr('data-sec', d => d.r.sector).attr('opacity', d => app.active(d.r.sector) ? 1 : .25).style('cursor', 'pointer')
    .on('mousemove', (e, d) => { U.tip(e, `<b>${d.r.sector}</b><br>Fell ${U.pct0(-d.r.drop)} from ${d.r.peakDate} to ${d.r.troughDate}<br>${d.r.daysToRecover != null ? 'Recovered in ' + d.r.daysToRecover + ' days, on ' + d.r.recoveryDate : 'Had not recovered by the end of the data'}`); U.hoverSector(el, d.r.sector); })
    .on('mouseleave', () => { U.untip(); U.hoverSector(el, null); }).on('click', (e, d) => app.toggleSector(d.r.sector));
  g.append('line').attr('x1', d => bx(-d.r.drop)).attr('y1', d => by(yv(d.r))).attr('x2', d => bx(-d.r.drop) + 9).attr('y2', d => d.y).attr('stroke', d => U.sectorColor(d.r.sector));
  g.append('circle').attr('cx', d => bx(-d.r.drop)).attr('cy', d => by(yv(d.r))).attr('r', 7).attr('fill', d => U.sectorColor(d.r.sector)).attr('stroke', '#fff');
  g.append('text').attr('x', d => bx(-d.r.drop) + 10).attr('y', d => d.y + 4).attr('font-size', 10.5).text(d => U.short(d.r.sector) + (d.r.daysToRecover == null ? ' (not recovered)' : ''));

  // anomalies
  const bot = d3.select(el).append('div').attr('class', 'grid').style('grid-template-columns', 'minmax(0,1.5fr) minmax(0,1fr)');
  const [r0, r1] = [D.weekly.dates[S.range[0]], D.weekly.dates[S.range[1]]];
  const an = D.anomalies.filter(q => app.active(q.sector)).map(q => Object.assign({ score: Math.max(Math.abs(q.moveZ || 0), q.volumeZ || 0), wk: d3.timeFormat('%Y-%m-%d')(d3.timeMonday.floor(U.parseDate(q.date))) }, q));
  const weeks = d3.rollups(an, v => v.length, q => q.wk).map(([k, n]) => ({ k, d: U.parseDate(k), n })).sort((p, q) => p.d - q.d);
  const p3 = U.panel(bot.node(), `Unusual days per week, last three years (${an.length} flagged)`, 'A day is flagged when volume or the move against the sector is more than five standard deviations from normal. Click a bar to list that week.');
  const c = U.svgIn(p3, 220), mc = { l: 40, r: 10, t: 8, b: 22 };
  const cx = d3.scaleTime([d3.timeWeek.offset(weeks[0].d, -1), d3.timeWeek.offset(weeks.at(-1).d, 1)], [mc.l, c.w - mc.r]), cy = d3.scaleLinear([0, d3.max(weeks, w => w.n)], [c.h - mc.b, mc.t]).nice();
  U.axes(c.svg, cx, cy, c.w, c.h, mc, { xTicks: 8 });
  const bw = Math.max(1.5, (c.w - mc.l - mc.r) / 165 - 1);
  c.svg.selectAll('rect.w').data(weeks).join('rect').attr('class', 'w').attr('x', w => cx(w.d)).attr('width', bw).attr('y', w => cy(w.n)).attr('height', w => cy(0) - cy(w.n))
    .attr('fill', w => w.k === cfg.week ? '#14213d' : (w.k >= r0 && w.k <= r1 ? '#2f6fed' : '#b9c4d6')).style('cursor', 'pointer')
    .on('mousemove', (e, w) => U.tip(e, `<b>Week of ${U.fmtDate(w.d)}</b><br>${w.n} unusual stock days`)).on('mouseleave', U.untip)
    .on('click', (e, w) => { cfg.week = cfg.week === w.k ? null : w.k; app.update({}); });

  const list = (cfg.week ? an.filter(q => q.wk === cfg.week) : an.filter(q => q.date >= r0 && q.date <= r1)).sort((p, q) => q.score - p.score).slice(0, 60);
  const p4 = U.panel(bot.node(), cfg.week ? `Week of ${U.fmtDate(U.parseDate(cfg.week))}` : 'Most unusual days in the time range', 'Ranked by how far from normal. Click a row to open the company.');
  if (cfg.week) p4.select('.sub').append('button').attr('class', 'link').text('show all weeks').on('click', () => { cfg.week = null; app.update({}); });
  const tb = p4.append('div').attr('class', 'scroll').style('max-height', '220px').append('table').attr('class', 't');
  tb.append('tr').html('<th>Date</th><th>Ticker</th><th class="num">Return</th><th class="num">vs sector</th><th class="num">Volume</th>');
  list.forEach(q => { const tr = tb.append('tr').attr('class', 'row').on('click', () => app.select(q.ticker, true));
    tr.append('td').text(q.date); tr.append('td').html(`<i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${U.sectorColor(q.sector)}"></i> <b>${q.ticker}</b>`);
    tr.append('td').attr('class', 'num ' + U.cls(q.ret)).text(U.pct(q.ret)); tr.append('td').attr('class', 'num ' + U.cls(q.vsSector)).text(U.pct(q.vsSector));
    tr.append('td').attr('class', 'num').text(q.volumeZ != null ? (q.volumeZ > 99 ? '99+' : q.volumeZ.toFixed(1)) + ' sd' : 'n/a'); });
}
