// Shared application state. Every view reads from here, which is what links the views.
const d3 = window.d3;
export const app = {
  D: {},                       // loaded data tables
  S: { view: 'overview', range: null, sectors: new Set(), tickers: ['NVDA'], focus: 'NVDA', year: null },
  bus: d3.dispatch('change'),
  cache: {},
  update(patch) { Object.assign(this.S, patch); this.bus.call('change'); },
  go(view) { this.update({ view }); },
  active(sector) { return this.S.sectors.size === 0 || this.S.sectors.has(sector); },
  toggleSector(s) {
    const set = new Set(this.S.sectors);
    set.has(s) ? set.delete(s) : set.add(s);
    if (set.size === this.D.sectors.length) set.clear();
    this.update({ sectors: set });
  },
  select(t, goCompany) {
    if (!this.D.byTicker[t]) return;
    const list = [t, ...this.S.tickers.filter(x => x !== t)].slice(0, 6);
    this.update(goCompany ? { tickers: list, focus: t, view: 'company' } : { tickers: list, focus: t });
  },
  unselect(t) {
    const list = this.S.tickers.filter(x => x !== t);
    this.update({ tickers: list, focus: this.S.focus === t ? (list[0] || null) : this.S.focus });
  },
  // return of one ticker inside the global time range, from weekly closes
  retRange(t) {
    const c = this.D.weekly.close[t]; if (!c) return null;
    let [a, b] = this.S.range;
    while (a < b && c[a] == null) a++;
    while (b > a && c[b] == null) b--;
    return c[a] != null && c[b] != null && b > a ? c[b] / c[a] - 1 : null;
  },
  async load(name) {
    if (!this.cache[name]) this.cache[name] = d3.json(`data/${name}.json`);
    return this.cache[name];
  },
};
