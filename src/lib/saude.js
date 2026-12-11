// Saúde (Pessoal): remédios do dia e o ciclo menstrual.
// Os dados ficam só no estado da Laura (Supabase, com login); aqui no código não vai nada pessoal.
import { addDays, diffDays, weekday, today } from './dates.js';

// ---- Remédios
// state.remedios = [{ id, nome, dose, horarios: ['HH:MM', …], modo: 'diario' | 'dias' | 'semana', dias: [0-6], vezes, inicio, fim, ativo }]
//   (cadastros antigos têm só "horario": um horário)
// state.remediosTomados = { 'AAAA-MM-DD|id': 'HH:MM' } (1 dose por dia) ou 'AAAA-MM-DD|id@HH:MM' (várias doses no dia)
export const horariosDe = (r) => (r.horarios?.length ? [...r.horarios].sort() : [r.horario || '']);
export const chaveTomado = (date, id, hora, r) => (r && horariosDe(r).length > 1 ? `${date}|${id}@${hora}` : `${date}|${id}`);
// tomou pelo menos uma dose nesse dia
export const tomouNoDia = (state, r, date) => horariosDe(r).some((h) => (state.remediosTomados || {})[chaveTomado(date, r.id, h, r)]);
const segundaDa = (date) => addDays(date, -((weekday(date) + 6) % 7));

// quantas vezes já tomou na semana (segunda a domingo) desse dia
export function tomadosNaSemana(state, r, date) {
  const seg = segundaDa(date);
  let n = 0;
  for (let i = 0; i < 7; i++) if (tomouNoDia(state, r, addDays(seg, i))) n++;
  return n;
}

// o remédio é para hoje? "X vezes por semana" aparece todo dia até completar as vezes da semana
export function remedioNoDia(state, r, date) {
  if (r.ativo === false) return false;
  if (r.inicio && date < r.inicio) return false;
  if (r.fim && date > r.fim) return false;
  if (r.modo === 'dias') return (r.dias || []).includes(weekday(date));
  if (r.modo === 'semana') {
    if (tomouNoDia(state, r, date)) return true;
    return tomadosNaSemana(state, r, date) < (Number(r.vezes) || 1);
  }
  return true; // diário
}

// uma linha por dose do dia (o antibiótico de 12 em 12h aparece 2 vezes: 06:00 e 18:00)
// tratamento com número de doses (ex.: antibiótico, 14 comprimidos): a partir da 1ª dose, quando cai a última
export function ultimaDose(inicio, inicioHora, horarios, total) {
  const hs = [...horarios].filter(Boolean).sort();
  if (!inicio || !hs.length || !(total > 0)) return null;
  let n = 0;
  for (let d = inicio, i = 0; i < 400; d = addDays(d, 1), i++)
    for (const h of hs) {
      if (d === inicio && inicioHora && h < inicioHora) continue;
      if (++n === Number(total)) return { fim: d, fimHora: h };
    }
  return null;
}

export function remediosDoDia(state, date = today()) {
  return (state.remedios || [])
    .filter((r) => remedioNoDia(state, r, date))
    .flatMap((r) => {
      const todos = horariosDe(r);
      // 1º dia: só a partir da hora da 1ª dose; último dia: só até a hora da última dose
      const hs = todos.filter((h) => !(h && date === r.inicio && r.inicioHora && h < r.inicioHora) && !(h && date === r.fim && r.fimHora && h > r.fimHora));
      return hs.map((h) => {
        const chave = chaveTomado(date, r.id, h, r);
        return { ...r, hora: h, dose_n: todos.length > 1 ? `${todos.indexOf(h) + 1}ª de ${todos.length}` : '', chave, tomado: (state.remediosTomados || {})[chave] || null };
      });
    })
    .sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99'));
}

// "de 12 em 12 horas" a partir do 1º horário: 06:00 → ['06:00', '18:00']
export function horariosACada(primeiro, horas) {
  const [h, m] = (primeiro || '08:00').split(':').map(Number);
  const n = Math.max(1, Math.floor(24 / horas));
  return Array.from({ length: n }, (_, i) => `${String((h + i * horas) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`).sort();
}

export const DIAS_LETRA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
export const DIAS_NOME = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export function descreverFrequencia(r) {
  if (r.modo === 'dias') return (r.dias || []).length ? [...r.dias].sort().map((d) => DIAS_NOME[d]).join(', ') : 'sem dia escolhido';
  if (r.modo === 'semana') return `${r.vezes || 1}x por semana`;
  return 'todo dia';
}

