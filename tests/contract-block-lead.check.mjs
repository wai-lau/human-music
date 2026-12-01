// Specification test: the player's block button blocks the song's lead artist (2026-12-01), not
// the whole credit line. HM.text.blockName(artistLine, linkedNames) -> the name to add to Your
// artists: the first linked name when the page links artists; otherwise the first safe part of
// the lead credit (an explicit feat./ft./featuring/x marker, or a multi-word part between
// commas/&); otherwise the whole lead credit (a band like "Earth, Wind & Fire" stays whole).
// Run from the repo root: node tests/contract-block-lead.check.mjs
const { load } = await import(process.cwd() + '/tests/load.mjs');
const { HM } = load(['src/core/text.js']);
const fails = [];
const eq = (label, got, want) => { if (got !== want) fails.push(`${label}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };
const b = (line, names) => (typeof HM.text.blockName === 'function' ? HM.text.blockName(line, names) : 'no blockName');

eq('single artist', b('Some Act • Album • 2025'), 'Some Act');
eq('linked names win', b('Some Act, Guest Act • Album', ['Some Act', 'Guest Act']), 'Some Act');
eq('feat. marker', b('Lead Act feat. Guest • Single'), 'Lead Act');
eq('ft. marker, one-word lead', b('Drake ft. Future'), 'Drake');
eq('two multi-word names', b('Taylor Swift, Ed Sheeran • Single'), 'Taylor Swift');
eq('a band stays whole', b('Earth, Wind & Fire • Album'), 'Earth, Wind & Fire');
eq('one-word pair stays whole (could be one act)', b('Simon & Garfunkel'), 'Simon & Garfunkel');
eq('empty', b(''), '');
const { readFileSync } = await import('fs');
if (!/HM\.text\.blockName\(/.test(readFileSync('extension/src/content.js', 'utf8'))) fails.push('content.js block() does not use blockName');
console.log(fails.length ? fails.map(f => 'PROBE FAIL ' + f).join('\n') : 'probe ok');
if (fails.length) process.exit(1);
