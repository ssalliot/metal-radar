// Metal Radar : liste des nouveautés du jour, lue dans les DONNÉES de la page (index.html), pour le message WhatsApp.
// Remplace depuis le 22/12 l'ancien rendu du mail (mail arrêté le 18/12, ancienne version dans l'historique git) :
// il cliquait dans la page et cassait à chaque changement de mise en page.
// Usage: node mail-html.mjs <dossier du site> <outdir> [AAAA-MM-JJ]
//   -> <outdir>/nouveautes.json ([{id,text}]) et, en dernière ligne, {"day":…,"new":…}
import fs from 'fs'; import path from 'path'; import vm from 'vm';
const [,, site, outdir, dayArg] = process.argv;
const day = dayArg || new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
fs.mkdirSync(outdir, { recursive: true });
const src = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
const get = k => {
  const m = src.match(new RegExp(`^const ${k}=\\[[^\\n]*?\\];`, 'm')) || src.match(new RegExp(`^const ${k}=\\[[\\s\\S]*?^\\];`, 'm'));
  if (!m) throw Error('introuvable : ' + k);
  return vm.runInNewContext('(' + m[0].slice(k.length + 7, -1) + ')');
};
const fresh = get('NEWK').filter(k => k[2] === day);
const isNew = (d, name) => fresh.some(([a, b]) => a === d && String(name).toLowerCase().includes(String(b).toLowerCase()));
// envoi-whatsapp.mjs attend le nom en 3e ligne (en 1re pour « Vos groupes »)
const items = [
  ...get('W').filter(g => isNew(g.d, g.a)).map(g => ({ id: 's10', text: `${g.d}\n${g.v}\n${g.a}` })),
  ...get('Y').filter(r => isNew(r[0], r[1])).map(r => ({ id: 's12', text: `${r[0]}\n${r[2]}\n${r[1]}` })),
  ...get('FE').filter(f => isNew(f[1], f[0])).map(f => ({ id: 'festivals', text: `${f[1]}\n${f[2]}\n${f[0]}` })),
  ...get('EU').filter(e => isNew(e[1], e[0])).map(e => ({ id: 'sgr', text: e[0] })),
];
fs.writeFileSync(path.join(outdir, 'nouveautes.json'), JSON.stringify(items));
console.log(JSON.stringify({ day, new: items.length }));
