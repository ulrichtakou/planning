// Parcours complets dans un vrai navigateur. Lancer avec : npm install, puis npm run test:navigateur
const fs = require('fs'), path = require('path');
const { page } = require('./outils.js');

page('ajouter, valider, modifier, supprimer', {width:1360,height:1500}, async ({ p, assert, st, shot, ok, tab, count, ask, nav }) => {
 await shot('jour'); const n0=(await st()).activities.length; await p.reload(); assert.equal((await st()).activities.length,n0); ok('recharger ne duplique rien');
 await p.click('[data-act=fixedOk]'); await p.click('.top [data-act=new]'); await shot('editeur',false);
 await p.fill('[name=title]','Dentiste'); await p.fill('[name=start]','15:30'); assert.equal(await p.inputValue('[name=end]'),'16:30'); await p.fill('[name=start]','20:30'); await p.check('[name=milestone]');
 await p.click('dialog[open] button.btn:text-is("Ajouter")');
 assert.equal(await count('.todo:has-text("Dentiste")'),1); await tab('semaine'); assert.equal(await count('.blk:has-text("Dentiste")'),1); await tab('mois'); assert.equal(await count('.cell .blk:has-text("Dentiste")'),1);
 await tab('annee'); assert.ok((await p.getAttribute('.mini-grid [data-arg="2027-01-04"]','title')).includes('Dentiste')); ok('ajout visible dans les 4 vues');
 await tab('jour'); await p.click('.todo:has-text("Anglais sur ordinateur") .check'); assert.ok((await p.textContent('.hero')).includes('1 tâche terminée')); await p.reload(); assert.equal(await count('.todo.is-done'),1); ok('validation conservée');
 await p.click('.todo.is-done [data-act=minutes]'); await p.fill('#ask [name=n]','50'); await ask('Enregistrer'); assert.ok((await p.textContent('.todo.is-done')).includes('50\u00a0min')); ok('durée réelle corrigée');
 await tab('semaine'); await p.click('.blk:has-text("Dentiste")'); await p.fill('[name=title]','Dentiste Dr'); await p.selectOption('dialog [name=mode]','weekly'); await p.click('dialog button:text-is("Enregistrer")');
 await nav(1); assert.equal(await count('.blk:has-text("Dentiste Dr")'),1); ok('ponctuelle vers récurrente');
 await p.click('.blk:has-text("Dentiste Dr")'); await p.click('dialog [data-act=delete]'); await ask('toutes les suivantes'); assert.equal(await count('.blk:has-text("Dentiste")'),0); await nav(-1); assert.equal(await count('.blk:has-text("Dentiste Dr")'),1); ok('supprimer les suivantes garde le passé');
});

page('glisser-déposer', {width:1360,height:1500}, async ({ p, assert, st, shot, ok, tab, count, ask, nav, drag }) => {
 await tab('semaine'); await shot('semaine'); const B=d=>`.col[data-drop="${d}"] .blk:has-text("business")`, col=d=>`.col[data-drop="${d}"]`;
 await drag(B('2027-01-09'),col('2027-01-06'),13*60*.8,'drag'); await ask('Seulement cette fois'); assert.equal(await count(B('2027-01-06')),1); await nav(1); assert.equal(await count(B('2027-01-16')),1); ok('glisser une occurrence ne change pas la série');
 await p.click('[data-act=undo]'); await nav(-1); assert.equal(await count(B('2027-01-09')),1); ok('annuler');
 await drag(B('2027-01-09'),col('2027-01-08'),11*60*.8); await ask('toutes les suivantes'); await nav(1); assert.equal(await count(B('2027-01-15')),1); assert.equal(await count(B('2027-01-16')),0); ok('glisser toute la série');
 await nav(-1); const s='.col[data-drop="2027-01-08"] .blk:has-text("business")'; await p.locator(s).scrollIntoViewIfNeeded(); const r=await p.locator(s).boundingBox();
 await p.mouse.move(r.x+15,r.y+r.height-3); await p.mouse.down(); await p.mouse.move(r.x+15,r.y+r.height+21,{steps:5}); await p.mouse.up(); await ask('Seulement'); assert.ok(Object.values((await st()).activities.find(a=>/business/.test(a.title)).overrides).some(o=>o.dur===120)); ok('durée changée en tirant le bord');
 await tab('mois'); await drag('.cell[data-arg="2027-01-04"] .blk:has-text("Cours du DU")','.cell[data-arg="2027-01-20"]',60); await ask('Seulement'); const q='.cell[data-arg="2027-01-20"] .blk:has-text("Cours du DU")'; assert.equal(await count(q),1); assert.equal((await st()).postponed.length,1); await nav(1); await nav(-1); assert.equal(await count(q),1); ok('glisser dans le mois, report tracé, mois changé sans perte');
 await shot('mois'); await p.click('.cell[data-arg="2027-01-20"] .d'); await shot('jourdlg',false);
});

