import assert from 'node:assert/strict';
import { vehicles } from '../lib/scenario-knowledge';
import { searchGuidance } from '../lib/vehicle-guidance';

async function main() {
  for (const v of vehicles) {
    const result = await searchGuidance({ ...v, symptom: 'Low washer fluid warning' });
    console.log(JSON.stringify({ checked: new Date(), vehicle: v, result }));
    assert.equal(result.status, 'matched');
    assert.ok(result.source);
    assert.ok(result.source.url.includes('/' + v.year + '/' + v.model.toLowerCase() + '/'));
    assert.match(result.source.excerpt, /Low Washer Fluid Level/);
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
