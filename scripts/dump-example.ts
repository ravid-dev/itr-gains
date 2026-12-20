// Regenerates samples/model/example-batch.json from the typed fixture.
import { writeFileSync } from 'node:fs';
import { exampleBatch } from '../src/model/fixtures/example-batch.js';
writeFileSync('samples/model/example-batch.json', JSON.stringify(exampleBatch, null, 2) + '\n');
