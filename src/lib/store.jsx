import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabase';
import { today, addDays, nextWorkday, toStr } from './dates';
import { atualizarHistorico, marcarContato, marcarNaoCobrar } from './inadimplentes.js';
import { seedRoutines, seedTasks, seedMarcos, TEMPLATES } from './seed';
import { leituraDeBusca } from './whats';
import { buildAgenda, dadosPaginaLolis, postsSorteio, brindesDoDia, ID_LEMBRETES, chaveApoiador, corrigeHub, PIX_HUB, isWorkday } from './engine';
import { apagarAnexos, linksAnexos } from './anexos';
import { INDICADORES_PADRAO } from './chefes';
import { CALENDARIOS } from '../data/calendarios';
import { jaExiste, chaveDe, lerCSV, lerPDF } from './financas';
import { aplicarHubLaura } from './hubLaura.js';
import { planoInicial } from './plano';
import { mensagemParcela2, pagaEmDuas, dataFechamento } from './gralha';
import { guardarTelefones, escalar, diasUteisEntre, metasLolis } from './acompanhamento.js';
import { aplicarNovasLolis, ehNova } from './lolisNovas.js';
import { mesclar } from './mesclar.js';

// Os dados ficam no Supabase (nuvem) e com uma cópia no navegador (localStorage).
// Tudo é salvo como um único documento por usuária, sincronizado entre PC e iPhone.

const KEY = 'central-laura:v1';
const uid = () => crypto.randomUUID().slice(0, 8);

function initial() {
  const hoje = today();
  return {
    version: 34,
    createdAt: hoje,
    lolisAvisos: [AVISO_JOGOS],
    lolisBanco: bancoInicial(),
    tasks: seedTasks(hoje).map((t) => ({ done: false, createdAt: hoje, postponed: 0, notes: '', ...t })),
    routines: seedRoutines().map((r) => ({ ...r, createdAt: hoje })),
    routineDone: {},
    projects: [],
    marcos: seedMarcos(),
  };
}

// Ajustes que chegam com novas versões da Central e precisam valer para dados já salvos.
const PIX = 'Cobrar mensalidades Pix de hoje e as atrasadas';
const PIX_LOLIS = 'Mandar a 1ª mensagem de cobrança Pix (vencimentos do dia)';
const MAPEAMENTO = 'Mapeamento de quadras de tênis no Brasil (em andamento)';

