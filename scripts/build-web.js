// Copies the browser-safe core into docs/lib so the static page and the CLI run the same code.
import { mkdirSync, copyFileSync } from "node:fs";
const files = ["index.js", "data.js", "evaluate.js", "policy.js", "tokens.js", "size.js"];
mkdirSync("docs/lib", { recursive: true });
for (const f of files) copyFileSync(`src/${f}`, `docs/lib/${f}`);
console.log(`copied ${files.length} files to docs/lib`);
