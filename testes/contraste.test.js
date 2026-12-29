// Rodar: node --test
// Texto legível nos dois modos (contraste mínimo de 4,5 para 1).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', 'publico', 'estilo.css'), 'utf8');
const cores = (seletor) => {
  const bloco = css.slice(css.indexOf(seletor)).split('}')[0];
  return Object.fromEntries([...bloco.matchAll(/--([a-z-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
};
const luz = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a, b) => {
  const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

for (const [nome, seletor] of [['claro', ':root {'], ['escuro', '[data-tema="escuro"] {']]) {
  test(`modo ${nome}: textos legíveis`, () => {
    const c = cores(seletor);
    for (const [texto, fundo] of [['tinta', 'fundo'], ['tinta', 'lateral'], ['suave', 'fundo'], ['suave', 'lateral'],
      ['suave', 'toque'], ['sobre-forte', 'forte'], ['sobre-acao', 'acao']]) {
      assert.ok(contraste(c[texto], c[fundo]) >= 4.5, `${texto} sobre ${fundo}: ${contraste(c[texto], c[fundo]).toFixed(2)}`);
    }
  });
}
