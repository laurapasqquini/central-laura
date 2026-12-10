// Cálculo de orçamento da Gralha Azul a partir do catálogo importado da planilha.

export const brl = (n) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const isMaringa = (cidade) => /maring/.test(norm(cidade));

// Preço da faixa: a maior quantidade mínima que a quantidade pedida alcança.
export function priceFor(prod, qtd) {
  const faixas = [...prod.faixas].sort((a, b) => a.min - b.min);
  const atual = [...faixas].reverse().find((f) => qtd >= f.min);
  const proxima = faixas.find((f) => f.min > qtd);
  return { atual, proxima, abaixoMinimo: !atual };
}

// Faixa mais barata do produto (ex.: 51+). Desconto "preço de 51+": o cliente leva com o preço dela mesmo sem a quantidade.
export const faixaMaior = (prod) => [...(prod?.faixas || [])].sort((a, b) => b.min - a.min)[0] || null;
// quanto o item economiza com o preço da faixa maior
export const descontoFaixaItem = (unit, qtd, precoFaixa) => (precoFaixa != null && Number(precoFaixa) < unit ? (unit - Number(precoFaixa)) * qtd : 0);
// "preço de 51+" quando todos os itens com o desconto têm a mesma faixa
export const rotuloFaixa = (mins) => {
  const u = [...new Set(mins.filter(Boolean))];
  return u.length === 1 ? `preço de ${u[0]}+` : 'preço da faixa maior';
};
export const dataBR = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
// data especial de envio pedida pelo cliente (vai junto do prazo padrão)
const linhaEnvio = (envioAte) => `*Envio combinado:* até ${dataBR(envioAte)} (data pedida por vocês)`;

