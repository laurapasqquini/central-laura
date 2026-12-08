// RANKEN: tudo da liga num lugar só. Tarefas (com as do Hub), WhatsApp, Etapas, Plano, Lolis e Relatórios.
import { lazy, Suspense } from 'react';
import ListaDoDia from '../components/ListaDoDia';
// as abas menos usadas carregam só quando abertas
const Etapas = lazy(() => import('./Etapas'));
const Plano = lazy(() => import('./Plano'));
const Lolis = lazy(() => import('./Lolis'));
const Relatorios = lazy(() => import('./Relatorios'));
const WhatsApp = lazy(() => import('./WhatsApp'));
import Inadimplentes, { contaInadimplentes } from './Inadimplentes';
import { useStore } from '../lib/store';
import { totalWhats } from '../lib/whats';
import { AbasTopo } from '../components/ui';

export const SUBABAS_RANKEN = [
  { id: 'tarefas', label: 'Tarefas' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'inadimplentes', label: 'Inadimplentes' },
  { id: 'etapas', label: 'Etapas' },
  { id: 'plano', label: 'Plano' },
  { id: 'lolis', label: 'Lolis' },
  { id: 'relatorios', label: 'Relatórios' },
];

export default function Ranken({ sub = 'tarefas', setSub, go }) {
  const { state } = useStore();
  const whats = totalWhats(state) + state.tasks.filter((t) => t.whats && !t.done).length; // prometi + esperando resposta + tarefas da aba
  return (
    <div className="space-y-5">
      <AbasTopo area="ranken" titulo="Ranken" abas={SUBABAS_RANKEN.map((s) => ({ ...s, badge: s.id === 'whatsapp' ? whats : s.id === 'inadimplentes' ? contaInadimplentes(state) : 0 }))} valor={sub} onChange={setSub} />
      {sub === 'tarefas' && <ListaDoDia area="ranken" />}
      {sub === 'inadimplentes' && <Inadimplentes />}
      <Suspense fallback={<div className="py-16 text-center text-sm text-slate-400">Carregando…</div>}>
        {sub === 'whatsapp' && <WhatsApp />}
        {sub === 'etapas' && <Etapas go={go} />}
        {sub === 'plano' && <Plano go={go} />}
        {sub === 'lolis' && <Lolis go={go} />}
        {sub === 'relatorios' && <Relatorios go={go} />}
      </Suspense>
    </div>
  );
}
