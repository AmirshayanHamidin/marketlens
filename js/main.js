import { app } from './state.js';
import * as U from './util.js';
import overview from './views/overview.js';
import sectors from './views/sectors.js';
import company from './views/company.js';
import correlations from './views/correlations.js';
import attributes from './views/attributes.js';
import map from './views/map.js';
import events from './views/events.js';

const d3 = window.d3;
const VIEWS = [
  ['overview', 'Market Overview', overview], ['sectors', 'Sector Explorer', sectors], ['company', 'Company Detail', company],
  ['correlations', 'Correlations', correlations], ['attributes', 'Attributes', attributes], ['map', 'Map', map],
  ['events', 'Events and Anomalies', events],
];

async function init() {
  const [companies, market, weekly, yearly, events, anomalies, stats] = await Promise.all(
    ['companies', 'market', 'weekly', 'yearly', 'events', 'anomalies', 'stats'].map(n => app.load(n)));
  const D = app.D;
  Object.assign(D, { companies: companies.companies, sectors: companies.sectors, sizeKind: companies.sizeKind, asOf: companies.asOf, market, weekly, yearly, events, anomalies, stats });
  D.byTicker = Object.fromEntries(D.companies.map(c => [c.ticker, c]));
  D.sizeLabel = D.sizeKind === 'marketCap' ? 'Market cap' : 'Daily traded value';
  D.wDates = weekly.dates.map(U.parseDate);
  D.mDates = market.dates.map(U.parseDate);
  U.setSectors(D.sectors);
  app.S.range = [0, D.wDates.length - 1];
  app.S.year = yearly.years[yearly.years.length - 1];
  if (!D.byTicker[app.S.focus]) { app.S.focus = D.companies[0].ticker; app.S.tickers = [app.S.focus]; }
  document.getElementById('asof').textContent = 'prices through ' + U.fmtDate(U.parseDate(D.asOf));

  d3.select('#tabs').selectAll('button').data(VIEWS).join('button').text(d => d[1]).on('click', (e, d) => app.go(d[0]));
  d3.select('#tickerList').selectAll('option').data(D.companies).join('option').attr('value', d => d.ticker).text(d => d.name);
  d3.select('#search').on('change', function () {
    const q = this.value.trim().toUpperCase();
    const hit = D.byTicker[q] || D.companies.find(c => c.name.toUpperCase().includes(q));
    if (hit) { app.select(hit.ticker, true); this.value = ''; }
  });
  d3.select('#rangeReset').on('click', () => app.update({ range: [0, D.wDates.length - 1] }));
  app.bus.on('change', render);
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(render, 150); });
  render();
}

function renderBar() {
  const { D, S } = app;
  // time brush over the market index
  const host = d3.select('#brush'); host.selectAll('*').remove();
  const w = Math.max(300, host.node().clientWidth), h = 46;
  const svg = host.append('svg').attr('width', w).attr('height', h);
  const x = d3.scaleTime([D.wDates[0], D.wDates[D.wDates.length - 1]], [0, w]);
  const y = d3.scaleLog(d3.extent(D.weekly.market), [h - 14, 2]);
  svg.append('path').attr('d', d3.area().x((d, i) => x(D.wDates[i])).y0(h - 14).y1(d => y(d))(D.weekly.market)).attr('fill', '#cfd8e6');
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${h - 14})`).call(d3.axisBottom(x).ticks(d3.timeYear.every(1)).tickSize(3).tickSizeOuter(0));
  const brush = d3.brushX().extent([[0, 0], [w, h - 14]]).on('end', ev => {
    if (!ev.sourceEvent) return;
    if (!ev.selection) return app.update({ range: [0, D.wDates.length - 1] });
    const bis = d3.bisector(d => d).left;
    let a = bis(D.wDates, x.invert(ev.selection[0])), b = Math.min(D.wDates.length - 1, bis(D.wDates, x.invert(ev.selection[1])));
    if (b - a < 4) b = Math.min(D.wDates.length - 1, a + 4);
    app.update({ range: [a, b] });
  });
  const g = svg.append('g').call(brush);
  const full = S.range[0] === 0 && S.range[1] === D.wDates.length - 1;
  if (!full) g.call(brush.move, [x(D.wDates[S.range[0]]), x(D.wDates[S.range[1]])]);
  g.selectAll('.selection').attr('fill', '#2f6fed').attr('fill-opacity', .22).attr('stroke', '#2f6fed');
  d3.select('#rangeText').text(`${d3.timeFormat('%b %Y')(D.wDates[S.range[0]])} to ${d3.timeFormat('%b %Y')(D.wDates[S.range[1]])}`);
  d3.select('#rangeReset').style('visibility', full ? 'hidden' : 'visible');

  // sector chips
  const chips = d3.select('#chips'); chips.selectAll('*').remove();
  chips.selectAll('span.chip').data(D.sectors).join('span').attr('class', d => 'chip' + (app.active(d) ? '' : ' off'))
    .html(d => `<i style="background:${U.sectorColor(d)}"></i>${d}`).on('click', (e, d) => app.toggleSector(d));
  if (S.sectors.size) chips.append('button').attr('class', 'link').text('show all').on('click', () => app.update({ sectors: new Set() }));
  else chips.append('span').attr('class', 'hint').text('click a sector to filter every view');

  // selected tickers
  const picked = d3.select('#picked'); picked.selectAll('*').remove();
  const chip = picked.selectAll('span.chip').data(S.tickers).join('span').attr('class', d => 'chip' + (d === S.focus ? ' focus' : ''))
    .html(d => `<i style="background:${U.sectorColor(D.byTicker[d].sector)}"></i>${d} <span class="hint">${D.byTicker[d].name}</span><b title="remove">✕</b>`)
    .on('click', (e, d) => app.select(d, true));
  chip.select('b').on('click', (e, d) => { e.stopPropagation(); app.unselect(d); });
  if (!S.tickers.length) picked.append('span').attr('class', 'hint').text('click any company in a chart, or use the search box');
}

function render() {
  U.untip();
  renderBar();
  d3.select('#tabs').selectAll('button').classed('on', d => d[0] === app.S.view);
  const el = document.getElementById('view');
  el.innerHTML = '';
  VIEWS.find(v => v[0] === app.S.view)[2](el, app);
}

init().catch(err => { document.getElementById('view').innerHTML = `<div class="loading">Could not load data: ${err.message}</div>`; console.error(err); });
