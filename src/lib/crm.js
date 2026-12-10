// Uniformes › Contatos: um CRM simples de follow-up.
// Os dados dos contatos ficam no estado (state.crm), nunca no código. Aqui só regras e modelos de texto.
import { agruparClientes, dataFechamento } from './gralha';
import { addDays, diffDays, today } from './dates';

export const ETAPAS = [
  { id: 'novo', label: 'Novo', cor: 'bg-slate-100 text-slate-600' },
  { id: 'contatado', label: 'Contatado', cor: 'bg-sky-100 text-sky-700' },
  { id: 'conversando', label: 'Conversando', cor: 'bg-violet-100 text-violet-700' },
  { id: 'orcamento', label: 'Orçamento', cor: 'bg-amber-100 text-amber-700' },
  { id: 'cliente', label: 'Cliente', cor: 'bg-emerald-100 text-emerald-700' },
  { id: 'descansando', label: 'Descansando', cor: 'bg-slate-100 text-slate-500' },
  { id: 'sem_interesse', label: 'Sem interesse', cor: 'bg-rose-100 text-rose-600' },
];
export const etapaDe = (id) => ETAPAS.find((e) => e.id === id) || ETAPAS[0];

// nichos da estratégia 2027, com o gancho do primeiro contato e o fornecedor que costuma atender melhor
export const NICHOS = [
  { id: 'professores', label: 'Professores', gancho: 'camiseta personalizada pros seus alunos', forn: 'gralha' },
  { id: 'corrida', label: 'Grupo de corrida', gancho: 'camiseta pro grupo de corrida', forn: 'gralha' },
  { id: 'fitness', label: 'Academia / evento fitness', gancho: 'regata, top e abadá pros eventos', forn: 'gralha' },
  { id: 'universitario', label: 'Atlética / universitário', gancho: 'uniforme pra atlética e pros eventos', forn: 'gralha' },
  { id: 'time', label: 'Time', gancho: 'uniforme completo do time, com goleiro', forn: 'gralha' },
  { id: 'saude', label: 'Saúde (clínicas)', gancho: 'scrub e uniforme pra equipe da clínica', forn: 'gralha' },
  { id: 'turma', label: 'Terceirão / formatura', gancho: 'moletom e jaqueta da turma', forn: 'gl' },
  { id: 'empresa', label: 'Empresa', gancho: 'polo e camiseta com o logo pra equipe', forn: 'gl' },
  { id: 'agro', label: 'Agro', gancho: 'camisa, polo e jaqueta com o logo pra equipe', forn: 'gl' },
  { id: 'pesca', label: 'Pesca / outdoor', gancho: 'camiseta UV com proteção solar pro grupo', forn: 'gl' },
  { id: 'comercio', label: 'Comércio (salão, café…)', gancho: 'camiseta e avental pra equipe', forn: 'gralha' },
  { id: 'outro', label: 'Outro', gancho: 'uniformes personalizados', forn: '' },
];
export const nichoDe = (id) => NICHOS.find((n) => n.id === id) || NICHOS.at(-1);
export const ORIGENS = ['Instagram', 'Indicação', 'WhatsApp', 'Google', 'Evento', 'Já conhecia', 'Outro'];

// modelos de mensagem (ela pode editar; a edição fica em state.crmModelos)
export const MODELOS = [
  {
    id: 'L1',
    para: 'lead',
    nome: 'Primeiro contato',
    texto: 'Oii {nome}, tudo bem? Aqui é a Laura, trabalho com uniformes personalizados e vi que vocês podem precisar de {gancho}. Eu cuido de tudo: layout, orçamento e produção. Posso te mandar o catálogo com uma ideia de preço?',
  },
  {
    id: 'L2',
    para: 'lead',
    nome: 'Lembrete (5 dias depois)',
    texto: 'Oii {nome}, tudo bem? Passando só pra ver se você viu minha mensagem sobre os uniformes. Se fizer sentido agora ou mais pra frente, me avisa que eu te mando o catálogo.',
  },
  {
    id: 'A',
    para: 'cliente',
    nome: 'A · Pós-entrega',
    texto: 'Oii {nome}, tudo bem? Passando pra saber se o uniforme chegou certinho e se o pessoal gostou. Se puder me mandar uma foto da galera usando, agradeço! E se você conhece algum time, turma ou empresa precisando de uniforme, me passa o contato que eu faço o orçamento.',
  },
  {
    id: 'B',
    para: 'cliente',
    nome: 'B · Novo ciclo',
    texto: 'Oii {nome}, tudo bem? Estou fechando os pedidos do começo de 2027 e lembrei de vocês. Vão precisar de reposição de peças ou uniforme novo pra {ocasiao}? A produção leva de 30 a 45 dias, então o ideal é fechar com antecedência. Se quiser, já te mando uma prévia do layout.',
  },
  {
    id: 'C',
    para: 'cliente',
    nome: 'C · Agenda de eventos',
    texto: 'Oii {nome}, tudo bem? Vocês já têm a agenda de eventos de 2027? Me passa as datas que eu te retorno com o prazo de cada pedido, assim nada fica em cima da hora.',
  },
];
export const modelosDe = (state) => MODELOS.map((m) => ({ ...m, texto: state.crmModelos?.[m.id] || m.texto }));

