// Tarefas que a Lolis cria para ela mesma na página dela (sem login). Vão pelo mesmo caminho das marcações
// (lolis_anotar): chave "nova:ID", status "nova" e, na nota, { titulo, prazo } em JSON. A central lê e cria a
// tarefa dela com o id "lnID" (assim a página mostra e ela marca como feita igual às outras).

export const ehNova = (chave = '') => chave.startsWith('nova:');
export const chaveNova = (id) => `nova:${id}`;
export const idTarefaNova = (id) => `ln${id}`;
export const notaNova = (titulo, prazo) => JSON.stringify({ titulo: titulo.trim(), prazo: prazo || null });

function lerNota(nota) {
  try {
    const j = JSON.parse(nota || '');
    return j && typeof j.titulo === 'string' && j.titulo.trim() ? { titulo: j.titulo.trim().slice(0, 200), prazo: /^\d{4}-\d{2}-\d{2}$/.test(j.prazo || '') ? j.prazo : null } : null;
  } catch {
    return null;
  }
}

// rows: linhas de lolis_feitos { dia, chave, status, nota }. Cria só o que ainda não foi criado
// (lolisNovas guarda os ids já vistos: se a Laura apagar a tarefa, ela não volta).
export function aplicarNovasLolis(s, rows) {
  const vistas = s.lolisNovas || {};
  const novas = [];
  for (const r of rows) {
    if (!ehNova(r.chave) || r.status !== 'nova') continue;
    const id = r.chave.slice(5);
    if (!id || vistas[id] || novas.some((t) => t.id === idTarefaNova(id)) || s.tasks.some((t) => t.id === idTarefaNova(id))) continue;
    const n = lerNota(r.nota);
    if (!n) continue;
    const dd = `${r.dia.slice(8, 10)}/${r.dia.slice(5, 7)}`;
    novas.push({
      id: idTarefaNova(id),
      title: n.titulo,
      area: 'ranken',
      who: 'lolis',
      urgent: false,
      due: n.prazo || r.dia,
      done: false,
      createdAt: r.dia,
      postponed: 0,
      criadaPelaLolis: true,
      notes: `Criada pela Lolis na página dela em ${dd}.`,
    });
  }
  if (!novas.length) return s;
  return { ...s, tasks: [...novas, ...s.tasks], lolisNovas: { ...vistas, ...Object.fromEntries(novas.map((t) => [t.id.slice(2), t.createdAt])) } };
}