// ---- Ciclo menstrual
// state.ciclo = { dias: { 'AAAA-MM-DD': 'leve' | 'medio' | 'intenso' }, sintomas: { 'AAAA-MM-DD': ['colica', …] } }
export const SINTOMAS = [
  ['colica', 'Cólica'],
  ['cabeca', 'Dor de cabeça'],
  ['inchaco', 'Inchaço'],
  ['seios', 'Seios sensíveis'],
  ['acne', 'Espinhas'],
  ['cansaco', 'Cansaço'],
  ['sono', 'Sono ruim'],
  ['fome', 'Mais fome'],
  ['triste', 'Pra baixo'],
  ['irritada', 'Irritada'],
  ['ansiosa', 'Ansiosa'],
  ['sensivel', 'Sensível'],
  ['energia', 'Com energia'],
  ['libido', 'Libido alta'],
  ['bem', 'Me sentindo bem'],
];
export const FLUXOS = [
  ['leve', 'Leve'],
  ['medio', 'Médio'],
  ['intenso', 'Intenso'],
];

const PADRAO_CICLO = 28;
const PADRAO_MENSTRUACAO = 5;
const media = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

// os dias de menstruação: os registrados + a que está em andamento (do início até hoje, no máx. 10 dias)
export function diasMenstruados(ciclo = {}, ref = today()) {
  const dias = { ...(ciclo.dias || {}) };
  const ini = ciclo.emAndamento;
  if (ini && ini <= ref) for (let d = ini; d <= ref && diffDays(d, ini) < 10; d = addDays(d, 1)) dias[d] = dias[d] || 'medio';
  return dias;
}

// as menstruações registradas: cada sequência de dias marcados (com até 1 dia de folga no meio) é uma
export function menstruacoes(ciclo = {}, ref = today()) {
  const dias = Object.keys(diasMenstruados(ciclo, ref)).sort();
  const out = [];
  for (const d of dias) {
    const ult = out.at(-1);
    if (ult && diffDays(d, ult.fim) <= 2) ult.fim = d;
    else out.push({ inicio: d, fim: d });
  }
  return out.map((m) => ({ ...m, duracao: diffDays(m.fim, m.inicio) + 1, emAndamento: !!ciclo.emAndamento && m.inicio <= ciclo.emAndamento && m.fim >= ciclo.emAndamento }));
}
// a menstruação (período) que contém o dia, se houver
export const periodoDoDia = (ms, date) => ms.find((m) => date >= m.inicio && date <= m.fim) || null;

// média dos últimos ciclos (ignora intervalos fora do normal, como um mês sem registro)
export function resumoCiclo(ciclo = {}, ref = today()) {
  const ms = menstruacoes(ciclo, ref);
  const intervalos = ms.slice(1).map((m, i) => diffDays(m.inicio, ms[i].inicio)).filter((n) => n >= 18 && n <= 45);
  const duracaoCiclo = media(intervalos.slice(-6)) || PADRAO_CICLO;
  const duracaoMenstruacao = media(ms.filter((m) => m.fim < ref || ms.at(-1) !== m).map((m) => m.duracao).slice(-6)) || PADRAO_MENSTRUACAO;
  const variacao = intervalos.length >= 2 ? Math.max(...intervalos.slice(-6)) - Math.min(...intervalos.slice(-6)) : null;
  const ultima = ms.filter((m) => m.inicio <= ref).at(-1) || null;
  if (!ultima) return { ms, intervalos, duracaoCiclo, duracaoMenstruacao, variacao, ultima: null };
  // se a data prevista já passou sem registro, a previsão anda de ciclo em ciclo
  let proxima = addDays(ultima.inicio, duracaoCiclo);
  const atrasada = proxima <= ref && diffDays(ref, proxima) <= 10 ? diffDays(ref, proxima) + 1 : 0;
  while (proxima <= ref && !atrasada) proxima = addDays(proxima, duracaoCiclo);
  const diaDoCiclo = diffDays(ref, ultima.inicio) + 1;
  return { ms, intervalos, duracaoCiclo, duracaoMenstruacao, variacao, ultima, proxima, atrasada, diaDoCiclo };
}

// período fértil e ovulação de um ciclo que começa em `inicio`: ovulação ~14 dias antes da próxima menstruação
export function janelaFertil(inicio, duracaoCiclo) {
  const ovulacao = addDays(inicio, duracaoCiclo - 14);
  return { ovulacao, de: addDays(ovulacao, -5), ate: addDays(ovulacao, 1) };
}

