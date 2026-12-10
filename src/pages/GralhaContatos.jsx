// Uniformes › Contatos: CRM de follow-up (leads da prospecção + quem já comprou).
// Enviar abre o WhatsApp/e-mail com o texto pronto; ela confere e aperta enviar. A central anota e agenda o próximo passo.
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { brl } from '../lib/gralha';
import { fmtCurto, today, addDays, relativo } from '../lib/dates';
import { ETAPAS, NICHOS, ORIGENS, etapaDe, nichoDe, modelosDe, preencher, linkWhats, linkEmail, linkInsta, listarContatos, aposEnvio, atrasado } from '../lib/crm';
import { Empty, inputBase, Segmented } from '../components/ui';

const semAcento = (s = '') => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const dia = (d) => (d ? fmtCurto(d).replace(/^[^,]+, /, '') : '');

export const contatosPraHoje = (state) => listarContatos(state).filter((c) => atrasado(c) && !['sem_interesse'].includes(c.etapa)).length;

export default function Contatos({ onOrcamento }) {
  const { state, setContato } = useStore();
  const [aba, setAba] = useState('hoje');
  const [aberto, setAberto] = useState(null);
  const [busca, setBusca] = useState('');
  const todos = useMemo(() => listarContatos(state), [state]);
  const c = aberto && todos.find((x) => x.id === aberto);

  if (c) return <Ficha c={c} onVoltar={() => setAberto(null)} onOrcamento={onOrcamento} />;

  const novoLead = () => {
    const id = `l:${crypto.randomUUID().slice(0, 8)}`;
    setContato(id, { tipo: 'lead', nome: '', etapa: 'novo', nicho: '', origem: '', proximo: today(), criadoEm: today(), historico: [] });
    setAberto(id);
  };

  const ativos = todos.filter((x) => x.etapa !== 'sem_interesse');
  const hoje = ativos.filter(atrasado).sort((a, b) => a.proximo.localeCompare(b.proximo));
  const semana = ativos.filter((x) => x.proximo && x.proximo > today() && x.proximo <= addDays(today(), 7)).sort((a, b) => a.proximo.localeCompare(b.proximo));
  const leads = todos.filter((x) => x.tipo === 'lead');
  const clientes = todos.filter((x) => x.tipo === 'cliente');
  const q = semAcento(busca.trim());
  const bate = (x) => !q || semAcento(`${x.nome} ${x.contato || ''} ${x.cidade || ''} ${nichoDe(x.nicho).label}`).includes(q);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ['Pra hoje', hoje.length, 'text-rose-600'],
          ['Próximos 7 dias', semana.length, 'text-slate-800'],
          ['Leads', leads.filter((x) => !['sem_interesse', 'cliente'].includes(x.etapa)).length, 'text-slate-800'],
          ['Clientes', clientes.length, 'text-emerald-600'],
        ].map(([r, v, cor]) => (
          <div key={r} className="rounded-lg bg-white px-4 py-3 shadow-sm ring-1 ring-slate-200">
            <div className="text-xs text-slate-500">{r}</div>
            <div className={`text-2xl font-extrabold ${cor}`}>{v}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          value={aba}
          onChange={setAba}
          options={[
            ['hoje', `Pra fazer${hoje.length ? ` (${hoje.length})` : ''}`],
            ['leads', 'Leads'],
            ['clientes', 'Clientes'],
            ['modelos', 'Mensagens'],
          ]}
        />
        <button onClick={novoLead} className="rounded-lg bg-sky-500 px-3 py-2 text-sm font-bold text-white hover:bg-sky-600 sm:ml-auto">
          + Novo lead
        </button>
      </div>

      {aba === 'hoje' && (
        <>
          {!hoje.length && !semana.length && <Empty>Nenhum follow-up pra agora. Cadastre leads novos ou espere os clientes chegarem na data.</Empty>}
          {hoje.length > 0 && <Lista titulo="Pra hoje" itens={hoje} onAbrir={setAberto} />}
          {semana.length > 0 && <Lista titulo="Próximos 7 dias" itens={semana} onAbrir={setAberto} apagado />}
        </>
      )}

      {aba === 'leads' && (
        <>
          <input className={`${inputBase} w-full sm:w-64`} placeholder="Buscar nome, cidade, nicho…" value={busca} onChange={(e) => setBusca(e.target.value)} />
          {!leads.length && <Empty>Nenhum lead ainda. Toque em "+ Novo lead" para cadastrar professores, grupos de corrida, academias, empresas…</Empty>}
          {ETAPAS.filter((e) => e.id !== 'cliente' || leads.some((x) => x.etapa === 'cliente')).map((e) => {
            const daEtapa = leads.filter((x) => x.etapa === e.id && bate(x)).sort((a, b) => (a.proximo || '9').localeCompare(b.proximo || '9'));
            return daEtapa.length ? <Lista key={e.id} titulo={`${e.label} (${daEtapa.length})`} itens={daEtapa} onAbrir={setAberto} /> : null;
          })}
        </>
      )}

      {aba === 'clientes' && (
        <>
          <input className={`${inputBase} w-full sm:w-64`} placeholder="Buscar cliente…" value={busca} onChange={(e) => setBusca(e.target.value)} />
          {!clientes.length ? (
            <Empty>Os clientes aparecem aqui quando um pedido é fechado.</Empty>
          ) : (
            <Lista titulo="Quem já comprou" itens={clientes.filter(bate).sort((a, b) => (a.proximo || '9').localeCompare(b.proximo || '9'))} onAbrir={setAberto} />
          )}
        </>
      )}

      {aba === 'modelos' && <Modelos />}
    </div>
  );
}

