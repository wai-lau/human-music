// Specification test (owner decision, 2026-12-10): the popup links to the store's reviews once
// Human Music has kept 20 songs out (skipped, or removed from the queue), until the link is used
// or dismissed. Firefox has no listing address yet, so it gets no link.
// Run from the repo root: node tests/contract-rate-link.check.mjs
const { load } = await import(process.cwd() + '/tests/load.mjs');
const { HM } = load(['src/core/text.js', 'src/core/log.js', 'popup/model.js']);
const fails = [];
const t = (label, ok) => { if (ok !== true) fails.push(`${label}: ${ok}`); };
const REVIEWS = 'https://chromewebstore.google.com/detail/gfmfiblcoldnfgafoapjmelpedonegca/reviews';
const entries = (n, event = 'skipped') => Array.from({ length: n }, () => ({ event }));
const link = HM.popup.rateLink;

t('19 kept out: no link yet', link(entries(19), false, false) === null || 'shown');
t('20 kept out: the reviews link', link(entries(20), false, false) === REVIEWS || 'missing');
const mixed = [...entries(10), ...entries(10, 'removed')];
t('removals count too', link(mixed, false, false) === REVIEWS
  || 'missing');
t('hidden page items and plays do not count',
  link([...entries(19), ...entries(30, 'hidden'), ...entries(30, 'seen')], false, false)
    === null
  || 'shown');
t('once used or dismissed it never comes back',
  link(entries(500), true, false) === null || 'shown');
t('Firefox gets no link', link(entries(500), false, true) === null || 'shown');

console.log(fails.length ? fails.map((f) => 'PROBE FAIL ' + f).join('\n') : 'probe ok');
if (fails.length) process.exit(1);
