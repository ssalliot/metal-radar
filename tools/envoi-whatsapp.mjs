// Envoie un résumé WhatsApp des nouveautés Metal Radar.
// Usage: node tools/envoi-whatsapp.mjs <dossier mail-images> <nb nouveautés> [test]
// 1) Green-API (WhatsApp de Seb relié par QR code) : secrets GREENAPI_URL, GREENAPI_ID, GREENAPI_TOKEN.
//    Le message part dans le groupe WhatsApp nommé WHATSAPP_GROUPE (par défaut « Metal Radar »), où Seb ajoute qui il veut.
// 2) CallMeBot (une clé par personne) : secret WHATSAPP_CALLMEBOT="+336xxxxxxxx:clé,+336yyyyyyyy:clé", Seb en premier,
//    les envois de test ne partent qu'à la 1re entrée.
// Numéros, clés et jetons restent dans les secrets GitHub, jamais dans ce dépôt public.
import fs from 'fs'; import path from 'path'; import vm from 'vm';
const [,, dir, n, test] = process.argv;
const SITE = 'https://ssalliot.github.io/metal-radar/';
let dest = (process.env.WHATSAPP_CALLMEBOT || '').split(/[,;\s]+/).filter(Boolean).map(e => {
  const i = e.lastIndexOf(':'); return { phone: e.slice(0, i).replace(/[^\d+]/g, ''), key: e.slice(i + 1) };
}).filter(d => d.phone && d.key);
const G = { url: (process.env.GREENAPI_URL || '').trim().replace(/\/+$/, ''), id: (process.env.GREENAPI_ID || '').trim(), token: (process.env.GREENAPI_TOKEN || '').trim() };
const greenOn = G.url && G.id && G.token;
if (G.url && !/^https?:/i.test(G.url)) G.url = 'https://' + G.url;
try { if (G.url) G.url = new URL(G.url).origin; } catch { console.log('GREENAPI_URL illisible (longueur', G.url.length, ')'); }
G.id = G.id.replace(/\D/g, '');
if (!dest.length && !greenOn && !process.env.APERCU) { console.log('Aucun secret WhatsApp : pas de WhatsApp.'); process.exit(0); }
if (test) dest = dest.slice(0, 1);
const N = Number(n);
// Favoris sans billet : liste partagée lue dans la base de la page (FAVDB), billets pris d'après TIX.
async function favoris() {
  try {
    const page = fs.readFileSync(path.join(process.env.GITHUB_WORKSPACE || '.', 'index.html'), 'utf8');
    const db = process.env.FAVDB || (page.match(/^const FAVDB='([^']*)';/m) || [])[1];
    if (!db) return [];
    const tix = vm.runInNewContext((page.match(/^const TIX=(\[.*?\]);/m) || [])[1] || '[]');
    const r = await fetch(db + '/favoris.json'); if (!r.ok) throw new Error('HTTP ' + r.status);
    const jour = s => Date.parse(s + 'T00:00:00Z');
    const auj = jour(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }));
    return Object.values(await r.json() || {})
      .filter(x => x && /^\d{4}-\d\d-\d\d$/.test(x.d) && typeof x.n === 'string' && jour(x.d) >= auj
        && !tix.some(([d, t]) => d === x.d && x.n.toLowerCase().includes(t.toLowerCase())))
      .sort((a, b) => a.d < b.d ? -1 : 1)
      .map(x => {
        const j = Math.round((jour(x.d) - auj) / 864e5);
        // liste modifiable par tous : pas de mise en forme ni de lien glissés dans le message
        const nom = x.n.replace(/[\s*_~`]+/g, ' ').replace(/(https?:\/\/|www\.)\S*/gi, '').trim().slice(0, 80);
        const date = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(jour(x.d));
        return `${j ? 'J-' + j : 'Jour J'} · ${nom} (${date})`;
      });
  } catch (e) { console.log('Favoris illisibles :', e.message); return []; }
}
const F = await favoris();
if (!N && !F.length && !test) { console.log('Ni nouveauté ni favori : pas de WhatsApp.'); process.exit(0); }
const LIEN = SITE + '#nouveautes'; // ouvre la page avec la carte « Nouveautés » déjà sélectionnée
// Une ligne courte par nouveauté, rangée par section (texte brut des lignes de la page, cf. mail-html.mjs)
const propre = t => t.replace(/Nouveaux?|Nouveau/g, '').replace(/\s+/g, ' ').replace(/\s*·\s*$/, '').trim();
const lignes = s => s.split('\n').map(l => l.trim()).filter(l => l && !/^Nouveaux?$/.test(l));
// Juste les noms (groupes, ou festivals pour la section violette), une ligne par section (Seb, 18/12)
const nom = ({ id, text }) => {
  const L = lignes(text);
  if (id === 's10' || id === 's12' || id === 'festivals') return propre(L[2] || '');
  if (id === 'sgr') return propre(L[0] || '');
  return propre(L[0] || '');
};
const SECTIONS = [['s10', '🔴', 'Les 10 prochains jours'], ['s12', '🔵', 'Grandes salles'], ['festivals', '🟣', 'Festivals'], ['sgr', '🟠', 'Vos groupes']];
let items = [];
try { items = JSON.parse(fs.readFileSync(path.join(dir, 'nouveautes.json'), 'utf8')); } catch {}
const MAXSEC = 10;
const corps = [];
for (const [id, emo, titre] of SECTIONS) {
  const L = [...new Set(items.filter(i => i.id === id).flatMap(i => id === 'festivals' ? [nom(i)] : nom(i).split(/\s+[+•]\s+/)).map(t => t.trim()).filter(Boolean))];
  if (!L.length) continue;
  const plus = L.length > MAXSEC ? ` +${L.length - MAXSEC}` : '';
  corps.push('', `${emo} *${titre} :*`, `_${L.slice(0, MAXSEC).join(', ')}_${plus}`);
}
if (F.length) corps.push('', '⭐ *Favoris, billets à prendre :*', ...F.slice(0, MAXSEC), ...(F.length > MAXSEC ? [`+${F.length - MAXSEC} autres`] : []));
const titre = N || test ? `${N} nouveauté${N > 1 ? 's' : ''} métal` : 'Vos favoris métal';
const msg = [`🤘 *${test ? '[Test] ' : ''}${titre}*`, N || test ? LIEN : SITE, ...corps].join('\n');
console.log(msg);
if (process.env.APERCU) process.exit(0); // essai : message affiché, rien d'envoyé
let ok = 0, total = dest.length;
if (greenOn) {
  total++;
  const api = m => `${G.url}/waInstance${G.id}/${m}/${G.token}`;
  const nom = (process.env.WHATSAPP_GROUPE || 'Metal Radar').trim().toLowerCase();
  try {
    let groupes = [];
    for (let essai = 0; essai < 3 && !groupes.length; essai++) {
      if (essai) await new Promise(r => setTimeout(r, 5000));
      groupes = await (await fetch(api('getContacts') + '?group=true')).json();
    }
    const g = groupes.find(c => (c.name || c.contactName || '').trim().toLowerCase() === nom);
    if (!g) throw new Error(`groupe « ${nom} » introuvable parmi ${groupes.length} groupe(s) : ${groupes.map(c => c.name).join(', ')}`);
    const r = await fetch(api('sendMessage'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chatId: g.id, message: msg, linkPreview: true }) });
    const body = await r.text();
    console.log('WhatsApp groupe :', r.ok ? 'envoyé' : 'échec', '-', body.slice(0, 160));
    if (r.ok) ok++;
  } catch (e) { console.log('WhatsApp groupe : échec -', e.message, e.cause?.code || '', e.cause?.message || '', '| URL', G.url.replace(/\d/g, '#'), '| id', G.id.length, 'chiffres | jeton', G.token.length, 'caractères'); }
}
for (const [i, d] of dest.entries()) {
  const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(d.phone)}&apikey=${encodeURIComponent(d.key)}&text=${encodeURIComponent(msg)}`;
  try {
    const r = await fetch(url); const body = (await r.text()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const good = r.ok && !/error|invalid|not active|apikey is not/i.test(body);
    console.log(`WhatsApp n°${i + 1} :`, good ? 'envoyé' : 'échec', '-', body.slice(0, 160));
    if (good) ok++;
  } catch (e) { console.log(`WhatsApp n°${i + 1} : échec -`, e.message); }
  await new Promise(r => setTimeout(r, 3000));
}
console.log(`WhatsApp : ${ok}/${total} envoyés`);
if (!ok) process.exit(1);
