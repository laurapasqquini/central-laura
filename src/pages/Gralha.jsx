import { useEffect, useMemo, useState } from 'react';
import { useStore, STAGES } from '../lib/store';
import Contatos, { contatosPraHoje } from './GralhaContatos';
import { nichoDe } from '../lib/crm';
import { FORNECEDORES, fornecedorDe, pctGL, pctMedioGL, comissaoPeriodo, premioGL, PREMIO_GL } from '../lib/gralha';
import Comparar, { trocarItens } from './GralhaComparar';
import { cfgComissao, comissaoDe, dataFechamento, valoresPedido, resumoAtivacoes, cidadesConhecidas, cidadeDe, mensagemParcela2, pagaEmDuas, telefoneDe } from '../lib/gralha';
import { brl, priceFor, search, searchMany, detalhe, totals, mensagem, mensagemTabela, faixasLabel, isMaringa, prazoUteis, faixaMaior, dataBR } from '../lib/gralha';
import { fmtCurto, relativo, today, addDays } from '../lib/dates';
import { inputCls, inputBase, Empty, Pill, Segmented, AbasTopo } from '../components/ui';
import Contrato, { BotaoFaixa } from './Contrato';
import ListaDoDia from '../components/ListaDoDia';
import { pedidosParados } from '../lib/engine';
import { PraFazer, Clientes, SegundaParcela, uteisRestantes, grupoDoPedido } from './GralhaExtras';

// O catálogo (242 produtos) só carrega quando a aba é aberta.
function useCatalogo() {
  const [cat, setCat] = useState(null);
  useEffect(() => {
    Promise.all([import('../data/gralha.json'), import('../data/gl.json')]).then(([a, b]) => setCat({ ...a.default, produtos: [...a.default.produtos, ...b.default.produtos] }));
  }, []);
  return cat;
}

export default function Gralha() {
  const cat = useCatalogo();
  const [view, setView] = useState('novo');
  const { state, setContato } = useStore();
  const [inicial, setInicial] = useState(null); // orçamento a partir de um contato do CRM
  const praHoje = contatosPraHoje(state);
  const abertos = (state.pedidos || []).filter((p) => !['contrato', 'perdido'].includes(p.stage)).length;

  return (
    <div className="space-y-6">
      <AbasTopo
        area="gralha"
        titulo="Uniformes"
        detalhe={<>Gralha Azul e GL Confecções: orçamento em segundos e cada pedido acompanhado até o contrato.{cat && <span className="opacity-70"> · {cat.produtos.filter((p) => p.forn !== 'gl').length} produtos da Gralha e {cat.produtos.filter((p) => p.forn === 'gl').length} da GL</span>}</>}
        abas={[{ id: 'novo', label: '+ Novo orçamento' }, { id: 'pedidos', label: `Pedidos${abertos ? ` (${abertos})` : ''}` }, { id: 'contatos', label: `Contatos${praHoje ? ` (${praHoje})` : ''}` }, { id: 'clientes', label: 'Clientes' }, { id: 'tarefas', label: 'Tarefas' }]}
        valor={view.startsWith('cliente') ? 'clientes' : view.startsWith('duplicar:') || view === 'novo-contato' ? 'novo' : /^(contrato|editar):/.test(view) ? 'pedidos' : view}
        onChange={setView}
      />
      {view === 'tarefas' ? (
        <ListaDoDia area="gralha" />
      ) : view === 'contatos' ? (
        <Contatos
          onOrcamento={(c) => {
            setInicial(c);
            setView('novo-contato');
          }}
        />
      ) : view === 'novo-contato' && inicial && cat ? (
        <Novo
          key="novo-contato"
          cat={cat}
          inicial={inicial}
          onSaved={() => {
            if (inicial.tipo === 'lead' && !['cliente'].includes(inicial.etapa)) setContato(inicial.id, { etapa: 'orcamento', proximo: addDays(today(), 3) });
            setView('pedidos');
          }}
        />
      ) : view === 'clientes' || view.startsWith('cliente:') ? (
        <Clientes aberto={view.startsWith('cliente:') ? view.slice(8) : null} onAbrir={(id) => setView(id ? `cliente:${id}` : 'clientes')} onDuplicar={(id) => setView(`duplicar:${id}`)} />
      ) : !cat ? (
        <Empty>Carregando catálogo…</Empty>
      ) : view.startsWith('contrato:') && (state.pedidos || []).some((p) => p.id === view.slice(9) && fornecedorDe(p) === 'gl') ? (
        <Empty>O contrato da GL entra na central quando você mandar o modelo deles. Por enquanto, marque o pedido como "Contrato enviado" quando fechar.</Empty>
      ) : view.startsWith('contrato:') && (state.pedidos || []).some((p) => p.id === view.slice(9)) ? (
        <Contrato key={view} pedido={state.pedidos.find((p) => p.id === view.slice(9))} cat={cat} onVoltar={() => setView('pedidos')} />
      ) : view.startsWith('editar:') && (state.pedidos || []).some((p) => p.id === view.slice(7)) ? (
        <Novo key={view} cat={cat} pedido={state.pedidos.find((p) => p.id === view.slice(7))} onSaved={() => setView('pedidos')} />
      ) : view.startsWith('duplicar:') && (state.pedidos || []).some((p) => p.id === view.slice(9)) ? (
        <Novo key={view} cat={cat} base={state.pedidos.find((p) => p.id === view.slice(9))} onSaved={() => setView('pedidos')} />
      ) : view === 'novo' ? (
        <Novo cat={cat} onSaved={() => setView('pedidos')} />
      ) : (
        <Pedidos
          cat={cat}
          onContrato={(id) => setView(`contrato:${id}`)}
          onEditar={(id) => setView(`editar:${id}`)}
          onDuplicar={(id) => setView(`duplicar:${id}`)}
          onCliente={(pedidoId) => setView(`cliente:${grupoDoPedido(state.pedidos, pedidoId)}`)}
        />
      )}
    </div>
  );
}

