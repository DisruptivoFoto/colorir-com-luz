// Uso: node set-senha.mjs "nova senha"  -> atualiza o HASH em gate.js
import fs from 'fs';
const SALT = 'colorir-luz-v1', ITER = 100000;
const pass = (process.argv[2] || '').trim().toLowerCase();
if (!pass) { console.error('Informe a senha'); process.exit(1); }
const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(SALT), iterations: ITER, hash: 'SHA-256' }, k, 256);
const hex = [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
let js = fs.readFileSync('gate.js', 'utf8');
js = js.replace(/const HASH = '[0-9a-f]*';/, `const HASH = '${hex}';`);
fs.writeFileSync('gate.js', js);
console.log('Senha atualizada.');
