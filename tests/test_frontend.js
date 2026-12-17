const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..','custom_components','tigo_solar_dashboard');
const version=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8')).version;
const registry=new Map();
const sandbox={HTMLElement:class {},customElements:{get:name=>registry.get(name),define:(name,cls)=>{assert(!registry.has(name));registry.set(name,cls);}},window:{customCards:[]}};
vm.runInNewContext(fs.readFileSync(path.join(root,'frontend','tigo-dashboard.js'),'utf8'),sandbox);
const Panel=registry.get('tigo-solar-panel-v'+version.replace(/\./g,'-'));
const url='/tigo_solar_dashboard/tigo-dashboard.js?v='+version;
test('current and legacy custom elements remain available',()=>{
  assert(Panel);
  for(const name of ['tigo-solar-panel','tigo-solar-panel-v2-23-49','tigo-solar-panel-v2-23-52','tigo-solar-panel-v2-23-53','tigo-solar-card','tigo-solar-dashboard-card','tigo-solar-roof-wide','tigo-solar-card-editor'])assert(registry.has(name),name);
});
test('Help shows current version and localized guidance',()=>{
  for(const [lang,title] of [['ru','Справка'],['en','Help'],['he','עזרה']]){
    const panel=Object.create(Panel.prototype);
    panel.language=lang;
    const html=panel.dashboardHelp();
    for(const term of [title,'v'+version,'RS485','Current Out'])assert(html.includes(term),lang+' '+term);
    assert(panel.archiveHelp().includes('.storage/tigo_solar_dashboard_history.sqlite3'));
  }
});
test('localized card editor shows version and RTL',()=>{
  const Editor=registry.get('tigo-solar-card-editor');
  for(const [language,label,dir] of [['ru','Размер всего виджета','ltr'],['en','Widget size','ltr'],['he','גודל הכרטיס','rtl']]){
    const editor=Object.create(Editor.prototype);
    editor._hass={language};editor._config={view:'roof',size:100};
    editor.shadowRoot={innerHTML:'',querySelector:()=>({addEventListener(){}})};
    editor.render();
    for(const term of [label,'v'+version,'direction:'+dir])assert(editor.shadowRoot.innerHTML.includes(term),language+' '+term);
  }
});
test('managed Lovelace resource upgrades old version without creating duplicate',async()=>{
  const panel=Object.create(Panel.prototype);
  const calls=[];
  panel._hass={connection:{sendMessagePromise:async args=>{calls.push(args);return args.type==='lovelace/resources'?[{id:'existing',url:'/tigo_solar_dashboard/tigo-dashboard.js?v=2.23.50'}]:{};}}};
  await panel.ensureWidgetResource();
  assert.equal(calls.length,2);
  assert.equal(calls[1].type,'lovelace/resources/update');
  assert.equal(calls[1].resource_id,'existing');
  assert.equal(calls[1].url,url);
});
test('current Lovelace resource is not rewritten; absent one is created',async()=>{
  for(const existing of [true,false]){
    const panel=Object.create(Panel.prototype);const calls=[];
    panel._hass={connection:{sendMessagePromise:async args=>{calls.push(args);return args.type==='lovelace/resources'?(existing?[{id:'current',url}]:[]):{};}}};
    await panel.ensureWidgetResource();
    assert.equal(calls.length,existing?1:2);
    if(!existing){assert.equal(calls[1].type,'lovelace/resources/create');assert.equal(calls[1].url,url);}
  }
});

const reportedOrder=['A4','A5','A6','A7','A8','A9','A1','A2','A3','A10','A11','A12'];
test('numeric display ordering fixes issue #1 without changing saved objects',()=>{
  const panel=Object.create(Panel.prototype);
  const input=[...reportedOrder,'B10','B2','B1'].map(id=>({id,string:id[0],x:null,y:null,entities:{power:'sensor.panel_'+id.toLowerCase()+'_power'}}));
  input[0].x=73;input[0].y=26;
  panel.data={panels:input};
  const before=JSON.stringify(input);
  const ordered=panel.orderedPanels();
  assert.deepEqual(Array.from(ordered,p=>p.id),[...Array.from({length:12},(_,i)=>'A'+(i+1)),'B1','B2','B10']);
  assert.equal(JSON.stringify(input),before);
  assert.equal(ordered[3],input[0]);
  assert.equal(ordered[3].x,73);assert.equal(ordered[3].y,26);
  assert.notEqual(ordered,input);
  assert.deepEqual(Array.from(panel.orderedPanels([])),[]);
});
test('trend selector displays the same natural numeric order in all languages',()=>{
  const panel=Object.create(Panel.prototype);
  panel.data={panels:reportedOrder.map(id=>({id,string:'A'}))};
  panel.panelTrendPanels=[];
  for(const lang of ['en','ru','he']){
    panel.language=lang;
    const html=panel.trendPanelPicker();
    assert.deepEqual(Array.from(html.matchAll(/data-trend-panel="([^"]+)"/g),m=>m[1]),Array.from({length:12},(_,i)=>'A'+(i+1)));
  }
});
