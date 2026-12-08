// Faxina das atrasadas: tarefa parada há mais de 2 semanas sai do "Foco de agora" e vem pra cá,
// pra decidir de uma vez: fazer hoje, adiar pra uma data, deixar sem data ou apagar.
import { useState } from 'react';
import { useStore } from '../lib/store';
import { today, addDays, diffDays, fmtCurto } from '../lib/dates';
import { AREAS } from '../lib/engine';

export const FAXINA_DIAS = 14;
export const ehParada = (x, ref = today()) => x.kind === 'task' && !x.done && x.date && diffDays(ref, x.date) > FAXINA_DIAS;

export function CartaoFaxina({ itens, onAbrir }) {
  if (!itens.length) return null;
  const maisVelha = Math.max(...itens.map((x) => diffDays(today(), x.date)));
  return (
    <button onClick={onAbrir} className="flex w-full items-center gap-3 rounded-xl bg-white px-4 py-3 text-left shadow-sm ring-1 ring-slate-200 transition hover:ring-slate-300">
      <span className="text-2xl">🧹</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">
          Faxina: {itens.length} {itens.length === 1 ? 'tarefa parada' : 'tarefas paradas'} há mais de 2 semanas
        </span>
        <span className="block text-sm text-slate-500">A mais antiga venceu há {maisVelha} dias. Decida cada uma em poucos segundos: fazer, adiar ou apagar.</span>
      </span>
      <span className="shrink-0 rounded-lg bg-ink px-3 py-1.5 text-sm font-semibold text-white">Começar</span>
    </button>
  );
}

export function Faxina({ itens, onClose }) {
  const { updateTask, deleteTask } = useStore();
  const ref = today();
  const [adiando, setAdiando] = useState(null); // id da tarefa com o seletor de data aberto
  const [data, setData] = useState('');
  const [feitas, setFeitas] = useState(0);
  const resolver = (fn) => {
    fn();
    setAdiando(null);
    setFeitas((n) => n + 1);
  };
  const adiar = (x, d) => resolver(() => updateTask(x.id, { due: d, postponed: (x.postponed || 0) + 1 }));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-6" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-paper shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="relative bg-ink px-5 pt-5 pb-4 text-white">
          <div className="absolute inset-x-0 top-0 h-1 bg-laranja" />
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold">🧹 Faxina das atrasadas</h2>
              <p className="text-sm text-white/70">Paradas há mais de {FAXINA_DIAS} dias. Pra cada uma: fazer hoje, adiar, deixar sem data ou apagar.</p>
            </div>
            <button onClick={onClose} className="text-2xl leading-none text-white/60 hover:text-white" aria-label="Fechar">
              ×
            </button>
          </div>
          {feitas > 0 && (
            <div className="mt-2 text-sm font-semibold text-emerald-300">
              ✓ {feitas} {feitas === 1 ? 'resolvida' : 'resolvidas'}
              {itens.length ? `, faltam ${itens.length}` : ''}
            </div>
          )}
        </header>

        <div className="space-y-2 overflow-y-auto p-4">
          {!itens.length && (
            <div className="pop rounded-xl bg-emerald-50 px-4 py-6 text-center ring-1 ring-emerald-100">
              <div className="text-3xl">✨</div>
              <div className="font-semibold text-emerald-800">Faxina feita!</div>
              <div className="text-sm text-emerald-700">O Foco de agora mostra só o que é de agora.</div>
              <button onClick={onClose} className="mt-3 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">
                Fechar
              </button>
            </div>
          )}
          {itens.map((x) => (
            <div key={x.key} className="space-y-2 rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
              <div className="flex items-start gap-2.5">
                <span className={`mt-1 h-5 w-1 shrink-0 rounded-full ${AREAS[x.area]?.bar || 'bg-slate-300'}`} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-slate-800">{x.title}</div>
                  <div className="text-xs text-slate-500">
                    {AREAS[x.area]?.label} · venceu há {diffDays(ref, x.date)} dias ({fmtCurto(x.date)}){x.postponed ? ` · já adiada ${x.postponed}x` : ''}
                    {x.hubLaura && ' · vem do Hub'}
                  </div>
                  {x.notes && <div className="mt-1 line-clamp-2 text-xs text-slate-400">{x.notes}</div>}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 pl-3.5">
                <button onClick={() => resolver(() => updateTask(x.id, { due: ref }))} className="rounded-lg bg-ink px-3 py-1.5 text-sm font-semibold text-white hover:bg-ink/90">
                  Fazer hoje
                </button>
                <button
                  onClick={() => {
                    setAdiando(adiando === x.id ? null : x.id);
                    setData(addDays(ref, 7));
                  }}
                  className={`rounded-lg px-3 py-1.5 text-sm font-semibold ring-1 ${adiando === x.id ? 'bg-slate-100 text-ink ring-slate-300' : 'text-slate-700 ring-slate-200 hover:bg-slate-50'}`}
                >
                  Adiar…
                </button>
                <button onClick={() => resolver(() => updateTask(x.id, { due: null }))} title="Sai do calendário e fica em “Sem data” na lista da área" className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
                  Sem data
                </button>
                {!x.hubLaura ? (
                  <button onClick={() => confirm(`Apagar "${x.title}"? Não dá pra desfazer.`) && resolver(() => deleteTask(x.id))} className="ml-auto rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                    Apagar
                  </button>
                ) : (
                  <span className="ml-auto self-center text-xs text-slate-400">pra tirar de vez, conclua no Hub</span>
                )}
              </div>
              {adiando === x.id && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 p-2 pl-3.5">
                  {[
                    ['Amanhã', 1],
                    ['1 semana', 7],
                    ['2 semanas', 14],
                    ['1 mês', 30],
                  ].map(([l, n]) => (
                    <button key={n} onClick={() => adiar(x, addDays(ref, n))} className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 hover:ring-slate-400">
                      {l}
                    </button>
                  ))}
                  <span className="text-xs text-slate-400">ou</span>
                  <input type="date" min={addDays(ref, 1)} value={data} onChange={(e) => setData(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm" />
                  <button disabled={!data || data <= ref} onClick={() => adiar(x, data)} className="rounded-lg bg-ink px-3 py-1 text-sm font-semibold text-white disabled:opacity-30">
                    Adiar
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
