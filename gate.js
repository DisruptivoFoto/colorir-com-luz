// Tela de senha do bônus. A senha é a mesma para todos os alunos (você a informa na aula do Kiwify).
// Para trocar: node set-senha.mjs "nova senha"  (e depois publicar de novo)
(() => {
  const SALT = 'colorir-luz-v1', ITER = 100000;
  const HASH = 'ae0f410fc9115987dacb811f7019ee742e5604f53703ad4fc8ca33355015a1a2';
  const gate = document.getElementById('gate');
  try { if (localStorage.getItem('unlock') === HASH) { gate.hidden = true; return; } } catch {}
  async function hash(p) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(p), 'PBKDF2', false, ['deriveBits']);
    const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(SALT), iterations: ITER, hash: 'SHA-256' }, k, 256);
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  const form = gate.querySelector('form'), inp = gate.querySelector('input'), err = gate.querySelector('.err');
  form.onsubmit = async (e) => {
    e.preventDefault(); err.textContent = '';
    const h = await hash(inp.value.trim().toLowerCase());
    if (h === HASH) { try { localStorage.setItem('unlock', HASH); } catch {} gate.hidden = true; }
    else { err.textContent = 'Senha incorreta. Confira a senha na aula do curso.'; inp.select(); }
  };
})();
