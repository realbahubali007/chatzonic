// The startup guard must also exist at the repository ROOT: when GitHub Pages serves the source (root) the page
// asks for ./boot-check.js next to index.html. public/boot-check.js is the master copy.
import fs from 'node:fs';
fs.copyFileSync('public/boot-check.js', 'boot-check.js');
console.log('boot-check.js synced to repo root');
