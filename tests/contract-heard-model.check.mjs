// Specification test: the extension's audio model (extension/src/core/heard-model.js, written by
// scripts/make-heard-model.mjs) is the research model (research/fakeprint/model.json).
// Run from the repo root: node tests/contract-heard-model.check.mjs
import { readFileSync } from 'fs';
const { load } = await import(process.cwd() + '/tests/load.mjs');
const { HM } = load(['src/core/heard-model.js']);
const m = JSON.parse(readFileSync('research/fakeprint/model.json', 'utf8'));
const same = ['mean', 'scale', 'coef'].every(k => JSON.stringify(HM.heardModel && HM.heardModel[k]) === JSON.stringify(m[k])) && HM.heardModel.intercept === m.intercept;
console.log(same ? 'probe ok' : 'PROBE FAIL heard-model.js differs from research/fakeprint/model.json: run node scripts/make-heard-model.mjs');
if (!same) process.exit(1);
