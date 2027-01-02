'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const pwa = fs.readFileSync(path.join(__dirname, '..', '..', 'poesie-xxe', 'index.html'), 'utf8');
const page = require('./interface-page');
const popTags = pwa.match(/<div class="msel-pop hidden"[^>]*>/g) || [];
assert.strictEqual(popTags.length, 4);
for (const tag of popTags) assert.ok(/\shidden(?:\s|>)/.test(tag), tag);
assert.ok(pwa.includes('aria-controls="msp-sort"'));
assert.ok(pwa.includes('aria-expanded="false"'));
assert.ok(pwa.includes('function setMselOpen(pop, open)'));
assert.ok(pwa.includes('function setUserMenuOpen(open)'));
assert.ok(pwa.includes('id="user-dropdown" hidden'));
assert.ok(pwa.includes('aria-controls="user-dropdown"'));
assert.ok(pwa.includes("event.key !== 'Escape'"));
assert.ok(pwa.includes('Array.from(sortSelect.options).some'));
assert.ok(page.includes('<div class="country-filter"><details><summary>Nationalité — cases à cocher</summary>'));
assert.ok(!page.includes('<div class="country-filter"><details open>'));

const helper = pwa.match(/function setMselOpen\(pop, open\) \{[\s\S]*?\n\}/);
assert.ok(helper, 'la fonction de synchronisation des menus doit être présente');
const context = {};
vm.createContext(context);
vm.runInContext(helper[0] + `
const classes = new Set(['hidden']);
const pop = {
  hidden: true,
  classList: {
    toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
    contains(name) { return classes.has(name); }
  }
};
setMselOpen(pop, true);
this.openState = { hidden: pop.hidden, hiddenClass: classes.has('hidden') };
setMselOpen(pop, false);
this.closedState = { hidden: pop.hidden, hiddenClass: classes.has('hidden') };
`, context);
assert.strictEqual(context.openState.hidden, false);
assert.strictEqual(context.openState.hiddenClass, false);
assert.strictEqual(context.closedState.hidden, true);
assert.strictEqual(context.closedState.hiddenClass, true);

console.log('Tests des menus repliés et de leur accessibilité : OK');