page('suivis, report et bilan', {width:1360,height:1500}, async ({ p, assert, st, shot, ok, tab, count, ask, nav }) => {
 await p.fill('.meal-form [name=text]','Salade <b>x</b>'); await p.fill('.meal-form [name=kcal]','450'); await p.click('.meal-form button'); const E='.habit:has-text("Eau") [data-arg="1"]'; await p.click(E); await p.click(E);
 assert.ok((await p.textContent('.habit:has-text("Calories")')).includes('450')); assert.ok((await p.textContent('.habit:has-text("Eau")')).includes('0,5')); ok('repas, calories, eau');
 await p.click('.todo:has-text("Révisions") [data-act=postpone]'); await shot('report',false); await ask('Demain'); assert.equal(await count('.todo:has-text("Révisions")'),0); ok('reporter à demain');
 for(const d of ['2027-01-05','2027-01-06']){await p.clock.setFixedTime(new Date(d+'T20:00:00'));await p.reload();for(let i=0;i<20&&await count('.todo:not(.is-done) .check');i++)await p.locator('.todo:not(.is-done) .check').first().click();}
 await p.clock.setFixedTime(new Date('2027-01-11T08:10:00')); await p.reload(); assert.deepEqual(Object.keys((await st()).reviews),['2027-01-04']); assert.ok((await p.textContent('.notice.slim')).includes('tâches des jours passés')); await shot('lundi',false);
 await tab('semaine'); await p.click('[data-arg=bilan]'); await nav(-1); await shot('bilan'); const u=await count('.missed [data-act=drop]');
 await p.click('.card [data-act=sort]'); assert.equal(await count('[name=k]:checked'),0); assert.ok(await p.isDisabled('dialog button[value=done]')); await p.locator('[name=k]').first().check(); await p.click('dialog button[value=later]'); await ask('Répartir sur les 7'); assert.equal(await count('.missed [data-act=drop]'),u-1);
 await p.locator('.missed [data-act=drop]').first().click(); assert.equal(await count('.missed [data-act=drop]'),u-2); await p.reload(); assert.equal((await st()).reviews['2027-01-04'].tasksPostponed,2); ok('bilan archivé, report choisi, suppression');
 await tab('objectifs'); await shot('objectifs'); await tab('annee'); await shot('annee');
});

page('aucun débordement sur téléphone', {width:390,height:844}, async ({ p, assert, shot, ok, tab }) => {
 for (const v of ['jour','semaine','mois','annee','objectifs']){await tab(v); const o=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth); await shot('mob-'+v,false); assert.ok(o<=0,v+' déborde de '+o);} ok('aucun débordement sur téléphone');
 await p.click('.top [data-act=new]'); await shot('mob-edit',false);
});

page('doigt, export et import', {width:390,height:844}, async ({ p, assert, st, ok, ask, tab, shot, captures, moteur }) => {
 // doigt : appui long puis déplacement, via le protocole du navigateur
 if(moteur==='chrome'){ const cdp=await p.context().newCDPSession(p); await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true});
 await p.click('[data-act=fixedOk]'); const L=p.locator('.col .blk:has-text("Anglais sur")'); await L.evaluate(e=>e.scrollIntoView({block:'center'})); const r=await L.boundingBox();
 const T=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]}); const x=r.x+60,y=r.y+20;
 await T('touchStart',x,y); await p.clock.runFor(400); await new Promise(r=>setTimeout(r,60)); for(let i=1;i<=6;i++)await T('touchMove',x,y+i*10); await T('touchEnd'); await ask('Seulement cette fois');
 const a=(await st()).activities.find(a=>a.title==='Anglais sur ordinateur'); assert.equal(Object.values(a.overrides)[0].start,'15:00'); ok('glisser au doigt (appui long)'); }
 await tab('mois'); await tab('semaine'); await shot('mob-semaine',false);
 await p.click('[data-act=settings]'); const [d]=await Promise.all([p.waitForEvent('download'),p.click('[data-act=export]')]); await d.saveAs(path.join(captures, 'export.json')); const before=JSON.stringify(await st()); assert.deepEqual(JSON.parse(fs.readFileSync(path.join(captures, 'export.json'))),JSON.parse(before)); 
 await p.click('[data-act=settings]'); await p.click('[data-act=reset]'); await ask('Tout effacer'); assert.notEqual(JSON.stringify(await st()),before); await p.check('.hello [value=f]'); await p.fill('.hello [name=name]','Zoé'); await p.click('.hello button');
 await p.click('[data-act=settings]'); const [fc]=await Promise.all([p.waitForEvent('filechooser'),p.click('[data-act=import]')]); await fc.setFiles(path.join(captures, 'export.json')); await ask('Remplacer'); assert.deepEqual(await st(),JSON.parse(before)); ok('export, remise à zéro, import');
});

