// Copies the production build to docs/ (for GitHub Pages → "Deploy from a branch → /docs").
import fs from 'node:fs';
fs.rmSync('docs', { recursive: true, force: true });
fs.cpSync('dist', 'docs', { recursive: true });
fs.writeFileSync('docs/.nojekyll', '');
console.log('dist → docs ✔');
