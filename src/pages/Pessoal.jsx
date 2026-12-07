// Pessoal: tarefas pessoais, contas fixas, saúde (remédios e ciclo) e o financeiro (extratos do Nubank).
import { useState } from 'react';
import ListaDoDia from '../components/ListaDoDia';
import { ContasCard } from '../components/Contas';
import { AbasTopo } from '../components/ui';
import Financeiro from './Financeiro';
import Saude from './Saude';

export default function Pessoal() {
  const [aba, setAba] = useState('tarefas');
  return (
    <div className="space-y-6">
      <AbasTopo area="pessoal" titulo="Pessoal" abas={[{ id: 'tarefas', label: 'Tarefas e contas' }, { id: 'saude', label: 'Saúde' }, { id: 'financeiro', label: 'Financeiro' }]} valor={aba} onChange={setAba} />
      {aba === 'tarefas' ? (
        <>
          <ListaDoDia area="pessoal" />
          <ContasCard />
        </>
      ) : aba === 'saude' ? (
        <Saude />
      ) : (
        <Financeiro />
      )}
    </div>
  );
}
