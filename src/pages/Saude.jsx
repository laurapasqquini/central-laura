// Saúde (Pessoal): remédios do dia (com cadastro) e o ciclo menstrual, no estilo dos apps de ciclo.
import { useState } from 'react';
import { useStore } from '../lib/store';
import { today, addDays, diffDays, weekday, fmtCurto, DIAS } from '../lib/dates';
import { inputCls } from '../components/ui';
import {
  remediosDoDia,
  remedioNoDia,
  tomouNoDia,
  horariosDe,
  horariosACada,
  tomadosNaSemana,
  descreverFrequencia,
  DIAS_LETRA,
  resumoCiclo,
  janelaFertil,
  faseDoDia,
  marcaDoDia,
  diasMenstruados,
  periodoDoDia,
  sintomasPorFase,
  FASES,
  SINTOMAS,
  FLUXOS,
} from '../lib/saude';

const agora = () => new Date().toTimeString().slice(0, 5);
const ddmm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const emDias = (n) => (n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`);

export default function Saude() {
  return (
    <div className="space-y-6">
      <Remedios />
      <Ciclo />
    </div>
  );
}

// ---------------- Remédios

// lista de hoje com o check (usada também no Início)
export function RemediosHoje({ compacto }) {
  const { state, tomarRemedio } = useStore();
  const ref = today();
  const lista = remediosDoDia(state, ref);
  if (!lista.length) return compacto ? null : <p className="text-sm text-slate-500">Nenhum remédio pra hoje.</p>;
  return (
    <div className="space-y-1.5">
      {lista.map((r) => (
        <button
          key={r.chave}
          type="button"
          onClick={() => tomarRemedio(r.chave, r.tomado ? null : agora())}
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ring-1 transition ${r.tomado ? 'bg-emerald-50 ring-emerald-200' : 'bg-white ring-slate-200 hover:bg-slate-50'}`}
        >
          <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-sm ${r.tomado ? 'bg-emerald-500 text-white' : 'ring-2 ring-slate-300'}`}>{r.tomado ? '✓' : ''}</span>
          <span className="min-w-0 flex-1">
            <span className={`block text-[15px] font-semibold ${r.tomado ? 'text-emerald-800 line-through decoration-emerald-300' : 'text-ink'}`}>
              💊 {r.nome}
              {r.dose && <span className="font-normal text-slate-500"> · {r.dose}</span>}
            </span>
            <span className="text-xs text-slate-500">
              {r.tomado ? `tomou às ${r.tomado}` : r.hora ? `às ${r.hora}` : 'hoje'}
              {r.dose_n && ` · ${r.dose_n} dose do dia`}
              {r.modo === 'semana' && ` · ${tomadosNaSemana(state, r, ref)} de ${r.vezes || 1} nesta semana`}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

const VAZIO = { nome: '', dose: '', horarios: [''], modo: 'diario', dias: [], vezes: 2, fim: '' };

function Remedios() {
  const { state, addRemedio, updateRemedio, deleteRemedio } = useStore();
  const [form, setForm] = useState(null); // null = fechado; { ...campos, id? }
  const remedios = state.remedios || [];
  const ref = today();
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const salvar = (e) => {
    e.preventDefault();
    if (!form.nome.trim()) return;
    const horarios = [...new Set(form.horarios.filter(Boolean))].sort();
    const dados = { nome: form.nome.trim(), dose: form.dose.trim(), horarios, horario: horarios[0] || '', modo: form.modo, dias: form.dias, vezes: Number(form.vezes) || 1, fim: form.fim || null };
    if (form.id) updateRemedio(form.id, dados);
    else addRemedio(dados);
    setForm(null);
  };

  // últimos 7 dias: tomou, esqueceu ou não era dia
  const semana = (r) =>
    Array.from({ length: 7 }, (_, i) => addDays(ref, i - 6)).map((d) => {
      const tomou = tomouNoDia(state, r, d);
      const era = r.modo === 'semana' ? tomou : remedioNoDia(state, r, d);
      return { d, st: tomou ? 'ok' : era && d < ref ? 'falta' : d === ref && era ? 'hoje' : 'nada' };
    });

  return (
    <section className="space-y-4 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wide text-violet-700">💊 Remédios</h2>
        {!form && (
          <button onClick={() => setForm(VAZIO)} className="rounded-md bg-violet-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-violet-700">
            + Cadastrar remédio
          </button>
        )}
      </div>

      {form && (
        <form onSubmit={salvar} className="space-y-3 rounded-lg bg-violet-50/60 p-3 ring-1 ring-violet-100">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1 sm:col-span-1">
              <span className="text-xs font-semibold text-slate-600">Remédio</span>
              <input autoFocus className={inputCls} value={form.nome} onChange={(e) => set('nome')(e.target.value)} placeholder="Nome do remédio" />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-600">Dose (opcional)</span>
              <input className={inputCls} value={form.dose} onChange={(e) => set('dose')(e.target.value)} placeholder="ex.: 20 mg, 1 comprimido" />
            </label>
          </div>
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-600">Horários (pra notificação; opcional)</span>
            <div className="flex flex-wrap items-center gap-2">
              {form.horarios.map((h, i) => (
                <span key={i} className="flex items-center gap-1">
                  <input type="time" className="rounded-xl border border-slate-200 bg-white px-3 py-1.5" value={h} onChange={(e) => set('horarios')(form.horarios.map((x, j) => (j === i ? e.target.value : x)))} />
                  {form.horarios.length > 1 && (
                    <button type="button" onClick={() => set('horarios')(form.horarios.filter((_, j) => j !== i))} className="px-1 text-slate-400 hover:text-rose-600" aria-label="Tirar horário">
                      ✕
                    </button>
                  )}
                </span>
              ))}
              <button type="button" onClick={() => set('horarios')([...form.horarios, ''])} className="rounded-full px-3 py-1.5 text-sm font-semibold text-violet-700 ring-1 ring-violet-200 hover:bg-white">
                + horário
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
              De quantas em quantas horas? (a partir do 1º horário)
              {[24, 12, 8, 6].map((n) => (
                <button key={n} type="button" onClick={() => set('horarios')(horariosACada(form.horarios[0], n))} className="rounded-full bg-white px-2.5 py-1 font-semibold text-violet-700 ring-1 ring-violet-200 hover:bg-violet-50">
                  {n === 24 ? '1x ao dia' : `${n} em ${n}h`}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-600">Quando tomar</span>
            <div className="flex flex-wrap gap-1.5">
              {[
                ['diario', 'Todo dia'],
                ['dias', 'Dias certos da semana'],
                ['semana', 'X vezes por semana'],
              ].map(([v, l]) => (
                <button key={v} type="button" onClick={() => set('modo')(v)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ${form.modo === v ? 'bg-violet-600 text-white ring-violet-600' : 'bg-white text-slate-600 ring-slate-200'}`}>
                  {l}
                </button>
              ))}
            </div>
            {form.modo === 'dias' && (
              <div className="flex gap-1.5">
                {DIAS_LETRA.map((l, d) => {
                  const on = form.dias.includes(d);
                  return (
                    <button key={d} type="button" title={DIAS[d]} onClick={() => set('dias')(on ? form.dias.filter((x) => x !== d) : [...form.dias, d])} className={`h-9 w-9 rounded-full text-sm font-bold ring-1 ${on ? 'bg-violet-600 text-white ring-violet-600' : 'bg-white text-slate-500 ring-slate-200'}`}>
                      {l}
                    </button>
                  );
                })}
              </div>
            )}
            {form.modo === 'semana' && (
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <input type="number" min={1} max={7} className="w-20 rounded-xl border border-slate-200 px-3 py-2" value={form.vezes} onChange={(e) => set('vezes')(e.target.value)} />
                vezes por semana. Ele aparece todo dia até você completar as da semana (de segunda a domingo).
              </div>
            )}
          </div>
          <label className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            Tomar até (opcional):
            <input type="date" className="rounded-xl border border-slate-200 px-3 py-1.5" value={form.fim || ''} onChange={(e) => set('fim')(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button className="rounded-md bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700">{form.id ? 'Salvar' : 'Cadastrar'}</button>
            <button type="button" onClick={() => setForm(null)} className="rounded-md px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-white">
              Cancelar
            </button>
          </div>
        </form>
      )}

      {remedios.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Hoje</h3>
          <RemediosHoje />
        </div>
      )}

      {remedios.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cadastrados</h3>
          {remedios.map((r) => (
            <div key={r.id} className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-3 py-2 ring-1 ring-slate-200 ${r.ativo === false ? 'opacity-50' : ''}`}>
              <div className="min-w-[180px] flex-1">
                <div className="font-semibold text-ink">
                  {r.nome}
                  {r.dose && <span className="font-normal text-slate-500"> · {r.dose}</span>}
                </div>
                <div className="text-xs text-slate-500">
                  {descreverFrequencia(r)}
                  {horariosDe(r)[0] && ` · ${horariosDe(r).join(' e ')}`}
                  {r.fim && ` · até ${fmtCurto(r.fim)}`}
                  {r.ativo === false && ' · pausado'}
                </div>
              </div>
              <div className="flex gap-1" title="Últimos 7 dias">
                {semana(r).map((x) => (
                  <span key={x.d} title={`${fmtCurto(x.d)}: ${x.st === 'ok' ? 'tomou' : x.st === 'falta' ? 'não marcou' : x.st === 'hoje' ? 'falta hoje' : '—'}`} className={`h-2.5 w-2.5 rounded-full ${x.st === 'ok' ? 'bg-emerald-500' : x.st === 'falta' ? 'bg-rose-400' : x.st === 'hoje' ? 'ring-2 ring-slate-300' : 'bg-slate-100'}`} />
                ))}
              </div>
              <div className="flex gap-1 text-xs font-semibold">
                <button onClick={() => setForm({ ...VAZIO, ...r, dose: r.dose || '', horarios: horariosDe(r), dias: r.dias || [], fim: r.fim || '' })} className="rounded-md px-2 py-1 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
                  Editar
                </button>
                <button onClick={() => updateRemedio(r.id, { ativo: r.ativo === false })} className="rounded-md px-2 py-1 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
                  {r.ativo === false ? 'Retomar' : 'Pausar'}
                </button>
                <button onClick={() => confirm(`Apagar ${r.nome}? O histórico de quando tomou também sai.`) && deleteRemedio(r.id)} className="rounded-md px-2 py-1 text-slate-400 hover:text-rose-600">
                  Apagar
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        !form && <p className="text-sm text-slate-500">Cadastre cada remédio uma vez (horários e dias) e ele aparece pra você dar check aqui e no Início.</p>
      )}
    </section>
  );
}

// ---------------- Ciclo menstrual

function Ciclo() {
  const { state } = useStore();
  const ref = today();
  const ciclo = state.ciclo || {};
  const r = resumoCiclo(ciclo, ref);
  const [dia, setDia] = useState(ref);
  const [mes, setMes] = useState(ref.slice(0, 7));
  const [periodo, setPeriodo] = useState(null); // formulário de começou/parou (null = fechado)
  const porFase = sintomasPorFase(ciclo, r);

  const fase = r.ultima ? faseDoDia(r.diaDoCiclo, r.duracaoCiclo, r.duracaoMenstruacao) : null;
  const janela = r.ultima ? janelaFertil(r.diaDoCiclo > r.duracaoCiclo ? addDays(r.proxima, -r.duracaoCiclo) : r.ultima.inicio, r.duracaoCiclo) : null;
  const fertilProximo = janela && janela.ate < ref ? janelaFertil(r.proxima, r.duracaoCiclo) : janela;

  return (
    <section className="space-y-4 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
      <h2 className="text-sm font-bold uppercase tracking-wide text-rose-600">🌸 Ciclo menstrual</h2>

      {!r.ultima ? (
        <div className="rounded-lg bg-rose-50 p-4 text-sm text-rose-900 ring-1 ring-rose-100">
          <b>Pra começar:</b> toque em "Registrar menstruação" e informe quando a última começou e quando parou. Se lembrar, registre também as anteriores: quanto mais meses, mais certa fica a previsão.
        </div>
      ) : (
        <>
          {/* resumo de hoje */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className={`rounded-xl p-4 ring-1 ${FASES[fase].claro}`}>
              <div className="text-xs font-semibold uppercase tracking-wide opacity-70">Hoje</div>
              <div className="text-3xl font-bold">Dia {r.diaDoCiclo}</div>
              <div className="font-semibold">{FASES[fase].nome}</div>
            </div>
            <div className="rounded-xl bg-rose-50 p-4 text-rose-900 ring-1 ring-rose-200">
              <div className="text-xs font-semibold uppercase tracking-wide opacity-70">Próxima menstruação</div>
              {r.atrasada ? (
                <>
                  <div className="text-3xl font-bold">{r.atrasada} {r.atrasada === 1 ? 'dia' : 'dias'}</div>
                  <div className="font-semibold">de atraso (previsão era {ddmm(addDays(ref, -r.atrasada + 1))})</div>
                </>
              ) : (
                <>
                  <div className="text-3xl font-bold">{emDias(diffDays(r.proxima, ref))}</div>
                  <div className="font-semibold">
                    {DIAS[weekday(r.proxima)]}, {ddmm(r.proxima)}
                  </div>
                </>
              )}
            </div>
            <div className="rounded-xl bg-teal-50 p-4 text-teal-900 ring-1 ring-teal-200">
              <div className="text-xs font-semibold uppercase tracking-wide opacity-70">Período fértil</div>
              {fertilProximo && ref >= fertilProximo.de && ref <= fertilProximo.ate ? (
                <div className="text-3xl font-bold">agora</div>
              ) : (
                <div className="text-3xl font-bold">{emDias(diffDays(fertilProximo.de, ref))}</div>
              )}
              <div className="font-semibold">
                {ddmm(fertilProximo.de)} a {ddmm(fertilProximo.ate)} · ovulação ~{ddmm(fertilProximo.ovulacao)}
              </div>
            </div>
          </div>

          {/* a linha do ciclo, dia a dia */}
          <BarraCiclo r={r} />

          {/* como você tende a estar */}
          <div className={`space-y-1.5 rounded-xl p-4 ring-1 ${FASES[fase].claro}`}>
            <div className="text-sm font-bold">Como você tende a estar agora ({FASES[fase].nome.toLowerCase()})</div>
            <p className="text-sm">{FASES[fase].texto}</p>
            {porFase[fase]?.length > 0 && (
              <p className="text-sm">
                <b>No seu histórico, nessa fase você marcou:</b> {porFase[fase].slice(0, 4).map(([s, n]) => `${SINTOMAS.find((x) => x[0] === s)?.[1].toLowerCase()} (${n}x)`).join(', ')}.
              </p>
            )}
          </div>
        </>
      )}

      <RegistrarPeriodo form={periodo} setForm={setPeriodo} r={r} />

      <div className="grid items-start gap-4 md:grid-cols-[minmax(0,22rem)_1fr]">
        <Calendario mes={mes} setMes={setMes} dia={dia} setDia={setDia} r={r} />
        <PainelDia dia={dia} r={r} editar={(p) => setPeriodo(p)} />
      </div>

      {r.ms.length > 0 && <Historico r={r} porFase={porFase} />}

      <p className="text-xs text-slate-400">
        As previsões são estimativas pela média dos seus ciclos (ovulação ~14 dias antes da menstruação). Não servem como método para evitar gravidez.
      </p>
    </section>
  );
}

function BarraCiclo({ r }) {
  const n = Math.max(r.duracaoCiclo, r.diaDoCiclo);
  const dias = Array.from({ length: n }, (_, i) => i + 1);
  return (
    <div className="space-y-1">
      <div className="flex gap-[2px]">
        {dias.map((d) => {
          const f = d > r.duracaoCiclo ? 'menstrual' : faseDoDia(d, r.duracaoCiclo, r.duracaoMenstruacao);
          const hoje = d === r.diaDoCiclo;
          return (
            <div key={d} title={`Dia ${d}: ${FASES[f].nome}`} className={`relative h-3 flex-1 first:rounded-l-full last:rounded-r-full ${FASES[f].cor} ${d > r.duracaoCiclo ? 'opacity-40' : hoje ? '' : 'opacity-60'}`}>
              {hoje && <span className="absolute -top-1.5 left-1/2 h-6 w-1.5 -translate-x-1/2 rounded-full bg-ink ring-2 ring-white" />}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
        {['menstrual', 'folicular', 'fertil', 'lutea', 'tpm'].map((f) => (
          <span key={f} className="flex items-center gap-1">
            <span className={`h-2 w-2 rounded-full ${FASES[f].cor}`} />
            {FASES[f].nome}
          </span>
        ))}
        <span className="ml-auto">ciclo de ~{r.duracaoCiclo} dias</span>
      </div>
    </div>
  );
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function Calendario({ mes, setMes, dia, setDia, r }) {
  const { state } = useStore();
  const ref = today();
  const ciclo = state.ciclo || {};
  const primeiro = `${mes}-01`;
  const [a, m] = mes.split('-').map(Number);
  const nDias = new Date(a, m, 0).getDate();
  const vazio = weekday(primeiro);
  const mudar = (k) => {
    const d = new Date(a, m - 1 + k, 1);
    setMes(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };
  const ESTILO = {
    menstruou: 'bg-rose-500 text-white font-bold',
    prevista: 'bg-rose-100 text-rose-700 ring-1 ring-dashed ring-rose-300',
    fertil: 'bg-teal-100 text-teal-800',
    ovulacao: 'bg-teal-500 text-white font-bold',
  };
  return (
    <div className="w-full max-w-sm space-y-2">
      <div className="flex items-center justify-between">
        <button onClick={() => mudar(-1)} className="rounded-md px-2.5 py-1 text-lg text-slate-500 hover:bg-slate-100" aria-label="Mês anterior">
          ‹
        </button>
        <div className="font-semibold capitalize text-ink">
          {MESES[m - 1]} {a}
        </div>
        <button onClick={() => mudar(1)} className="rounded-md px-2.5 py-1 text-lg text-slate-500 hover:bg-slate-100" aria-label="Próximo mês">
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-400">
        {DIAS_LETRA.map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: vazio }, (_, i) => (
          <div key={`v${i}`} />
        ))}
        {Array.from({ length: nDias }, (_, i) => {
          const d = `${mes}-${String(i + 1).padStart(2, '0')}`;
          const marca = marcaDoDia(ciclo, r, d);
          const temSintoma = (ciclo.sintomas || {})[d]?.length;
          return (
            <button
              key={d}
              onClick={() => setDia(d)}
              className={`relative aspect-square rounded-full text-sm transition ${marca ? ESTILO[marca] : 'text-slate-700 hover:bg-slate-100'} ${d === dia ? 'ring-2 ring-ink ring-offset-1' : ''} ${d === ref && d !== dia ? 'ring-2 ring-violet-400' : ''}`}
            >
              {i + 1}
              {temSintoma ? <span className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-violet-500" /> : null}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-rose-500" />menstruação</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-rose-100 ring-1 ring-rose-300" />prevista</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-teal-100" />fértil</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-teal-500" />ovulação</span>
        <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-violet-500" />sintoma anotado</span>
      </div>
    </div>
  );
}

// registrar a menstruação por período: quando começou e quando parou (os dias do meio a central preenche)
function RegistrarPeriodo({ form, setForm, r }) {
  const { salvarPeriodo, apagarPeriodo, pararPeriodo } = useStore();
  const ref = today();
  const ontem = addDays(ref, -1);
  const atual = r.ms.find((m) => m.emAndamento);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  if (!form) {
    if (atual) {
      const n = diffDays(ref, atual.inicio) + 1;
      return (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-rose-50 p-3 ring-1 ring-rose-200">
          <div className="min-w-[200px] flex-1 text-sm text-rose-900">
            🩸 <b>Menstruada desde {ddmm(atual.inicio)}</b> (dia {n}). Quando parar, me avisa aqui:
          </div>
          <button onClick={() => pararPeriodo(ref)} className="rounded-md bg-rose-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-rose-600">
            Parou hoje
          </button>
          {ontem >= atual.inicio && (
            <button onClick={() => pararPeriodo(ontem)} className="rounded-md bg-white px-3 py-1.5 text-sm font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100">
              Parou ontem
            </button>
          )}
          <button onClick={() => setForm({ inicio: atual.inicio, fim: '', antes: atual })} className="rounded-md px-3 py-1.5 text-sm font-semibold text-rose-700 hover:bg-rose-100">
            Outro dia / editar
          </button>
        </div>
      );
    }
    return (
      <button onClick={() => setForm({ inicio: ref, fim: '', antes: null })} className="rounded-md bg-rose-500 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-600">
        🩸 Registrar menstruação
      </button>
    );
  }

  const erro = !form.inicio
    ? 'Informe quando começou.'
    : form.inicio > ref
      ? 'O início não pode ser no futuro.'
      : form.fim && form.fim < form.inicio
        ? 'O fim não pode ser antes do início.'
        : form.fim && form.fim > ref
          ? 'O fim não pode ser no futuro: se ainda não parou, deixe em branco.'
          : form.fim && diffDays(form.fim, form.inicio) > 14
            ? 'Mais de 15 dias? Confira as datas.'
            : null;
  const salvar = (e) => {
    e.preventDefault();
    if (erro) return;
    salvarPeriodo({ inicio: form.inicio, fim: form.fim || null, antes: form.antes });
    setForm(null);
  };
  const dur = form.inicio && form.fim && form.fim >= form.inicio ? diffDays(form.fim, form.inicio) + 1 : null;

  return (
    <form onSubmit={salvar} className="space-y-3 rounded-xl bg-rose-50 p-4 ring-1 ring-rose-200">
      <div className="text-sm font-bold text-rose-900">🩸 {form.antes ? 'Editar menstruação' : 'Registrar menstruação'}</div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span className="block text-xs font-semibold text-rose-900">Começou em</span>
          <input type="date" max={ref} className="rounded-xl border border-rose-200 bg-white px-3 py-2" value={form.inicio} onChange={(e) => set('inicio')(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className="block text-xs font-semibold text-rose-900">Parou em</span>
          <input type="date" max={ref} min={form.inicio} className="rounded-xl border border-rose-200 bg-white px-3 py-2" value={form.fim} onChange={(e) => set('fim')(e.target.value)} />
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm text-rose-900">
          <input type="checkbox" checked={!form.fim} onChange={(e) => setForm((f) => ({ ...f, fim: e.target.checked ? '' : f.inicio }))} />
          Ainda estou menstruada
        </label>
      </div>
      <p className="text-xs text-rose-800">
        {erro
          ? erro
          : dur
            ? `${ddmm(form.inicio)} a ${ddmm(form.fim)}: ${dur} ${dur === 1 ? 'dia' : 'dias'}. Depois, se quiser, ajuste o fluxo de cada dia no calendário.`
            : `Começou ${ddmm(form.inicio)} e ainda não parou: a central conta os dias e, quando parar, é só tocar em "Parou hoje".`}
      </p>
      <div className="flex flex-wrap gap-2">
        <button disabled={!!erro} className="rounded-md bg-rose-500 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-600 disabled:opacity-40">
          Salvar
        </button>
        <button type="button" onClick={() => setForm(null)} className="rounded-md px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-white">
          Cancelar
        </button>
        {form.antes && (
          <button
            type="button"
            onClick={() => {
              if (!confirm(`Apagar a menstruação de ${ddmm(form.antes.inicio)} a ${ddmm(form.antes.fim)}?`)) return;
              apagarPeriodo(form.antes);
              setForm(null);
            }}
            className="ml-auto rounded-md px-3 py-2 text-sm font-semibold text-slate-400 hover:text-rose-600"
          >
            Apagar
          </button>
        )}
      </div>
    </form>
  );
}

function PainelDia({ dia, r, editar }) {
  const { state, setMenstruacao, toggleSintoma } = useStore();
  const ciclo = state.ciclo || {};
  const ref = today();
  const periodo = periodoDoDia(r.ms, dia);
  const fluxo = periodo ? diasMenstruados(ciclo, ref)[dia] || 'medio' : null;
  const sintomas = (ciclo.sintomas || {})[dia] || [];
  return (
    <div className="space-y-3 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
      <div className="font-semibold text-ink">
        {dia === ref ? 'Hoje' : `${DIAS[weekday(dia)]}`}, {ddmm(dia)}
      </div>
      <div className="space-y-1.5">
        <div className="text-xs font-semibold uppercase tracking-wide text-rose-600">Menstruação</div>
        {periodo ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm text-rose-900">
              <span>
                🩸 {periodo.emAndamento ? `Desde ${ddmm(periodo.inicio)} (ainda não parou)` : `De ${ddmm(periodo.inicio)} a ${ddmm(periodo.fim)}`} · dia {diffDays(dia, periodo.inicio) + 1}
              </span>
              <button onClick={() => editar({ inicio: periodo.inicio, fim: periodo.emAndamento ? '' : periodo.fim, antes: periodo })} className="rounded-md px-2 py-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-white">
                Editar datas
              </button>
            </div>
            <div className="text-xs text-slate-500">Fluxo neste dia:</div>
            <div className="flex flex-wrap gap-1.5">
              {FLUXOS.map(([v, l]) => (
                <button key={v} onClick={() => setMenstruacao(dia, v)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ${fluxo === v ? 'bg-rose-500 text-white ring-rose-500' : 'bg-white text-rose-700 ring-rose-200'}`}>
                  {'💧'.repeat(FLUXOS.findIndex((f) => f[0] === v) + 1)} {l}
                </button>
              ))}
            </div>
          </>
        ) : dia <= ref ? (
          <button onClick={() => editar({ inicio: dia, fim: '', antes: null })} className="rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50">
            🩸 Começou neste dia
          </button>
        ) : (
          <p className="text-sm text-slate-500">Dia futuro.</p>
        )}
      </div>
      <div className="space-y-1.5">
        <div className="text-xs font-semibold uppercase tracking-wide text-violet-700">Como você está</div>
        <div className="flex flex-wrap gap-1.5">
          {SINTOMAS.map(([v, l]) => (
            <button key={v} onClick={() => toggleSintoma(dia, v)} className={`rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${sintomas.includes(v) ? 'bg-violet-600 text-white ring-violet-600' : 'bg-white text-slate-600 ring-slate-200'}`}>
              {l}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Historico({ r }) {
  const ultimas = r.ms.slice(-6).reverse();
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Seu histórico</h3>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
          <div className="text-2xl font-bold text-ink">{r.duracaoCiclo}</div>
          <div className="text-xs text-slate-500">dias de ciclo (média){!r.intervalos.length && ' · padrão até ter 2 meses'}</div>
        </div>
        <div className="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
          <div className="text-2xl font-bold text-ink">{r.duracaoMenstruacao}</div>
          <div className="text-xs text-slate-500">dias de menstruação</div>
        </div>
        <div className="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
          <div className="text-2xl font-bold text-ink">{r.variacao == null ? '—' : `±${Math.ceil(r.variacao / 2)}`}</div>
          <div className="text-xs text-slate-500">{r.variacao == null ? 'regularidade (precisa de 3 meses)' : r.variacao <= 7 ? 'dias de variação: regular' : 'dias de variação: irregular'}</div>
        </div>
      </div>
      <div className="space-y-1">
        {ultimas.map((m, i) => {
          const prox = r.ms[r.ms.indexOf(m) + 1];
          return (
            <div key={m.inicio} className="flex items-center justify-between rounded-md px-3 py-1.5 text-sm odd:bg-slate-50">
              <span className="text-slate-700">
                {ddmm(m.inicio)} a {ddmm(m.fim)} · {m.duracao} {m.duracao === 1 ? 'dia' : 'dias'}
              </span>
              <span className="text-xs text-slate-500">{prox ? `ciclo de ${diffDays(prox.inicio, m.inicio)} dias` : i === 0 ? 'ciclo atual' : ''}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
