// Recipe pricing, shared by Node (tests, server) and the browser (window.Calc).
(function (root) {
  const GREEN = 20;
  const ORANGE = 5;
  const TIER_RANK = { red: 0, orange: 1, green: 2 };

  function refKey(ref) {
    switch (ref.kind) {
      case 'unique': return ref.baseType ? `u:${ref.name}|${ref.baseType}` : `u:${ref.name}`;
      case 'currency': return `c:${ref.name}`;
      case 'gem': return `g:${ref.name}|${ref.level}|${ref.quality}|${ref.corrupted ? 1 : 0}`;
      case 'cheapest': return `p:${ref.pool}`;
      case 'manual': return `m:${ref.id}`;
      default: throw new Error(`unknown kind ${ref.kind}`);
    }
  }

  function tierFor(listings, qty) {
    if (listings == null || !(listings >= qty)) return 'red';
    if (listings >= GREEN) return 'green';
    if (listings >= ORANGE) return 'orange';
    return 'red';
  }

  function parseOverride(v) {
    if (v == null || (typeof v === 'string' && v.trim() === '')) return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  function labelOf(ref) {
    return ref.label || ref.name;
  }

  function priceRef(ref, data, overrides) {
    const qty = ref.qty || 1;
    const key = refKey(ref);
    const base = { key, label: labelOf(ref), qty, manual: false, flags: [] };

    if (ref.kind === 'manual') {
      const o = parseOverride((overrides || {})[ref.id]);
      const unit = o == null ? ref.default : o;
      return { ...base, unit, total: unit * qty, listings: null, tier: null, manual: true };
    }

    if (ref.kind === 'cheapest') {
      const pool = (data.pools || {})[ref.pool] || [];
      let need = qty;
      let total = 0;
      let listings = 0;
      for (const it of pool) {
        listings += it.listings || 0;
        if (need > 0) {
          const take = Math.min(need, it.listings || 0);
          total += take * it.chaos;
          need -= take;
        }
      }
      if (need > 0) return { ...base, unit: null, total: null, listings, tier: 'red', flags: ['short'] };
      return { ...base, unit: total / qty, total, listings, tier: tierFor(listings, qty) };
    }

    const p = (data.prices || {})[key];
    if (!p || p.chaos == null) return { ...base, unit: null, total: null, listings: null, tier: 'red', flags: ['missing'] };
    const flags = [];
    if (p.variants > 1) flags.push('variants');
    if (p.approx) flags.push('approx');
    if (p.listings != null && p.listings < qty) flags.push('short');
    return {
      ...base, unit: p.chaos, total: p.chaos * qty, listings: p.listings, tier: tierFor(p.listings, qty), flags,
      icon: p.icon, detailsId: p.detailsId, category: p.category,
    };
  }

  function evaluateRecipe(recipe, data, overrides) {
    const result = priceRef(recipe.result, data, overrides);
    const inputs = recipe.inputs.map(r => priceRef(r, data, overrides));
    const complete = result.total != null && inputs.every(i => i.total != null);
    const cost = inputs.every(i => i.total != null) ? inputs.reduce((s, i) => s + i.total, 0) : null;
    const profit = complete ? result.total - cost : null;
    const profitDiv = profit != null && data.divine ? profit / data.divine : null;
    let tier = 'green';
    for (const p of [result, ...inputs]) {
      if (p.manual) continue;
      if (TIER_RANK[p.tier] < TIER_RANK[tier]) tier = p.tier;
    }
    if (!complete) tier = 'red';
    return { id: recipe.id, result, inputs, cost, profit, profitDiv, tier, complete, hasManual: inputs.some(i => i.manual) };
  }

  // budget: max chaos the user can spend on inputs; null = no limit. Unknown cost never fits a budget.
  function withinBudget(ev, budget) {
    if (budget == null) return true;
    return ev.cost != null && ev.cost <= budget;
  }

  // Divine equivalent for prices of at least one divine; null otherwise.
  function divLabel(chaos, divine) {
    if (chaos == null || !divine || chaos < divine) return null;
    return `${(chaos / divine).toFixed(1)} div`;
  }

  const Calc = { GREEN, ORANGE, refKey, tierFor, priceRef, evaluateRecipe, withinBudget, divLabel };
  if (typeof module !== 'undefined' && module.exports) module.exports = Calc;
  else root.Calc = Calc;
})(this);
