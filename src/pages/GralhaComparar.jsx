// Comparador Gralha x GL no orçamento: para os produtos que as duas fazem, mostra lado a lado
// preço pro cliente, pedido mínimo, quando fica pronto, a comissão dela, a meta do mês e o prêmio da GL.
import { useStore } from '../lib/store';
import { brl, priceFor, equivalentes, cfgComissao, pctGL, comissaoPeriodo, premioGL, PREMIO_GL, isMaringa, dataBR } from '../lib/gralha';
import { somaDiasUteis } from '../lib/contrato';
import { addDays, today } from '../lib/dates';

const diasDe = (prazo) => Math.max(0, ...(String(prazo || '').match(/\d+/g) || ['0']).map(Number));
// Gralha conta dias úteis; GL conta dias corridos
export const prontoEm = (prod, de = today()) => (prod.forn === 'gl' ? addDays(de, diasDe(prod.prazo)) : somaDiasUteis(de, diasDe(prod.prazo)));

// opções do outro fornecedor para esta quantidade: primeiro as que atendem o mínimo, da mais barata para a mais cara
export function opcoesEquivalentes(prod, qtd, produtos) {
  return equivalentes(prod, produtos)
    .map((e) => {
      const { atual } = priceFor(e, qtd);
      const unit = atual?.preco ?? [...e.faixas].sort((a, b) => a.min - b.min)[0].preco;
      return { p: e, unit, atende: !!atual };
    })
    .sort((a, b) => b.atende - a.atende || a.unit - b.unit);
}

// troca o orçamento de fornecedor: cada item vira o equivalente mais barato; o que não tem equivalente sai
export function trocarItens(itens, produtos) {
  const novos = [];
  const sem = [];
  for (const it of itens) {
    const p = produtos.find((x) => x.id === it.prodId);
    const [melhor] = p ? opcoesEquivalentes(p, it.qtd, produtos) : [];
    if (melhor) novos.push({ key: it.key, prodId: melhor.p.id, qtd: it.qtd });
    else if (p) sem.push(p.nome);
  }
  return { novos, sem };
}

const nomeCurto = (p) => [p.nome, p.tecido, p.personalizacao].filter(Boolean).join(' · ');