function migrate(s) {
  if (!s) return s;
  const hoje = today();
  const nova = (title, who, freq, extra) => ({ id: uid(), title, area: 'ranken', who, freq, active: true, createdAt: hoje, ...extra });
  const tarefa = (title, due, who = 'laura') => ({ id: uid(), title, area: 'ranken', who, due, urgent: false, done: false, createdAt: hoje, postponed: 0, notes: '' });

  // v2: boas-vindas passa para a Lolis, conferência semanal e preparação da delegação
  if ((s.version || 1) < 2) {
    s = {
      ...s,
      version: 2,
      routines: [
        ...s.routines.map((r) => (r.title === 'Conferir novas inscrições e mandar boas-vindas' ? { ...r, who: 'lolis' } : r)),
        nova('Conferência da semana com a Lolis (15 min)', 'laura', 'weekly', { weekday: 5 }),
      ],
      tasks: [
        tarefa('Escrever as mensagens padrão da Lolis (boas-vindas, 6x0, brindes, pendências, licenciamento)', nextWorkday(hoje)),
        tarefa('Confirmar os acessos da Lolis: Hub, grupos do WhatsApp e Instagram', nextWorkday(hoje)),
        ...s.tasks,
      ],
    };
  }

  // v3: Pix fica só com a Laura (sai do número da empresa dela); mapeamento de quadras com a Lolis
  if (s.version < 3) {
    s = {
      ...s,
      version: 3,
      routines: s.routines
        .filter((r) => r.title !== PIX_LOLIS)
        .map((r) => (r.title === 'Cobrar o Pix de quem não pagou após a 1ª mensagem' ? { ...r, title: PIX, who: 'laura' } : r)),
      tasks: [
        ...(s.tasks.some((t) => t.title === MAPEAMENTO) ? [] : [tarefa(MAPEAMENTO, null, 'lolis')]),
        ...s.tasks.map((t) => (t.title.startsWith('Escrever as mensagens padrão da Lolis (Pix, ') ? { ...t, title: t.title.replace('(Pix, ', '(') } : t)),
      ],
    };
  }
  // v4: boas-vindas é automática (número da RANKEN na Meta); a Lolis só confere o cadastro
  if (s.version < 4) {
    s = {
      ...s,
      version: 4,
      routines: s.routines.map((r) =>
        r.title === 'Conferir novas inscrições e mandar boas-vindas' ? { ...r, title: 'Conferir se o cadastro dos novos inscritos está completo (foto, Instagram)', who: 'lolis' } : r
      ),
      tasks: s.tasks.map((t) => (t.title.startsWith('Escrever as mensagens padrão da Lolis (boas-vindas, ') ? { ...t, title: t.title.replace('(boas-vindas, ', '(') } : t)),
    };
  }
  // v5: pendências encontradas no Hub em 02/10 (Cianorte, Cascavel e Maringá)
  if (s.version < 5) {
    const t = (title, due, extra = {}) => ({ ...tarefa(title, due), ...extra });
    const seg = nextWorkday(hoje);
    s = {
      ...s,
      version: 5,
      tasks: [
        t('Passar para a Lolis a pesquisa de Cascavel: telefones dos 18 locais, apoiadores e professores', hoje, { hub: true, urgent: true }),
        t('Passar para a Lolis a pesquisa de Cianorte: apoiadores, local dos kits e professores', hoje, { hub: true, urgent: true }),
        t('Maringá: mandar no grupo a reta final da rodada 5 (prazo, resultado no app, próximo sorteio)', hoje, { urgent: true }),
        t('Definir quem cuida dos itens sem responsável em Cianorte e Cascavel (donos, clubes, síndicos, apoiadores)', seg, { hub: true }),
        t('Colocar o banner da cidade no grupo do WhatsApp: Cianorte (prazo 04/10) e Cascavel (06/10)', seg),
        t('Maringá: avisar no grupo que saíram os jogos da rodada 6', seg),
        t('Maringá: marcar na rotina do projeto o que já foi feito nas rodadas 1 a 5', seg, { hub: true }),
        t('Avisar o Yorran: sorteio da rodada 9 de Maringá está depois do início da rodada (corrigir no app)', seg),
        t('Planejar as campanhas push de Maringá: data, público e texto de cada aviso por rodada', addDays(seg, 1)),
        ...s.tasks,
      ],
    };
  }
  // v6: Cascavel e Cianorte viram uma tarefa só, sem data (a Laura define quando delegar)
  if (s.version < 6) {
    const juntar = [
      'Passar para a Lolis a pesquisa de Cascavel: telefones dos 18 locais, apoiadores e professores',
      'Passar para a Lolis a pesquisa de Cianorte: apoiadores, local dos kits e professores',
      'Definir quem cuida dos itens sem responsável em Cianorte e Cascavel (donos, clubes, síndicos, apoiadores)',
      'Colocar o banner da cidade no grupo do WhatsApp: Cianorte (prazo 04/10) e Cascavel (06/10)',
    ];
    const notas = [
      'Pesquisa para passar à Lolis (pelo Hub):',
      '• Cascavel: telefone do responsável de cada local (0 de 18 levantados), possíveis apoiadores e local dos kits, professores com WhatsApp',
      '• Cianorte: possíveis apoiadores e local dos kits, professores com WhatsApp',
      '',
      'Também no Hub:',
      '• Itens sem responsável nos dois projetos: conversas com donos, clubes, síndicos e apoiadores',
      '• Banner da cidade no grupo do WhatsApp (Hub marca prazo 04/10 Cianorte e 06/10 Cascavel)',
    ].join('\n');
    const unica = { ...tarefa('Cascavel e Cianorte: passar a pesquisa pra Lolis e organizar o que falta', null), hub: true, notes: notas };
    s = { ...s, version: 6, tasks: [unica, ...s.tasks.filter((t) => !juntar.includes(t.title))] };
  }

  // v7: o app está certo (sorteio da rodada 9 de duplas é 15/11); o alerta era do Hub
  if (s.version < 7) {
    s = { ...s, version: 7, tasks: s.tasks.filter((t) => !t.title.startsWith('Avisar o Yorran: sorteio da rodada 9')) };
  }

  // v8: lembretes de Maringá agora vêm dos calendários oficiais (src/data/calendarios.js)
  if (s.version < 8) {
    const velhos = ['Sorteio Maringá Masc (5ª) e Fem (2ª) às 20h', 'Último dia de encaixes em Maringá Masc', 'Fim do ciclo 02 em Maringá Masc', 'Fim do ciclo 02 em Maringá Fem'];
    s = { ...s, version: 8, marcos: s.marcos.filter((m) => !velhos.includes(m.title)) };
  }

  // v9: "melhores da rodada" agora sai do calendário; a postagem semanal antiga fica desligada
  if (s.version < 9) {
    s = { ...s, version: 9, routines: s.routines.map((r) => (r.title === 'Postagem da semana: destaques, ganhadores, ranking' ? { ...r, active: false } : r)) };
  }

  // v10: Londrina vem do calendário oficial; prazo da confra (04/11) era do PDF e estava errado
  if (s.version < 10) {
    const velhos = ['Sorteio Londrina (7ª) às 20h', 'Último dia de encaixes em Londrina', 'Fim do ciclo 02 em Londrina', 'Prazo para anunciar a confraternização'];
    s = {
      ...s,
      version: 10,
      marcos: s.marcos.filter((m) => !velhos.includes(m.title)),
      tasks: s.tasks.map((x) =>
        x.title === 'Decidir data e local da confraternização (anúncio até 04/11)' ? { ...x, title: 'Decidir data e local da confraternização (anunciar 30 dias antes, com valores)' } : x
      ),
    };
  }
  // v11: começo de semana em 05/10 — rotinas de 02 a 04/10 ficam resolvidas e a reta final da R5 (já encerrada) sai
  if (s.version < 11) {
    const routineDone = { ...s.routineDone };
    for (const d of ['2026-10-02', '2026-10-03', '2026-10-04']) for (const r of s.routines) routineDone[`${r.id}:${d}`] = true;
    s = {
      ...s,
      version: 11,
      routineDone,
      tasks: s.tasks.filter((t) => !t.title.startsWith('Maringá: mandar no grupo a reta final da rodada 5')),
    };
  }
  // v12: compromissos pessoais fixos (com horário, não mudam de dia em feriado)
  if (s.version < 12) {
    const comp = (title, weekday, hora) => ({ id: uid(), title, area: 'pessoal', who: 'laura', freq: 'weekly', weekday, hora, active: true, createdAt: hoje });
    s = { ...s, version: 12, routines: [...s.routines, comp('Terapia', 1, '13:30'), comp('Treino', 3, '17:00')] };
  }
  // v13: aviso de rodada aberta agora sai do calendário, com mensagem pronta
  if (s.version < 13) {
    s = { ...s, version: 13, tasks: s.tasks.filter((t) => t.title !== 'Maringá: avisar no grupo que saíram os jogos da rodada 6') };
  }
  // v14: WOs/substituições e encaixes passam pra Lolis; lista diária pra mandar pra ela
  if (s.version < 14) {
    const praLolis = ['Conferir WOs e pedidos de substituição', 'Suspensos e sem adversário: tentar encaixes (até a 9ª rodada)'];
    s = {
      ...s,
      version: 14,
      routines: [
        { id: uid(), title: 'Mandar pra Lolis a lista de hoje e as sugestões', area: 'ranken', who: 'laura', freq: 'daily', tipo: 'lolis-lista', active: true, createdAt: hoje },
        ...s.routines.map((r) => (praLolis.includes(r.title) ? { ...r, who: 'lolis' } : r)),
      ],
    };
  }
  // v15: o backoffice travou em 06/10; agendar as campanhas da semana logo cedo
  if (s.version < 15) {
    const nota = 'Bloco 1: as 5 do "Já marcou?" de quinta 08/10 às 18h. Bloco 2: Simples Fem, dom 11/10 (último dia R1) e seg 12/10 (R2 no ar). Tudo em Etapas → Campanhas. Se o sistema continuar travado até quinta, mande o "Já marcou?" nos grupos do WhatsApp.';
    s = { ...s, version: 15, tasks: [{ ...tarefa('Agendar as campanhas da semana (blocos 1 e 2): o sistema travou ontem', '2026-10-07'), urgent: true, notes: nota }, ...s.tasks] };
  }
  // v16: os 6x0 são conferidos só na quarta
  if (s.version < 16) {
    s = { ...s, version: 16, routines: s.routines.map((r) => (/^Conferir 6x0/.test(r.title) ? { ...r, title: 'Conferir os 6x0 novos e avisar os ganhadores', freq: 'weekly', weekday: 3 } : r)) };
  }
  // v17: a lista diária da Lolis virou automática (semana na segunda, só o que muda nos outros dias)
  if (s.version < 17) {
    s = { ...s, version: 17, routines: s.routines.filter((r) => r.tipo !== 'lolis-lista') };
  }
  // v18: conferir foto/Instagram dos inscritos não é algo que a RANKEN faz
  if (s.version < 18) {
    s = { ...s, version: 18, routines: s.routines.filter((r) => !/^Conferir se o cadastro dos novos inscritos/.test(r.title)) };
  }
  // v19: frases do parabéns do sorteio diário, uma por dia (aprovadas pela Laura em 07/10)
  if (s.version < 19) {
    const f = (dia, texto) => [`Maringá|Tênis|${dia}`, texto];
    s = {
      ...s,
      version: 19,
      frasesSorteio: {
        ...Object.fromEntries([
          f('Segunda', 'Depois de deixar tudo na quadra, nada como repor as energias com um almoço caprichado e um chopp gelado 🍽️🍺'),
          f('Terça', 'Depois de dar tudo na quadra, nada melhor que uma refeição especial no Set Daily Club + os produtos da Enara Produtos Naturais 🥗🔥'),
          f('Quarta', 'Quarta delas é dia de se cuidar: hidratação na medida e uma peça linda pra completar o look 💦💎'),
          f('Quinta', 'Hoje o prêmio veio em dose dupla: consumação no Jacaré Vermelho e um café colonial caprichado na Primor 🍔☕'),
          f('Sexta', 'Sextou! O fim de semana começa com hambúrguer do Burgo e energia extra com VAMO! 🍔⚡'),
        ]),
        ...(s.frasesSorteio || {}),
      },
    };
  }
  // v20: rotinas fixas da Lolis todo dia útil: sorteio diário (tênis e beach) e WhatsApp do Hub
  if (s.version < 20) {
    const rot = (title) => ({ id: uid(), title, area: 'ranken', who: 'lolis', freq: 'daily', active: true, createdAt: hoje });
    const sorteioAntigo = /^(Publicar o sorteio diário no grupo|Postar o sorteio diário no Instagram)/;
    const novas = [];
    if (!s.routines.some((r) => /^Sorteio diário \(tênis e beach\)/.test(r.title))) novas.push(rot('Sorteio diário (tênis e beach)'));
    if (!s.routines.some((r) => /WhatsApp do Hub/i.test(r.title))) novas.push(rot('Responder o WhatsApp do Hub'));
    s = { ...s, version: 20, routines: [...novas, ...s.routines.filter((r) => !sorteioAntigo.test(r.title))] };
  }
  // v21: Beach Masculino em Santa Fé começa domingo 11/10: Lolis confere as duplas de quarta a sexta
  if (s.version < 21) {
    const t = (due) => ({ ...tarefa('Conferir as duplas do Beach Masculino de Santa Fé (começa domingo, 11/10)', due, 'lolis'), urgent: true });
    s = { ...s, version: 21, tasks: [t('2026-10-07'), t('2026-10-08'), t('2026-10-09'), ...s.tasks] };
  }
  // v22: aviso de brindes de quinta ficou repetido (o sorteio diário já manda local, prazo, lembrete e conferência)
  if (s.version < 22) {
    s = { ...s, version: 22, routines: s.routines.filter((r) => !/^Avisar ganhadores dos brindes/.test(r.title)) };
  }
  // v23: campanhas marcadas como criadas na versão anterior da tela (id = calendário:etapa:tipo:1ª data do grupo)
  // passam para o formato novo (uma marca por rodada), com o ID do backoffice
  if (s.version < 23) {
    s = { ...s, version: 23, campanhas: migrarCampanhas(s.campanhas || {}) };
  }
  // v24: toda segunda, atualizar o financeiro com os extratos (Nubank e PicPay)
  if (s.version < 24) {
    const r = { id: uid(), title: '📎 Atualizar o financeiro (extratos do Nubank e do PicPay)', area: 'pessoal', who: 'laura', freq: 'weekly', weekday: 1, active: true, createdAt: today() };
    s = { ...s, version: 24, routines: s.routines.some((x) => /Atualizar o financeiro/.test(x.title)) ? s.routines : [...s.routines, r] };
  }
  // v25: lista "Acabou? Puxa daqui" da Lolis (tarefas para quando acabar o do dia)
  if (s.version < 25) {
    s = { ...s, version: 25, lolisBanco: s.lolisBanco || bancoInicial() };
  }
  // v26: Cianorte e Cascavel são do Thales e do Yorran: saem da lista da Lolis
  if (s.version < 26) {
    s = { ...s, version: 26, lolisBanco: (s.lolisBanco || []).filter((b) => !/^(Cascavel|Cianorte):/.test(b.titulo)) };
  }
  // v27: uma vez por mês, a Lolis confere quem tem muitos WOs e sugere pedir licença
  if (s.version < 27) {
    const t = 'Conferir no Hub (menu WO) quem tem 2 ou mais WOs na etapa e chamar no privado, sugerindo pedir licença';
    s = { ...s, version: 27, routines: s.routines.some((r) => /WOs na etapa/.test(r.title)) ? s.routines : [...s.routines, nova(t, 'lolis', 'monthly', { monthday: 15 })] };
  }
  // v28: Cianorte (tênis simples masc) entrou nas etapas: criar as campanhas push no backoffice
  if (s.version < 28) {
    const t = { ...tarefa('Criar no backoffice as campanhas push de Cianorte (Etapas › Campanhas mostra o que e como criar)', '2026-10-19'), urgent: true };
    s = { ...s, version: 28, tasks: s.tasks.some((x) => /campanhas push de Cianorte/.test(x.title)) ? s.tasks : [t, ...s.tasks] };
  }
  // v29: regras fixas no topo da página da Lolis (a Laura edita em Lolis › Delegado, link e frases)
  if (s.version < 29) {
    s = { ...s, version: 29, lolisAvisos: [...new Set([...(s.lolisAvisos || []), AVISO_JOGOS])] };
  }
  // v30: a rotina geral de Pix saiu: as cobranças agora vêm uma por atleta da lista de Pagamento Pix do Hub
  if (s.version < 30) {
    s = { ...s, version: 30, routines: s.routines.filter((r) => r.title !== PIX) };
  }
  // v31: a lista do Pagamento Pix chegou como tarefa ("RANKEN Hub · Pagamento Pix: {…}") antes da Central saber ler: sai
  if (s.version < 31) {
    s = { ...s, version: 31, tasks: s.tasks.filter((t) => !/^RANKEN Hub · Pagamento Pix: \{/.test(t.title || '')) };
  }
  // v32: idem, mas o título dessas tarefas começa com "💬 " (a v31 não pegava)
  if (s.version < 32) {
    s = { ...s, version: 32, tasks: s.tasks.filter((t) => !/^(💬 )?RANKEN Hub · Pagamento Pix: \{/.test(t.title || '')) };
  }
  // v33: o Gela Boca saiu do RANKEN: tira a linha do açaí das mensagens do 6x0 que a Laura editou
  if (s.version < 33) {
    const m = Object.fromEntries(Object.entries(s.mensagens6x0 || {}).map(([c, t]) => [c, String(t).split('\n').filter((l) => !/gela ?boca|a[çc]a[íi]/i.test(l)).join('\n')]));
    s = { ...s, version: 33, mensagens6x0: m };
  }
  // v34: inadimplentes: a 1ª mensagem volta ao padrão novo (com a data do bloqueio) e as editadas abrem com "Lau do ranken aquii"
  if (s.version < 34) {
    const { vai, ...resto } = s.msgInadimplentes || {};
    const abre = (t) => String(t).replace(/^Oii,? \{nome\},? tudo bem\? Aqui é a Lau, do RANKEN[^\n]*\n+/, 'Oii {nome}, tudo bem? Lau do ranken aquii\n');
    s = { ...s, version: 34, msgInadimplentes: Object.fromEntries(Object.entries(resto).map(([k, t]) => [k, t && abre(t)])) };
  }
  return s;
}
const AVISO_JOGOS = 'SEMPRE que casar ou substituir um jogo, avise os atletas envolvidos.';

// Sugestões para começar (a Laura edita em Lolis › Delegado, link e frases).
function bancoInicial() {
  const b = (titulo, detalhe, continua = false) => ({ id: uid(), titulo, detalhe, continua, ativo: true });
  return [
    b('Pedir para 2 atletas um depoimento em vídeo (30 s) sobre o RANKEN', 'Atletas animados do grupo (Maringá ou Londrina). O que mudou depois que entrou. Servem para captar atletas nas cidades novas.', true),
  ];
}

export function migrarCampanhas(ov) {
  const novo = { ...ov };
  const dias = (a, b) => Math.round((new Date(`${b}T12:00`) - new Date(`${a}T12:00`)) / 864e5);
  for (const [chave, v] of Object.entries(ov)) {
    // 1ª versão: uma campanha por rodada (calendário:R5:tipo) e uma etapa só
    const v1 = chave.match(/^(.+):R(\d+):(inicio|meio|fim)$/);
    if (v1 && v?.status && v.status !== 'pendente') {
      for (const k of [0, 1]) {
        const inst = `${v1[1]}:${k}:${v1[3]}:R${v1[2]}`;
        if (!novo[inst]?.status) novo[inst] = { status: v.status, em: v.em };
      }
      continue;
    }
    const m = chave.match(/^(.+):(\d+):(inicio|meio|fim):(\d{4}-\d{2}-\d{2})$/);
    if (!m || !v?.status || v.status === 'pendente') continue;
    const [, calId, k, tipo, original] = m;
    const c = CALENDARIOS.find((x) => x.id === calId);
    if (!c) continue;
    const ultimaN = c.rodadas[c.rodadas.length - 1].n;
    // o "já marcou?" já caiu 3 dias depois do início e depois na metade da rodada: tenta os dois
    const formulas = tipo === 'meio' ? [(rd) => addDays(rd.inicio, 3), (rd) => addDays(rd.inicio, Math.ceil(dias(rd.inicio, rd.fim) / 2))] : [(rd) => (tipo === 'inicio' ? rd.inicio : rd.fim)];
    for (const data of formulas) {
      const itens = c.rodadas.map((rd) => ({ rd, data: data(rd) })).filter((x) => !(tipo === 'meio' && x.data >= x.rd.fim));
      const i = itens.findIndex((x) => x.data === original);
      if (i < 0) continue;
      // o grupo antigo: a partir dessa data, enquanto o intervalo se mantém (a última rodada era à parte)
      const grupo = [itens[i]];
      const especial = (x) => tipo !== 'meio' && x.rd.n === ultimaN;
      if (!especial(itens[i])) {
        for (let j = i + 1; j < itens.length && !especial(itens[j]); j++) {
          const passo = dias(grupo.at(-1).data, itens[j].data);
          if (grupo.length > 1 && passo !== dias(grupo[0].data, grupo[1].data)) break;
          grupo.push(itens[j]);
        }
      }
      for (const x of grupo) {
        const inst = `${calId}:${k}:${tipo}:R${x.rd.n}`;
        if (!novo[inst]?.status) novo[inst] = { ...(novo[inst] || {}), status: v.status, em: v.em, ...(v.idBackoffice ? { idBackoffice: v.idBackoffice } : {}) };
      }
      break;
    }
  }
  return novo;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch {
    /* sem armazenamento: começa do zero */
  }
  return initial();
}

export const STAGES = [
  { id: 'enviado', label: 'Orçamento enviado', task: (c) => `Follow-up do orçamento: ${c}`, days: 2 },
  { id: 'arte', label: 'Arte com o marketing', task: (c) => `Cobrar arte do marketing: ${c}`, days: 2 },
  { id: 'aprovacao', label: 'Arte em aprovação', task: (c) => `Cobrar aprovação da arte: ${c}`, days: 2 },
  { id: 'fechado', label: 'Fechado', task: (c) => `Gerar contrato: ${c}`, days: 0, urgent: true },
  { id: 'contrato', label: 'Contrato enviado', task: (c) => `Conferir pagamento dos 50%: ${c}`, days: 3 },
  { id: 'perdido', label: 'Perdido' },
];

function stageTask(pedidoId, cliente, stage) {
  const st = STAGES.find((x) => x.id === stage);
  if (!st?.task) return null;
  return {
    id: uid(),
    title: st.task(cliente),
    area: 'gralha',
    who: 'laura',
    urgent: !!st.urgent,
    due: addDays(today(), st.days),
    pedidoId,
    done: false,
    createdAt: today(),
    postponed: 0,
    notes: '',
  };
}

// Contrato fechado: tarefa de conferir a produção/envio (perto do fim do prazo de 20 a 30 dias)
// e o lembrete de oferecer de novo para a turma do ano seguinte (~11 meses depois)
const PRAZO_PRODUCAO = 30;
function tarefasDoContrato(s, ped, data) {
  const out = [];
  if (!s.tasks.some((t) => t.pedidoPos === ped.id && /produção e envio/i.test(t.title)))
    out.push({ id: uid(), title: `Conferir produção e envio: ${ped.cliente}${ped.fornecedor === 'gl' ? ' (GL)' : ''}`, area: 'gralha', who: 'laura', urgent: false, due: addDays(data, PRAZO_PRODUCAO - 3), done: false, createdAt: data, postponed: 0, notes: ped.fornecedor === 'gl' ? 'Pedido da GL Confecções: prazo de 30 dias corridos (45 para jaqueta puffer, corta-vento, calça, camisa social e pesca), contados depois de aprovar o layout e o pagamento. Confira com a GL (Lucas) e combine o frete. Ao enviar, marque "Entregue".' : 'Prazo de produção de 20 a 30 dias. Com o pedido pronto, mande a cobrança da 2ª parcela antes do despacho (Gralha › Pedidos › Contratos fechados › o pedido › 💬 Mensagem de cobrança). Ao enviar, marque "Entregue".', pedidoPos: ped.id });
  const de = recorrente(ped, data);
  if (de && !s.tasks.some((t) => t.pedidoRecorrente === ped.id)) out.push(de);
  return out;
}
// Data especial de envio: tarefa de conferir com a fábrica 5 dias úteis antes (ou hoje, se já passou).
// Mudou a data: a tarefa aberta é trocada; tirou a data ou o pedido foi perdido: ela some.
const ANTECEDENCIA_ENVIO = 5;
function tarefasEnvio(s, ped) {
  const aberta = s.tasks.find((t) => t.pedidoEnvio === ped.id && !t.done);
  const outras = aberta ? s.tasks.filter((t) => t !== aberta) : s.tasks;
  if (!ped.envioAte || ped.stage === 'perdido') return outras;
  let due = ped.envioAte;
  for (let c = 0; c < ANTECEDENCIA_ENVIO; ) {
    due = addDays(due, -1);
    if (isWorkday(s, due)) c++;
  }
  if (due < today()) due = today();
  const [, m, d] = ped.envioAte.split('-');
  const title = `Conferir com a fábrica: ${ped.cliente} precisa sair até ${d}/${m}`;
  if (aberta && aberta.title === title) return s.tasks; // mesma data (o vencimento pode ter sido adiado por ela)
  if (!aberta && s.tasks.some((t) => t.pedidoEnvio === ped.id && t.done && t.title === title)) return s.tasks; // já conferiu
  const notes = `Data especial combinada com o cliente: o pedido ${ped.cliente} precisa ser ENVIADO até ${d}/${m}/${ped.envioAte.slice(0, 4)} (fora do prazo padrão). Confirme com a fábrica se a produção está no ritmo; se não for dar, avise o cliente já.`;
  return [{ id: aberta?.id || uid(), title, area: 'gralha', who: 'laura', urgent: false, due, done: false, createdAt: today(), postponed: 0, notes, pedidoEnvio: ped.id }, ...outras];
}

// Cobrança da 2ª parcela: 3 dias úteis antes da entrega prevista (hoje, se já passou)
const COBRANCA2 = /50% restantes|2ª parcela/i;
const previsaoDe = (ped, pos = ped.pos || {}) => pos.previsao || addDays(dataFechamento(ped) || ped.createdAt, PRAZO_PRODUCAO);
function diaCobranca2(s, previsao) {
  let d = previsao;
  for (let c = 0; c < 3; ) {
    d = addDays(d, -1);
    if (isWorkday(s, d)) c++;
  }
  return d < today() ? today() : d;
}

// Notas da tarefa de cobrar a 2ª parcela: com quem falar e a mensagem pronta
function notaCobranca(ped) {
  const cli = ped.contrato?.cliente || {};
  const quem = [cli.nome, cli.telefone || ped.telefone].filter(Boolean).join(' · ');
  return `${quem ? `Falar com ${quem}. ` : ''}Mensagem pronta (copie e mande no WhatsApp da Gralha):\n\n${mensagemParcela2(ped)}`;
}

function recorrente(ped, data) {
  const [y, m] = data.split('-');
  return { id: uid(), title: `Oferecer de novo: ${ped.cliente} (fechou em ${m}/${y}, turma do ano seguinte?)`, area: 'gralha', who: 'laura', urgent: false, due: addDays(data, 330), done: false, createdAt: data, postponed: 0, notes: 'Quem fechou no ano passado costuma ter a turma seguinte com a mesma necessidade. Procure o contato e mande um oi com o catálogo novo.', pedidoRecorrente: ped.id };
}

// Junta movimentações de um extrato ao Financeiro (sem duplicar). Usada pelo 📎 Anexar e pelos extratos que chegam do e-mail.
function mesclarFinancas(s, itens, nome, periodo, saldo) {
  const fin = { transacoes: {}, regras: {}, meuNome: '', periodosPicpay: [], ...(s.financas || {}) };
  // saldo final do PDF da conta: fica o mais recente
  if (saldo && (!fin.saldoConta || saldo.em >= fin.saldoConta.em)) fin.saldoConta = saldo;
  const transacoes = { ...fin.transacoes };
  for (const t of itens) if (!jaExiste(t, transacoes)) transacoes[t.id] = t;
  // lançamento rápido ("gastei 45 ifood") que agora chegou no extrato: mesmo valor, até 3 dias de diferença → sai o rápido
  const dias = (a, b) => Math.abs(new Date(`${a}T12:00`) - new Date(`${b}T12:00`)) / 864e5;
  for (const r of Object.values(transacoes).filter((x) => x.rapido)) {
    const igual = itens.find((t) => !t.usado && Math.abs(t.valor - r.valor) < 0.01 && dias(t.data, r.data) <= 3);
    if (igual) {
      igual.usado = true;
      delete transacoes[r.id];
    }
  }
  for (const t of itens) delete t.usado;
  // períodos cobertos pelo extrato do PicPay (o Pix Nubank ↔ PicPay deixa de contar como guardado)
  const periodosPicpay = periodo ? [...(fin.periodosPicpay || []).filter((p) => !(p.de === periodo.de && p.ate === periodo.ate)), periodo] : fin.periodosPicpay || [];
  return { ...s, financas: { ...fin, transacoes, periodosPicpay, meuNome: fin.meuNome || nome || '' } };
}

const Ctx = createContext(null);

// Textos das notificações vão numa coluna à parte; se falhar, os dados continuam salvos.
const saveAgenda = (userId, state) =>
  supabase
    .from('central_state')
    .update({ agenda: buildAgenda(state) })
    .eq('user_id', userId)
    .then(() => {}, () => {})
    .then(() => salvarPaginaLolis(state));

// O que vem da página da Lolis: primeiro as tarefas que ela criou para ela mesma ("nova:ID"), depois as marcações.
function aplicarFeitosLolis(s, rows) {
  return aplicarMarcasLolis(aplicarNovasLolis(s, rows), rows.filter((r) => !ehNova(r.chave)));
}

// Feitos da Lolis → baixa na central. Chaves: "t:ID" (tarefa), "r:ROTINA:DATA" (rotina),
// "sorteio" (as rotinas de sorteio diário do dia) e "g:..." (mensagens de brinde, só registro).
function aplicarMarcasLolis(s, rows) {
  const porDia = {};
  const notas = {};
  for (const r of rows) {
    (notas[r.dia] ||= {})[r.chave] = { status: r.status || 'feito', nota: r.nota || '' };
    if ((r.status || 'feito') === 'feito') (porDia[r.dia] ||= []).push(r.chave); // "não consegui" não dá baixa
  }
  const antes = s.lolisFeitos || {};
  const routineDone = { ...s.routineDone };
  const tarefas = new Set();
  const banco = {};
  const pixFeitos = []; // cobrança Pix feita pela Lolis: a tarefa do Hub também é concluída lá (pela extensão)
  for (const [dia, chaves] of Object.entries(porDia)) {
    for (const k of chaves) {
      if ((antes[dia] || []).includes(k)) continue; // já aplicado
      if (k.startsWith('b:')) banco[k.slice(2)] ||= dia;
      else if (k.startsWith('t:')) tarefas.add(k.slice(2));
      else if (k.startsWith('r:')) {
        routineDone[k.slice(2)] = true;
        const nome = k.startsWith('r:pix:') && s.pixCobrar?.itens?.find((i) => k.startsWith(`r:pix:${i.id}:`))?.nome;
        if (nome) pixFeitos.push({ pix: nome, em: dia });
      }
      else if (k === 'sorteio' || (k.startsWith('sorteio:') && chaves.filter((c) => c.startsWith('sorteio:')).length >= postsSorteio(s, dia).length))
        // rotina do sorteio do dia: feita quando ela marca todos os sorteios do dia
        for (const r of s.routines) if (r.who === 'lolis' && /sorteio di[aá]rio/i.test(r.title)) routineDone[`${r.id}:${dia}`] = true;
    }
  }
  // lembretes de brinde do dia: todos marcados → a tarefa "Lembretes de brinde" fica feita (e entra no relatório)
  let mudouLembretes = false;
  for (const [dia, chaves] of Object.entries(porDia)) {
    const k = `${ID_LEMBRETES}:${dia}`;
    const lemb = brindesDoDia(s, dia).filter((b) => b.tipo !== 'acao').map((b) => b.key);
    const todos = lemb.length > 0 && lemb.every((x) => chaves.includes(x));
    if (todos !== !!routineDone[k]) {
      if (todos) routineDone[k] = true;
      else delete routineDone[k]; // a lista do dia mudou: volta a ficar pendente
      mudouLembretes = true;
    }
  }
  const lolisBanco = (s.lolisBanco || []).map((b) => (banco[b.id] && !b.continua && !b.feitoEm ? { ...b, feitoEm: banco[b.id] } : b));
  const mudouBanco = lolisBanco.some((b, i) => b !== (s.lolisBanco || [])[i]);
  if (JSON.stringify(antes) === JSON.stringify(porDia) && JSON.stringify(s.lolisNotas || {}) === JSON.stringify(notas) && !tarefas.size && !mudouBanco && !mudouLembretes) return s;
  return {
    ...s,
    lolisFeitos: porDia,
    lolisNotas: notas,
    lolisBanco,
    routineDone,
    tasks: tarefas.size ? s.tasks.map((t) => (tarefas.has(t.id) && !t.done ? { ...t, done: true, doneAt: today() } : t)) : s.tasks,
    // tarefa do Hub que a Lolis deu como feita: entra na fila para a extensão concluir lá (pela visão "Deleguei")
    hubConcluir: [
      ...(s.hubConcluir || []),
      ...s.tasks.filter((t) => tarefas.has(t.id) && !t.done && t.hubLolis && !(s.hubConcluir || []).some((h) => h.titulo === t.title)).map((t) => ({ titulo: t.title, em: today(), lolis: true })),
      ...pixFeitos.filter((p) => !(s.hubConcluir || []).some((h) => h.pix === p.pix)),
    ],
  };
}

// Página da Lolis (link sem login): publica o dia dela sempre que a central salva.
// Tarefas com imagem: vão com links temporários (assinados), que só quem tem o link da página vê.
const salvarPaginaLolis = async (state) => {
  if (!state.lolisToken) return;
  try {
    const dados = await comAnexos(state, dadosPaginaLolis(state));
    await supabase.from('lolis_pagina').upsert({ token: state.lolisToken, dados, updated_at: new Date().toISOString() });
  } catch {
    /* sem internet: tenta de novo no próximo salvamento */
  }
};
async function comAnexos(state, dados) {
  const porId = Object.fromEntries(state.tasks.filter((t) => t.anexos?.length).map((t) => [`t:${t.id}`, t.anexos]));
  if (!Object.keys(porId).length) return dados;
  const listas = [...dados.dias.flatMap((d) => [d.tarefas, d.atrasadas]), dados.adiantar || [], dados.expansao?.itens || []];
  const paths = listas.flat().flatMap((x) => (porId[x.key] || []).map((a) => a.path));
  if (!paths.length) return dados;
  const links = await linksAnexos(paths).catch(() => ({}));
  for (const l of listas) for (const x of l) if (porId[x.key]) x.anexos = porId[x.key].map((a) => ({ url: links[a.path], w: a.w, h: a.h })).filter((a) => a.url);
  return dados;
}

export function StoreProvider({ user, children }) {
  const [state, setState] = useState(load);
  const [sync, setSync] = useState('loading'); // loading | ok | saving | offline
  const ready = useRef(false);
  const lastJson = useRef(null); // o que a nuvem tem: evita salvar de volta o que acabou de chegar
  const baseRef = useRef(null); // a última versão da nuvem que este aparelho viu (já migrada): base para juntar mudanças
  const salvando = useRef(null); // salvamento em andamento (um de cada vez)
  const stateRef = useRef(state);
  stateRef.current = state;

  // Cópia local: abre rápido e funciona sem internet.
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* ignora */
    }
  }, [state]);

  // Ao entrar: puxa da nuvem. Se a nuvem estiver vazia, sobe o que está aqui.
  useEffect(() => {
    let alive = true;
    const pull = async () => {
      const { data, error } = await supabase.from('central_state').select('data').eq('user_id', user.id).maybeSingle();
      if (!alive) return;
      if (error) return setSync('offline');
      if (data) {
        receberDaNuvem(data.data);
      } else {
        await supabase.from('central_state').upsert({ user_id: user.id, data: state, updated_at: new Date().toISOString() });
        lastJson.current = JSON.stringify(state);
        baseRef.current = state;
      }
      ready.current = true;
      setSync('ok');
      saveAgenda(user.id, data ? migrate(data.data) : state);
      puxarEntrada();
      puxarFeitosLolis();
    };

    // O que a Lolis marcou como feito na página dela (últimos 7 dias): a central dá baixa sozinha.
    const puxarFeitosLolis = async () => {
      const token = stateRef.current.lolisToken;
      if (!token) return;
      const desde = addDays(today(), -7);
      let { data: rows, error } = await supabase.from('lolis_feitos').select('dia, chave, status, nota').eq('token', token).gte('dia', desde);
      // banco ainda sem as notas: lê só o que foi feito
      if (error) ({ data: rows, error } = await supabase.from('lolis_feitos').select('dia, chave').eq('token', token).gte('dia', desde));
      if (!alive || error || !rows) return;
      setState((s) => aplicarFeitosLolis(s, rows));
    };

    // Mensagens que a extensão do WhatsApp mandou: viram tarefa de hoje e saem da caixa de entrada.
    const puxarEntrada = async () => {
      const { data: rows } = await supabase.from('entrada').select('*').order('created_at');
      if (!alive || !rows?.length) return;
      // extrato em PDF que chegou do e-mail (a extensão manda "pdf-base64:..."): lê antes, porque ler PDF é assíncrono
      const pdfsLidos = {};
      for (const r of rows.filter((x) => x.conta === 'extrato' && x.texto.startsWith('pdf-base64:'))) {
        try {
          const bin = Uint8Array.from(atob(r.texto.slice(11)), (c) => c.charCodeAt(0));
          pdfsLidos[r.id] = await lerPDF(bin.buffer);
        } catch {
          /* PDF que não é extrato da conta do Nubank: ignora */
        }
      }
      if (!alive) return;
      setState((s0) => {
        // números do Hub (Beach Tênis): vão para Plano › Números da semana, no dia em que chegaram
        let s = s0;
        for (const r of rows.filter((x) => x.conta === 'numeros')) {
          let n = null;
          try {
            n = JSON.parse(r.texto);
          } catch {
            /* ignora */
          }
          if (!n) continue;
          const dia = new Date(r.created_at).toLocaleDateString('sv-SE');
          const pl = { iniciativas: [], ocultos: [], metas: {}, numeros: {}, ...(s.plano || {}) };
          const inds = pl.indicadores || INDICADORES_PADRAO;
          s = {
            ...s,
            plano: {
              ...pl,
              indicadores: [...inds, ...Object.keys(n).filter((k) => !inds.includes(k))].filter((k) => !/^Beach · (inscritos|faturamento do mês)/.test(k)),
              numeros: { ...pl.numeros, [dia]: { ...(pl.numeros[dia] || {}), ...Object.fromEntries(Object.entries(n).map(([k, v]) => [k, String(v)])) } },
            },
          };
        }
        // ganhadores do sorteio diário (Hub): base dos lembretes de brinde da Lolis
        for (const r of rows.filter((x) => x.conta === 'ganhadores')) {
          let lista = null;
          try {
            lista = JSON.parse(r.texto);
          } catch {
            /* ignora */
          }
          if (!Array.isArray(lista)) continue;
          const limite = addDays(today(), -30);
          const nomeOk = (n) => /\p{L}.*\p{L}/u.test(n || ''); // descarta "nomes" que são só ícone (ex.: 🔍)
          // lista da API do Hub (extensão 1.35+): é completa para os dias que traz, então substitui o que
          // a leitura antiga da tela tinha guardado desses dias (com nome e cidade trocados em alguns cartões)
          const desdeApi = lista.some((x) => x.api) ? lista.reduce((m, x) => (x.data && x.data < m ? x.data : m), '9999') : null;
          const g = Object.fromEntries(Object.entries(s.ganhadores || {}).filter(([, x]) => x.data >= limite && nomeOk(x.nome) && !(desdeApi && x.data >= desdeApi)));
          for (const x of lista) if (nomeOk(x.nome) && x.data) g[`${x.data}|${x.nome}|${x.patrocinador}`] = x;
          s = { ...s, ganhadores: corrigeHub(g), ganhadoresEm: new Date(r.created_at).toLocaleDateString('sv-SE') };
        }
        // programação do sorteio diário (por cidade e esporte): base dos posts de anúncio e parabéns
        for (const r of rows.filter((x) => x.conta === 'programacao')) {
          let p = null;
          try {
            p = JSON.parse(r.texto);
          } catch {
            /* ignora */
          }
          // contatos da retirada de cada patrocinador (cadastro do Hub): { retiradas: [{ empresa, contato, telefone }] }
          if (Array.isArray(p?.retiradas)) {
            s = { ...s, retiradas: Object.fromEntries(p.retiradas.filter((x) => x.empresa).map((x) => [chaveApoiador(x.empresa), { contato: x.contato || '', telefone: x.telefone || '' }])) };
            continue;
          }
          if (!p?.cidade || !p?.esporte || !p.dias) continue;
          s = { ...s, programacao: { ...(s.programacao || {}), [`${p.cidade}|${p.esporte}`]: { cidade: p.cidade, esporte: p.esporte, dias: corrigeHub(p.dias), em: new Date(r.created_at).toLocaleDateString('sv-SE') } } };
        }
        // tarefas em aberto da Lolis no Hub (Atividades › Minha equipe): viram tarefas dela aqui;
        // as que saíram de "em aberto" (resolvidas ou repassadas no Hub) ganham baixa
        for (const r of rows.filter((x) => x.conta === 'hub-lolis')) {
          let d = null;
          try {
            d = JSON.parse(r.texto);
          } catch {
            /* ignora */
          }
          if (!Array.isArray(d?.abertas)) continue;
          const chave = (t) => t.trim().toLowerCase();
          const abertas = new Map(d.abertas.map((a) => [chave(a.titulo), a]));
          // leitura pela metade (a extensão avisa): não tira da fila nem dá baixa no que não veio
          if (s.hubConcluir?.some((h) => h.lolis) && !d.incompleta) {
            const seteDias = addDays(today(), -7);
            s = { ...s, hubConcluir: s.hubConcluir.filter((h) => !h.lolis || (h.em >= seteDias && abertas.has(chave(h.titulo)))) };
          }
          const dia = d.dia || today();
          const SAIU_LOLIS = /\n?Saiu de "em aberto" no Hub em \d{2}\/\d{2}\/\d{4}/;
          let tasks = s.tasks.map((t) => {
            if (!t.hubLolis) return t;
            const a = abertas.get(chave(t.title));
            if (a) {
              abertas.delete(chave(t.title));
              // dada como "saiu" por uma leitura com falha e ainda em aberto no Hub: volta para a Lolis
              if (t.done && SAIU_LOLIS.test(t.notes || '')) t = { ...t, done: false, doneAt: null, notes: t.notes.replace(SAIU_LOLIS, '').trim() };
              const notas = a.descricao ? `${a.descricao}\n\nVeio do Hub (Atividades › Minha equipe › Lolis)` : t.notes;
              const muda = (a.prazo && a.prazo !== t.due && !t.done) || notas !== t.notes || (a.telefone && a.telefone !== t.telefone);
              return muda ? { ...t, due: a.prazo && !t.done ? a.prazo : t.due, notes: notas, ...(a.telefone ? { telefone: a.telefone } : {}) } : t;
            }
            return t.done || d.incompleta ? t : { ...t, done: true, doneAt: dia, notes: `${t.notes ? `${t.notes}\n` : ''}Saiu de "em aberto" no Hub em ${dia.split('-').reverse().join('/')}` };
          });
          const novas = [...abertas.values()].map((a) => ({
            id: uid(),
            title: a.titulo,
            area: 'ranken',
            who: 'lolis',
            urgent: !!a.prazo && a.prazo < dia,
            due: a.prazo || dia,
            hub: true,
            hubLolis: true,
            ...(a.telefone ? { telefone: a.telefone } : {}),
            done: false,
            createdAt: dia,
            postponed: 0,
            notes: `${a.descricao ? `${a.descricao}\n\n` : ''}Veio do Hub (Atividades › Minha equipe › Lolis)`,
          }));
          tasks = [...novas, ...tasks];
          s = { ...s, tasks, hubLolisEm: dia };
        }
        // tarefas em aberto da Laura no Hub (Atividades): viram tarefas dela aqui (se ela repassar
        // para a Lolis na Central, continua ligada ao Hub); as que saíram de "em aberto" ganham baixa
        // Pagamento Pix (Hub › Torneios): quem está "a cobrar" vira cobrança do dia (engine.cobrancasPixDoDia);
        // as tarefas "Cobrar mensalidade Pix" copiadas das Atividades do Hub saem, para não ficar em dobro
        // WhatsApp do RANKEN (lista de conversas lida pela extensão): vira a aba 💬 WhatsApp; os resolvidos
        // de conversas que sumiram da lista são esquecidos
        for (const r of rows.filter((x) => x.conta === 'whatsapp')) {
          let d = null;
          try {
            d = JSON.parse(r.texto);
          } catch {
            /* ignora */
          }
          if (!Array.isArray(d?.itens) || leituraDeBusca(d.itens)) continue; // lida na tela de busca: ignora (fica a leitura anterior)
          const nomes = new Set(d.itens.map((c) => c.nome));
          s = { ...s, whats: { em: d.em || new Date().toISOString(), itens: d.itens }, whatsResolvidos: Object.fromEntries(Object.entries(s.whatsResolvidos || {}).filter(([n]) => nomes.has(n))) };
        }
        // Plano: projetos da Expansão (Hub) e atletas pagantes por praça; guarda o último número de cada mês
        for (const r of rows.filter((x) => x.conta === 'expansao' || x.conta === 'pagantes')) {
          let d = null;
          try {
            d = JSON.parse(r.texto);
          } catch {
            /* ignora */
          }
          if (!d) continue;
          const em = new Date(r.created_at).toISOString();
          if (r.conta === 'expansao' && Array.isArray(d.projetos)) {
            // e a leitura do dia, para o Acompanhamento contar quantos telefones a Lolis anotou em cada dia
            const dia = new Date(r.created_at).toLocaleDateString('sv-SE');
            const ultimo = Object.keys(s.telefonesHist || {}).sort().at(-1) || '';
            s = { ...s, expansaoHub: { em, projetos: d.projetos }, telefonesHist: dia >= ultimo ? guardarTelefones(s.telefonesHist, dia, d.projetos) : s.telefonesHist };
          }
          if (r.conta === 'pagantes' && d.pracas) {
            const mes = em.slice(0, 7);
            s = { ...s, pagantesHub: { em, total: d.total, pracas: d.pracas }, pagantesMes: { ...(s.pagantesMes || {}), [mes]: { total: d.total, pracas: d.pracas, em } } };
          }
        }
        // inadimplentes do Hub (Assinaturas › Cobranças): a lista toda, substitui a anterior
        for (const r of rows.filter((x) => x.conta === 'inadimplentes')) {
          let d = null;
          try {
            d = JSON.parse(r.texto);
          } catch {
            /* ignora */
          }
          if (!Array.isArray(d?.itens)) continue;
          s = { ...s, inadimplentesHub: { em: new Date(r.created_at).toISOString(), itens: d.itens } };
          // fila de baixas no Hub: quem já saiu da lista de Cobranças foi baixado (ou pagou); some da fila, e passa de 7 dias também
          if (s.hubBaixas?.length) s = { ...s, hubBaixas: s.hubBaixas.filter((h) => h.em >= addDays(today(), -7) && d.itens.some((i) => i.id === h.id)) };
          // histórico por pessoa (episódios e contatos): só avança com listas novas
          const dia = toStr(new Date(r.created_at));
          if (dia >= (s.inadHistDia || '')) s = { ...s, inadHist: atualizarHistorico(s.inadHist, d.itens, dia, s.inadHist ? {} : s.inadimplentesContato || {}), inadHistDia: dia };
        }
        for (const r of rows.filter((x) => x.conta === 'pix')) {
          let d = null;
          try {
            d = JSON.parse(r.texto);
          } catch {
            /* ignora */
          }
          if (!Array.isArray(d?.itens)) continue;
          s = { ...s, pixCobrar: { dia: d.hoje || today(), itens: d.itens }, tasks: s.tasks.filter((t) => !(t.hubLaura && !t.done && PIX_HUB.test(t.title))) };
        }
        for (const r of rows.filter((x) => x.conta === 'hub-laura')) {
          let d = null;
          try {
            d = JSON.parse(r.texto);
          } catch {
            /* ignora */
          }
          s = aplicarHubLaura(s, d, { hoje: today(), uid });
        }
        // 6x0 6x0 (Hub › Torneios, às quartas): ganhadores no prazo que ainda não receberam o brinde
        for (const r of rows.filter((x) => x.conta === 'seiszero')) {
          let d = null;
          try {
            d = JSON.parse(r.texto);
          } catch {
            /* ignora */
          }
          // a extensão já manda só quem ainda não saiu na arte (sem o 📷 no Hub)
          if (Array.isArray(d?.ganhadores)) {
            // lembra em que dia cada 6x0 entrou na lista da arte: se voltar numa quarta seguinte,
            // é porque o 📷 não foi marcado no Hub (a página da Lolis avisa)
            const limite = addDays(today(), -60);
            const vistos = Object.fromEntries(Object.entries(s.seisZeroVistos || {}).filter(([, dia]) => dia >= limite));
            // só as leituras de quarta contam (é o dia da arte); a lista também atualiza nos outros dias
            if (new Date(`${d.dia}T12:00`).getDay() === 3)
            for (const g of d.ganhadores) {
              const k = `${g.nome}|R${g.rodada}`;
              if (!vistos[k] || vistos[k] > d.dia) vistos[k] = d.dia;
            }
            s = { ...s, seisZero: { dia: d.dia, ganhadores: d.ganhadores }, seisZeroVistos: vistos };
          }
        }
        // extratos que chegaram por fora (ex.: CSV da fatura do Nubank puxado do Gmail): entram no Financeiro
        for (const r of rows.filter((x) => x.conta === 'extrato')) {
          try {
            const pdf = pdfsLidos[r.id];
            if (pdf && !pdf.custodia) s = mesclarFinancas(s, pdf, pdf.nome || '', null, pdf.saldo || null);
            else if (!r.texto.startsWith('pdf-base64:')) s = mesclarFinancas(s, lerCSV(r.texto), '', null, null);
          } catch {
            /* CSV que não é do Nubank/PicPay: ignora */
          }
        }
        // telefones das cobranças Pix (achados em Cadastros do Hub): { "Nome da atleta": "5544999999999" }
        for (const r of rows.filter((x) => x.conta === 'telefones')) {
          let mapa = null;
          try {
            mapa = JSON.parse(r.texto);
          } catch {
            /* ignora */
          }
          if (!mapa) continue;
          const norm = (x) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
          const pares = Object.entries(mapa).map(([n, tel]) => [norm(n), tel]);
          s = {
            ...s,
            tasks: s.tasks.map((t) => {
              if (t.done || t.telefone || !/^Cobrar (mensalidade|renova[cç][aã]o) Pix/i.test(t.title || '')) return t;
              const achou = pares.find(([n]) => norm(t.title).includes(n));
              return achou ? { ...t, telefone: achou[1] } : t;
            }),
          };
        }
        const ja = new Set(s.tasks.map((t) => t.entradaId).filter(Boolean));
        const novas = rows
          .filter((r) => ['ranken', 'gralha'].includes(r.conta || 'ranken') && !ja.has(r.id)) // só mensagem do WhatsApp vira tarefa; tipo desconhecido é ignorado
          .map((r) => {
            const curto = r.texto.replace(/\s+/g, ' ').trim();
            return {
              id: uid(),
              entradaId: r.id,
              title: `💬 ${r.contato ? `${r.contato}: ` : ''}${curto.length > 90 ? `${curto.slice(0, 90)}…` : curto}`,
              notes: `${r.texto}\n\n— ${r.contato || 'WhatsApp'}${r.hora ? `, ${r.hora}` : ''} (WhatsApp ${r.conta === 'gralha' ? 'Gralha' : 'RANKEN'})`,
              area: r.conta === 'gralha' ? 'gralha' : 'ranken',
              who: 'laura',
              urgent: false,
              due: today(),
              done: false,
              createdAt: today(),
              postponed: 0,
            };
          });
        return novas.length ? { ...s, tasks: [...novas, ...s.tasks] } : s;
      });
      // apaga depois de salvar a central (se apagar antes e a aba fechar, a mensagem se perderia)
      setTimeout(() => supabase.from('entrada').delete().in('id', rows.map((r) => r.id)).then(() => {}, () => {}), 3000);
    };
    pull();

    // Outro aparelho mudou algo: atualiza aqui na hora.
    const ch = supabase
      .channel('central')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'central_state', filter: `user_id=eq.${user.id}` }, (p) => {
        if (p.new?.data) receberDaNuvem(p.new.data);
      })
      .subscribe();
    // canal separado: se a tabela da extensão ainda não existir, não atrapalha a sincronização
    const chEntrada = supabase
      .channel('entrada')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'entrada', filter: `user_id=eq.${user.id}` }, () => ready.current && puxarEntrada())
      .subscribe();
    // o que a Lolis marca na página dela chega na hora
    const chLolis = supabase
      .channel('lolis-feitos')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lolis_feitos' }, () => ready.current && puxarFeitosLolis())
      .subscribe();

    // iPhone: ao voltar para o app, confere se tem novidade.
    const onVis = () => document.visibilityState === 'visible' && ready.current && pull();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      supabase.removeChannel(ch);
      supabase.removeChannel(chEntrada);
      supabase.removeChannel(chLolis);
      document.removeEventListener('visibilitychange', onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  // Chegou uma versão da nuvem (ao abrir, ao voltar para o app ou por outro aparelho).
  // Se aqui tem mudança que ainda não subiu, junta as duas; senão fica a da nuvem.
  // (se a migração mudou algo, lastJson fica com a versão crua e o efeito de salvar sobe a nova)
  function receberDaNuvem(cru) {
    const json = JSON.stringify(cru);
    if (json === lastJson.current) return;
    // aviso atrasado de uma versão mais velha do que a que já temos: ignora
    if ((Number(cru?._v) || 0) < (Number(baseRef.current?._v) || 0)) return;
    const deles = migrate(cru);
    const base = baseRef.current;
    lastJson.current = json;
    baseRef.current = deles;
    setState((meu) => (ready.current && base ? mesclar(base, meu, deles) : deles));
  }

  // Cada mudança vai para a nuvem (agrupando cliques rápidos). Só grava se a nuvem ainda estiver na versão
  // que este aparelho viu por último (_v). Se outro aparelho gravou antes, busca a versão nova, junta com o
  // que mudou aqui e grava de novo: um aparelho desatualizado nunca apaga o que foi feito em outro.
  useEffect(() => {
    if (!ready.current) return;
    if (JSON.stringify(state) === lastJson.current) return;
    setSync('saving');
    const t = setTimeout(() => subir(), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, user.id]);

  async function subir() {
    if (salvando.current) return void (salvando.current.denovo = true);
    salvando.current = { denovo: false };
    try {
      for (let tentativa = 0; tentativa < 4; tentativa++) {
        const meu = stateRef.current;
        if (JSON.stringify(meu) === lastJson.current) return setSync('ok');
        const v = Number(baseRef.current?._v) || 0;
        const novo = { ...meu, _v: v + 1 };
        const agora = new Date().toISOString();
        // primeira vez com versão: grava direto (a nuvem ainda não tem _v)
        const direto = () => supabase.from('central_state').upsert({ user_id: user.id, data: novo, updated_at: agora }).select('user_id');
        let { data: rows, error } = v ? await supabase.from('central_state').update({ data: novo, updated_at: agora }).eq('user_id', user.id).eq('data->>_v', String(v)).select('user_id') : await direto();
        // se o banco recusar a gravação com versão, grava do jeito antigo em vez de travar
        if (error && v) ({ data: rows, error } = await direto());
        if (error) return setSync('offline');
        if (rows?.length) {
          lastJson.current = JSON.stringify(novo);
          baseRef.current = novo;
          // o que mudou aqui enquanto gravava continua (e sobe no próximo salvamento)
          setState((s) => (s === meu ? novo : { ...s, _v: v + 1 }));
          setSync('ok');
          saveAgenda(user.id, novo);
          return;
        }
        // outro aparelho gravou antes: busca a versão nova e junta com o que mudou aqui
        const { data, error: e2 } = await supabase.from('central_state').select('data').eq('user_id', user.id).maybeSingle();
        if (e2 || !data) return setSync('offline');
        const base = baseRef.current;
        const deles = migrate(data.data);
        const junto = mesclar(base, meu, deles);
        lastJson.current = JSON.stringify(data.data);
        baseRef.current = deles;
        stateRef.current = junto;
        setState((s) => (s === meu ? junto : mesclar(base, s, deles)));
      }
      setSync('offline');
    } finally {
      const denovo = salvando.current?.denovo;
      salvando.current = null;
      if (denovo) subir();
    }
  }

  const actions = useMemo(() => {
    const patchTask = (id, fn) => setState((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...fn(t) } : t)) }));
    return {
      addTask: (t) =>
        setState((s) => ({
          ...s,
          tasks: [
            { id: uid(), done: false, createdAt: today(), postponed: 0, notes: '', who: 'laura', area: 'ranken', urgent: false, due: null, ...t },
            ...s.tasks,
          ],
        })),
      updateTask: (id, patch) => patchTask(id, () => patch),
      // WhatsApp: resolvido some até chegar mensagem nova naquela conversa; ignorar = nunca mais mostra
      resolverWhats: (nome, prev) => setState((s) => ({ ...s, whatsResolvidos: { ...(s.whatsResolvidos || {}), [nome]: prev } })),
      ignorarWhats: (nome) => setState((s) => ({ ...s, whatsIgnorados: { ...(s.whatsIgnorados || {}), [nome]: true } })),
      // tarefa que veio das Atividades do Hub: feita aqui entra na fila para a extensão concluir lá também
      toggleTask: (id) =>
        setState((s) => {
          const t = s.tasks.find((x) => x.id === id);
          if (!t) return s;
          const done = !t.done;
          const resto = (s.hubConcluir || []).filter((h) => h.titulo !== t.title);
          return {
            ...s,
            ...(t.hubLaura || t.hubLolis ? { hubConcluir: done ? [...resto, { titulo: t.title, em: today(), ...(t.hubLolis ? { lolis: true } : {}) }] : resto } : {}),
            tasks: s.tasks.map((x) => (x.id === id ? { ...x, done, doneAt: done ? today() : null } : x)),
          };
        }),
      postpone: (id, days = 1) =>
        patchTask(id, (t) => ({ due: addDays(t.due && t.due > today() ? t.due : today(), days), postponed: (t.postponed || 0) + 1 })),
      deleteTask: (id) =>
        setState((s) => {
          const t = s.tasks.find((x) => x.id === id);
          if (t?.anexos?.length) apagarAnexos(t.anexos); // as imagens saem do Storage junto
          return { ...s, tasks: s.tasks.filter((x) => x.id !== id) };
        }),

      toggleRoutine: (rid, date, valor) =>
        setState((s) => {
          const k = `${rid}:${date}`;
          const routineDone = { ...s.routineDone };
          if (valor !== undefined) {
            if (valor === null) delete routineDone[k];
            else routineDone[k] = valor;
          } else if (routineDone[k]) delete routineDone[k];
          else routineDone[k] = true;
          // cobrança Pix feita: a tarefa "Cobrar mensalidade Pix — Nome" do Hub também é concluída lá (pela extensão)
          if (rid.startsWith('pix:')) {
            const nome = s.pixCobrar?.itens?.find((i) => `pix:${i.id}` === rid)?.nome;
            if (nome) {
              const resto = (s.hubConcluir || []).filter((h) => h.pix !== nome);
              return { ...s, routineDone, hubConcluir: routineDone[k] ? [...resto, { pix: nome, em: today() }] : resto };
            }
          }
          return { ...s, routineDone };
        }),
      // inadimplentes: "falei hoje" (data do contato, por id da cobrança) e as mensagens padrão editáveis
      // x = a pessoa da lista; dia = data do contato (null desfaz o de hoje)
      falarInadimplente: (x, dia) =>
        setState((s) => {
          const base = s.inadHist || atualizarHistorico({}, s.inadimplentesHub?.itens || [], today(), s.inadimplentesContato || {});
          return { ...s, inadHist: marcarContato(base, x, dia, today()) };
        }),
      // "não cobrar mais" (quem avisou que não vai mais jogar): dia marca, null volta a cobrar
      // baixaHub: a Laura confirmou que a extensão deve dar baixa no Hub (Não pagou › Registrar baixa); fica na fila hubBaixas
      naoCobrarInadimplente: (x, dia, baixaHub = false) =>
        setState((s) => {
          const base = s.inadHist || atualizarHistorico({}, s.inadimplentesHub?.itens || [], today(), s.inadimplentesContato || {});
          const fila = (s.hubBaixas || []).filter((h) => h.id !== x.id);
          return { ...s, inadHist: marcarNaoCobrar(base, x, dia, today()), hubBaixas: dia && baixaHub ? [...fila, { id: x.id, nome: x.nome, em: today() }] : fila };
        }),
      setMsgInadimplentes: (patch) => setState((s) => ({ ...s, msgInadimplentes: { ...(s.msgInadimplentes || {}), ...patch } })),
      // saúde: remédios (cadastro e "tomei") e o ciclo menstrual (dias de menstruação, fluxo e sintomas)
      addRemedio: (r) => setState((s) => ({ ...s, remedios: [...(s.remedios || []), { id: uid(), ativo: true, inicio: today(), ...r }] })),
      updateRemedio: (id, patch) => setState((s) => ({ ...s, remedios: (s.remedios || []).map((r) => (r.id === id ? { ...r, ...patch } : r)) })),
      deleteRemedio: (id) => setState((s) => ({ ...s, remedios: (s.remedios || []).filter((r) => r.id !== id) })),
      // chave: 'AAAA-MM-DD|id' ou 'AAAA-MM-DD|id@HH:MM' (ver chaveTomado em saude.js)
      tomarRemedio: (chave, hora) =>
        setState((s) => {
          const t = { ...(s.remediosTomados || {}) };
          if (hora) t[chave] = hora;
          else delete t[chave];
          return { ...s, remediosTomados: t };
        }),
      setMenstruacao: (date, fluxo) =>
        setState((s) => {
          const dias = { ...(s.ciclo?.dias || {}) };
          if (fluxo) dias[date] = fluxo;
          else delete dias[date];
          return { ...s, ciclo: { ...(s.ciclo || {}), dias } };
        }),
      // menstruação por período: começou em `inicio` e parou em `fim` (sem fim = ainda está menstruada).
      // `antes` é o período que está sendo editado (os dias dele saem antes de gravar o novo)
      salvarPeriodo: ({ inicio, fim, antes }) =>
        setState((s) => {
          const c = s.ciclo || {};
          const velhos = c.dias || {};
          const dias = { ...velhos };
          let emAndamento = c.emAndamento || null;
          if (antes) {
            for (let d = antes.inicio; d <= antes.fim; d = addDays(d, 1)) delete dias[d];
            if (emAndamento && emAndamento >= antes.inicio && emAndamento <= antes.fim) emAndamento = null;
          }
          if (fim) {
            for (let d = inicio; d <= fim; d = addDays(d, 1)) dias[d] = velhos[d] || 'medio';
            if (emAndamento && emAndamento >= inicio && emAndamento <= fim) emAndamento = null;
          } else {
            for (let d = inicio; d <= today(); d = addDays(d, 1)) dias[d] = velhos[d] || 'medio';
            emAndamento = inicio;
          }
          return { ...s, ciclo: { ...c, dias, emAndamento } };
        }),
      apagarPeriodo: ({ inicio, fim }) =>
        setState((s) => {
          const c = s.ciclo || {};
          const dias = { ...(c.dias || {}) };
          for (let d = inicio; d <= fim; d = addDays(d, 1)) delete dias[d];
          const emAndamento = c.emAndamento && c.emAndamento >= inicio && c.emAndamento <= fim ? null : c.emAndamento || null;
          return { ...s, ciclo: { ...c, dias, emAndamento } };
        }),
      pararPeriodo: (fim) =>
        setState((s) => {
          const c = s.ciclo || {};
          if (!c.emAndamento) return s;
          const dias = { ...(c.dias || {}) };
          for (let d = c.emAndamento; d <= fim; d = addDays(d, 1)) dias[d] = dias[d] || 'medio';
          for (const d of Object.keys(dias)) if (d > fim && d <= today() && d >= c.emAndamento) delete dias[d];
          return { ...s, ciclo: { ...c, dias, emAndamento: null } };
        }),
      toggleSintoma: (date, sintoma) =>
        setState((s) => {
          const sintomas = { ...(s.ciclo?.sintomas || {}) };
          const atual = sintomas[date] || [];
          const novo = atual.includes(sintoma) ? atual.filter((x) => x !== sintoma) : [...atual, sintoma];
          if (novo.length) sintomas[date] = novo;
          else delete sintomas[date];
          return { ...s, ciclo: { ...(s.ciclo || {}), sintomas } };
        }),
      // cobrança Pix (vem do Hub todo dia): passa para a Lolis ou volta para a Laura
      pixPraLolis: (id, lolis) =>
        setState((s) => {
          const pixLolis = { ...(s.pixLolis || {}) };
          if (lolis) pixLolis[id] = true;
          else delete pixLolis[id];
          return { ...s, pixLolis };
        }),
      addRoutine: (r) => setState((s) => ({ ...s, routines: [...s.routines, { id: uid(), active: true, createdAt: today(), ...r }] })),
      updateRoutine: (id, patch) => setState((s) => ({ ...s, routines: s.routines.map((r) => (r.id === id ? { ...r, ...patch } : r)) })),
      deleteRoutine: (id) => setState((s) => ({ ...s, routines: s.routines.filter((r) => r.id !== id) })),

      createProject: ({ templateId, name, start, end, area }) =>
        setState((s) => {
          const tpl = TEMPLATES.find((t) => t.id === templateId);
          const pid = uid();
          const tasks = tpl.items
            .filter((it) => it.anchor === 'start' || end)
            .map((it) => ({
              id: uid(),
              title: it.title,
              area,
              who: it.who,
              urgent: it.urgent,
              phase: it.phase,
              projectId: pid,
              due: addDays(it.anchor === 'end' ? end : start, it.offset),
              done: false,
              createdAt: today(),
              postponed: 0,
              notes: '',
            }));
          return {
            ...s,
            projects: [{ id: pid, name, templateId, area, start, end: end || null, createdAt: today() }, ...s.projects],
            tasks: [...tasks, ...s.tasks],
          };
        }),
      deleteProject: (id) =>
        setState((s) => ({ ...s, projects: s.projects.filter((p) => p.id !== id), tasks: s.tasks.filter((t) => t.projectId !== id) })),

      addMarco: (m) => setState((s) => ({ ...s, marcos: [...s.marcos, { id: uid(), ...m }] })),
      deleteMarco: (id) => setState((s) => ({ ...s, marcos: s.marcos.filter((m) => m.id !== id) })),

      // Gralha: cada mudança de etapa do pedido fecha a cobrança anterior e cria a próxima.
      addPedido: (p) =>
        setState((s) => {
          const id = uid();
          const ped = { id, stage: 'enviado', createdAt: today(), history: [{ stage: 'enviado', date: today() }], ...p };
          const s2 = { ...s, pedidos: [ped, ...(s.pedidos || [])], tasks: [stageTask(id, p.cliente, 'enviado'), ...s.tasks] };
          return { ...s2, tasks: tarefasEnvio(s2, ped) };
        }),
      moveStage: (id, stage) =>
        setState((s) => {
          const ped = (s.pedidos || []).find((p) => p.id === id);
          const next = stageTask(id, ped.cliente, stage);
          const extras = stage === 'contrato' ? tarefasDoContrato(s, ped, today()) : [];
          const s2 = {
            ...s,
            pedidos: s.pedidos.map((p) => (p.id === id ? { ...p, stage, history: [...(p.history || []), { stage, date: today() }] } : p)),
            tasks: [
              ...(next ? [next] : []),
              ...extras,
              ...s.tasks.map((t) => (t.pedidoId === id && !t.done ? { ...t, done: true, doneAt: today() } : t)),
            ],
          };
          // perdido: o aviso da data especial some
          return stage === 'perdido' ? { ...s2, tasks: tarefasEnvio(s2, s2.pedidos.find((p) => p.id === id)) } : s2;
        }),
      // depois do contrato: 1ª parcela, produção/entrega e 2ª parcela (cada passo fecha ou cria a tarefa certa)
      setPosVenda: (id, patch) =>
        setState((s) => {
          const ped = (s.pedidos || []).find((p) => p.id === id);
          if (!ped) return s;
          const pos = { ...(ped.pos || {}), ...patch };
          for (const k of Object.keys(pos)) if (pos[k] == null) delete pos[k];
          let tasks = s.tasks;
          const fechar = (fn) => (tasks = tasks.map((t) => (fn(t) && !t.done ? { ...t, done: true, doneAt: today() } : t)));
          const ehCobranca2 = (t) => t.pedidoPos === id && COBRANCA2.test(t.title);
          const novaCobranca = (due, urgent) => ({ id: uid(), title: `Cobrar 2ª parcela: ${ped.cliente}`, area: 'gralha', who: 'laura', urgent, due, done: false, createdAt: today(), postponed: 0, notes: notaCobranca(ped), pedidoPos: id });
          if (patch.pago1) {
            fechar((t) => t.pedidoId === id && /pagamento dos 50%/i.test(t.title));
            // 1ª paga (PIX 50/50): a cobrança da 2ª chega sozinha 3 dias úteis antes da entrega prevista
            if (pagaEmDuas(ped) && !pos.pago2 && !tasks.some(ehCobranca2)) tasks = [novaCobranca(diaCobranca2(s, previsaoDe(ped, pos)), false), ...tasks];
          }
          if (patch.entregue) {
            fechar((t) => t.pedidoPos === id && /produção e envio/i.test(t.title));
            if (!pos.pago2 && !tasks.some((t) => ehCobranca2(t) && !t.done)) tasks = [novaCobranca(today(), true), ...tasks];
          }
          if (patch.pago2) fechar(ehCobranca2);
          if (patch.previsao) {
            tasks = tasks.map((t) => (t.pedidoPos === id && /produção e envio/i.test(t.title) && !t.done ? { ...t, due: addDays(patch.previsao, -3) } : t));
            tasks = tasks.map((t) => (ehCobranca2(t) && !t.done && !pos.entregue ? { ...t, due: diaCobranca2(s, patch.previsao) } : t));
          }
          return { ...s, tasks, pedidos: s.pedidos.map((p) => (p.id === id ? { ...p, pos } : p)) };
        }),
      // venda fechada antes da central existir: entra direto em "Contratos fechados", para o histórico e a comissão
      addVendaAntiga: ({ cliente, data, total, cidade, ativacao }) =>
        setState((s) => {
          const id = uid();
          const ped = { id, cliente, cidade: cidade || '', ativacao: ativacao || '', tipo: 'qtd', itens: [], frete: 0, total: Number(total) || 0, mensagem: '', historico: true, stage: 'contrato', createdAt: data, history: [{ stage: 'contrato', date: data }], pos: { pago1: data, entregue: data, pago2: data } };
          const de = recorrente(ped, data);
          return { ...s, pedidos: [ped, ...(s.pedidos || [])], tasks: de && de.due > today() ? [de, ...s.tasks] : s.tasks };
        }),
      updatePedido: (id, patch) =>
        setState((s) => {
          if (!s.pedidos.some((p) => p.id === id)) return s; // já excluído (ex.: rascunho do contrato salvando depois de excluir)
          const s2 = { ...s, pedidos: s.pedidos.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
          if (!('envioAte' in patch) && !('cliente' in patch)) return s2;
          const tasks = tarefasEnvio(s2, s2.pedidos.find((p) => p.id === id));
          return tasks === s.tasks ? s2 : { ...s2, tasks };
        }),
      deletePedido: (id) =>
        setState((s) => ({ ...s, pedidos: s.pedidos.filter((p) => p.id !== id), tasks: s.tasks.filter((t) => ![t.pedidoId, t.pedidoPos, t.pedidoRecorrente, t.pedidoEnvio].includes(id) || t.done) })),

      // lista "Acabou? Puxa daqui" da Lolis
      // contato do apoiador que vai para os atletas (sobrepõe o que veio da Programação do Hub); vazio = usa o do Hub
      setContatoApoiador: (chave, patch) =>
        setState((s) => {
          const c = { ...(s.contatosApoiadores || {}) };
          const v = { ...(c[chave] || {}), ...patch };
          if (!v.telefone && !v.contato) delete c[chave];
          else c[chave] = v;
          return { ...s, contatosApoiadores: c };
        }),
      // mensagem do 6x0 por cidade (vazio = volta ao texto padrão)
      setMensagem6x0: (cidade, texto) =>
        setState((s) => {
          const m = { ...(s.mensagens6x0 || {}) };
          if (texto && texto.trim()) m[cidade] = texto;
          else delete m[cidade];
          return { ...s, mensagens6x0: m };
        }),
      setLolisAvisos: (avisos) => setState((s) => ({ ...s, lolisAvisos: avisos })),
      setLolisBanco: (fn) => setState((s) => ({ ...s, lolisBanco: fn(s.lolisBanco || []) })),
      // Acompanhamento da Lolis: metas editáveis (vazio = volta ao padrão)
      setLolisMetas: (patch) =>
        setState((s) => {
          const m = { ...(s.lolisMetas || {}), ...patch };
          for (const k of Object.keys(m)) if (m[k] === '' || m[k] == null) delete m[k];
          return { ...s, lolisMetas: m };
        }),
      // modelo da mensagem de cada tipo de cobrança/elogio (vazio = volta ao texto padrão)
      setLolisModelo: (tipo, texto) =>
        setState((s) => {
          const m = { ...(s.lolisModelos || {}) };
          if (texto && texto.trim()) m[tipo] = texto;
          else delete m[tipo];
          return { ...s, lolisModelos: m };
        }),
      // cobrança que fica na lista N dias úteis vira tarefa da Laura "Cobrar Lolis: …" (com o contexto nas notas)
      escalarCobrancasLolis: (ativas) =>
        setState((s) => {
          const ref = today();
          const { reg, criar } = escalar(s.lolisCobrancas, ativas, ref, (desde) => diasUteisEntre(desde, ref, (d) => isWorkday(s, d)), metasLolis(s));
          if (reg === s.lolisCobrancas && !criar.length) return s;
          const novas = criar.map((t) => ({ id: uid(), done: false, createdAt: ref, postponed: 0, who: 'laura', area: 'ranken', urgent: false, due: ref, ...t }));
          return { ...s, lolisCobrancas: reg, tasks: [...novas, ...s.tasks] };
        }),
      setMelhoresWho: (who) => setState((s) => ({ ...s, melhoresWho: who })),
      // Plano: iniciativas, radar descartado, metas do mês e números da semana
      // links dos modelos do Canva da Lolis (6x0, vouchers)
      setCanva: (id, url) => setState((s) => ({ ...s, canva: { ...(s.canva || {}), [id]: url.trim() } })),
      // frase do parabéns do sorteio diário, por cidade|esporte|dia (vazio = frase automática)
      setFraseSorteio: (chave, texto) =>
        setState((s) => {
          const frasesSorteio = { ...(s.frasesSorteio || {}) };
          if (texto.trim()) frasesSorteio[chave] = texto;
          else delete frasesSorteio[chave];
          return { ...s, frasesSorteio };
        }),
      // link da Página da Lolis (novo link = o antigo para de funcionar)
      novoLinkLolis: () =>
        setState((s) => {
          const token = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, '0')).join('');
          if (s.lolisToken) supabase.from('lolis_pagina').delete().eq('token', s.lolisToken).then(() => {}, () => {});
          return { ...s, lolisToken: token };
        }),
      // Plano 2027: começa das frentes sugeridas e passa a ser salvo na primeira edição
      setPlano27: (fn) => setState((s) => ({ ...s, plano27: fn(s.plano27 || planoInicial()) })),
      setPlano: (fn) => setState((s) => ({ ...s, plano: fn({ iniciativas: [], ocultos: [], metas: {}, numeros: {}, ...(s.plano || {}) }) })),
      // contas fixas pessoais (nome, valor, dia do vencimento)
      addConta: (c) => setState((s) => ({ ...s, contas: [...(s.contas || []), { id: uid(), ativo: true, ...c }] })),

      // Financeiro pessoal (extratos do Nubank e lançamentos à mão)
      importarFinancas: (itens, nome, periodo, saldo) => setState((s) => mesclarFinancas(s, itens, nome, periodo, saldo)),
      // saldo de hoje de cada lugar guardado (à mão, ou pelo extrato de custódia do Nubank: { lugar, valor, liquido, em })
      setSaldoGuardado: (lugar, valor, extra = {}) =>
        setState((s) => {
          const fin = { transacoes: {}, regras: {}, ...(s.financas || {}) };
          const saldos = { ...(fin.saldos || {}) };
          if (valor === null) delete saldos[lugar];
          else saldos[lugar] = { valor, em: today(), ...extra };
          return { ...s, financas: { ...fin, saldos } };
        }),
      setCategoriaTransacao: (id, cat, lembrar) =>
        setState((s) => {
          const fin = { transacoes: {}, regras: {}, ...(s.financas || {}) };
          const t = fin.transacoes[id];
          if (!t) return s;
          // "lembrar": vale para todas desta pessoa/loja (as escolhidas uma a uma continuam)
          const regras = lembrar ? { ...fin.regras, [chaveDe(t.desc)]: cat } : fin.regras;
          return { ...s, financas: { ...fin, regras, transacoes: { ...fin.transacoes, [id]: { ...t, catManual: lembrar ? undefined : cat, cat: t.cat === 'ignorar' && cat !== 'ignorar' ? undefined : t.cat } } } };
        }),
      addTransacao: (t) => setState((s) => {
        const fin = { transacoes: {}, regras: {}, ...(s.financas || {}) };
        const id = `manual:${uid()}`;
        return { ...s, financas: { ...fin, transacoes: { ...fin.transacoes, [id]: { id, origem: 'manual', ...t } } } };
      }),
      // marcas numa movimentação: { extra: true } (fora do comum) ou { normal: true } (avaliou: é normal)
      setTransacao: (id, patch) =>
        setState((s) => {
          const fin = { transacoes: {}, ...(s.financas || {}) };
          if (!fin.transacoes[id]) return s;
          return { ...s, financas: { ...fin, transacoes: { ...fin.transacoes, [id]: { ...fin.transacoes[id], ...patch } } } };
        }),
      deleteTransacao: (id) => setState((s) => {
        const fin = { transacoes: {}, ...(s.financas || {}) };
        const transacoes = { ...fin.transacoes };
        delete transacoes[id];
        return { ...s, financas: { ...fin, transacoes } };
      }),
      setCartao: (patch) => setState((s) => ({ ...s, financas: { transacoes: {}, regras: {}, ...(s.financas || {}), cartao: { fecha: 2, vence: 9, ...(s.financas?.cartao || {}), ...patch } } })),
      setMetaGuardado: (lugar, valor) =>
        setState((s) => {
          const fin = { transacoes: {}, regras: {}, ...(s.financas || {}) };
          const metas = { ...(fin.metas || {}) };
          if (!valor) delete metas[lugar];
          else metas[lugar] = valor;
          return { ...s, financas: { ...fin, metas } };
        }),
      setMeuNome: (meuNome) => setState((s) => ({ ...s, financas: { transacoes: {}, regras: {}, ...(s.financas || {}), meuNome } })),
      updateConta: (id, patch) => setState((s) => ({ ...s, contas: (s.contas || []).map((c) => (c.id === id ? { ...c, ...patch } : c)) })),
      deleteConta: (id) => setState((s) => ({ ...s, contas: (s.contas || []).filter((c) => c.id !== id) })),
      // dá baixa de vários itens de uma vez (tarefas e rotinas)
      darBaixa: (itens) =>
        setState((s) => {
          const ids = new Set(itens.filter((x) => x.kind === 'task').map((x) => x.id));
          const routineDone = { ...s.routineDone };
          for (const x of itens) if (x.kind === 'routine') routineDone[`${x.id}:${x.date}`] = true;
          return { ...s, routineDone, tasks: s.tasks.map((t) => (ids.has(t.id) ? { ...t, done: true, doneAt: today() } : t)) };
        }),
      // relatórios do dia: chave 'relatosLolis' (texto que ela manda) ou 'relatosLaura' (anotações suas)
      setRelato: (chave, date, texto) =>
        setState((s) => {
          const r = { ...(s[chave] || {}) };
          if (texto.trim()) r[date] = texto.trim();
          else delete r[date];
          return { ...s, [chave]: r };
        }),
      // Uniformes › Contatos (CRM): patch null apaga o contato
      setContato: (id, patch) =>
        setState((s) => {
          const crm = { ...(s.crm || {}) };
          if (patch === null) delete crm[id];
          else crm[id] = { ...(crm[id] || {}), ...patch };
          return { ...s, crm };
        }),
      setCrmModelo: (id, texto) => setState((s) => ({ ...s, crmModelos: { ...(s.crmModelos || {}), [id]: texto || undefined } })),
      setGralhaCfg: (patch) => setState((s) => ({ ...s, gralhaCfg: { comissao: 8, base: 'total', meta: 1000, ...(s.gralhaCfg || {}), ...patch } })),
      addFolga: (date, nome) => setState((s) => ({ ...s, folgas: { ...(s.folgas || {}), [date]: nome || 'Folga' } })),
      removeFolga: (date) =>
        setState((s) => {
          const folgas = { ...(s.folgas || {}) };
          delete folgas[date];
          return { ...s, folgas };
        }),
      toggleFeriado: (date) =>
        setState((s) => {
          const ig = s.feriadosIgnorados || [];
          return { ...s, feriadosIgnorados: ig.includes(date) ? ig.filter((d) => d !== date) : [...ig, date] };
        }),
      setCampanha: (id, patch) => setState((s) => ({ ...s, campanhas: { ...(s.campanhas || {}), [id]: { ...((s.campanhas || {})[id] || {}), ...patch } } })),
      setNotif: (patch) =>
        setState((s) => {
          const atual = { manha: true, tarde: true, noite: true, ...(s.notif || {}) };
          return { ...s, notif: { ...atual, ...patch, horarios: { ...(atual.horarios || {}), ...(patch.horarios || {}) } } };
        }),
      replaceAll: (next) => setState(next),
    };
  }, []);

  return <Ctx.Provider value={{ state, sync, user, ...actions }}>{children}</Ctx.Provider>;
}

export const useStore = () => useContext(Ctx);
