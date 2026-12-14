// View 2, Sector Explorer: growth of 100 dollars, drawdowns, and risk against return, all inside the global time range.
import * as U from '../util.js';
const d3 = window.d3;
const BANDS = [['2020 crash', '2020-02-19', '2020-03-23'], ['2022 bear market', '2022-01-03', '2022-10-12']];

export default function sectors(el, app) {
  const { D, S } = app, [i0, i1] = S.range;
  const dates = D.wDates.slice(i0, i1 + 1);
  const series = D.sectors.map(s => {
    const raw = D.weekly.sectors[s].slice(i0, i1 + 1), base = raw[0];
    const v = raw.map(d => 100 * d / base);
    let peak = -Infinity; const dd = v.map(d => { peak = Math.max(peak, d); return d / peak - 1; });
    const rets = v.slice(1).map((d, i) => d / v[i] - 1);
    const yrs = (dates.at(-1) - dates[0]) / 31557600000;
    return { s, v, dd, vol: d3.deviation(rets) * Math.sqrt(52), total: v.at(-1) / 100 - 1, ann: Math.pow(v.at(-1) / 100, 1 / Math.max(yrs, .1)) - 1, active: app.active(s) };
  });
  const filtered = S.sectors.size > 0;
  const span = `${d3.timeFormat('%b %Y')(dates[0])} to ${d3.timeFormat('%b %Y')(dates.at(-1))}`;

  const p1 = U.panel(el, 'Growth of $100 invested in each sector', `Equal weighted sector indices, ${span}, log scale. Drag the time range above to change the starting point.`);
  const a = U.svgIn(p1, 330), m = { l: 44, r: 150, t: 8, b: 22 };
  const x = d3.scaleTime([dates[0], dates.at(-1)], [m.l, a.w - m.r]);
  const y = d3.scaleLog([d3.min(series, d => d3.min(d.v)) * .95, d3.max(series, d => d3.max(d.v)) * 1.05], [a.h - m.b, m.t]);
  U.axes(a.svg, x, y, a.w, a.h, m, { yFmt: '$,.0f', yTicks: 6 });
  bands(a.svg, x, m.t, a.h - m.b, true);
  a.svg.append('line').attr('x1', m.l).attr('x2', a.w - m.r).attr('y1', y(100)).attr('y2', y(100)).attr('stroke', '#14213d').attr('stroke-dasharray', '2,3');
  const line = d3.line().x((d, i) => x(dates[i])).y(d => y(d));
  a.svg.selectAll('path.sl').data(series).join('path').attr('class', 'sl').attr('data-sec', d => d.s).attr('d', d => line(d.v)).attr('fill', 'none')
    .attr('stroke', d => U.sectorColor(d.s)).attr('stroke-width', d => d.active ? (filtered ? 2.6 : 1.8) : 1).attr('opacity', d => d.active ? 1 : .22).style('cursor', 'pointer')
    .on('mousemove', (e, d) => hover(e, d)).on('mouseleave', () => { U.untip(); U.hoverSector(el, null); }).on('click', (e, d) => app.toggleSector(d.s));
  const labels = U.dodge(series.filter(d => d.active).map(d => ({ d, y: y(d.v.at(-1)) })), 13);
  a.svg.selectAll('text.end').data(labels).join('text').attr('class', 'end').attr('data-sec', l => l.d.s).attr('x', a.w - m.r + 6).attr('y', l => l.y + 4)
    .attr('font-size', 11).attr('fill', l => U.sectorColor(l.d.s)).text(l => `${U.short(l.d.s)} $${l.d.v.at(-1).toFixed(0)}`);
  function hover(e, d) {
    const i = Math.max(0, Math.min(dates.length - 1, d3.bisector(q => q).left(dates, x.invert(d3.pointer(e, a.svg.node())[0]))));
    U.tip(e, `<b>${d.s}</b><br>${U.fmtDate(dates[i])}: $${d.v[i].toFixed(0)}<br>Drawdown: ${U.pct(d.dd[i])}<br>Total return in range: ${U.pct(d.total)}`);
    U.hoverSector(el, d.s);
  }
  function bands(svg, xs, y0, y1, label) {
    BANDS.forEach(([name, s, e]) => {
      const ds = U.parseDate(s), de = U.parseDate(e);
      if (de < dates[0] || ds > dates.at(-1)) return;
      svg.append('rect').attr('x', xs(d3.max([ds, dates[0]]))).attr('width', Math.max(2, xs(d3.min([de, dates.at(-1)])) - xs(d3.max([ds, dates[0]])))).attr('y', y0).attr('height', y1 - y0).attr('fill', '#14213d').attr('opacity', .08);
      if (label) svg.append('text').attr('x', xs(d3.max([ds, dates[0]])) + 3).attr('y', y0 + 10).attr('font-size', 10).attr('class', 'muted').text(name);
    });
  }

  const grid = d3.select(el).append('div').attr('class', 'grid').style('grid-template-columns', 'minmax(0,1.5fr) minmax(0,1fr)');
  const p2 = U.panel(grid.node(), 'Underwater chart', 'How far each sector sat below its previous peak. Deeper and wider means a longer, more painful drawdown.');
  const b = U.svgIn(p2, 250), mb = { l: 44, r: 10, t: 6, b: 22 };
  const bx = d3.scaleTime([dates[0], dates.at(-1)], [mb.l, b.w - mb.r]);
  const byy = d3.scaleLinear([d3.min(series, d => d3.min(d.dd)), 0], [b.h - mb.b, mb.t]);
  U.axes(b.svg, bx, byy, b.w, b.h, mb, { yFmt: '.0%' });
  bands(b.svg, bx, mb.t, b.h - mb.b, false);
  if (filtered) b.svg.selectAll('path.ua').data(series.filter(d => d.active)).join('path').attr('data-sec', d => d.s)
    .attr('d', d => d3.area().x((q, i) => bx(dates[i])).y0(byy(0)).y1(q => byy(q))(d.dd)).attr('fill', d => U.sectorColor(d.s)).attr('fill-opacity', .18);
  b.svg.selectAll('path.ul').data(series).join('path').attr('data-sec', d => d.s).attr('d', d => d3.line().x((q, i) => bx(dates[i])).y(q => byy(q))(d.dd)).attr('fill', 'none')
    .attr('stroke', d => U.sectorColor(d.s)).attr('stroke-width', d => d.active ? 1.4 : .8).attr('opacity', d => d.active ? .95 : .2)
    .on('mousemove', (e, d) => { U.tip(e, `<b>${d.s}</b><br>Deepest drawdown in range: ${U.pct(d3.min(d.dd))}`); U.hoverSector(el, d.s); }).on('mouseleave', () => { U.untip(); U.hoverSector(el, null); });

  const p3 = U.panel(grid.node(), 'Risk against return', `Each dot is a sector over ${span}. Up and to the left is better.`);
  const c = U.svgIn(p3, 250), mc = { l: 44, r: 16, t: 10, b: 30 };
  const cx = d3.scaleLinear(d3.extent(series, d => d.vol), [mc.l, c.w - mc.r]).nice();
  const cy = d3.scaleLinear(d3.extent(series, d => d.ann), [c.h - mc.b, mc.t]).nice();
  U.axes(c.svg, cx, cy, c.w, c.h, mc, { xFmt: '.0%', yFmt: '.0%', xLabel: 'Annualized volatility', yLabel: 'Annualized return', xTicks: 6 });
  const g = c.svg.selectAll('g.pt').data(series).join('g').attr('class', 'pt').attr('data-sec', d => d.s).attr('opacity', d => d.active ? 1 : .25)
    .attr('transform', d => `translate(${cx(d.vol)},${cy(d.ann)})`).style('cursor', 'pointer')
    .on('mousemove', (e, d) => { U.tip(e, `<b>${d.s}</b><br>Annualized return: ${U.pct(d.ann)}<br>Volatility: ${U.pct0(d.vol)}<br>Total return: ${U.pct(d.total)}`); U.hoverSector(el, d.s); })
    .on('mouseleave', () => { U.untip(); U.hoverSector(el, null); }).on('click', (e, d) => app.toggleSector(d.s));
  g.append('circle').attr('r', 7).attr('fill', d => U.sectorColor(d.s)).attr('stroke', '#fff');
  g.append('text').attr('x', 10).attr('y', 4).attr('font-size', 10.5).text(d => U.short(d.s));
}