// Produtos cujo NOME bate com a busca vêm antes dos que só batem pela aba ou tecido.
export function search(produtos, q, aba) {
  const terms = norm(q).split(/\s+/).filter(Boolean);
  return produtos
    .filter((p) => {
      if (aba && p.aba !== aba) return false;
      const hay = norm([p.nome, p.tecido, p.personalizacao, p.tamanho, p.aba].join(' '));
      return terms.every((t) => hay.includes(t));
    })
    .map((p) => ({ p, score: terms.filter((t) => norm(p.nome).includes(t)).length }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.p);
}

// "camiseta algodão, samba, body" -> um grupo de resultados por termo
export const searchMany = (produtos, q, aba) =>
  q
    .split(/[,;\n]/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((termo) => ({ termo, results: search(produtos, termo, aba) }));

// Nome de cada faixa: "5 a 14 peças", "51 ou mais"
export function faixasLabel(prod) {
  const fs = [...prod.faixas].sort((a, b) => a.min - b.min);
  if (fs.length === 1 && fs[0].min <= 1) return [{ label: 'Unidade', preco: fs[0].preco }];
  return fs.map((f, i) => {
    const max = f.max ?? (fs[i + 1] ? fs[i + 1].min - 1 : null);
    return { label: max == null ? `${f.min} ou mais` : max === f.min ? `${f.min} peças` : `${f.min} a ${max} peças`, preco: f.preco };
  });
}

// Mensagem só com a tabela de preços (cliente ainda sem quantidade definida).
// todo prazo de produção é em dias úteis, mesmo quando a planilha não diz
export const prazoUteis = (t) => (t && !/úteis|corridos/i.test(t) ? `${String(t).trim()} úteis` : t);

// ---- Dois fornecedores: Gralha Azul (padrão) e GL Confecções ----
export const FORNECEDORES = {
  gralha: { nome: 'Gralha Azul', titulo: 'GRALHA AZUL UNIFORMES', curto: '🐦 Gralha' },
  gl: { nome: 'GL Confecções', titulo: 'GL CONFECÇÕES', curto: 'GL' },
};
export const fornecedorDe = (p) => (p?.fornecedor === 'gl' || p?.forn === 'gl' ? 'gl' : 'gralha');
// frete: na Gralha é grátis para Maringá; na GL o frete nunca está incluso
const linhaFrete = (forn, cidade, frete, freteTexto) =>
  forn === 'gralha' && isMaringa(cidade) ? 'grátis para Maringá-PR' : frete ? `${brl(frete)}${cidade ? ` (${cidade})` : ''}` : freteTexto || (forn === 'gl' ? 'não incluso, calculado conforme o endereço de entrega' : 'a calcular conforme o endereço de entrega');
const linhaPagamento = (forn) => (forn === 'gl' ? '*Pagamento:* a combinar no fechamento do pedido' : '*Pagamento:* 50% no fechamento do pedido e 50% no envio');
const LINHA_GL = '_Layout incluso · até 2 personalizações por peça (bordado ou silk). O prazo conta a partir da aprovação do layout e do pagamento._';

export function mensagemTabela({ cliente, cidade, itens, produtos, descontoTexto, ativacao, envioAte, fornecedor = 'gralha' }) {
  const out = [`*ORÇAMENTO ${FORNECEDORES[fornecedor].titulo}*`, ''];
  if (cliente) out.push(`Cliente: ${cliente}`, '');
  itens.forEach((it, i) => {
    const p = produtos.find((x) => x.id === it.prodId);
    out.push(`*${i + 1}) ${p.nome}*`);
    if (detalhe(p)) out.push(detalhe(p));
    faixasLabel(p).forEach((f) => out.push(`• ${f.label}: ${brl(f.preco)}`));
    if (p.prazo) out.push(`Prazo: ${prazoUteis(p.prazo)}`);
    out.push('');
  });
  if (envioAte) out.push(linhaEnvio(envioAte));
  out.push(`*Frete:* ${linhaFrete(fornecedor, cidade)}`);
  if (fornecedor === 'gl') out.push(LINHA_GL);
  if (String(descontoTexto || '').trim()) {
    const d = String(descontoTexto).trim();
    out.push(`${rotuloDesconto(ativacao)} ${ehPorcentagem(d) ? `${d} nos produtos` : `${brl(descontoValor(d, Infinity))} no pedido`}`);
  }
  // os 5% à vista não vão no orçamento: só se o cliente pedir desconto
  out.push(linhaPagamento(fornecedor), '', assinatura());
  return out.join('\n');
}

// rodapé de todo orçamento (em itálico no WhatsApp)
const assinatura = (d = new Date()) => `_Orçamento enviado em ${d.toLocaleDateString('pt-BR')} pela vendedora Laura_`;

export const detalhe = (p) => [p.tecido, p.tamanho, p.personalizacao].filter(Boolean).join(' · ');

// Desconto de ativação: "10%" = porcentagem dos produtos; "150" ou "150,00" = valor em R$
export function descontoValor(texto, produtosTotal) {
  const s = String(texto || '').trim();
  if (!s) return 0;
  const n = parseFloat(s.replace(/[^\d,.]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) || 0;
  const v = /%/.test(s) ? (produtosTotal * n) / 100 : n;
  return Math.min(Math.max(0, Math.round(v * 100) / 100), produtosTotal);
}
const ehPorcentagem = (texto) => /%/.test(String(texto || ''));

export function totals(itens, produtos, frete, descontoTexto) {
  const linhas = itens.map((it) => {
    const p = produtos.find((x) => x.id === it.prodId);
    const { atual } = priceFor(p, it.qtd);
    const unit = it.precoManual ?? atual?.preco ?? 0;
    const topo = it.faixaMaior && it.precoManual == null ? faixaMaior(p) : null;
    const descFaixa = descontoFaixaItem(unit, it.qtd, topo?.preco);
    return { ...it, p, unit, subtotal: unit * it.qtd, topo, descFaixa };
  });
  const produtosTotal = linhas.reduce((s, l) => s + l.subtotal, 0);
  const descontoFaixa = Math.round(linhas.reduce((s, l) => s + l.descFaixa, 0) * 100) / 100;
  const faixaTexto = rotuloFaixa(linhas.filter((l) => l.descFaixa > 0).map((l) => l.topo.min));
  // o desconto de ativação vale sobre o que sobra depois do preço de 51+
  const desconto = descontoValor(descontoTexto, produtosTotal - descontoFaixa);
  const comDesconto = produtosTotal - descontoFaixa - desconto;
  const total = comDesconto + (frete || 0);
  return { linhas, produtosTotal, descontoFaixa, faixaTexto, desconto, total, aVista: comDesconto * 0.95 + (frete || 0) };
}

const rotuloDesconto = (ativacao) => `*Desconto${ativacao ? ` · ${ativacao}` : ''}:*`;

export function mensagem({ cliente, cidade, itens, produtos, frete, freteTexto, descontoTexto, ativacao, envioAte, fornecedor = 'gralha' }) {
  const { linhas, produtosTotal, descontoFaixa, faixaTexto, desconto, total } = totals(itens, produtos, frete, descontoTexto);
  // com mais de um item, vale o prazo mais longo
  const diasMax = (t) => Math.max(...(t.match(/\d+/g) || [0]).map(Number));
  const prazos = linhas.map((l) => prazoUteis(l.p.prazo)).filter(Boolean).sort((a, b) => diasMax(b) - diasMax(a)).slice(0, 1);
  const out = [`*ORÇAMENTO ${FORNECEDORES[fornecedor].titulo}*`, ''];
  if (cliente) out.push(`Cliente: ${cliente}`, '');
  linhas.forEach((l, i) => {
    out.push(`*${i + 1}) ${l.p.nome}*`);
    if (detalhe(l.p)) out.push(detalhe(l.p));
    out.push(`${l.qtd} un × ${brl(l.unit)} = *${brl(l.subtotal)}*`, '');
  });
  if (prazos.length) out.push(`*Prazo de produção:* ${prazos.join(' / ')}`);
  if (envioAte) out.push(linhaEnvio(envioAte));
  out.push(`*Frete:* ${linhaFrete(fornecedor, cidade, frete, freteTexto)}`);
  if (fornecedor === 'gl') out.push(LINHA_GL);
  out.push('');
  if (desconto > 0 || descontoFaixa > 0) out.push(`Produtos: ${brl(produtosTotal)}`);
  if (descontoFaixa > 0) out.push(`*Desconto · ${faixaTexto}:* −${brl(descontoFaixa)}`);
  if (desconto > 0) out.push(`${rotuloDesconto(ativacao)} −${brl(desconto)}${ehPorcentagem(descontoTexto) ? ` (${String(descontoTexto).trim()})` : ''}`);
  // os 5% à vista não vão no orçamento: só se o cliente pedir desconto (o valor fica na tela)
  out.push(`*Total: ${brl(total)}${fornecedor === 'gl' && !frete ? ' + frete' : ''}*`, '', linhaPagamento(fornecedor), '', assinatura());
  return out.join('\n');
}

// ---- Comissão da Laura (padrão: 8% sobre o total do pedido) ----
export const cfgComissao = (state) => ({ comissao: 8, base: 'total', meta: 1000, ...(state.gralhaCfg || {}) });

// ---- Cobrança da 2ª parcela (PIX 50/50): mandar com o pedido pronto, para liberar o despacho ----
export const pagaEmDuas = (p) => fornecedorDe(p) === 'gralha' && (!p.contrato || (p.contrato.pagamento || 'pix5050') === 'pix5050');
export function mensagemParcela2(p) {
  const total = valoresPedido(p).total || 0;
  const p1 = Math.round((total / 2) * 100) / 100; // mesma conta do contrato
  const nome = String(p.contrato?.cliente?.nome || '').trim().split(/\s+/)[0] || '';
  const pedido = (p.contrato?.pedido || p.cliente || '').trim();
  return [
    `Oii${nome ? ` ${nome[0].toUpperCase()}${nome.slice(1).toLowerCase()}` : ''}, tudo bem?`,
    '',
    `Segue o valor e o PIX da 2ª parcela${pedido ? ` da *${pedido}*` : ''}:`,
    '',
    `✅ 1ª parcela: ${brl(p1)} — *PAGO*`,
    `⏳ 2ª parcela: *${brl(Math.round((total - p1) * 100) / 100)}*`,
    '',
    '*PIX (CNPJ):* 09.063.151/0001-63',
    '',
    'Consegue me mandar o comprovante aqui pra podermos liberar o despacho?',
  ].join('\n');
}

// ---- Clientes: pedidos do mesmo cliente (turma, atlética) ----
// Sugestão: mesmo nome sem o ano/turma ("Medicina UEM 2026" = "Medicina UEM 2027") ou mesmo telefone do contrato.
// Ela confirma (clienteId = a chave) ou separa (clienteId = o próprio pedido). O que ela decidiu vale sempre.
const chaveNome = (nome) =>
  norm(nome)
    .replace(/\b(19|20)\d{2}(\.\d)?\b/g, ' ')
    .replace(/\b(t|turma)\s*\d+\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
// telefone do cliente: o do contrato ou, antes dele, o anotado no orçamento (controle interno, não vai na mensagem)
export const telefoneDe = (p) => p?.contrato?.cliente?.telefone || p?.telefone || '';
const foneDe = (p) => String(telefoneDe(p)).replace(/\D/g, '').slice(-9);
export function agruparClientes(pedidos) {
  const lista = (pedidos || []).filter((p) => !/^Venda \(Pix comiss/.test(p.cliente || ''));
  const grupos = {}; // id -> { id, pedidos, confirmado }
  const porFone = {};
  for (const p of lista) {
    let id = p.clienteId;
    if (!id) {
      const f = foneDe(p);
      id = (f.length === 9 && porFone[f]) || `n:${chaveNome(p.cliente) || p.id}`;
    }
    const g = (grupos[id] ||= { id, pedidos: [], confirmado: true });
    g.pedidos.push(p);
    if (!p.clienteId) g.confirmado = false;
    const f = foneDe(p);
    if (f.length === 9) porFone[f] ||= id;
  }
  return Object.values(grupos).map((g) => {
    const ps = g.pedidos.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const fechados = ps.filter((p) => p.stage !== 'perdido' && dataFechamento(p));
    // sugestão só precisa de confirmação quando juntou mais de um pedido sem decisão dela
    return {
      ...g,
      pedidos: ps,
      sugestao: !g.confirmado && ps.length > 1,
      nome: (fechados[0] || ps[0]).cliente,
      telefone: ps.map(telefoneDe).find(Boolean) || '',
      cidade: ps.map((p) => p.cidade).find(Boolean) || '',
      fechados,
      comprado: fechados.reduce((s, p) => s + (valoresPedido(p).total || 0), 0),
      ultimaCompra: fechados.map(dataFechamento).sort().at(-1) || null,
    };
  });
}

// Valor do pedido: o do contrato (se já foi montado) ou o do orçamento
export function valoresPedido(p) {
  if (p.contrato) {
    const qtdDe = (i) => i.tamanhos.reduce((a, t) => a + (Number(t.qtd) || 0), 0);
    const bruto = p.contrato.itens.reduce((s, i) => s + qtdDe(i) * (Number(i.preco) || 0), 0);
    const descontoFaixa = p.contrato.itens.reduce((s, i) => s + (i.faixaMaior ? descontoFaixaItem(Number(i.preco) || 0, qtdDe(i), i.precoFaixaMaior) : 0), 0);
    const produtos = bruto - descontoFaixa;
    const frete = Number(p.contrato.frete) || 0;
    // desconto de ativação: o do contrato (que começa igual ao do orçamento)
    const desconto = descontoValor(p.contrato.desconto ?? p.descontoTexto, produtos);
    if (bruto > 0) return { produtos: produtos - desconto, frete, total: produtos - desconto + frete, desconto, descontoFaixa };
  }
  const frete = Number(p.frete) || 0;
  const total = Number(p.total) || 0;
  return { produtos: Math.max(0, total - frete), frete, total, desconto: Number(p.desconto) || 0, descontoFaixa: Number(p.descontoFaixa) || 0 };
}

// Cidades já usadas nos pedidos, com os fretes cobrados (o mais recente primeiro).
// Alimenta a sugestão de cidade e de frete no orçamento.
export function cidadesConhecidas(pedidos) {
  const por = {};
  for (const p of pedidos || []) {
    const nome = (p.cidade || '').trim();
    if (!nome) continue;
    const c = (por[norm(nome)] ||= { nome, fretes: [] });
    const frete = valoresPedido(p).frete;
    const pecas = (p.contrato ? p.contrato.itens.reduce((s, i) => s + i.tamanhos.reduce((a, t) => a + (Number(t.qtd) || 0), 0), 0) : 0) || (p.itens || []).reduce((s, i) => s + (Number(i.qtd) || 0), 0);
    if (frete > 0) c.fretes.push({ frete, cliente: p.cliente, data: p.editadoEm || p.createdAt, pecas });
  }
  for (const c of Object.values(por)) c.fretes.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  return por;
}
export const cidadeDe = (conhecidas, cidade) => conhecidas[norm((cidade || '').trim())] || null;

// Resumo por ativação: quantos orçamentos, quantos fecharam, quanto vendeu e quanto de desconto deu
export function resumoAtivacoes(pedidos) {
  const por = {};
  for (const p of pedidos || []) {
    const nome = (p.contrato?.ativacao ?? p.ativacao ?? '').trim();
    if (!nome) continue;
    const r = (por[nome.toLowerCase()] ||= { nome, orcamentos: 0, fechados: 0, vendido: 0, desconto: 0, perdidos: 0 });
    r.orcamentos++;
    if (p.stage === 'perdido') r.perdidos++;
    else if (dataFechamento(p) || ['fechado', 'contrato'].includes(p.stage)) {
      const v = valoresPedido(p);
      r.fechados++;
      r.vendido += v.total;
      r.desconto += v.desconto || 0;
    }
  }
  return Object.values(por).sort((a, b) => b.vendido - a.vendido || b.orcamentos - a.orcamentos);
}

// Gralha: % configurado (8%) sobre o total. GL: % de cada produto (5% padrão, até 7%) sobre os produtos (o frete não entra)
export const comissaoDe = (p, cfg) => {
  const v = valoresPedido(p);
  if (fornecedorDe(p) === 'gl') return (v.produtos * (Number(p.pctComissao) || PCT_GL)) / 100;
  return ((cfg.base === 'produtos' ? v.produtos : v.total) * (Number(cfg.comissao) || 0)) / 100;
};

// ---- GL: % por produto e prêmio de R$ 1.000 a cada R$ 50 mil vendidos ----
export const PCT_GL = 5;
export const pctGL = (cfg, prodId) => Number(cfg.glPct?.[prodId]) || PCT_GL;
// % médio do orçamento, pesado pelo valor de cada item (fica salvo no pedido)
export function pctMedioGL(linhas, cfg) {
  const base = linhas.reduce((s, l) => s + l.subtotal, 0);
  return base ? Math.round((linhas.reduce((s, l) => s + l.subtotal * pctGL(cfg, l.prodId), 0) / base) * 100) / 100 : PCT_GL;
}
export const PREMIO_GL = { a_cada: 50000, valor: 1000 };
// vendido na GL (pedidos fechados, em ordem) e os prêmios ganhos, com a data em que cada R$ 50 mil foi alcançado
export function premioGL(pedidos) {
  const lista = (pedidos || []).filter((p) => fornecedorDe(p) === 'gl' && p.stage !== 'perdido' && dataFechamento(p)).sort((a, b) => dataFechamento(a).localeCompare(dataFechamento(b)));
  let vendido = 0;
  const premios = [];
  for (const p of lista) {
    const antes = Math.floor(vendido / PREMIO_GL.a_cada);
    vendido += valoresPedido(p).produtos || 0;
    for (let k = antes + 1; k <= Math.floor(vendido / PREMIO_GL.a_cada); k++) premios.push({ data: dataFechamento(p), n: k });
  }
  return { vendido, premios, falta: PREMIO_GL.a_cada - (vendido % PREMIO_GL.a_cada) };
}
// comissão de um período ('2026-12' ou '2026'): Gralha + GL + prêmios da GL alcançados no período
export function comissaoPeriodo(pedidos, cfg, prefixo) {
  const fechados = (pedidos || []).filter((p) => p.stage !== 'perdido' && (dataFechamento(p) || '').startsWith(prefixo));
  const premios = premioGL(pedidos).premios.filter((x) => x.data.startsWith(prefixo)).length * PREMIO_GL.valor;
  return { fechados, premios, total: fechados.reduce((s, p) => s + comissaoDe(p, cfg), 0) + premios };
}

// Produtos que as duas fazem: a GL guarda quais produtos da Gralha equivalem a cada um dos dela
export function equivalentes(prod, produtos) {
  if (prod.forn === 'gl') return (prod.equivale || []).map((id) => produtos.find((x) => x.id === id)).filter(Boolean);
  return produtos.filter((x) => x.forn === 'gl' && (x.equivale || []).includes(prod.id));
}

// Data em que o pedido fechou (1ª vez que foi para "fechado" ou "contrato")
export const dataFechamento = (p) => (p.history || []).find((h) => ['fechado', 'contrato'].includes(h.stage))?.date || null;
