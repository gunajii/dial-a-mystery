/** npm run check-cases: is every case in the casebook safe to ship? Exits 1 on errors. */
import { CASES } from '../src/cases/index.ts';
import { checkCase } from '../src/cases/check.ts';

let errors = 0;
for (const c of CASES) {
  const found = checkCase(c, CASES);
  const culprit = c.suspects.findIndex((s) => s.id === c.solution.culprit) + 1;
  console.log(`#${c.number} ${c.title}: ${c.suspects.length} suspects, culprit on key ${culprit}, ${c.solution.proofs.length} proofs, ${(c.leads ?? []).length} leads, ${(c.tips ?? []).length} tips`);
  for (const x of found) console.log(`   ${x.level === 'error' ? 'ERROR' : 'warn '} ${x.message}`);
  if (!found.length) console.log('   ok');
  errors += found.filter((x) => x.level === 'error').length;
}
process.exit(errors ? 1 : 0);