// Novo orçamento, edição de um pedido já salvo (pedido = o pedido a editar)
// ou cópia de um antigo (base: vêm produtos, cidade, frete e ativação; nome e data especial em branco)
function Novo({ cat, onSaved, pedido, base, inicial }) {
  const { addPedido, updatePedido, setGralhaCfg } = useStore();
  const [q, setQ] = useState('');
  const [aba, setAba] = useState('');
  const origem = pedido || base;
  const [modo, setModo] = useState(origem?.tipo || 'qtd'); // qtd | tabela
  const [fornecedor, setFornecedor] = useState(origem ? fornecedorDe(origem) : inicial?.nicho && nichoDe(inicial.nicho).forn === 'gl' ? 'gl' : 'gralha'); // gralha | gl
  const [aviso, setAviso] = useState('');
  const [memoria, setMemoria] = useState({}); // fornecedor -> { item: produto } de antes de trocar, para a volta trazer o mesmo produto
  const [itens, setItens] = useState(() =>
    (origem?.itens || []).filter((it) => cat.produtos.some((p) => p.id === it.prodId)).map((it) => ({ key: crypto.randomUUID().slice(0, 6), ...it })),
  );
  const [cliente, setCliente] = useState(pedido?.cliente || inicial?.nome || '');
  const [telefone, setTelefone] = useState(pedido?.telefone || inicial?.telefone || ''); // só controle interno, não vai na mensagem
  const [cidade, setCidade] = useState(origem?.cidade || inicial?.cidade || '');
  const [frete, setFrete] = useState(origem?.frete ? String(origem.frete).replace('.', ',') : '');
  const [desconto, setDesconto] = useState(origem?.descontoTexto || ''); // "10%" ou valor em R$
  const [ativacao, setAtivacao] = useState(origem?.ativacao || '');
  const [envioAte, setEnvioAte] = useState(pedido?.envioAte || ''); // data especial pedida pelo cliente
  const { state } = useStore();
  const ativacoes = useMemo(() => [...new Set((state.pedidos || []).map((p) => (p.ativacao || '').trim()).filter(Boolean))], [state.pedidos]);
  // fretes de referência só do mesmo fornecedor (a GL despacha de outro lugar)
  const cidades = useMemo(() => cidadesConhecidas((state.pedidos || []).filter((p) => p.id !== pedido?.id && fornecedorDe(p) === fornecedor)), [state.pedidos, pedido, fornecedor]);
  const cidadeSalva = cidadeDe(cidades, cidade);
  const [copied, setCopied] = useState(false);
  const doForn = useMemo(() => cat.produtos.filter((p) => fornecedorDe(p) === fornecedor), [cat, fornecedor]);
  const abas = useMemo(() => [...new Set(doForn.map((p) => p.aba))], [doForn]);
  const groups = useMemo(() => {
    if (q.trim()) return searchMany(doForn, q, aba).map((g) => ({ ...g, results: g.results.slice(0, 12) }));
    return aba ? [{ termo: '', results: search(doForn, '', aba) }] : [];
  }, [doForn, q, aba]);
  const cfg = cfgComissao(state);
  const ehGL = fornecedor === 'gl';
  // trocar de fornecedor: cada item vira o equivalente mais barato do outro; o que não tem, sai
  const trocar = (v, escolhidos) => {
    if (v === fornecedor) return;
    setMemoria((m) => ({ ...m, [fornecedor]: Object.fromEntries(itens.map((i) => [i.key, i.prodId])) }));
    const { novos, sem } = trocarItens(itens, cat.produtos, escolhidos || memoria[v] || {});
    setItens(novos);
    setFornecedor(v);
    setAba('');
    setAviso(sem.length ? `Saíram por não ter na ${FORNECEDORES[v].nome}: ${sem.join(', ')}.` : '');
  };
  const added = new Set(itens.map((i) => i.prodId));

  const freteNum = !ehGL && isMaringa(cidade) ? 0 : parseFloat(String(frete).replace(',', '.')) || 0;
  const { linhas, produtosTotal, descontoFaixa, faixaTexto, desconto: descontoR, total, aVista } = totals(itens, cat.produtos, freteNum, desconto);
  const tabela = modo === 'tabela';
  const msg = !itens.length ? '' : tabela ? mensagemTabela({ cliente, cidade, itens, produtos: cat.produtos, descontoTexto: desconto, ativacao: ativacao.trim(), envioAte, fornecedor }) : mensagem({ cliente, cidade, itens, produtos: cat.produtos, frete: freteNum, descontoTexto: desconto, ativacao: ativacao.trim(), envioAte, fornecedor });

  const add = (p) => {
    setItens((xs) => [...xs, { key: crypto.randomUUID().slice(0, 6), prodId: p.id, qtd: Math.max(p.minimo || 1, 1) }]);
  };
  const setQtd = (key, qtd) => setItens((xs) => xs.map((x) => (x.key === key ? { ...x, qtd: Math.max(1, qtd || 1) } : x)));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(msg);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      prompt('Copie a mensagem:', msg);
    }
  };

  const salvar = () => {
    const dados = { cliente: cliente.trim() || 'Cliente sem nome', cidade, tipo: modo, itens: itens.map(({ prodId, qtd, precoManual, faixaMaior }) => ({ prodId, qtd, ...(precoManual != null ? { precoManual } : {}), ...(faixaMaior && !tabela ? { faixaMaior } : {}) })), frete: freteNum, total: tabela ? null : total, mensagem: msg, ativacao: ativacao.trim(), descontoTexto: desconto.trim(), desconto: tabela ? 0 : descontoR, descontoFaixa: tabela ? 0 : descontoFaixa, envioAte, telefone: telefone.trim(), fornecedor, pctComissao: ehGL ? pctMedioGL(linhas, cfg) : null };
    // editando: atualiza o mesmo pedido (mantém a etapa e o histórico)
    if (pedido) updatePedido(pedido.id, { ...dados, editadoEm: today() });
    else addPedido(dados);
    onSaved();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-5">
        <Segmented
          value={fornecedor}
          onChange={trocar}
          options={[
            ['gralha', '🐦 Gralha Azul', 'bg-sky-600 text-white ring-transparent'],
            ['gl', 'GL Confecções', 'bg-emerald-700 text-white ring-transparent'],
          ]}
        />
        {aviso && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{aviso}</p>}
        {ehGL && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">GL: pedido mínimo de 40 peças (25 no inverno), frete à parte, prazo em dias corridos depois de aprovar o layout. Sua comissão é de 5% a 7% por produto, mais {brl(PREMIO_GL.valor)} a cada {brl(PREMIO_GL.a_cada)} vendidos.</p>}
        <Segmented
          value={modo}
          onChange={setModo}
          options={[
            ['qtd', 'Com quantidade', 'bg-ink text-white ring-ink'],
            ['tabela', 'Só tabela de preços', 'bg-ink text-white ring-ink'],
          ]}
        />
        {base && (
          <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
            ⧉ Cópia do orçamento de <b>{base.cliente}</b> ({fmtCurto(base.createdAt)}): produtos, cidade, frete e ativação vieram junto. Coloque o nome do cliente novo.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <input className={inputCls} placeholder="Cliente (ex.: Medicina UEM 2027)" value={cliente} onChange={(e) => setCliente(e.target.value)} />
          <input className={inputCls} type="tel" inputMode="tel" placeholder="WhatsApp (não vai na mensagem)" title="Só pra controle: não aparece na mensagem do orçamento" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
          <input className={inputCls} list="cidades-gralha" placeholder="Cidade de entrega" value={cidade} onChange={(e) => setCidade(e.target.value)} />
        </div>
        <datalist id="cidades-gralha">
          {Object.values(cidades).map((c) => <option key={c.nome} value={c.nome} />)}
        </datalist>

        <div className="space-y-2 rounded-lg bg-white p-3 shadow-sm ring-1 ring-slate-200">
          <input autoFocus className={inputCls} placeholder="Buscar… vários de uma vez com vírgula: camiseta algodão, samba, body" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {abas.map((a) => (
              <button
                key={a}
                onClick={() => setAba(aba === a ? '' : a)}
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${aba === a ? 'bg-sky-500 text-white ring-transparent' : 'bg-white text-slate-500 ring-slate-200'}`}
              >
                {a.replace(/\s+/g, ' ').toLowerCase()}
              </button>
            ))}
          </div>
          {groups.length > 0 && (
            <div className="max-h-96 space-y-3 overflow-y-auto">
              {groups.map((g) => (
                <div key={g.termo} className="space-y-1">
                  {groups.length > 1 && <div className="px-2 text-xs font-bold uppercase tracking-wide text-sky-600">{g.termo}</div>}
                  {!g.results.length && <p className="px-2 text-sm text-slate-400">Nada encontrado.</p>}
                  {g.results.map((p) => (
                    <button
                      key={p.id}
                      // clicou de novo num já escolhido: tira do orçamento
                      onClick={() => (added.has(p.id) ? setItens((xs) => xs.filter((x) => x.prodId !== p.id)) : add(p))}
                      title={added.has(p.id) ? 'Clique para tirar do orçamento' : 'Clique para adicionar'}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left ${added.has(p.id) ? 'bg-sky-50' : 'hover:bg-sky-50'}`}
                    >
                      <div className="min-w-0">
                        <div className="line-clamp-2 text-sm font-semibold text-slate-800">{added.has(p.id) && '✓ '}{p.nome}</div>
                        <div className="truncate text-xs text-slate-500">{detalhe(p) || p.aba}</div>
                      </div>
                      <div className="shrink-0 text-right text-xs text-slate-500">
                        a partir de <b className="text-slate-700">{brl(Math.min(...p.faixas.map((f) => f.preco)))}</b>
                        <div>mín. {p.minimo}</div>
                      </div>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}

        </div>

        {linhas.map((l) => {
          const { proxima, abaixoMinimo } = priceFor(l.p, l.qtd);
          return (
            <div key={l.key} className="space-y-2 rounded-lg bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-bold text-slate-800">{l.p.nome}</div>
                  <div className="text-xs text-slate-500">{detalhe(l.p)}{l.p.prazo && ` · prazo ${prazoUteis(l.p.prazo)}`}</div>
                </div>
                <button onClick={() => setItens((xs) => xs.filter((x) => x.key !== l.key))} className="text-xl leading-none text-slate-300 hover:text-red-500">×</button>
              </div>
              {tabela ? (
                <div className="grid gap-x-6 gap-y-0.5 text-sm sm:grid-cols-2">
                  {faixasLabel(l.p).map((f) => (
                    <div key={f.label} className="flex justify-between"><span className="text-slate-500">{f.label}</span><b className="text-slate-700">{brl(f.preco)}</b></div>
                  ))}
                </div>
              ) : (
              <>
              <div className="flex items-center gap-3">
                <input type="number" min="1" className={`${inputBase} w-24`} value={l.qtd} onChange={(e) => setQtd(l.key, parseInt(e.target.value, 10))} />
                <span className="text-sm text-slate-500">× {brl(l.unit)}</span>
                <span className="ml-auto font-bold text-ink">{brl(l.subtotal)}</span>
              </div>
              {abaixoMinimo && <p className="rounded-lg bg-red-50 px-2 py-1 text-xs font-semibold text-red-600">Abaixo do pedido mínimo ({l.p.minimo} peças).</p>}
              {ehGL && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-slate-500">Sua comissão neste produto:</span>
                  {[5, 6, 7].map((v) => (
                    <button key={v} onClick={() => setGralhaCfg({ glPct: { ...(cfg.glPct || {}), [l.prodId]: v } })} className={`rounded-full px-2 py-0.5 font-bold ring-1 ${pctGL(cfg, l.prodId) === v ? 'bg-emerald-600 text-white ring-emerald-600' : 'bg-white text-slate-500 ring-slate-200'}`}>
                      {v}%
                    </button>
                  ))}
                  <b className="ml-auto text-emerald-700">{brl((l.subtotal * pctGL(cfg, l.prodId)) / 100)}</b>
                </div>
              )}
              {!ehGL && l.precoManual == null && (
                <BotaoFaixa ligado={!!l.faixaMaior} topo={faixaMaior(l.p)} unit={l.unit} qtd={l.qtd} onToggle={() => setItens((xs) => xs.map((x) => (x.key === l.key ? { ...x, faixaMaior: !x.faixaMaior } : x)))} />
              )}
              {proxima && !abaixoMinimo && !l.descFaixa && (
                <p className="rounded-lg bg-emerald-50 px-2 py-1 text-xs text-emerald-700">
                  💡 Com <b>{proxima.min - l.qtd}</b> peças a mais ({proxima.min}), cai para <b>{brl(proxima.preco)}</b> cada.
                </p>
              )}
              </>
              )}
            </div>
          );
        })}

        {itens.length > 0 && !tabela && <Comparar linhas={linhas} fornecedor={fornecedor} produtos={cat.produtos} freteNum={freteNum} cidade={cidade} preferidos={memoria[ehGL ? 'gralha' : 'gl'] || {}} onTrocar={(esc) => trocar(ehGL ? 'gralha' : 'gl', esc)} />}

        {itens.length > 0 && (
          <div className="space-y-2 rounded-lg bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <div className="text-sm font-semibold text-slate-700">Desconto de ativação <span className="font-normal text-slate-400">(opcional)</span></div>
            <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-2">
              <input className={inputBase} list="ativacoes-gralha" placeholder="Ativação / motivo (ex.: Jogos Universitários)" value={ativacao} onChange={(e) => setAtivacao(e.target.value)} />
              <input className={`${inputBase} text-right`} placeholder="R$ ou %" value={desconto} onChange={(e) => setDesconto(e.target.value)} />
            </div>
            <datalist id="ativacoes-gralha">
              {ativacoes.map((a) => <option key={a} value={a} />)}
            </datalist>
            {desconto.trim() && !ativacao.trim() && <p className="text-xs font-semibold text-amber-600">Coloque a ativação ou o motivo, para dar para acompanhar depois quanto vendeu.</p>}
          </div>
        )}

        {itens.length > 0 && (
          <div className="space-y-1 rounded-lg bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-semibold text-slate-700">
                Precisa ser enviado até <span className="font-normal text-slate-400">(só se pediram uma data)</span>
              </span>
              <input type="date" className={`${inputBase} w-40`} value={envioAte} onChange={(e) => setEnvioAte(e.target.value)} />
            </div>
            {envioAte && (
              <p className="text-xs text-slate-500">
                Vai na mensagem e no contrato junto do prazo padrão. 5 dias úteis antes de {dataBR(envioAte)} a central te lembra de conferir com a fábrica.{' '}
                <button onClick={() => setEnvioAte('')} className="underline">tirar</button>
              </p>
            )}
          </div>
        )}

        {itens.length > 0 && !tabela && (
          <div className="space-y-2 rounded-lg bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-slate-500">Frete</span>
              {!ehGL && isMaringa(cidade) ? (
                <Pill className="bg-emerald-50 text-emerald-700 ring-emerald-200">grátis (Maringá)</Pill>
              ) : (
                <input className={`${inputBase} w-36 text-right`} placeholder="R$ (opcional)" value={frete} onChange={(e) => setFrete(e.target.value)} />
              )}
            </div>
            {/* fretes já passados para esta cidade: referência (o valor muda com o volume) */}
            {!(isMaringa(cidade) && !ehGL) && cidadeSalva?.fretes.length > 0 && (
              <div className="space-y-1 rounded-lg bg-sky-50 px-2.5 py-2 text-xs text-sky-800">
                <div className="font-semibold">Fretes já passados para {cidadeSalva.nome}:</div>
                {cidadeSalva.fretes.slice(0, 3).map((f, i) => (
                  <div key={i} className="flex items-center justify-between gap-2">
                    <span>
                      <b>{brl(f.frete)}</b> · {f.cliente}{f.pecas ? `, ${f.pecas} peças` : ''}{f.data ? ` (${fmtCurto(f.data)})` : ''}
                    </span>
                    {String(f.frete).replace('.', ',') !== frete && (
                      <button onClick={() => { setFrete(String(f.frete).replace('.', ',')); setCidade(cidadeSalva.nome); }} className="shrink-0 rounded-full bg-sky-500 px-2 py-0.5 font-bold text-white">usar</button>
                    )}
                  </div>
                ))}
              </div>
            )}
            <Row label="Produtos" value={brl(produtosTotal)} />
            {descontoFaixa > 0 && <Row label={`Desconto · ${faixaTexto}`} value={`−${brl(descontoFaixa)}`} />}
            {descontoR > 0 && <Row label={`Desconto${ativacao.trim() ? ` · ${ativacao.trim()}` : ''}`} value={`−${brl(descontoR)}`} />}
            <Row label="Total" value={brl(total)} strong />
            {ehGL ? (
              <Row label={`Sua comissão (${pctMedioGL(linhas, cfg)}% dos produtos)`} value={brl(((produtosTotal - descontoFaixa - descontoR) * pctMedioGL(linhas, cfg)) / 100)} />
            ) : (
              <Row label="Se pedirem desconto: à vista (5% off nos produtos)" value={brl(aVista)} />
            )}
          </div>
        )}
      </div>

      <div className="min-w-0 space-y-3 lg:sticky lg:top-6 lg:self-start">
        <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-slate-700">Mensagem pro WhatsApp</h2>
        {msg ? (
          <>
            <pre className="max-h-[60vh] overflow-y-auto whitespace-pre-wrap rounded-lg bg-[#e7ffdb] p-4 font-sans text-sm text-slate-800 shadow-sm ring-1 ring-emerald-100">{msg}</pre>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={copy} className="rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white">{copied ? 'Copiado ✓' : 'Copiar mensagem'}</button>
              <button onClick={salvar} className="rounded-xl bg-ink py-3 text-sm font-bold text-white">{pedido ? 'Salvar alterações' : 'Salvar e acompanhar'}</button>
            </div>
            {pedido ? (
              <p className="px-1 text-xs text-slate-400">
                Atualiza o pedido de {pedido.cliente}, sem mudar a etapa.
                {pedido.contrato && <b className="text-amber-600"> O contrato já começado não muda sozinho: confira as quantidades e os preços nele.</b>}
              </p>
            ) : (
              <p className="px-1 text-xs text-slate-400">"Salvar e acompanhar" coloca o pedido no funil e cria o follow-up em 2 dias.</p>
            )}
          </>
        ) : (
          <Empty>Busque e adicione produtos. A mensagem aparece aqui, pronta para colar.</Empty>
        )}
      </div>
    </div>
  );
}

const Row = ({ label, value, strong }) => (
  <div className={`flex justify-between text-sm ${strong ? 'text-base font-bold text-ink' : 'text-slate-600'}`}>
    <span>{label}</span>
    <span>{value}</span>
  </div>
);

// Quanto cada ativação trouxe: orçamentos, fechados, vendido e desconto dado
function Ativacoes({ pedidos }) {
  const lista = resumoAtivacoes(pedidos);
  if (!lista.length) return null;
  return (
    <section className="space-y-2 rounded-lg bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700">Ativações</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-400">
              <th className="py-1 pr-3 font-semibold">Ativação</th>
              <th className="py-1 pr-3 text-right font-semibold">Orçamentos</th>
              <th className="py-1 pr-3 text-right font-semibold">Fechados</th>
              <th className="py-1 pr-3 text-right font-semibold">Vendido</th>
              <th className="py-1 text-right font-semibold">Desconto dado</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((a) => (
              <tr key={a.nome} className="border-t border-slate-100">
                <td className="py-1.5 pr-3 font-semibold text-slate-800">{a.nome}</td>
                <td className="py-1.5 pr-3 text-right text-slate-600">{a.orcamentos}</td>
                <td className="py-1.5 pr-3 text-right text-slate-600">{a.fechados}{a.perdidos > 0 && <span className="text-slate-400"> · {a.perdidos} perdido{a.perdidos > 1 ? 's' : ''}</span>}</td>
                <td className="py-1.5 pr-3 text-right font-bold text-ink">{brl(a.vendido)}</td>
                <td className="py-1.5 text-right text-slate-600">{brl(a.desconto)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-400">Vendido e desconto contam só os pedidos fechados (ou em contrato).</p>
    </section>
  );
}

// Pedidos: em andamento (cartões, por etapa), fechados e perdidos (lista compacta, por mês, com busca).
// Assim a tela não cresce sem fim quando os contratos se acumulam.
const EM_ANDAMENTO = ['enviado', 'arte', 'aprovacao', 'fechado'];
const MOTIVOS_PERDA = ['Preço', 'Prazo de produção', 'Fechou com outro', 'Sumiu / não respondeu', 'Desistiu do pedido', 'Outro'];
const MESES_NOME = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (ym) => `${MESES_NOME[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`;
const semAcento = (s = '') => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function Pedidos({ onContrato, onEditar, onDuplicar, onCliente }) {
  const { state, setGralhaCfg } = useStore();
  const [aba, setAba] = useState('andamento');
  const [etapa, setEtapa] = useState('');
  const [busca, setBusca] = useState('');
  const [ajustes, setAjustes] = useState(false);
  const pedidos = state.pedidos || [];
  if (!pedidos.length) return <Empty>Nenhum pedido ainda. Faça um orçamento e clique em "Salvar e acompanhar".</Empty>;

  const cfg = cfgComissao(state);
  const parados = Object.fromEntries(pedidosParados(state).map((p) => [p.id, p.dias]));
  const mes = today().slice(0, 7);
  // comissão = Gralha + GL + prêmios da GL alcançados no período
  const doMes = comissaoPeriodo(pedidos, cfg, mes);
  const fechadosMes = doMes.fechados;
  const comissaoMes = doMes.total;
  const comissaoGLMes = fechadosMes.filter((p) => fornecedorDe(p) === 'gl').reduce((s, p) => s + comissaoDe(p, cfg), 0) + doMes.premios;
  const comissaoAno = comissaoPeriodo(pedidos, cfg, today().slice(0, 4)).total;
  const pg = premioGL(pedidos);
  const abertos = pedidos.filter((p) => ['enviado', 'arte', 'aprovacao'].includes(p.stage) && p.total != null);
  const possivel = abertos.reduce((s, p) => s + comissaoDe(p, cfg), 0);

  const andamento = pedidos.filter((p) => EM_ANDAMENTO.includes(p.stage));
  const fechados = pedidos.filter((p) => p.stage === 'contrato');
  const perdidos = pedidos.filter((p) => p.stage === 'perdido');
  const q = semAcento(busca.trim());
  const bate = (p) => !q || semAcento(`${p.cliente} ${p.cidade || ''} ${p.ativacao || ''}`).includes(q);

  // taxa de fechamento: dos orçamentos que já tiveram desfecho, quantos fecharam
  const ganhos = fechados.length + pedidos.filter((p) => p.stage === 'fechado').length;
  const taxa = ganhos + perdidos.length ? Math.round((ganhos / (ganhos + perdidos.length)) * 100) : null;

  return (
    <div className="space-y-5">
      <section className="space-y-3 rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 p-4 text-white shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-sky-100">Sua comissão em {MESES_NOME[Number(mes.slice(5)) - 1]}</div>
            <div className="text-3xl font-bold">{brl(comissaoMes)}</div>
            <div className="text-xs text-sky-100">
              {fechadosMes.length} {fechadosMes.length === 1 ? 'pedido fechado' : 'pedidos fechados'} no mês
              {possivel > 0 && ` · + ${brl(possivel)} se os ${abertos.length} em aberto fecharem`}
            </div>
            {(comissaoGLMes > 0 || pg.vendido > 0) && (
              <div className="text-xs text-sky-100">
                🐦 Gralha <b className="text-white">{brl(comissaoMes - comissaoGLMes)}</b> · GL <b className="text-white">{brl(comissaoGLMes)}</b>
                {doMes.premios > 0 && ` (com ${brl(doMes.premios)} de prêmio)`} · GL vendido: {brl(pg.vendido)}, faltam <b className="text-white">{brl(pg.falta)}</b> pro próximo prêmio de {brl(PREMIO_GL.valor)}
              </div>
            )}
            <div className="mt-1 text-xs text-sky-100">
              No ano: <b className="text-white">{brl(comissaoAno)}</b>
              {taxa != null && (
                <>
                  {' '}
                  · fecha <b className="text-white">{taxa}%</b> dos orçamentos que tiveram resposta
                </>
              )}
            </div>
          </div>
          {/* ajustes discretos: um botãozinho que abre % da comissão, base e meta */}
          <div className="flex flex-col items-end gap-1.5 text-xs text-sky-100">
            <button onClick={() => setAjustes(!ajustes)} className="rounded-full bg-white/15 px-2.5 py-0.5 font-semibold hover:bg-white/25">
              ⚙️ Gralha {cfg.comissao}% {cfg.base === 'produtos' ? 'dos produtos' : 'do total'} · GL 5–7%
              {Number(cfg.meta) > 0 ? ` · meta ${brl(Number(cfg.meta))}` : ' · definir meta'}
            </button>
            {ajustes && (
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                <input
                  inputMode="decimal"
                  aria-label="Porcentagem da comissão"
                  value={cfg.comissao}
                  onChange={(e) => setGralhaCfg({ comissao: e.target.value.replace(',', '.').replace(/[^\d.]/g, '') })}
                  className="w-9 rounded-md bg-white/20 px-1 py-0.5 text-center text-xs font-bold text-white outline-none"
                />
                % sobre
                <select value={cfg.base} onChange={(e) => setGralhaCfg({ base: e.target.value })} className="rounded-md bg-white/20 px-1 py-0.5 text-xs font-semibold text-white outline-none">
                  <option value="total" className="text-slate-800">o total</option>
                  <option value="produtos" className="text-slate-800">só produtos</option>
                </select>
                · meta R$
                <input
                  inputMode="decimal"
                  aria-label="Meta de comissão do mês"
                  placeholder="0"
                  value={cfg.meta || ''}
                  onChange={(e) => setGralhaCfg({ meta: e.target.value.replace(',', '.').replace(/[^\d.]/g, '') })}
                  className="w-16 rounded-md bg-white/20 px-1 py-0.5 text-center text-xs font-bold text-white outline-none placeholder:text-white/60"
                />
              </div>
            )}
          </div>
        </div>
        {Number(cfg.meta) > 0 && (
          <div className="space-y-1">
            <div className="h-2.5 overflow-hidden rounded-full bg-white/25">
              <div className="h-full rounded-full bg-white transition-all" style={{ width: `${Math.min(100, (comissaoMes / Number(cfg.meta)) * 100)}%` }} />
            </div>
            <div className="text-xs text-sky-100">
              {comissaoMes >= Number(cfg.meta)
                ? '🎉 Meta do mês batida!'
                : `${Math.round((comissaoMes / Number(cfg.meta)) * 100)}% da meta · faltam ${brl(Number(cfg.meta) - comissaoMes)} em ${uteisRestantes(state)} ${uteisRestantes(state) === 1 ? 'dia útil' : 'dias úteis'}`}
            </div>
          </div>
        )}
      </section>

      <PraFazer pedidos={pedidos} onCliente={onCliente} />
      <SegundaParcela pedidos={pedidos} />

      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          value={aba}
          onChange={(v) => {
            setAba(v);
            setEtapa('');
          }}
          options={[
            ['andamento', `Em andamento (${andamento.length})`, 'bg-sky-500 text-white ring-transparent'],
            ['fechados', `Contratos fechados (${fechados.length})`, 'bg-emerald-600 text-white ring-transparent'],
            ['perdidos', `Perdidos (${perdidos.length})`, 'bg-slate-500 text-white ring-transparent'],
            ['ativacoes', '🎯 Ativações', 'bg-violet-600 text-white ring-transparent'],
          ]}
        />
        {aba !== 'ativacoes' && <input className={`${inputBase} w-full sm:ml-auto sm:w-56`} placeholder="Buscar cliente, cidade…" value={busca} onChange={(e) => setBusca(e.target.value)} />}
      </div>

      {aba === 'andamento' && (
        <>
          {/* funil: quantos em cada etapa; clicar filtra */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {STAGES.filter((st) => EM_ANDAMENTO.includes(st.id)).map((st) => {
              const naEtapa = andamento.filter((p) => p.stage === st.id);
              const n = naEtapa.length;
              const com = naEtapa.reduce((s, p) => s + (p.total == null && !p.contrato ? 0 : comissaoDe(p, cfg)), 0);
              const ativo = etapa === st.id;
              return (
                <button
                  key={st.id}
                  onClick={() => setEtapa(ativo ? '' : st.id)}
                  className={`rounded-xl px-3 py-2 text-left ring-1 transition ${ativo ? 'bg-sky-500 text-white ring-sky-500' : 'bg-white text-slate-700 ring-slate-200 hover:ring-sky-300'}`}
                >
                  <div className="text-xl font-bold">{n}</div>
                  <div className={`text-xs font-semibold ${ativo ? 'text-sky-100' : 'text-slate-500'}`}>{st.id === 'fechado' ? 'Fechado (falta contrato)' : st.label}</div>
                  {com > 0 && <div className={`mt-0.5 text-xs font-bold ${ativo ? 'text-white' : 'text-emerald-600'}`}>{brl(com)} de comissão</div>}
                </button>
              );
            })}
          </div>
          {STAGES.filter((st) => EM_ANDAMENTO.includes(st.id) && (!etapa || etapa === st.id)).map((st) => {
            const list = andamento.filter((p) => p.stage === st.id && bate(p));
            if (!list.length) return null;
            return (
              <section key={st.id} className="space-y-2">
                <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-slate-700">
                  {st.id === 'fechado' ? 'Fechado (falta contrato)' : st.label} <span className="text-slate-400">{list.length}</span>
                </h2>
                {list.map((p) => (
                  <CartaoPedido key={p.id} p={p} cfg={cfg} parado={parados[p.id]} onContrato={onContrato} onEditar={onEditar} onDuplicar={onDuplicar} onCliente={onCliente} />
                ))}
              </section>
            );
          })}
          {!andamento.some(bate) && <Empty>{q ? 'Nenhum pedido em andamento com essa busca.' : 'Nenhum pedido em andamento.'}</Empty>}
        </>
      )}

      {aba === 'fechados' && (
        <>
          <ComoFui pedidos={pedidos} cfg={cfg} />
          <VendaAntiga />
          <ListaPorMes pedidos={fechados.filter(bate)} cfg={cfg} tipo="fechado" onContrato={onContrato} onEditar={onEditar} onDuplicar={onDuplicar} onCliente={onCliente} />
        </>
      )}
      {aba === 'perdidos' && <ListaPorMes pedidos={perdidos.filter(bate)} cfg={cfg} tipo="perdido" onContrato={onContrato} onEditar={onEditar} onDuplicar={onDuplicar} onCliente={onCliente} />}
      {aba === 'ativacoes' && (resumoAtivacoes(pedidos).length ? <Ativacoes pedidos={pedidos} /> : <Empty>Nenhuma ativação ainda. Preencha o campo de ativação no orçamento.</Empty>)}
    </div>
  );
}

// Cartão de um pedido em andamento: avançar etapa, perdido (com motivo), contrato e editar
function CartaoPedido({ p, cfg, parado, onContrato, onEditar, onDuplicar, onCliente }) {
  const { moveStage, deletePedido, updatePedido } = useStore();
  const [aberto, setAberto] = useState(false);
  const [perdendo, setPerdendo] = useState(false);
  const [follow, setFollow] = useState(false);
  const since = p.history?.at(-1)?.date || p.createdAt;
  const idx = STAGES.findIndex((x) => x.id === p.stage);
  const next = STAGES[idx + 1];
  const perder = (motivo) => {
    updatePedido(p.id, { motivoPerda: motivo });
    moveStage(p.id, 'perdido');
    setPerdendo(false);
  };
  return (
    <div className="rounded-lg bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <div className="flex items-start justify-between gap-3">
        <button onClick={() => setAberto(!aberto)} className="min-w-0 text-left">
          <div className="font-bold text-slate-800">
            {fornecedorDe(p) === 'gl' && <span className="mr-1.5 rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-bold text-white">GL</span>}
            {p.cliente}
            {parado && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-700">parado há {parado} dias</span>}
          </div>
          <div className="text-xs text-slate-500">
            {p.total == null && !p.contrato ? 'tabela de preços' : brl(valoresPedido(p).total)}
            {p.stage === 'fechado' && <b className="text-emerald-600"> · comissão {brl(comissaoDe(p, cfg))}</b>} · {p.itens.length} {p.itens.length > 1 ? 'itens' : 'item'}
            {p.cidade && ` · ${p.cidade}`}
            {telefoneDe(p) && ` · 📱 ${telefoneDe(p)}`}
            {p.envioAte && <b className="text-amber-700"> · 📅 envio até {dataBR(p.envioAte)}</b>}
            {valoresPedido(p).descontoFaixa > 0 && <b className="text-violet-600"> · 💸 preço de faixa maior (−{brl(valoresPedido(p).descontoFaixa)})</b>}
            {p.ativacao && (
              <b className="text-violet-600">
                {' '}
                · 🎯 {p.ativacao}
                {valoresPedido(p).desconto > 0 && ` (−${brl(valoresPedido(p).desconto)})`}
              </b>
            )}{' '}
            · nesta etapa desde {since === today() ? 'hoje' : relativo(since)}
          </div>
        </button>
        <span className="shrink-0 text-xs text-slate-400">{fmtCurto(p.createdAt)}</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {next && next.id !== 'perdido' && (
          <button onClick={() => moveStage(p.id, next.id)} className="rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-bold text-white">
            → {next.id === 'contrato' ? 'Contrato enviado (fechado ✅)' : next.label}
          </button>
        )}
        {fornecedorDe(p) === 'gralha' && (
          <button onClick={() => onContrato(p.id)} className="rounded-xl bg-ink px-3 py-1.5 text-xs font-bold text-white">
            📄 {p.contrato ? 'Continuar contrato' : 'Contrato'}
          </button>
        )}
        <button onClick={() => onEditar(p.id)} className="rounded-xl px-3 py-1.5 text-xs font-bold text-sky-600 ring-1 ring-sky-200">
          ✏️ Editar orçamento
        </button>
        <button onClick={() => onCliente(p.id)} className="rounded-xl px-3 py-1.5 text-xs font-bold text-sky-600 ring-1 ring-sky-200">
          👤 Ficha
        </button>
        {FOLLOW[p.stage] && (
          <button onClick={() => setFollow(!follow)} className="rounded-xl px-3 py-1.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
            💬 Follow-up
          </button>
        )}
        <button onClick={() => setPerdendo(!perdendo)} className="rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-400 ring-1 ring-slate-200">
          Perdido
        </button>
        <button onClick={() => confirm(`Excluir o pedido de ${p.cliente}? Some o pedido, o contrato e as tarefas dele.`) && deletePedido(p.id)} className="rounded-xl px-3 py-1.5 text-xs font-semibold text-red-500 ring-1 ring-red-200">
          Excluir
        </button>
      </div>
      {follow && FOLLOW[p.stage] && <TextoCopiar texto={FOLLOW[p.stage](p)} />}
      {perdendo && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-50 p-2 text-xs">
          <span className="font-semibold text-slate-500">Por que perdeu?</span>
          {MOTIVOS_PERDA.map((m) => (
            <button key={m} onClick={() => perder(m)} className="rounded-full bg-white px-2.5 py-1 font-semibold text-slate-600 ring-1 ring-slate-200 hover:ring-slate-400">
              {m}
            </button>
          ))}
        </div>
      )}
      {aberto && (
        <div className="mt-3 space-y-2">
          <pre className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 font-sans text-xs text-slate-700">{p.mensagem}</pre>
          <div className="flex flex-wrap gap-3 text-xs font-semibold">
            <button onClick={() => onCliente(p.id)} className="text-sky-600">👤 Ficha do cliente</button>
            <button onClick={() => onDuplicar(p.id)} className="text-sky-600">⧉ Duplicar orçamento</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Fechados e perdidos: uma linha por pedido, agrupados por mês (o mês atual aberto, os outros recolhidos)
function ListaPorMes({ pedidos, cfg, tipo, onContrato, onEditar, onDuplicar, onCliente }) {
  const { moveStage, deletePedido } = useStore();
  const mesAtual = today().slice(0, 7);
  const [abertos, setAbertos] = useState({});
  const [linha, setLinha] = useState(null);
  if (!pedidos.length) return <Empty>{tipo === 'fechado' ? 'Nenhum contrato fechado ainda.' : 'Nenhum pedido perdido.'}</Empty>;
  const dataDe = (p) => (tipo === 'fechado' ? dataFechamento(p) : [...(p.history || [])].reverse().find((h) => h.stage === 'perdido')?.date) || p.createdAt;
  const porMes = {};
  for (const p of pedidos) (porMes[dataDe(p).slice(0, 7)] ||= []).push(p);
  // o mês atual fica sozinho em cima; o histórico (anos, sem o mês atual) fica recolhido embaixo
  const meses = Object.keys(porMes).sort().reverse().filter((m) => m !== mesAtual);
  const anos = [...new Set(meses.map((m) => m.slice(0, 4)))];
  const histAberto = !!abertos.hist;
  const resumo = (lista) => ({
    n: lista.length,
    total: lista.reduce((s, p) => s + (valoresPedido(p).total || 0), 0),
    com: lista.reduce((s, p) => s + comissaoDe(p, cfg), 0),
  });
  // motivos de perda: o que mais faz perder
  const contagem = {};
  if (tipo === 'perdido') for (const p of pedidos) contagem[p.motivoPerda || 'Sem motivo'] = (contagem[p.motivoPerda || 'Sem motivo'] || 0) + 1;
  const motivos = Object.entries(contagem).sort((a, b) => b[1] - a[1]);
  const doMes = (porMes[mesAtual] || []).sort((a, b) => dataDe(b).localeCompare(dataDe(a)));
  const rMes = resumo(doMes);
  const rHist = resumo(meses.flatMap((m) => porMes[m]));

  // uma linha de pedido (data, cliente, situação, valor) que abre as ações
  const linhaPedido = (p) => (
    <div key={p.id} className="px-5 py-2">
      <button onClick={() => setLinha(linha === p.id ? null : p.id)} className="flex w-full items-center gap-3 text-left text-sm">
        <span className="w-12 shrink-0 text-xs text-slate-400">{fmtCurto(dataDe(p)).replace(/^[^,]+, /, '')}</span>
        <span className="min-w-0 flex-1 truncate font-semibold text-slate-800">
          {/* venda registrada pelo Pix da comissão (sem cliente): nome mais limpo */}
          {fornecedorDe(p) === 'gl' && <span className="mr-1.5 rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-bold text-white">GL</span>}
          {/^Venda \(Pix comiss[aã]o (\d{2}\/\d{2})\)$/.test(p.cliente) ? `💸 Pix da comissão · ${p.cliente.match(/\d{2}\/\d{2}/)[0]}` : p.cliente}
          {p.cidade && <span className="font-normal text-slate-400"> · {p.cidade}</span>}
          {tipo === 'perdido' && p.motivoPerda && <span className="font-normal text-slate-400"> · {p.motivoPerda}</span>}
        </span>
        {tipo === 'fechado' && <ChipPos p={p} />}
        <span className="shrink-0 text-xs font-semibold text-slate-600">{p.total == null && !p.contrato ? 'tabela' : brl(valoresPedido(p).total)}</span>
      </button>
      {linha === p.id && tipo === 'fechado' && (p.historico ? <DataVendaAntiga p={p} /> : <PosVenda p={p} />)}
      {linha === p.id && (
        <div className="mt-2 flex flex-wrap gap-2 pb-1">
          {tipo === 'fechado' && !p.historico && fornecedorDe(p) === 'gralha' && (
            <button onClick={() => onContrato(p.id)} className="rounded-xl bg-ink px-3 py-1.5 text-xs font-bold text-white">
              📄 Ver contrato
            </button>
          )}
          {!p.historico && (
            <button onClick={() => onEditar(p.id)} className="rounded-xl px-3 py-1.5 text-xs font-bold text-sky-600 ring-1 ring-sky-200">
              ✏️ Ver orçamento
            </button>
          )}
          {!/^Venda \(Pix comiss/.test(p.cliente) && (
            <button onClick={() => onCliente(p.id)} className="rounded-xl px-3 py-1.5 text-xs font-bold text-sky-600 ring-1 ring-sky-200">
              👤 Ficha
            </button>
          )}
          {p.itens?.length > 0 && (
            <button onClick={() => onDuplicar(p.id)} className="rounded-xl px-3 py-1.5 text-xs font-bold text-sky-600 ring-1 ring-sky-200">
              ⧉ Duplicar
            </button>
          )}
          <button
            onClick={() => moveStage(p.id, [...(p.history || [])].reverse().find((h) => h.stage !== p.stage)?.stage || 'enviado')}
            className="rounded-xl px-3 py-1.5 text-xs font-semibold text-sky-600 ring-1 ring-sky-200"
          >
            ↩ Reabrir
          </button>
          <button onClick={() => confirm(`Excluir o pedido de ${p.cliente}?`) && deletePedido(p.id)} className="rounded-xl px-3 py-1.5 text-xs font-semibold text-red-500">
            Excluir
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-3">
      {motivos.length > 0 && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {motivos.map(([m, n]) => (
            <span key={m} className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-600">
              {m}: {n}
            </span>
          ))}
        </div>
      )}

      {/* este mês: sempre aberto */}
      <section className="overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-4">
          <span className="text-xl font-extrabold capitalize text-slate-800">{MESES_NOME[Number(mesAtual.slice(5)) - 1]}</span>
          <span className="text-sm text-slate-500">
            este mês · {rMes.n} {rMes.n === 1 ? 'pedido' : 'pedidos'}
            {rMes.n > 0 && ` · ${brl(rMes.total)} ${tipo === 'fechado' ? 'vendidos' : 'perdidos'}`}
          </span>
          {tipo === 'fechado' && (
            <span className="ml-auto text-xl font-extrabold text-emerald-600">
              {brl(rMes.com)} <span className="text-xs font-semibold text-emerald-500">de comissão</span>
            </span>
          )}
        </div>
        {doMes.length ? (
          <div className="divide-y divide-slate-100 border-t border-slate-100">{doMes.map(linhaPedido)}</div>
        ) : (
          <p className="border-t border-slate-100 px-5 py-3 text-sm text-slate-400">{tipo === 'fechado' ? 'Nenhum contrato fechado este mês ainda.' : 'Nenhum pedido perdido este mês.'}</p>
        )}
      </section>

      {/* histórico: recolhido */}
      {meses.length > 0 && (
        <button onClick={() => setAbertos((x) => ({ ...x, hist: !histAberto }))} className="flex w-full items-center gap-3 rounded-lg bg-slate-50 px-5 py-3 text-left text-sm text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100">
          <span className="font-bold text-slate-700">🕓 Histórico</span>
          <span className="min-w-0 flex-1 truncate">
            {rHist.n} {rHist.n === 1 ? 'pedido' : 'pedidos'} antes de {MESES_NOME[Number(mesAtual.slice(5)) - 1]}
            {tipo === 'fechado' && ` · ${brl(rHist.com)} de comissão`}
          </span>
          <span className="text-xs text-slate-400">{histAberto ? '▲' : '▼'}</span>
        </button>
      )}
      {histAberto && anos.map((ano) => {
        const msAno = meses.filter((m) => m.startsWith(ano));
        const r = resumo(msAno.flatMap((m) => porMes[m]));
        const anoAberto = !!abertos[`ano:${ano}`];
        const valorMes = (m) => (tipo === 'fechado' ? resumo(porMes[m]).com : resumo(porMes[m]).total);
        const maxMes = Math.max(...msAno.map(valorMes), 1);
        // colunas da tabela de meses (no celular só o mês e o valor principal)
        const COLS = 'grid-cols-[1fr_auto_1rem] sm:grid-cols-[1fr_4.5rem_8rem_8rem_1rem]';
        return (
          <section key={ano} className="overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-slate-200">
            <button onClick={() => setAbertos((x) => ({ ...x, [`ano:${ano}`]: !anoAberto }))} className="flex w-full flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-4 text-left hover:bg-slate-50">
              <span className="text-2xl font-extrabold text-slate-800">{ano}</span>
              <span className="text-sm text-slate-500">
                {r.n} {r.n === 1 ? 'pedido' : 'pedidos'} · {brl(r.total)} {tipo === 'fechado' ? 'vendidos' : 'perdidos'}
                {ano === mesAtual.slice(0, 4) && porMes[mesAtual] && <span className="text-slate-400"> (sem {MESES_NOME[Number(mesAtual.slice(5)) - 1]})</span>}
              </span>
              {tipo === 'fechado' && (
                <span className="ml-auto text-xl font-extrabold text-emerald-600">
                  {brl(r.com)} <span className="text-xs font-semibold text-emerald-500">de comissão</span>
                </span>
              )}
              <span className={`text-xs text-slate-400 ${tipo === 'fechado' ? '' : 'ml-auto'}`}>{anoAberto ? '▲' : '▼'}</span>
            </button>
            {anoAberto && (
              <div className="border-t border-slate-100">
                <div className={`hidden gap-3 bg-slate-50 px-5 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400 sm:grid ${COLS}`}>
                  <span>Mês</span>
                  <span className="text-right">Pedidos</span>
                  <span className="text-right">{tipo === 'fechado' ? 'Vendido' : ''}</span>
                  <span className="text-right">{tipo === 'fechado' ? 'Comissão' : 'Valor'}</span>
                  <span />
                </div>
                {msAno.map((m) => {
                  const lista = porMes[m].sort((a, b) => dataDe(b).localeCompare(dataDe(a)));
                  const x = resumo(lista);
                  const ab = !!abertos[m];
                  return (
                    <div key={m} className="border-t border-slate-100">
                      <button onClick={() => setAbertos((o) => ({ ...o, [m]: !ab }))} className={`grid w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-slate-50 ${COLS} ${ab ? 'bg-slate-50' : ''}`}>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold capitalize text-slate-800">{MESES_NOME[Number(m.slice(5)) - 1]}</span>
                          <span className="mt-1 block h-1.5 max-w-xs rounded-full bg-slate-100">
                            <span className={`block h-full rounded-full ${tipo === 'fechado' ? 'bg-emerald-400' : 'bg-slate-300'}`} style={{ width: `${Math.max(4, (valorMes(m) / maxMes) * 100)}%` }} />
                          </span>
                        </span>
                        <span className="hidden text-right text-sm text-slate-500 sm:block">{x.n}</span>
                        <span className="hidden text-right text-sm text-slate-600 sm:block">{tipo === 'fechado' ? brl(x.total) : ''}</span>
                        <span className={`text-right text-sm font-bold ${tipo === 'fechado' ? 'text-emerald-600' : 'text-slate-600'}`}>{brl(valorMes(m))}</span>
                        <span className="text-xs text-slate-400">{ab ? '▲' : '▼'}</span>
                      </button>
                      {ab && <div className="divide-y divide-slate-100 border-t border-slate-100 bg-slate-50/40">{lista.map(linhaPedido)}</div>}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

// Mensagens de follow-up prontas, por etapa (é só copiar e mandar no WhatsApp da Gralha)
const FOLLOW = {
  enviado: (p) => `Oii, tudo bem? 😊 Passando pra saber se vocês conseguiram ver o orçamento da ${p.cliente} que te mandei. Ficou alguma dúvida sobre os produtos, os prazos ou os valores? Se quiserem, consigo ajustar quantidades ou modelos!`,
  arte: (p) => `Oii, tudo bem? Só pra te atualizar: a arte da ${p.cliente} já está com o nosso time de criação. Assim que ficar pronta eu te mando por aqui 💙`,
  aprovacao: (p) => `Oii, tudo bem? Conseguiram dar uma olhada na arte da ${p.cliente}? Se estiver tudo certo, já sigo com o contrato pra garantir o prazo de produção 😊`,
  fechado: (p) => `Oii! Vou te mandar o contrato da ${p.cliente} pra gente garantir o prazo de produção. Me confirma o nome completo e o CPF de quem vai assinar? 😊`,
};

function TextoCopiar({ texto }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="mt-2 space-y-2 rounded-xl bg-[#e7ffdb] p-3">
      <p className="whitespace-pre-wrap text-sm text-slate-800">{texto}</p>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(texto);
            setOk(true);
            setTimeout(() => setOk(false), 1500);
          } catch {
            prompt('Copie a mensagem:', texto);
          }
        }}
        className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white"
      >
        {ok ? '✓ Copiado' : 'Copiar'}
      </button>
    </div>
  );
}

// Depois do contrato: 1ª parcela → produção → entregue → 2ª parcela
const previsaoDe = (p) => p.pos?.previsao || addDays(dataFechamento(p) || p.createdAt, 30);
function ChipPos({ p }) {
  const pos = p.pos || {};
  const [txt, cor] = pos.pago2
    ? ['✔ concluído', 'bg-emerald-50 text-emerald-700']
    : pos.entregue
      ? ['📦 falta a 2ª parcela', 'bg-amber-50 text-amber-800']
      : pos.pago1
        ? [`🏭 entrega até ${fmtCurto(previsaoDe(p)).replace(/^[^,]+, /, '')}`, 'bg-sky-50 text-sky-700']
        : ['💸 falta a 1ª parcela', 'bg-red-50 text-red-700'];
  return <span className={`hidden shrink-0 rounded-full px-2 py-0.5 text-xs font-bold sm:inline ${cor}`}>{txt}</span>;
}
function PosVenda({ p }) {
  const { setPosVenda } = useStore();
  const [cobrar, setCobrar] = useState(false);
  const pos = p.pos || {};
  // 1ª paga e 2ª não: a mensagem de cobrança fica à mão (sai antes do despacho)
  const podeCobrar = pos.pago1 && !pos.pago2 && pagaEmDuas(p);
  const passo = (chave, rotulo) => (
    <button
      onClick={() => setPosVenda(p.id, { [chave]: pos[chave] ? null : today() })}
      className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 ${pos[chave] ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-white text-slate-600 ring-slate-200 hover:ring-slate-400'}`}
    >
      <span className={`grid h-4 w-4 place-items-center rounded-full text-xs text-white ${pos[chave] ? 'bg-emerald-500' : 'border-2 border-slate-300'}`}>{pos[chave] ? '✓' : ''}</span>
      {rotulo}
      {pos[chave] && <span className="font-normal text-emerald-600">{fmtCurto(pos[chave]).replace(/^[^,]+, /, '')}</span>}
    </button>
  );
  return (
    <div className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3">
      <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Depois do contrato</div>
      <div className="flex flex-wrap items-center gap-2">
        {passo('pago1', '1ª parcela (50%) recebida')}
        <label className="flex items-center gap-1.5 text-xs text-slate-600">
          🏭 entrega prevista
          <input type="date" value={previsaoDe(p)} onChange={(e) => e.target.value && setPosVenda(p.id, { previsao: e.target.value })} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs" />
        </label>
        {passo('entregue', 'Enviado / entregue')}
        {passo('pago2', '2ª parcela (50%) recebida')}
        {podeCobrar && (
          <button onClick={() => setCobrar(!cobrar)} className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
            💬 Mensagem de cobrança
          </button>
        )}
      </div>
      {cobrar && podeCobrar && <TextoCopiar texto={mensagemParcela2(p)} />}
      <p className="text-xs text-slate-400">Ao marcar "Enviado / entregue", a central cria a tarefa de cobrar os 50% restantes.</p>
    </div>
  );
}

// Como fui: vendas fechadas por mês nos últimos 12 meses (inclui as vendas antigas registradas)
function ComoFui({ pedidos, cfg }) {
  const meses = Array.from({ length: 12 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - (11 - i));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const dados = meses.map((m) => {
    const ps = pedidos.filter((p) => p.stage !== 'perdido' && (dataFechamento(p) || '').startsWith(m));
    return { m, n: ps.length, vendido: ps.reduce((s, p) => s + (valoresPedido(p).total || 0), 0), comissao: ps.reduce((s, p) => s + comissaoDe(p, cfg), 0) };
  });
  const max = Math.max(...dados.map((d) => d.comissao), 1);
  const total = dados.reduce((s, d) => s + d.comissao, 0);
  const comVenda = dados.filter((d) => d.n).length;
  const melhor = dados.reduce((a, d) => (d.comissao > a.comissao ? d : a), dados[0]);
  // valor curto em cima da barra: "2,8 mil" / "245"
  const curtoBrl = (v) => (v >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : Math.round(v).toLocaleString('pt-BR'));
  return (
    <section className="space-y-4 rounded-lg bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700">Quanto ganhei · últimos 12 meses</h2>
          <p className="text-xs text-slate-400">Comissão de cada mês. Passe o mouse na barra para ver vendas e valor vendido.</p>
        </div>
        <div className="flex gap-5 text-right">
          <div>
            <div className="text-xl font-extrabold text-emerald-600">{brl(total)}</div>
            <div className="text-xs text-slate-400">nos 12 meses</div>
          </div>
          {comVenda > 0 && (
            <div>
              <div className="text-xl font-extrabold text-slate-700">{brl(total / comVenda)}</div>
              <div className="text-xs text-slate-400">média por mês com venda</div>
            </div>
          )}
        </div>
      </div>
      <div className="flex h-40 items-end gap-1.5">
        {dados.map((d) => (
          <div key={d.m} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${nomeMes(d.m)}: comissão ${brl(d.comissao)} · ${d.n} ${d.n === 1 ? 'venda' : 'vendas'} · ${brl(d.vendido)} vendidos`}>
            <span className="text-xs font-bold text-slate-600">{d.comissao ? curtoBrl(d.comissao) : ''}</span>
            <div
              className={`w-full rounded-t-md ${d.m === today().slice(0, 7) ? 'bg-emerald-500' : d === melhor && d.comissao ? 'bg-emerald-400' : 'bg-emerald-200'}`}
              style={{ height: `${Math.max(d.comissao ? 4 : 0, (d.comissao / max) * 120)}px` }}
            />
          </div>
        ))}
      </div>
      <div className="flex gap-1.5 border-t border-slate-100 pt-1 text-xs text-slate-400">
        {dados.map((d) => (
          <span key={d.m} className="min-w-0 flex-1 text-center leading-tight">
            {MESES_NOME[Number(d.m.slice(5)) - 1].slice(0, 3)}
            {(d.m.endsWith('-01') || d === dados[0]) && <span className="block font-semibold text-slate-500">{d.m.slice(0, 4)}</span>}
          </span>
        ))}
      </div>
    </section>
  );
}

// Registrar vendas fechadas antes da central (só para o histórico e a comissão do mês em que fechou)
// Várias vendas antigas coladas de uma vez. Uma por linha ("Cliente - 4.740,00");
// uma linha só com o nome do mês ("Setembro") vale para as linhas de baixo. Entram no dia 1º do mês.
function lerVendasEmLote(texto, mesPadrao) {
  const ano = mesPadrao.slice(0, 4);
  let mes = mesPadrao;
  let viuMes = false;
  const out = [];
  for (const bruta of texto.split('\n')) {
    const l = bruta.trim();
    if (!l || /^total\b/i.test(semAcento(l))) continue; // linhas de total são só conferência
    const m = semAcento(l).match(/^(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b\s*(?:de\s*)?(\d{4})?\s*:?$/);
    if (m) {
      const i = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'].indexOf(m[1]);
      mes = `${m[2] || ano}-${String(i + 1).padStart(2, '0')}`;
      // mês escrito DEPOIS das vendas (sem nenhum mês antes): vale também para as linhas de cima
      if (!viuMes) for (const x of out) x.data = `${mes}-01`;
      viuMes = true;
      continue;
    }
    const v = l.match(/(?:R\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?|\d+\.\d{1,2})\s*$/);
    const cliente = v ? l.slice(0, v.index).replace(/[\s\-–—:·|=]+$/, '').trim() : '';
    out.push({ linha: l, cliente, total: v ? valorDigitado(v[1]) : 0, data: `${mes}-01` });
  }
  return out;
}
function VendasEmLote() {
  const { addVendaAntiga } = useStore();
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState('');
  const [mes, setMes] = useState(today().slice(0, 7));
  const [feito, setFeito] = useState(0);
  const lidas = texto.trim() ? lerVendasEmLote(texto, mes) : [];
  const boas = lidas.filter((x) => x.cliente && x.total > 0);
  if (!aberto)
    return (
      <button onClick={() => setAberto(true)} className="text-xs font-semibold text-sky-600">
        📋 Colar várias vendas de uma vez
      </button>
    );
  return (
    <div className="space-y-2 rounded-xl bg-sky-50/60 p-3 ring-1 ring-sky-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-sky-700">Colar várias de uma vez</span>
        <label className="flex items-center gap-1.5 text-xs text-slate-500">
          mês (se o texto não disser)
          <input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs" />
        </label>
      </div>
      <textarea
        rows={6}
        className={inputCls}
        placeholder={'Uma venda por linha, com o valor no fim. O nome do mês numa linha vale para as de baixo:\n\nSetembro\nNSA - 4.740,00\nODONTO UEM 2.300\nOutubro\nSHARK - 1.361,68'}
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          setFeito(0);
        }}
      />
      {lidas.length > 0 && (
        <div className="max-h-56 space-y-0.5 overflow-y-auto rounded-lg bg-white p-2 text-xs">
          {lidas.map((x, i) => (
            <div key={i} className={`flex gap-2 ${x.cliente && x.total ? 'text-slate-700' : 'text-red-500'}`}>
              <span className="w-16 shrink-0 text-slate-400">{nomeMes(x.data.slice(0, 7)).replace(/ \d{4}$/, '').slice(0, 3)}/{x.data.slice(2, 4)}</span>
              <span className="min-w-0 flex-1 truncate">{x.cliente || x.linha}</span>
              <span className="shrink-0 font-semibold">{x.total ? brl(x.total) : 'sem valor: não entra'}</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          disabled={!boas.length}
          onClick={() => {
            boas.forEach((x) => addVendaAntiga({ cliente: x.cliente, data: x.data, total: x.total, cidade: '' }));
            setFeito(boas.length);
            setTexto('');
          }}
          className="rounded-xl bg-sky-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
        >
          Registrar {boas.length || ''} {boas.length === 1 ? 'venda' : 'vendas'}
        </button>
        {feito > 0 && <span className="text-xs font-semibold text-emerald-600">✓ {feito} {feito === 1 ? 'venda registrada' : 'vendas registradas'}</span>}
        <button onClick={() => setAberto(false)} className="ml-auto text-xs font-semibold text-slate-400">
          fechar
        </button>
      </div>
    </div>
  );
}

// '3.565,00', '3565' ou '3565.5' → número
const valorDigitado = (v) => {
  const t = String(v || '').trim();
  const milhar = t.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(t); // "3.565" = três mil e quinhentos
  return Number(milhar ? t.replace(/\./g, '').replace(',', '.') : t) || 0;
};
function VendaAntiga() {
  const { state, addVendaAntiga } = useStore();
  // cidades já usadas (orçamentos e vendas), das mais frequentes para as menos
  const cidades = useMemo(() => {
    const cont = {};
    for (const p of state.pedidos || []) {
      const c = (p.cidade || '').trim();
      if (!c) continue;
      const k = c.toLowerCase();
      cont[k] = { nome: cont[k]?.nome || c, n: (cont[k]?.n || 0) + 1 };
    }
    return Object.values(cont).sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome)).map((x) => x.nome);
  }, [state.pedidos]);
  const [aberto, setAberto] = useState(false);
  const [f, setF] = useState({ cliente: '', data: '', total: '', cidade: '' });
  const ok = f.cliente.trim() && f.data && valorDigitado(f.total) > 0;
  const salvar = () => {
    if (!ok) return;
    addVendaAntiga({ cliente: f.cliente.trim(), data: f.data, total: valorDigitado(f.total), cidade: f.cidade.trim() });
    setF({ cliente: '', data: f.data, total: '', cidade: '' });
  };
  if (!aberto)
    return (
      <button onClick={() => setAberto(true)} className="text-sm font-semibold text-sky-600">
        + Registrar uma venda dos meses anteriores
      </button>
    );
  return (
    <section className="space-y-2 rounded-lg bg-white p-4 shadow-sm ring-1 ring-sky-200">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wide text-sky-700">Venda dos meses anteriores</h2>
        <button onClick={() => setAberto(false)} className="text-xs font-semibold text-slate-400">fechar</button>
      </div>
      <p className="text-xs text-slate-500">Para ter a base de como você foi. Entra direto em Contratos fechados, já como concluída, no mês em que fechou.</p>
      <div className="grid gap-2 sm:grid-cols-4">
        <input className={`${inputCls} sm:col-span-2`} placeholder="Cliente (ex.: Medicina UEM 2026)" value={f.cliente} onChange={(e) => setF({ ...f, cliente: e.target.value })} />
        <input type="date" className={inputCls} value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} aria-label="Data em que fechou" />
        <input inputMode="decimal" className={inputCls} placeholder="Valor total R$" value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} />
        <input className={`${inputCls} sm:col-span-2`} list="cidades-venda-antiga" placeholder="Cidade (opcional)" value={f.cidade} onChange={(e) => setF({ ...f, cidade: e.target.value })} />
        <datalist id="cidades-venda-antiga">
          {cidades.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <button disabled={!ok} onClick={salvar} className="rounded-xl bg-sky-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-40 sm:col-span-2">
          Registrar venda
        </button>
      </div>
      <VendasEmLote />
      {cidades.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-400">Cidades já usadas:</span>
          {cidades.slice(0, 10).map((c) => (
            <button
              key={c}
              onClick={() => setF({ ...f, cidade: c })}
              className={`rounded-full px-2.5 py-1 font-semibold ring-1 ${f.cidade === c ? 'bg-sky-500 text-white ring-sky-500' : 'bg-white text-slate-600 ring-slate-200 hover:ring-sky-300'}`}
            >
              {c}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

// Venda antiga: trocar o mês em que fechou (ex.: entrou no mês errado ao colar)
function DataVendaAntiga({ p }) {
  const { updatePedido } = useStore();
  const data = dataFechamento(p) || p.createdAt;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
      Venda registrada à mão · fechou em
      <input
        type="date"
        value={data}
        onChange={(e) => {
          const d = e.target.value;
          if (d) updatePedido(p.id, { createdAt: d, history: [{ stage: 'contrato', date: d }], pos: { pago1: d, entregue: d, pago2: d } });
        }}
        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
      />
      <span className="text-slate-400">(mudando a data, ela vai para o mês certo)</span>
    </div>
  );
}
