// Usage: node scripts/trim-fixtures.js <rawDir> <outDir>
// Trims raw poe.ninja dumps (from probe-ninja.js + exchange) into small test fixtures.
const fs = require('fs');
const path = require('path');

const NAMES = new Set([
  'The Anima Stone', 'Primordial Might', 'Primordial Harmony', 'Primordial Eminence',
  'Arborix', 'Grelwood Shank', 'Beltimber Blade', "Cameria's Avarice", "Cameria's Maul",
  'Combat Focus', 'Duskdawn', 'Shade of Solaris', 'Light of Lunaris',
  'The Goddess Scorned', 'The Goddess Bound', "Hyrri's Bite", 'Kingmaker', 'Soul Taker', 'Heartbreaker',
  'Loreweave', 'Lost Unity', 'The Will of Xoph', 'The Will of Tul', 'The Will of Esh', 'The Will of Uul-Netol',
  'The Sundered Will', 'Magna Eclipsis', 'Invictus Solaris', 'Vix Lunaris', 'The Retch', 'Feastbind', 'Faminebind',
  'Star of Wraeclast', 'The Taming', "Berek's Respite", "Berek's Pass", "Berek's Grip",
  'The Vinktar Square', 'Agnerod North', 'Agnerod South', 'Agnerod East', 'Agnerod West',
  'Bitterdream', 'Replica Bitterdream',
  'Ice Bite Support', 'Glacial Hammer', 'Ice Spear', 'Rain of Arrows', 'Lightning Warp',
  'Bonechill Support', 'Hypothermia Support', 'Cold Penetration Support', 'Added Cold Damage Support',
  'Inspiration Support', 'Fire Penetration Support', 'Lightning Penetration Support', 'Innervate Support',
  'Immolate Support', 'Unbound Ailments Support', 'Unleash Support', 'Elemental Hit', 'Wild Strike',
]);
const EXTRA = new Set(['Foulborn Reefbane']);
const CURRENCY_IDS = new Set(['chaos', 'divine', 'fusing', 'chance', 'alt']);

const [rawDir, outDir] = process.argv.slice(2);
const read = n => JSON.parse(fs.readFileSync(path.join(rawDir, `${n}.json`), 'utf8'));
const write = (n, d) => fs.writeFileSync(path.join(outDir, `${n}.json`), JSON.stringify(d));

for (const cat of ['UniqueWeapon', 'UniqueArmour', 'UniqueAccessory', 'UniqueFlask', 'UniqueJewel', 'UniqueMap', 'SkillGem']) {
  const lines = read(cat).lines.filter(l =>
    NAMES.has(l.name) || EXTRA.has(l.name) ||
    (cat === 'UniqueAccessory' && /Ring$/.test(l.baseType || '')));
  const KEEP = ['name', 'baseType', 'variant', 'links', 'corrupted', 'gemLevel', 'gemQuality', 'chaosValue', 'listingCount', 'icon', 'detailsId'];
  write(cat, { lines: lines.map(l => Object.fromEntries(KEEP.filter(k => k in l).map(k => [k, l[k]]))) });
}
const ex = read('Exchange');
write('Exchange', {
  core: ex.core,
  items: ex.items.filter(i => CURRENCY_IDS.has(i.id)),
  lines: ex.lines.filter(l => CURRENCY_IDS.has(l.id)),
});
