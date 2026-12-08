const $ = (id) => document.getElementById(id);

async function mostrar() {
  const { sessao, conta = 'ranken', lolisToken } = await chrome.storage.local.get(['sessao', 'conta', 'lolisToken']);
  $('login').hidden = !!sessao || !!lolisToken;
  $('modoLolis').hidden = !!sessao || !!lolisToken;
  $('lolisOk').hidden = !lolisToken || !!sessao;
  $('logada').hidden = !sessao;
  if (sessao) $('quem').textContent = sessao.email || '';
  $('conta').value = conta;
}

$('login').addEventListener('submit', (e) => {
  e.preventDefault();
  $('erro').textContent = '';
  chrome.runtime.sendMessage({ tipo: 'entrar', email: $('email').value.trim(), senha: $('senha').value }, (r) => {
    if (!r?.ok) $('erro').textContent = r?.erro || 'Não deu para entrar';
    $('senha').value = '';
    mostrar();
  });
});
$('conta').addEventListener('change', () => chrome.storage.local.set({ conta: $('conta').value }));
$('sair').addEventListener('click', () => chrome.runtime.sendMessage({ tipo: 'sair' }, mostrar));
// extratos do Nubank no Gmail: roda sozinho 1x por dia; o botão força agora
$('faturas').addEventListener('click', () => {
  chrome.runtime.sendMessage({ tipo: 'puxar-faturas' });
  $('faturasInfo').textContent = 'Abrindo o Gmail em segundo plano… em ~1 min os extratos novos aparecem no Financeiro.';
});
chrome.storage.local.get('gmailUltima').then(({ gmailUltima: u }) => {
  if (u) $('faturasInfo').textContent = `Última busca: ${new Date(u.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · ${u.enviados} extrato(s) novo(s)`;
});
mostrar();

// Computador da Lolis: guarda só o código do link da página dela (sem a senha da Laura)
$('salvarLolis').addEventListener('click', async () => {
  const m = $('linkLolis').value.match(/#lolis=([a-f0-9]{20,})/);
  if (!m) return ($('linkLolis').style.borderColor = '#dc2626');
  await chrome.storage.local.set({ lolisToken: m[1] });
  mostrar();
});
$('sairLolis').addEventListener('click', async () => {
  await chrome.storage.local.remove('lolisToken');
  mostrar();
});
