import { useState } from 'react';
import { useStore } from '../lib/store';
import { vencimentoConta, ehAutomatica } from '../lib/engine';
import { today, fmtCurto } from '../lib/dates';
import { inputCls, inputBase } from './ui';

const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
// como paga: a que cai sozinha não vira tarefa nem aviso
const PAGAMENTO = [
  ['manual', 'Eu pago', 'vira tarefa no dia e avisa 3 dias antes'],
  ['cartao', 'Cai no cartão', 'cobrada sozinha na fatura: sem tarefa nem aviso'],
  ['debito', 'Débito automático', 'sai sozinha da conta: sem tarefa nem aviso'],
];
const numero = (s) => Number(String(s).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) || 0;

// Contas fixas pessoais: as que ela paga aparecem como tarefa no dia do vencimento e avisam 3 dias antes;
// as automáticas (cartão/débito) só entram no total do mês.
export function ContasCard() {
  const { state, addConta, updateConta, deleteConta, toggleRoutine } = useStore();
  const contas = state.contas || [];
  const [nova, setNova] = useState({ nome: '', valor: '', dia: '', pagamento: 'manual' });
  const hoje = today();
  const mes = today().slice(0, 7);

  const linhas = contas.map((c) => {
    const venc = vencimentoConta(state, c, mes);
    const auto = ehAutomatica(c);
    return { c, venc, auto, pago: auto ? venc <= hoje : !!state.routineDone[`conta:${c.id}:${venc}`] };
  });
  const ativas = linhas.filter((l) => l.c.ativo !== false);
  const total = ativas.reduce((s, l) => s + Number(l.c.valor || 0), 0);
  const pago = ativas.filter((l) => l.pago).reduce((s, l) => s + Number(l.c.valor || 0), 0);

  const adicionar = (e) => {
    e.preventDefault();
    const dia = Math.min(31, Math.max(1, parseInt(nova.dia, 10) || 0));
    if (!nova.nome.trim() || !dia) return;
    addConta({ nome: nova.nome.trim(), valor: numero(nova.valor), dia, pagamento: nova.pagamento });
    setNova({ nome: '', valor: '', dia: '', pagamento: 'manual' });
  };

  return (
    <section className="space-y-3 rounded-lg bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wide text-violet-700">Contas fixas</h2>
        {ativas.length > 0 && (
          <span className="text-sm text-slate-500">
            Este mês: <b className="text-emerald-600">{brl(pago)}</b> pago de <b className="text-slate-700">{brl(total)}</b>
          </span>
        )}
      </div>
      <p className="text-xs text-slate-500">As que você paga viram tarefa no dia do vencimento (fim de semana ou feriado: no dia útil antes) e aparecem em 💡 Atenção 3 dias antes. As que caem sozinhas (cartão ou débito automático) não lembram: só entram no total.</p>

      <div className="space-y-1.5">
        {linhas.map(({ c, venc, auto, pago: ok }) => (
          <div key={c.id} className={`flex items-center gap-2 rounded-xl px-3 py-2 ring-1 ring-slate-200/70 ${c.ativo === false ? 'opacity-45' : ''}`}>
            {auto ? (
              <span title={PAGAMENTO.find((x) => x[0] === c.pagamento)?.[2]} className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-100 text-xs">
                🔁
              </span>
            ) : (
            <button
              onClick={() => toggleRoutine(`conta:${c.id}`, venc)}
              title={ok ? 'Desmarcar' : 'Marcar como paga'}
              className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 text-xs text-white ${ok ? 'border-transparent bg-violet-500' : 'border-slate-300'}`}
            >
              {ok && '✓'}
            </button>
            )}
            <input className="min-w-0 flex-1 bg-transparent text-[15px] font-medium text-slate-800 outline-none" value={c.nome} onChange={(e) => updateConta(c.id, { nome: e.target.value })} />
            <input className="w-24 rounded-lg bg-slate-50 px-2 py-1 text-right text-sm outline-none" defaultValue={c.valor ? String(c.valor).replace('.', ',') : ''} placeholder="R$" onBlur={(e) => updateConta(c.id, { valor: numero(e.target.value) })} />
            <label className="flex items-center gap-1 text-xs text-slate-500">
              dia
              <input type="number" min="1" max="31" className="w-12 rounded-lg bg-slate-50 px-1.5 py-1 text-sm outline-none" value={c.dia} onChange={(e) => updateConta(c.id, { dia: Math.min(31, Math.max(1, +e.target.value || 1)) })} />
            </label>
            <select value={c.pagamento || 'manual'} onChange={(e) => updateConta(c.id, { pagamento: e.target.value })} title="Como você paga" className="w-[7.5rem] rounded-lg bg-slate-50 px-1.5 py-1 text-xs text-slate-600 outline-none">
              {PAGAMENTO.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <span className={`hidden w-20 text-right text-xs sm:block ${ok ? 'text-emerald-600' : 'text-slate-400'}`}>{ok ? (auto ? 'debitada ✓' : 'paga ✓') : fmtCurto(venc)}</span>
            <button onClick={() => confirm(`Apagar a conta ${c.nome}?`) && deleteConta(c.id)} title="Apagar" className="px-1 text-slate-300 hover:text-red-500">
              ✕
            </button>
          </div>
        ))}
      </div>

      <form onSubmit={adicionar} className="flex flex-wrap gap-2">
        <input className={`${inputBase} min-w-0 flex-1`} placeholder="Conta (ex.: Aula de tênis)" value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} />
        <input className={`${inputBase} w-28`} placeholder="Valor" inputMode="decimal" value={nova.valor} onChange={(e) => setNova({ ...nova, valor: e.target.value })} />
        <select className={`${inputBase} w-40`} value={nova.pagamento} onChange={(e) => setNova({ ...nova, pagamento: e.target.value })}>
          {PAGAMENTO.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <input className={`${inputBase} w-24`} placeholder="Dia" type="number" min="1" max="31" value={nova.dia} onChange={(e) => setNova({ ...nova, dia: e.target.value })} />
        <button className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white">+ Conta</button>
      </form>
    </section>
  );
}
