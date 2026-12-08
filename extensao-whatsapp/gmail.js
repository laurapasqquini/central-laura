// Gmail pessoal → Central (Financeiro): uma vez por dia a extensão abre o Gmail numa aba em segundo plano,
// procura os e-mails do Nubank com extrato (CSV da fatura do cartão e CSV do extrato da conta),
// manda cada anexo novo para a caixa de entrada da Central e fecha a aba.
// Só roda quando a própria extensão abriu a aba (pedido nos últimos 3 min); fora isso não faz nada no Gmail.
const BUSCA = 'from:nubank has:attachment newer_than:70d';

(async () => {
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const { gmailPedido = 0 } = await chrome.storage.local.get('gmailPedido');
  if (Date.now() - gmailPedido > 3 * 60e3) return;

  const fechar = () => chrome.runtime.sendMessage({ tipo: 'fechar-aba' });
  const ate = async (fn, ms = 20000) => {
    for (let t = 0; t < ms; t += 500) {
      const v = fn();
      if (v) return v;
      await espera(500);
    }
    return null;
  };

  // conta certa: a pessoal (@gmail.com). Se esta for outra (ex.: a do suporte), tenta a próxima.
  const titulo = await ate(() => (/@/.test(document.title) ? document.title : null));
  const n = Number((location.pathname.match(/\/u\/(\d+)/) || [])[1] || 0);
  if (!titulo || !/@gmail\.com/i.test(titulo)) {
    if (n < 4) location.href = `https://mail.google.com/mail/u/${n + 1}/#search/${encodeURIComponent(BUSCA)}`;
    else fechar();
    return;
  }
  await chrome.storage.local.set({ gmailConta: n });

  // resultados da busca: as conversas de extrato do Nubank
  if (!location.hash.startsWith('#search')) location.hash = `#search/${encodeURIComponent(BUSCA)}`;
  await ate(() => document.querySelector('tr.zA'), 25000);
  await espera(1500);
  const conversas = [...document.querySelectorAll('tr.zA')]
    .filter((tr) => tr.offsetParent && /Extrato da fatura do Cart|Extrato da sua conta do Nubank/i.test(tr.innerText))
    .map((tr) => tr.querySelector('[data-legacy-thread-id]')?.getAttribute('data-legacy-thread-id'))
    .filter(Boolean);

  const { gmailVistos = {} } = await chrome.storage.local.get('gmailVistos');
  let enviados = 0;
  for (const id of conversas) {
    location.hash = `#all/${id}`;
    const links = await ate(() => {
      const l = document.querySelectorAll('a[href*="view=att"]');
      return l.length ? l : null;
    }, 15000);
    if (!links) continue; // conversa sem anexo visível: segue para a próxima
    for (const a of [...new Set([...links].map((x) => x.href))]) {
      try {
        const r = await fetch(a, { credentials: 'include' });
        const nome = decodeURIComponent(((r.headers.get('content-disposition') || '').match(/filename\*?=(?:UTF-8'')?"?([^";]+)/i) || [])[1] || '');
        // Nubank_AAAA-MM-DD.csv = fatura do cartão · NU_..._01NOV2026_30NOV2026.csv = extrato da conta
        if (!/^(Nubank_|NU_).*\.csv$/i.test(nome)) continue;
        const buf = await r.arrayBuffer();
        const chave = `${nome}|${buf.byteLength}`;
        if (gmailVistos[chave]) continue;
        const texto = new TextDecoder('utf-8').decode(buf);
        const ok = await new Promise((res) => chrome.runtime.sendMessage({ tipo: 'extrato', dados: { nome, texto } }, (x) => res(x?.ok)));
        if (ok) {
          gmailVistos[chave] = Date.now();
          enviados++;
        }
      } catch {
        /* um anexo com problema não trava os outros */
      }
    }
  }
  await chrome.storage.local.set({ gmailVistos, gmailUltima: { em: Date.now(), enviados } });
  await espera(1000);
  fechar();
})();
