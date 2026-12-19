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
  for(const name of ['tigo-solar-panel','tigo-solar-panel-v2-23-49','tigo-solar-panel-v2-23-52','tigo-solar-panel-v2-23-53','tigo-solar-panel-v2-23-54','tigo-solar-card','tigo-solar-dashboard-card','tigo-solar-roof-wide','tigo-solar-card-editor'])assert(registry.has(name),name);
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

function fixture(panels,states={},settings={}){
  const panel=Object.create(Panel.prototype);
  panel.language='en';
  panel.data={panels,settings};panel._hass={states};panel.ensureSettings();
  panel.summarySelection={strings:[],panels:[]};
  panel.panelTrendSelection=[];panel.panelTrendPanels=[];panel.panelTrendCache=new Map();
  return panel;
}
test('mixed manual and automatic layout never assigns the reported occupied position',()=>{
  const original=[{id:'A4',string:'A',x:8,y:12,entities:{}},{id:'A1',string:'A',x:null,y:null,entities:{}}];
  const panel=fixture(original);
  const before=JSON.stringify(original);
  const {positions,overflow}=panel.roofPositions();
  assert.equal(positions.get('A4').x,8);assert.equal(positions.get('A4').y,12);
  assert.notEqual(JSON.stringify(positions.get('A1')),JSON.stringify(positions.get('A4')));
  assert.equal(overflow.length,0);
  assert.equal(JSON.stringify(original),before);
  const html=panel.marker(original[1],positions.get('A1'));
  assert(html.includes('left:'+positions.get('A1').x+'%;top:'+positions.get('A1').y+'%'));
});
test('mixed layout reserves nearby rotated footprints and preserves partial coordinates',()=>{
  const original=[{id:'A4',string:'A',x:9,y:12,entities:{}},{id:'A1',string:'A',x:null,y:null,entities:{}},
                  {id:'A2',string:'A',x:8,y:null,entities:{}}];
  const panel=fixture(original,{}, {panelStyles:{A4:{width:180,height:100,rotation:45}}});
  const before=JSON.stringify(original);
  const {positions,overflow}=panel.roofPositions();
  assert.equal(overflow.length,0);
  assert.equal(positions.get('A2').x,8);
  assert.notEqual(positions.get('A2').y,12);
  assert.notEqual(positions.get('A1').x,8);
  assert.equal(JSON.stringify(original),before);
});
test('48 unmapped panels have unique in-bounds positions, independent of stored order',()=>{
  const input=Array.from({length:48},(_,i)=>({id:'A'+(48-i),string:'A',x:null,y:null,entities:{}}));
  const panel=fixture(input),{positions,overflow}=panel.roofPositions();
  assert.equal(overflow.length,0);
  assert.equal(new Set(Array.from(positions.values(),p=>p.x+','+p.y)).size,48);
  for(const p of positions.values())assert(p.x>=0&&p.x<=100&&p.y>=0&&p.y<=100);
  assert.equal(positions.get('A1').x,8);
});
test('dense layouts report insufficient space instead of hiding the condition',()=>{
  const input=Array.from({length:10},(_,i)=>({id:'A'+i,string:'A',x:null,y:null,entities:{}}));
  const panel=fixture(input,{}, {markerWidth:220,markerHeight:180});
  assert(panel.roofPositions(panel.orderedPanels(),300,200,1).overflow.length>0);
});
test('RS485 zero is unconfirmed without live telemetry; legacy zero remains online',()=>{
  const rs={id:'A1',string:'A',entities:{power:'sensor.p',temperature:'sensor.t',rssi:'sensor.r'},rs485Fields:['power','temperature','rssi']};
  const legacy={id:'A2',string:'A',entities:{power:'sensor.l'}};
  const panel=fixture([rs,legacy],{'sensor.p':{state:'0'},'sensor.t':{state:'unknown'},'sensor.r':{state:'unknown'},'sensor.l':{state:'0'}});
  assert.equal(panel.panelStatus(rs),'unconfirmed');assert.equal(panel.panelStatus(legacy),'online');
  assert.equal(panel.onlineText([rs,legacy]),'1 / 2 · 1 unconfirmed');
  panel._hass.states['sensor.t'].state='25';assert.equal(panel.panelStatus(rs),'online');
  panel._hass.states['sensor.p'].state='unavailable';assert.equal(panel.panelStatus(rs),'offline');
});
test('RSSI raw and dBm are separate in live readings, trend and aggregate statistics',()=>{
  const a={id:'A1',string:'A',entities:{power:'sensor.p',rssi:'sensor.renamed'},rs485Fields:['power','rssi']};
  const b={id:'B1',string:'B',entities:{power:'sensor.b',rssi:'sensor.old'}};
  const panel=fixture([a,b],{'sensor.p':{state:'42'},'sensor.b':{state:'12'},'sensor.renamed':{state:'111',attributes:{}},'sensor.old':{state:'-60',attributes:{}}},{markerFields:['rssi'],summaryMetrics:['rssi']});
  assert.equal(panel.fieldUnit('rssi',a),'raw');assert.equal(panel.fieldUnit('rssi',b),'dBm');
  assert(panel.marker(a,{x:8,y:12}).includes('111 raw'));
  assert(panel.marker(b,{x:19,y:12}).includes('-60 dBm'));
  const summary=panel.summaryDetail();
  assert(summary.includes('RSSI · raw'));assert(summary.includes('RSSI · dBm'));
  panel.selected='A1';panel.panelTrendPanels=['A1','B1'];panel.panelTrendSelection=['rssi'];
  assert.deepEqual(Array.from(panel.trendActiveSeries(),s=>s.unit),['raw','dBm']);
  panel._hass.states['sensor.renamed'].attributes.unit_of_measurement='dB';
  assert.equal(panel.fieldUnit('rssi',a),'dB');
});
test('roof history uses last minute samples, respects midnight, gaps and zero',()=>{
  const p=Object.create(Panel.prototype),t=+new Date(2026,11,19,0,5);
  const a={id:'A01',entities:{power:'sensor.a',energy:'sensor.e'}};
  p._hass={states:{'sensor.a':{state:'500'},'sensor.e':{state:'8'}}};
  const series=[
    {panel:'A01',metric:'power',points:[{t:t+59999,v:0},{t:t+60000,v:200}]},
    {panel:'A01',metric:'energy',points:[{t:t-360000,v:8}]},
    {panel:'A02',metric:'energy',points:[{t:t-60000,v:1.5}]},
    {panel:'A02',metric:'temperature',points:[{t:t-960000,v:30}]}
  ];
  p.replay={cursor:t,values:p.roofReadings(series,t)};
  assert.equal(p.num(a,'power'),0);
  assert.equal(p.num(a,'energy'),null);
  assert.equal(p.num({id:'A02'},'energy'),1.5);
  assert.equal(p.num({id:'A02'},'temperature'),null);
  p.replay.cursor=null;
  assert.equal(p.num(a,'power'),500);
});
test('roof overview averages within panels before summation, leaves gaps empty',()=>{
  const p=Object.create(Panel.prototype);
  const bins=p.roofBuckets([{points:[{t:1,v:10},{t:2,v:30}]},{points:[{t:1,v:50}]}],{start:0,end:120000});
  assert.deepEqual([...bins],[70,null]);
});
test('localized roof controls use separate dates and retain old sidebar tag',()=>{
  assert(registry.has('tigo-solar-panel-v2-23-55'));
  const p=Object.create(Panel.prototype);
  p.viewMode='roof';p.data={panels:[{}]};
  for(const [lang,title] of [['en','Roof history'],['ru','История крыши'],['he','היסטוריית הגג']]){
    p.language=lang;
    assert(p.roofTimeline().includes(title));
    assert(p.archiveHelp().includes('15'));
  }
  const range=p.roofBounds({mode:'week',to:'2025-01-10'});
  assert.equal(p.localDateInput(range.start),'2025-01-04');
  assert.equal(p.localDateInput(range.end),'2025-01-11');
  assert.equal(p.roofBounds({mode:'custom',from:'2025-01-10',to:'2025-01-09'}),null);
  p.editorOpen=true;assert.equal(p.roofTimeline(),'');
});
test('a slow roof response cannot replace a newer cursor or LIVE',async()=>{
  const p=Object.create(Panel.prototype);
  const r=p.replay={cache:new Map(),cursor:60000,pending:60000,width:60000};
  p.data={panels:[{id:'A01',entities:{power:'sensor.a'}}]};
  let done;
  p.call=()=>new Promise(resolve=>{done=resolve;});
  p.paintRoofTime=()=>{};p.updateLive=()=>{};
  const first=p.fetchRoofWindow(r);
  r.pending=r.cursor=120000;
  done({series:[]});await first;
  assert.equal(r.pending,120000);
  r.pending=r.cursor=null;
  done({series:[]});await Promise.resolve();
  assert.equal(r.values,undefined);
});
