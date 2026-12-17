// Ajusta dist/ depois de `expo export --platform web`:
// - prefixa os caminhos do index.html e do manifest com o caminho base (EXPO_WEB_BASE_URL);
// - cria 404.html (o GitHub Pages não tem reescritas: assim abre o app em qualquer rota);
// - cria .nojekyll (senão o GitHub Pages ignora a pasta _expo).
const fs = require('fs');
const path = require('path');

const dist = path.join(__dirname, '..', 'dist');
const base = (process.env.EXPO_WEB_BASE_URL || '').replace(/\/+$/, '');
const file = (f) => path.join(dist, f);

let html = fs.readFileSync(file('index.html'), 'utf8');
if (base) {
  html = html
    .replace(/(href|content)="\/(manifest\.webmanifest|icons\/)/g, `$1="${base}/$2`)
    .replace("register('/sw.js'", `register('${base}/sw.js'`);
  const m = JSON.parse(fs.readFileSync(file('manifest.webmanifest'), 'utf8'));
  m.start_url = `${base}/`;
  m.scope = `${base}/`;
  m.icons = m.icons.map((i) => ({ ...i, src: base + i.src }));
  fs.writeFileSync(file('manifest.webmanifest'), JSON.stringify(m, null, 2));
}
fs.writeFileSync(file('index.html'), html);
fs.writeFileSync(file('404.html'), html);
fs.writeFileSync(file('.nojekyll'), '');
console.log(`web-postbuild: base "${base || '/'}"`);