export const primeiroNome = (nome = '') => String(nome).trim().split(/\s+/)[0] || '';
export function preencher(texto, c) {
  // só nome de pessoa: o "com quem falar" ou o responsável do contrato; sem isso fica "Oii, tudo bem?"
  const nome = primeiroNome(c.contato || c.responsavel);
  return texto
    .replace(/ ?\{nome\}/g, nome ? ` ${nome}` : '')
    .replace(/\{gancho\}/g, nichoDe(c.nicho).gancho)
    .replace(/\{ocasiao\}/g, c.ocasiao || 'a próxima temporada');
}

const soDigitos = (t) => String(t || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
export const linkWhats = (tel, texto) => {
  const d = soDigitos(tel);
  return d.length >= 10 ? `https://wa.me/55${d}${texto ? `?text=${encodeURIComponent(texto)}` : ''}` : null;
};
export const linkEmail = (email, texto) =>
  /\S+@\S+\.\S+/.test(email || '') ? `mailto:${email.trim()}?subject=${encodeURIComponent('Uniformes personalizados')}&body=${encodeURIComponent(texto || '')}` : null;
export const linkInsta = (user) => {
  const u = String(user || '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/.*$/, '');
  return u ? `https://ig.me/m/${u}` : null;
};

// quando o cliente foi entregue (ou uma estimativa: fechamento + 45 dias)
function entregaDe(p) {
  if (p.pos?.entregue) return p.pos.entregue;
  const f = dataFechamento(p);
  return f ? addDays(f, 45) : null;
}

// próximo passo sugerido para quem já comprou (regras da estratégia 2027):
// A uma semana depois da entrega; B entre 60 e 90 dias depois; depois, a central já cria "Oferecer de novo" em 330 dias.
function sugestaoCliente(ultimo, historico) {
  const ent = entregaDe(ultimo);
  if (!ent) return { modelo: 'C', proximo: today() };
  const enviados = new Set((historico || []).filter((h) => h.data >= ent).map((h) => h.modelo));
  const dias = diffDays(today(), ent);
  if (!enviados.has('A') && !enviados.has('B') && dias < 60) return { modelo: 'A', proximo: addDays(ent, 7) };
  if (!enviados.has('B')) return { modelo: 'B', proximo: dias < 75 ? addDays(ent, 75) : today() };
  return { modelo: 'C', proximo: null };
}

// junta: leads cadastrados + clientes que já fecharam (tirados dos pedidos), com o que ela anotou sobre cada um
export function listarContatos(state) {
  const crm = state.crm || {};
  const out = [];
  for (const g of agruparClientes(state.pedidos || [])) {
    if (!g.fechados.length) continue;
    const id = `c:${g.id}`;
    const salvo = crm[id] || {};
    const ultimo = g.fechados[0];
    const sug = sugestaoCliente(ultimo, salvo.historico);
    out.push({
      tipo: 'cliente',
      etapa: 'cliente',
      nicho: '',
      ...salvo,
      id,
      grupoId: g.id,
      nome: g.nome,
      telefone: salvo.telefone || g.telefone,
      cidade: salvo.cidade || g.cidade,
      responsavel: g.fechados.map((p) => p.contrato?.cliente?.nome).find(Boolean) || '',
      comprado: g.comprado,
      ultimaCompra: g.ultimaCompra,
      modeloSugerido: salvo.modeloFixo || sug.modelo,
      proximo: salvo.proximo !== undefined ? salvo.proximo : sug.proximo,
    });
  }
  for (const [id, c] of Object.entries(crm)) if (c.tipo === 'lead' && !c.apagado) out.push({ ...c, id, modeloSugerido: (c.historico || []).length ? 'L2' : 'L1' });
  return out;
}

// depois de mandar uma mensagem: anota no histórico e agenda o próximo passo
export function aposEnvio(c, modelo, canal) {
  const historico = [...(c.historico || []), { data: today(), modelo, canal }];
  if (c.tipo === 'cliente') {
    // A → B daqui a ~2 meses; B/C → sem data (a tarefa "Oferecer de novo" cuida da recompra)
    return { historico, proximo: modelo === 'A' ? addDays(today(), 60) : null, modeloFixo: modelo === 'A' ? 'B' : null };
  }
  const mensagensSemResposta = c.etapa === 'conversando' || c.etapa === 'orcamento' ? 0 : historico.filter((h) => h.modelo === 'L1' || h.modelo === 'L2').length;
  if (c.etapa === 'conversando' || c.etapa === 'orcamento') return { historico, proximo: addDays(today(), 3) };
  // 1ª mensagem: lembrete em 5 dias. 2ª sem resposta: descansa 60 dias.
  return mensagensSemResposta >= 2 ? { historico, etapa: 'descansando', proximo: addDays(today(), 60) } : { historico, etapa: 'contatado', proximo: addDays(today(), 5) };
}

export const atrasado = (c) => c.proximo && c.proximo <= today();