function Lista({ titulo, itens, onAbrir, apagado }) {
  const { state } = useStore();
  const modelos = modelosDe(state);
  return (
    <section className={apagado ? 'opacity-80' : ''}>
      <h3 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">{titulo}</h3>
      <div className="divide-y divide-slate-100 overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-slate-200">
        {itens.map((x) => {
          const e = etapaDe(x.etapa);
          const ult = (x.historico || []).at(-1);
          const m = modelos.find((y) => y.id === x.modeloSugerido);
          return (
            <button key={x.id} onClick={() => onAbrir(x.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate font-semibold text-slate-800">{x.nome || 'Lead sem nome'}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${e.cor}`}>{e.label}</span>
                </span>
                <span className="block truncate text-xs text-slate-400">
                  {[x.nicho && nichoDe(x.nicho).label, x.cidade, x.tipo === 'cliente' && x.comprado ? `comprou ${brl(x.comprado)}` : '', ult ? `último contato ${dia(ult.data)}` : 'nunca contatado'].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="shrink-0 text-right text-xs">
                {x.proximo ? <span className={`block font-bold ${atrasado(x) ? 'text-rose-600' : 'text-slate-500'}`}>{x.proximo < today() ? `atrasado (${dia(x.proximo)})` : x.proximo === today() ? 'hoje' : dia(x.proximo)}</span> : <span className="block text-slate-300">sem data</span>}
                {m && x.etapa !== 'sem_interesse' && <span className="block text-slate-400">{m.nome.replace(/ \(.*\)/, '')}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Campo({ rotulo, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-slate-500">{rotulo}</span>
      {children}
    </label>
  );
}

function Ficha({ c, onVoltar, onOrcamento }) {
  const { state, setContato } = useStore();
  const modelos = modelosDe(state).filter((m) => m.para === c.tipo);
  const [modelo, setModelo] = useState(c.modeloSugerido || modelos[0].id);
  const base = modelos.find((m) => m.id === modelo) || modelos[0];
  const [texto, setTexto] = useState(() => preencher(base.texto, c));
  const [feito, setFeito] = useState('');
  // ao trocar de modelo (ou mudar nome/nicho/ocasião), o texto é refeito
  useEffect(() => setTexto(preencher(base.texto, c)), [base.texto, c.nome, c.contato, c.nicho, c.ocasiao]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch) => setContato(c.id, patch);
  const ehLead = c.tipo === 'lead';
  const voltar = () => {
    if (ehLead && !c.nome?.trim() && !c.telefone && !(c.historico || []).length) setContato(c.id, null); // lead criado e deixado em branco
    onVoltar();
  };
  const registrar = (canal) => {
    set(aposEnvio(c, modelo, canal));
    setFeito(canal);
    setTimeout(() => setFeito(''), 2500);
  };
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      try {
        prompt('Copie a mensagem:', texto);
      } catch {
        /* navegador sem prompt */
      }
    }
  };
  const whats = linkWhats(c.telefone, texto);
  const email = linkEmail(c.email, texto);
  const insta = linkInsta(c.instagram);
  const btn = 'rounded-lg px-3 py-2 text-sm font-bold';

  return (
    <div className="space-y-4">
      <button onClick={voltar} className="text-sm font-semibold text-sky-600">
        ← Contatos
      </button>

      <section className="space-y-4 rounded-lg bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-xl font-extrabold text-slate-800">{c.nome || 'Novo lead'}</h2>
            <p className="text-sm text-slate-500">
              {c.tipo === 'cliente' ? `Cliente · comprou ${brl(c.comprado || 0)}${c.ultimaCompra ? ` · última compra ${dia(c.ultimaCompra)}` : ''}` : `Lead${c.criadoEm ? ` desde ${dia(c.criadoEm)}` : ''}`}
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-xs font-semibold text-slate-500">Próximo contato</span>
            <input type="date" className={`${inputBase} w-auto`} value={c.proximo || ''} onChange={(e) => set({ proximo: e.target.value || null })} />
          </label>
        </div>

        {ehLead && (
          <div className="flex flex-wrap gap-1.5">
            {ETAPAS.map((e) => (
              <button key={e.id} onClick={() => set({ etapa: e.id, ...(e.id === 'sem_interesse' ? { proximo: null } : {}) })} className={`rounded-full px-2.5 py-1 text-xs font-bold ring-1 ring-inset ${c.etapa === e.id ? `${e.cor} ring-transparent` : 'bg-white text-slate-400 ring-slate-200'}`}>
                {e.label}
              </button>
            ))}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {ehLead && (
            <Campo rotulo="Nome (empresa, grupo, academia…)">
              <input className={inputBase} value={c.nome || ''} onChange={(e) => set({ nome: e.target.value })} autoFocus={!c.nome} />
            </Campo>
          )}
          <Campo rotulo="Com quem falar (vai no 'Oii Fulana')">
            <input className={inputBase} value={c.contato || ''} placeholder={c.responsavel || 'primeiro nome da pessoa'} onChange={(e) => set({ contato: e.target.value })} />
          </Campo>
          <Campo rotulo="WhatsApp">
            <input className={inputBase} inputMode="tel" value={c.telefone || ''} placeholder="(44) 99999-9999" onChange={(e) => set({ telefone: e.target.value })} />
          </Campo>
          <Campo rotulo="E-mail">
            <input className={inputBase} type="email" value={c.email || ''} onChange={(e) => set({ email: e.target.value })} />
          </Campo>
          <Campo rotulo="Instagram">
            <input className={inputBase} value={c.instagram || ''} placeholder="@perfil" onChange={(e) => set({ instagram: e.target.value })} />
          </Campo>
          <Campo rotulo="Cidade">
            <input className={inputBase} value={c.cidade || ''} onChange={(e) => set({ cidade: e.target.value })} />
          </Campo>
          <Campo rotulo="Nicho">
            <select className={inputBase} value={c.nicho || ''} onChange={(e) => set({ nicho: e.target.value })}>
              <option value="">—</option>
              {NICHOS.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                  {n.forn ? ` (${n.forn === 'gl' ? 'GL' : 'Gralha'})` : ''}
                </option>
              ))}
            </select>
          </Campo>
          {ehLead ? (
            <Campo rotulo="De onde veio">
              <select className={inputBase} value={c.origem || ''} onChange={(e) => set({ origem: e.target.value })}>
                <option value="">—</option>
                {ORIGENS.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </Campo>
          ) : (
            <Campo rotulo="Próxima ocasião (calourada, temporada, evento…)">
              <input className={inputBase} value={c.ocasiao || ''} placeholder="a próxima temporada" onChange={(e) => set({ ocasiao: e.target.value })} />
            </Campo>
          )}
        </div>
        <Campo rotulo="Anotações">
          <textarea className={`${inputBase} min-h-[60px]`} value={c.notas || ''} onChange={(e) => set({ notas: e.target.value })} placeholder="O que conversaram, quantas peças, data do evento…" />
        </Campo>
        {c.nicho && nichoDe(c.nicho).forn && (
          <p className="text-xs text-slate-500">
            Para {nichoDe(c.nicho).label.toLowerCase()}, costuma compensar a <b>{nichoDe(c.nicho).forn === 'gl' ? 'GL (a partir de 40 peças, ou 25 no inverno)' : 'Gralha (lote pequeno e sublimação)'}</b>. Confira no comparador do orçamento.
          </p>
        )}
      </section>

      {c.etapa !== 'sem_interesse' && (
        <section className="space-y-3 rounded-lg bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h3 className="font-bold text-slate-800">Mandar mensagem</h3>
          <div className="flex flex-wrap gap-1.5">
            {modelos.map((m) => (
              <button key={m.id} onClick={() => setModelo(m.id)} className={`rounded-full px-2.5 py-1 text-xs font-bold ring-1 ring-inset ${modelo === m.id ? 'bg-sky-500 text-white ring-transparent' : 'bg-white text-slate-500 ring-slate-200'}`}>
                {m.nome}
                {m.id === c.modeloSugerido && ' ★'}
              </button>
            ))}
          </div>
          <textarea className={`${inputBase} min-h-[120px]`} value={texto} onChange={(e) => setTexto(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            {whats ? (
              <a href={whats} target="_blank" rel="noreferrer" onClick={() => registrar('whatsapp')} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}>
                Abrir no WhatsApp
              </a>
            ) : (
              <span className={`${btn} bg-slate-100 text-slate-400`}>WhatsApp: falta o número</span>
            )}
            {email && (
              <a href={email} onClick={() => registrar('email')} className={`${btn} bg-sky-600 text-white hover:bg-sky-700`}>
                Abrir e-mail
              </a>
            )}
            {insta && (
              <a href={insta} target="_blank" rel="noreferrer" onClick={() => (copiar(), registrar('instagram'))} className={`${btn} bg-pink-600 text-white hover:bg-pink-700`}>
                Copiar e abrir Instagram
              </a>
            )}
            <button onClick={() => (copiar(), registrar('copiado'))} className={`${btn} text-slate-600 ring-1 ring-slate-200`}>
              Copiar
            </button>
          </div>
          {feito ? (
            <p className="text-xs font-semibold text-emerald-600">✓ Anotado no histórico. Próximo contato: {c.proximo ? dia(c.proximo) : 'sem data'}.</p>
          ) : (
            <p className="text-xs text-slate-400">
              Ao tocar, a central anota o envio e agenda o próximo passo{ehLead ? ': lembrete em 5 dias; sem resposta de novo, descansa 60 dias.' : '.'} No Instagram, o texto vai copiado: é só colar na conversa.
            </p>
          )}
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        {ehLead && !['conversando', 'orcamento', 'cliente'].includes(c.etapa) && (
          <button onClick={() => set({ etapa: 'conversando', proximo: addDays(today(), 2) })} className={`${btn} bg-violet-500 text-white`}>
            Respondeu
          </button>
        )}
        <button onClick={() => onOrcamento(c)} className={`${btn} bg-sky-500 text-white`}>
          + Fazer orçamento
        </button>
        <button onClick={() => set({ proximo: addDays(today(), 3) })} className={`${btn} text-slate-600 ring-1 ring-slate-200`}>
          Adiar 3 dias
        </button>
        {ehLead && c.etapa !== 'sem_interesse' && (
          <button onClick={() => set({ etapa: 'sem_interesse', proximo: null })} className={`${btn} text-rose-600 ring-1 ring-rose-200`}>
            Sem interesse
          </button>
        )}
        {ehLead && (
          <button
            onClick={() => {
              if (confirm(`Apagar ${c.nome || 'este lead'}? Não dá pra desfazer.`)) {
                setContato(c.id, null);
                onVoltar();
              }
            }}
            className={`${btn} text-slate-400 hover:text-rose-600`}
          >
            Apagar lead
          </button>
        )}
      </div>

      {(c.historico || []).length > 0 && (
        <section className="rounded-lg bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h3 className="mb-2 font-bold text-slate-800">Histórico</h3>
          <ul className="space-y-1 text-sm text-slate-600">
            {[...c.historico].reverse().map((h, i) => (
              <li key={i}>
                <b>{dia(h.data)}</b> · {modelosDe(state).find((m) => m.id === h.modelo)?.nome || h.modelo} · {{ whatsapp: 'WhatsApp', email: 'e-mail', instagram: 'Instagram', copiado: 'copiado' }[h.canal] || h.canal}
                <span className="text-slate-400"> ({relativo(h.data)})</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Modelos() {
  const { state, setCrmModelo } = useStore();
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">
        Os textos que aparecem ao mandar mensagem. Use <b>{'{nome}'}</b> (primeiro nome de quem você fala), <b>{'{gancho}'}</b> (frase do nicho) e <b>{'{ocasiao}'}</b> (próxima ocasião do cliente).
      </p>
      {modelosDe(state).map((m) => (
        <section key={m.id} className="space-y-2 rounded-lg bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-800">
              {m.nome} <span className="text-xs font-normal text-slate-400">· {m.para === 'lead' ? 'leads' : 'quem já comprou'}</span>
            </h3>
            {state.crmModelos?.[m.id] && (
              <button onClick={() => setCrmModelo(m.id, '')} className="text-xs text-slate-400 hover:text-sky-600">
                voltar ao original
              </button>
            )}
          </div>
          <textarea className={`${inputBase} min-h-[90px]`} value={m.texto} onChange={(e) => setCrmModelo(m.id, e.target.value)} />
        </section>
      ))}
    </div>
  );
}