// as fases do ciclo, com o que costuma acontecer em cada uma
export const FASES = {
  menstrual: {
    nome: 'Menstruação',
    cor: 'bg-rose-500',
    claro: 'bg-rose-50 text-rose-900 ring-rose-200',
    texto: 'Os hormônios estão no ponto mais baixo. É comum ter cólica, cansaço e menos disposição: vale pegar mais leve, se hidratar e priorizar o sono.',
  },
  folicular: {
    nome: 'Fase folicular',
    cor: 'bg-amber-400',
    claro: 'bg-amber-50 text-amber-900 ring-amber-200',
    texto: 'O estrogênio sobe: a energia, o foco e o humor costumam melhorar. Boa fase pra começar coisas novas, treinar mais forte e resolver pendências.',
  },
  fertil: {
    nome: 'Período fértil',
    cor: 'bg-teal-500',
    claro: 'bg-teal-50 text-teal-900 ring-teal-200',
    texto: 'Pico de estrogênio e ovulação: costuma ser o auge de energia, confiança e libido. A pele tende a estar melhor e dá vontade de socializar.',
  },
  lutea: {
    nome: 'Fase lútea',
    cor: 'bg-violet-400',
    claro: 'bg-violet-50 text-violet-900 ring-violet-200',
    texto: 'A progesterona sobe: o corpo desacelera. Pode dar mais fome, sono e vontade de ficar em casa. Rotina mais tranquila ajuda.',
  },
  tpm: {
    nome: 'TPM',
    cor: 'bg-fuchsia-500',
    claro: 'bg-fuchsia-50 text-fuchsia-900 ring-fuchsia-200',
    texto: 'Os hormônios caem antes da menstruação: inchaço, espinhas, irritação e sensibilidade são comuns. Seja gentil com você e evite decisões no calor do momento.',
  },
};

// em que fase está um dia, a partir do início do ciclo
export function faseDoDia(diaDoCiclo, duracaoCiclo, duracaoMenstruacao) {
  const ovul = duracaoCiclo - 14;
  if (diaDoCiclo <= duracaoMenstruacao) return 'menstrual';
  if (diaDoCiclo >= ovul - 5 && diaDoCiclo <= ovul + 1) return 'fertil';
  if (diaDoCiclo < ovul - 5) return 'folicular';
  if (diaDoCiclo > duracaoCiclo - 5) return 'tpm';
  return 'lutea';
}

// como ESTE dia aparece no calendário: menstruou (registrado), menstruação prevista, fértil, ovulação
export function marcaDoDia(ciclo, resumo, date) {
  if (resumo.ms?.some((m) => date >= m.inicio && date <= m.fim)) return 'menstruou';
  const { ms, duracaoCiclo, duracaoMenstruacao, ultima } = resumo;
  if (!ultima) return null;
  // o ciclo ao qual o dia pertence: o último início registrado antes dele, ou um ciclo previsto depois
  const reg = ms.filter((m) => m.inicio <= date).at(-1);
  let inicio = reg?.inicio;
  if (!inicio) return null;
  let n = diffDays(date, inicio);
  const ehPrevisto = n >= duracaoCiclo;
  if (ehPrevisto) {
    if (reg !== ultima) return null; // entre registros antigos: só o que foi marcado
    inicio = addDays(inicio, Math.floor(n / duracaoCiclo) * duracaoCiclo);
    n = diffDays(date, inicio);
    if (n < duracaoMenstruacao) return 'prevista';
  }
  const { ovulacao, de, ate } = janelaFertil(inicio, duracaoCiclo);
  if (date === ovulacao) return 'ovulacao';
  if (date >= de && date <= ate) return 'fertil';
  return null;
}

// "como eu tendo a estar": os sintomas que ela mais marcou em cada fase
export function sintomasPorFase(ciclo = {}, resumo) {
  const out = {};
  const { ms, duracaoCiclo, duracaoMenstruacao } = resumo;
  for (const [date, lista] of Object.entries(ciclo.sintomas || {})) {
    const inicio = ms.filter((m) => m.inicio <= date).at(-1)?.inicio;
    if (!inicio) continue;
    const dia = diffDays(date, inicio) + 1;
    if (dia > 45) continue;
    const fase = faseDoDia(dia, duracaoCiclo, duracaoMenstruacao);
    out[fase] = out[fase] || {};
    for (const s of lista) out[fase][s] = (out[fase][s] || 0) + 1;
  }
  return Object.fromEntries(Object.entries(out).map(([f, cont]) => [f, Object.entries(cont).sort((a, b) => b[1] - a[1])]));
}
