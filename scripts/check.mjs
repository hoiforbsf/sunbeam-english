// Build the whole site and run the validator (the same check GitHub runs before every deploy).
// npm run check     -> prints "Check passed" or the problems (details in reports/validate.json). Sends nothing.
import { buildAndValidate } from './lib/tools.mjs';
process.exit(buildAndValidate() ? 0 : 1);