export default function Comparar({ linhas, fornecedor, produtos, freteNum, cidade, onTrocar }) {
  const { state } = useStore();
  const cfg = cfgComissao(state);
  const comp = linhas
    .map((l) => ({ l, ops: opcoesEquivalentes(l.p, l.qtd, produtos) }))
    .filter((x) => x.ops.length);
  if (!comp.length) return null;

  const atual = comp.map(({ l }) => ({ p: l.p, qtd: l.qtd, unit: l.unit, sub: l.subtotal - (l.descFaixa || 0), atende: !priceFor(l.p, l.qtd).abaixoMinimo }));
  const outro = comp.map(({ l, ops }) => ({ p: ops[0].p, qtd: l.qtd, unit: ops[0].unit, sub: ops[0].unit * l.qtd, atende: ops[0].atende, outros: ops.slice(1) }));
  const G = fornecedor === 'gralha' ? atual : outro;
  const L = fornecedor === 'gralha' ? outro : atual;
  const soma = (xs) => xs.reduce((s, x) => s + x.sub, 0);
  const prodG = soma(G);
  const prodL = soma(L);

  // frete: Gralha é grátis em Maringá; o valor digitado vale para o fornecedor que está montando o orçamento
  const maringa = isMaringa(cidade);
  const freteG = maringa ? 0 : fornecedor === 'gralha' ? freteNum : 0;
  const comG = ((cfg.base === 'produtos' ? prodG : prodG + freteG) * (Number(cfg.comissao) || 0)) / 100;
  const comL = L.reduce((s, x) => s + (x.sub * pctGL(cfg, x.p.id)) / 100, 0);
  const pctsL = [...new Set(L.map((x) => pctGL(cfg, x.p.id)))];

  const pg = premioGL(state.pedidos);
  const ganhaPremio = Math.floor((pg.vendido + prodL) / PREMIO_GL.a_cada) > Math.floor(pg.vendido / PREMIO_GL.a_cada);
  const comLTotal = comL + (ganhaPremio ? PREMIO_GL.valor : 0);

  const meta = Number(cfg.meta) || 0;
  const jaNoMes = comissaoPeriodo(state.pedidos, cfg, today().slice(0, 7)).total;
  const metaTxt = (c) => {
    if (!meta) return '—';
    const depois = jaNoMes + c;
    return depois >= meta ? (jaNoMes >= meta ? 'meta já batida' : '🎉 bate a meta') : `${Math.round((depois / meta) * 100)}% (faltariam ${brl(meta - depois)})`;
  };

  const prontoG = G.map((x) => prontoEm(x.p)).sort().at(-1);
  const prontoL = L.map((x) => prontoEm(x.p)).sort().at(-1);
  const glNaoAtende = L.filter((x) => !x.atende);
  const gralhaNaoAtende = G.filter((x) => !x.atende);

  // veredito: quem é melhor pro cliente (preço) e quem é melhor pra ela (comissão)
  const difCliente = Math.abs(prodG - prodL);
  const maisBarato = prodG <= prodL ? 'Gralha' : 'GL';
  const difVoce = Math.abs(comG - comLTotal);
  const rendeMais = comG >= comLTotal ? 'Gralha' : 'GL';
  const parcial = comp.length < linhas.length;

  const Linha = ({ rotulo, g, l, destaque }) => (
    <div className={`grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 py-1.5 text-sm ${destaque ? 'font-bold text-ink' : 'text-slate-600'}`}>
      <span className="text-slate-500">{rotulo}</span>
      <span>{g}</span>
      <span>{l}</span>
    </div>
  );

  return (
    <div className="space-y-3 rounded-lg bg-white p-4 shadow-sm ring-1 ring-amber-200">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">⚖️ Gralha x GL</h3>
        <span className="text-xs text-slate-400">{parcial ? `${comp.length} de ${linhas.length} itens têm nas duas` : 'sem descontos'}</span>
      </div>

      <div className="divide-y divide-slate-100">
        <div className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 pb-1 text-xs font-bold uppercase tracking-wide">
          <span />
          <span className={fornecedor === 'gralha' ? 'text-sky-600' : 'text-slate-400'}>🐦 Gralha{fornecedor === 'gralha' && ' · atual'}</span>
          <span className={fornecedor === 'gl' ? 'text-emerald-700' : 'text-slate-400'}>GL{fornecedor === 'gl' && ' · atual'}</span>
        </div>
        {G.map((g, i) => {
          const l = L[i];
          return (
            <div key={i} className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 py-1.5 text-xs">
              <span className="font-semibold text-slate-700">{g.qtd} un</span>
              <span className="text-slate-600">
                <span className="line-clamp-2">{nomeCurto(g.p)}</span>
                <b className="text-slate-800">{brl(g.unit)}</b>
                {!g.atende && <span className="block font-semibold text-red-600">mín. {g.p.minimo}</span>}
                {fornecedor === 'gl' && G[i] === outro[i] && outro[i].outros.length > 0 && <span className="block text-slate-400">+{outro[i].outros.length} opção(ões) na Gralha</span>}
              </span>
              <span className="text-slate-600">
                <span className="line-clamp-2">{nomeCurto(l.p)}</span>
                <b className="text-slate-800">{brl(l.unit)}</b>
                {!l.atende && <span className="block font-semibold text-red-600">mín. {l.p.minimo}</span>}
                {fornecedor === 'gralha' && l.outros?.length > 0 && <span className="block text-slate-400">ou {l.outros.map((o) => `${o.p.nome} ${brl(o.unit)}`).join(', ')}</span>}
              </span>
            </div>
          );
        })}
        <Linha rotulo="Pro cliente (produtos)" g={brl(prodG)} l={brl(prodL)} destaque />
        <Linha rotulo="Frete" g={maringa ? 'grátis (Maringá)' : fornecedor === 'gralha' && freteNum ? brl(freteNum) : 'a calcular'} l="não incluso" />
        <Linha rotulo="Fica pronto" g={`${dataBR(prontoG)} (dias úteis)`} l={`${dataBR(prontoL)} (corridos, após aprovar)`} />
        <Linha rotulo="Sua comissão" g={`${brl(comG)} (${cfg.comissao}%)`} l={`${brl(comL)} (${pctsL.join('/')}%)${ganhaPremio ? ` + ${brl(PREMIO_GL.valor)} de prêmio` : ''}`} destaque />
        {meta > 0 && <Linha rotulo={`Meta do mês (${brl(meta)})`} g={metaTxt(comG)} l={metaTxt(comLTotal)} />}
        <Linha rotulo="Prêmio GL (a cada R$ 50 mil)" g="—" l={ganhaPremio ? '🎉 garante o prêmio' : `faltariam ${brl(pg.falta - prodL)}`} />
      </div>

      <div className="space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
        {difCliente >= 0.01 ? (
          <p>
            Pro cliente, a <b>{maisBarato}</b> sai <b>{brl(difCliente)}</b> mais barata{maisBarato === 'GL' ? ' (sem contar o frete da GL)' : ''}.
          </p>
        ) : (
          <p>Pro cliente, o preço dos produtos é igual nas duas.</p>
        )}
        <p>
          Pra você, a <b>{rendeMais}</b> rende <b>{brl(difVoce)}</b> a mais{rendeMais === 'GL' && ganhaPremio ? ' (contando o prêmio)' : ''}.
        </p>
        {glNaoAtende.length > 0 && (
          <p className="font-semibold text-red-700">
            A GL não atende essa quantidade: {glNaoAtende.map((x) => `${x.p.nome} precisa de ${x.p.minimo} (tem ${x.qtd})`).join('; ')}.
          </p>
        )}
        {gralhaNaoAtende.length > 0 && <p className="font-semibold text-red-700">Na Gralha: {gralhaNaoAtende.map((x) => `${x.p.nome} precisa de ${x.p.minimo}`).join('; ')}.</p>}
      </div>

      <button onClick={onTrocar} className={`w-full rounded-xl py-2 text-sm font-bold text-white ${fornecedor === 'gralha' ? 'bg-emerald-700' : 'bg-sky-600'}`}>
        Montar este orçamento pela {fornecedor === 'gralha' ? 'GL' : 'Gralha'}
      </button>
      {parcial && <p className="text-xs text-slate-400">Ao trocar, os itens que só um fornecedor tem saem do orçamento.</p>}
    </div>
  );
}