page('vrais horaires, semaine sur téléphone, sauvegarde, tri', {width:390,height:844}, async ({ p, assert, st, shot, ok, tab, count, ask }) => {
 // horaires réels
 await p.click('.notice [data-act=fixedDlg]'); const R=i=>`.frow:nth-child(${i})`; assert.equal(await count('.frow'),4);
 await p.click(R(1)+' .pills label:nth-child(3)'); await p.click('dialog button:has-text("Voir ma semaine")'); assert.ok((await p.textContent('dialog .err')).includes('se chevauchent')); await shot('g-horaires',false);
 await p.click(R(1)+' .pills label:nth-child(3)'); await p.fill(R(1)+' [name=start]','08:30'); await p.click(R(3)+' [data-act=fixedDel]'); await p.click('[data-act=fixedAdd]'); await p.fill(R(4)+' [name=title]','Stage'); await p.click(R(4)+' .pills label:nth-child(5)'); await p.fill(R(4)+' [name=start]','14:00'); await p.fill(R(4)+' [name=end]','17:00');
 await p.click('dialog button:has-text("Voir ma semaine")'); await shot('g-apercu',false); assert.ok((await p.textContent('#dlg')).includes('Stage')); await p.click('[data-act=fixedApply]');
 let s=await st(); assert.ok(s.fixedChecked&&s.activities.some(a=>a.title==='Stage')&&!s.activities.some(a=>/après-midi/.test(a.title))); assert.equal(await count('[data-act=fixedDlg]'),0); ok('vrais horaires, chevauchement signalé, semaine réorganisée');
 // semaine sur téléphone
 await tab('semaine'); assert.equal(await count('.wday'),7); await shot('g-semaine'); const box=p.locator('.wday[data-open="2027-01-05"] .check').first(); await box.click(); assert.equal(await count('.wday[data-open="2027-01-05"] .wrow.is-done'),1);
 await p.click('.wday[data-open="2027-01-06"] summary'); await box.click(); assert.equal(await p.getAttribute('.wday[data-open="2027-01-06"]','open'),null); ok('liste jour par jour, cocher, replier');
 // calories
 await tab('jour'); await p.fill('.meal-form [name=text]','Soupe'); await p.fill('.meal-form [name=kcal]','300'); await p.click('.meal-form button'); const k=await p.textContent('.habit:has-text("Calories")'); assert.ok(k.includes('300')&&k.includes('repère')&&!k.includes('atteint')); assert.equal(await count('.habit:has-text("Calories") .meter'),0); await tab('mois'); assert.ok(!/Calories.{0,80}objectif tenu/s.test(await p.textContent('#main'))); ok('calories sans notion de réussite');
 // une semaine plus tard : sauvegarde + tri
 await p.clock.setFixedTime(new Date('2027-01-11T08:10:00')); await p.reload(); assert.equal(await count('.notice [data-act=export]'),1); await shot('g-lundi',false);
 await p.click('[data-act=backupLater]'); assert.equal(await count('.notice [data-act=export]'),0); await p.clock.setFixedTime(new Date('2027-01-12T08:10:00')); await p.reload();
 await p.evaluate(()=>{window.matchMedia=(o=>q=>q.includes('coarse')?{matches:true}:o.call(window,q))(window.matchMedia);navigator.canShare=d=>d.files[0].name.endsWith('.txt');navigator.share=async d=>{window.shared=await d.files[0].text();};});
 await p.click('.notice [data-act=export]'); await p.waitForFunction(()=>window.shared); assert.ok(JSON.parse(await p.evaluate(()=>window.shared)).activities.length); assert.equal((await st()).lastExport,'2027-01-12'); assert.equal(await count('.notice [data-act=export]'),0); ok('rappel, plus tard, partage du fichier');
 await p.click('.notice.slim [data-act=sort]'); await shot('g-tri',false); const n=await count('[name=k]'); await p.click('[data-act=selectAll]'); assert.equal(await count('[name=k]:checked'),n); await p.locator('[name=k]').first().uncheck(); await p.click('dialog button[value=done]');
 assert.ok((await p.textContent('.notice.slim')).startsWith('1 tâche')); await p.click('[data-act=undo]'); await p.click('.notice.slim [data-act=sort]'); assert.equal(await count('[name=k]'),n); await p.click('[data-act=selectAll]'); await p.click('dialog [data-act=sortDrop]'); assert.equal(await count('.notice.slim'),0); ok('tri groupé, annulation, suppression');
});
