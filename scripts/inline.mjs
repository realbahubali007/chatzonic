// Inlines the JS + CSS of offline-build/ into a single HTML file.
import fs from 'node:fs'; import path from 'node:path';
const dir = 'offline-build';
let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const read = (f) => fs.readFileSync(path.join(dir, f.replace(/^\.\//, '')), 'utf8');
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/, (_, src) => `<script type="module">${read(src).replace(/<\/script/gi, '<\\/script')}</script>`);
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/, (_, href) => `<style>${read(href)}</style>`);
html = html.replace(/<script src="\.\/boot-check\.js"><\/script>/, () => `<script>window.__CZ_SINGLE=true;${fs.readFileSync('public/boot-check.js', 'utf8')}</script>`);
html = html.replace(/<link rel="manifest"[^>]*>/, '').replace(/<link rel="icon"[^>]*>/, '<link rel="icon" href="data:image/svg+xml,' + encodeURIComponent(fs.readFileSync('public/favicon.svg', 'utf8')) + '">');
fs.mkdirSync('offline', { recursive: true });
fs.writeFileSync('offline/ChatZonic.html', html);
console.log('offline/ChatZonic.html', (html.length / 1024).toFixed(0) + ' KB');
