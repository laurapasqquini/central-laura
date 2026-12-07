// Junta duas versões da central que saíram da mesma base (merge de 3 vias).
// base = o que este aparelho viu da nuvem por último; meu = o estado daqui (com o que mudou aqui);
// deles = o que está na nuvem agora (mudado por outro aparelho, pela extensão etc.).
// Regra: o que só um lado mudou, vale esse lado. Se os dois mudaram a mesma coisa:
// listas com id (tarefas, rotinas…) são juntadas item a item, objetos campo a campo, e no resto vale o daqui.
// Assim um aparelho desatualizado nunca apaga o que outro fez: ele só soma as mudanças dele.

const igual = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const ehObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const comId = (l) => Array.isArray(l) && l.length > 0 && l.every((x) => ehObj(x) && x.id != null);
const listaComId = (...ls) => ls.every((l) => Array.isArray(l) && (l.length === 0 || comId(l))) && ls.some(comId);
const primitivos = (...ls) => ls.every((l) => Array.isArray(l) && l.every((x) => x === null || typeof x !== 'object'));

export function mesclar(base, meu, deles) {
  if (igual(meu, base)) return deles;
  if (igual(deles, base) || igual(meu, deles)) return meu;
  if (ehObj(meu) && ehObj(deles)) return mesclarObj(ehObj(base) ? base : {}, meu, deles);
  if (listaComId(base || [], meu, deles)) return mesclarLista(base || [], meu, deles);
  if (primitivos(base || [], meu, deles)) return mesclarConjunto(base || [], meu, deles);
  return meu;
}

function mesclarObj(base, meu, deles) {
  const r = {};
  for (const k of new Set([...Object.keys(deles), ...Object.keys(meu)])) {
    const temB = k in base;
    const temM = k in meu;
    const temD = k in deles;
    if (temM && temD) r[k] = mesclar(base[k], meu[k], deles[k]);
    else if (temM) {
      // não está na nuvem: se estava na base, o outro lado apagou (vale apagar, a não ser que eu tenha mudado)
      if (!temB || !igual(meu[k], base[k])) r[k] = meu[k];
    } else if (!temB || !igual(deles[k], base[k])) r[k] = deles[k]; // eu apaguei e o outro não mexeu: fica apagado
  }
  return r;
}

function mesclarLista(base, meu, deles) {
  const porId = (l) => new Map(l.map((x) => [String(x.id), x]));
  const B = porId(base);
  const M = porId(meu);
  const D = porId(deles);
  const fica = (id) => {
    const b = B.get(id);
    const m = M.get(id);
    const d = D.get(id);
    if (m && d) return mesclar(b, m, d);
    if (m) return !b || !igual(m, b) ? m : null; // o outro apagou; só volta se eu mudei
    return !b || !igual(d, b) ? d : null; // eu apaguei; só volta se o outro mudou
  };
  const out = [];
  const visto = new Set();
  // novos da nuvem primeiro (as listas da central põem o novo no topo), depois a ordem daqui
  for (const x of deles) {
    const id = String(x.id);
    if (!B.has(id) && !M.has(id)) {
      visto.add(id);
      out.push(x);
    }
  }
  for (const x of [...meu, ...deles]) {
    const id = String(x.id);
    if (visto.has(id)) continue;
    visto.add(id);
    const v = fica(id);
    if (v) out.push(v);
  }
  return out;
}

function mesclarConjunto(base, meu, deles) {
  const tirados = new Set(base.filter((x) => !meu.includes(x)));
  const out = deles.filter((x) => !tirados.has(x));
  for (const x of meu) if (!base.includes(x) && !out.includes(x)) out.push(x);
  return out;
}
