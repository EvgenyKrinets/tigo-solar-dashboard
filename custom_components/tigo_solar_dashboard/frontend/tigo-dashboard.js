const TIGO_FRONTEND_VERSION='2.24.0';
const TIGO_PANEL_TAG='tigo-solar-panel-v'+TIGO_FRONTEND_VERSION.replace(/\./g,'-');
class TigoSolarPanel extends HTMLElement {
  constructor() {
    super(); this.attachShadow({mode:'open'});
    this.data={panels:[],roof:'',settings:{}}; this.selected=null; this.edit=false; this.loading=true;
     this.panelTrendSelection=['power']; this.panelTrendPanels=[]; this.panelTrendCache=new Map();
    this.trendArchive=null; this.trendPoll=null; this.trendExporting=false; this.trendExportError='';
     this.panelTrendLoading=false; this.panelTrendError=''; this.panelTrendHover=null; this.panelTrendMode='day'; this.panelTrendAnchor=new Date(); this.panelTrendCustomStart=''; this.panelTrendCustomEnd=''; this.panelTrendRequest=0; this.busy=false; this.language='ru'; this.filter='ALL'; this.summarySelection={strings:[],panels:[]}; this.drag=null; this.settingsOpen=false; this.roofZoom=100; this.pinch=null; this.pan=null; this.displayScope='ALL'; this.displayTarget=''; this.displayGroup=[]; this.groupMoveMode=false; this.groupSpacing=0; this.groupSpacingBase=null; this.editorOpen=false; this.editorSnapshot=null; this.carouselIndex=0;  this.viewMode='all';this._onResize=()=>{this.fitRoofGeometry();requestAnimationFrame(()=>{this.fitRoofGeometry();this.fitMarkerText();});};window.addEventListener('resize',this._onResize);window.addEventListener('orientationchange',this._onResize);window.visualViewport?.addEventListener('resize',this._onResize);this.shadowRoot.addEventListener('keydown',e=>this.handleOrderedTab(e));
  }
  handleOrderedTab(e){
    if(e.key!=='Tab'||e.ctrlKey||e.altKey||e.metaKey)return;
    const selector='button:not([disabled]),select:not([disabled]),input:not([disabled]):not([type="hidden"]),textarea:not([disabled]),summary,[role="button"][tabindex],a[href]';
    const dir=this.shadowRoot.querySelector('.app')?.getAttribute('dir')||'ltr';
    const nodes=[...this.shadowRoot.querySelectorAll(selector)].filter(el=>{
      if(el.hidden||el.getAttribute('aria-hidden')==='true'||el.tabIndex<0||!el.getClientRects().length)return false;
      if(el.closest('[hidden]'))return false;
      const closed=el.closest('details:not([open])');
      if(closed&&el!==closed.querySelector(':scope > summary'))return false;
      return true;
    });
    nodes.sort((a,b)=>{
      const ar=a.getBoundingClientRect(),br=b.getBoundingClientRect();
      if(Math.abs(ar.top-br.top)>7)return ar.top-br.top;
      return dir==='rtl'?br.right-ar.right:ar.left-br.left;
    });
    const current=e.composedPath()[0],index=nodes.indexOf(current);
    if(index<0)return;
    const next=nodes[index+(e.shiftKey?-1:1)];
    if(!next)return;
    e.preventDefault();next.focus();
  }
  normalizeRotation(value){
    const n=Number(value)||0;
    return Math.round((((n+180)%360+360)%360-180)*10)/10;
  }
  connectedCallback(){if(this._restoreRoof){this._restoreRoof=false;this.render();}if(this.loaded&&this.data?.roof&&!this._roofObjectUrl)this.loadRoofImage().then(()=>this.render()).catch(()=>{});}
  disconnectedCallback(){if(this.replay){this.closeRoofTime();this._restoreRoof=true;}clearTimeout(this.trendPoll);this.panelTrendRequest++;if(this._roofObjectUrl){URL.revokeObjectURL(this._roofObjectUrl);this._roofObjectUrl='';this.roofImage='';}window.removeEventListener('resize',this._onResize);window.removeEventListener('orientationchange',this._onResize);window.visualViewport?.removeEventListener('resize',this._onResize);clearInterval(this._rotationTimer);}
  set hass(value) { this._hass=value; if (!this.loaded) {this.loaded=true; this.init();} else if(this.replay?.cursor==null)this.updateLive(); }
  get hass(){return this._hass;}
  async call(type,extra={}){return this.hass.connection.sendMessagePromise({type:'tigo_dashboard/'+type,...extra});}
  async init(){try {this.data=await this.call('get');this.roofImage='';if(this.data&&'_version' in this.data)delete this.data._version; this.language=this.data.settings?.language||'ru'; this.ensureSettings(); this.loading=false; const first=this.data.panels?.[0];if(first){const panel=this.data.panels.find(p=>p.id===this.selected)||first;const metric=this.panelTrendMetrics(panel)[0]?.[0];this.panelTrendSelection=metric?[metric]:[];this.panelTrendPanels=[panel.id];} this.render(); this.loadRoofImage().then(()=>this.render()).catch(()=>{}); if(first&&['all','detail'].includes(this.viewMode))this.loadPanelTrend().catch(()=>{}); this.ensureManagedDashboard().catch(()=>{}); if(!this.data.panels.length) await this.discover(false);}catch(e){this.loading=false;this.error(e);}}
  async loadRoofImage(){if(this._roofObjectUrl){URL.revokeObjectURL(this._roofObjectUrl);this._roofObjectUrl='';}this.roofImage='';const filename=this.data?.roof;if(!filename||!/^roof_[0-9a-f]{32}\.(?:jpg|png|webp)$/.test(filename))return;try{const response=await this.hass.fetchWithAuth('/api/tigo_solar_dashboard/roof/'+encodeURIComponent(filename));if(!response.ok)throw new Error('HTTP '+response.status);const blob=await response.blob();if(!blob.type.startsWith('image/'))throw new Error('Invalid image response');this._roofObjectUrl=URL.createObjectURL(blob);this.roofImage=this._roofObjectUrl;}catch(e){this.roofImage='';console.warn('Roof image unavailable',e);}}
  ensureSettings(){this.data.settings={markerSize:64,markerWidth:64,markerHeight:64,markerRotation:0,markerFields:['power'],gradient:true,gradientField:'power',gradientColor:'#10b981',gradientColorLow:'#1e3a8a',markerLayout:'vertical',mobileCompact:true,showPanelNames:true,stringStyles:{},panelStyles:{},barField:'none',barMin:0,barMax:500,rotateFields:false,rotateThreshold:3,rotateSeconds:4,summaryStrings:[],summaryMetrics:["power","temperature"],...(this.data.settings||{})};if(!Array.isArray(this.data.settings.summaryStrings))this.data.settings.summaryStrings=[];if(!Array.isArray(this.data.settings.summaryMetrics))this.data.settings.summaryMetrics=['power','temperature'];if(!Array.isArray(this.data.settings.markerFields))this.data.settings.markerFields=['power'];if(!this.data.settings.stringStyles||typeof this.data.settings.stringStyles!=='object')this.data.settings.stringStyles={};if(!this.data.settings.panelStyles||typeof this.data.settings.panelStyles!=='object')this.data.settings.panelStyles={};}
  t(ru,en,he){if(this.language==='ru')return ru;if(this.language==='he')return he||({'Карта крыши':'מפת הגג','Мощность':'הספק','Панели':'פאנלים','На связи':'מחובר','Строки':'מחרוזות','Все строки':'כל המחרוזות','Строка':'מחרוזת','панелей':'פאנלים','Мощность за 24 часа':'הספק ב־24 השעות האחרונות','Масштаб':'זום','Вся крыша':'כל הגג','Загрузить фото':'העלה תמונה','Редактировать расположение':'ערוך מיקום','Сохранить расположение':'שמור מיקום','Найти панели':'חפש פאנלים','Сохранено':'נשמר','Температура':'טמפרטורה','Энергия':'אנרגיה','Средняя температура':'טמפרטורה ממוצעת','Сейчас':'עכשיו','Ширина':'רוחב','Высота':'גובה','Все панели':'כל הפאנלים','Датчик':'חיישן','Минимум':'מינימום','Максимум':'מקסימום','Сохранить':'שמור','Редактирование':'עריכה'})[ru]||en;return en;}
  error(e){this.message=String(e?.message||e);this.render();}
  state(id){return id&&this.hass?.states?.[id]||null;}
  val(p,k){
    if(this.replay?.cursor!=null&&k!=='node_serial')return this.replay.values?.get(p?.id+'/'+k)??null;
    const s=this.state(p?.entities?.[k]);return s&&s.state!=='unavailable'&&s.state!=='unknown'?s.state:null;}
  num(p,k){const n=Number(this.val(p,k));return this.val(p,k)===null||!Number.isFinite(n)?null:n;}
  fmt(v,d=1){return v===null||v===undefined?'—':Number(v).toLocaleString(this.language==='ru'?'ru-RU':this.language==='he'?'he-IL':'en-US',{maximumFractionDigits:d});}
  esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  // Keep saved panel order and explicit roof coordinates intact; sort only the displayed copy.
  orderedPanels(panels=this.data.panels){
    const natural=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
    const compare=(a,b)=>natural.compare(String(a??''),String(b??''))||String(a??'').localeCompare(String(b??''),'en');
    return [...panels].sort((a,b)=>compare(a.string,b.string)||compare(a.id,b.id));
  }
  // Use source metadata derived from the HA entity registry, not inferred
  // from entity names (renamed sensors and mixed installations are supported).
  isRS485(p,key='power'){return (p?.rs485Fields||[]).includes(key);}
  panelStatus(p){
    const power=this.num(p,'power');
    if(power===null)return 'offline';
    if(!this.isRS485(p)||power!==0)return 'online';
    // RS485 reports zero both during idle and when messages have stopped.
    // Only fresh non-power telemetry can confirm an idle optimizer.
    if(['temperature','rssi'].some(k=>this.isRS485(p,k)&&this.num(p,k)!==null))return 'online';
    return 'unconfirmed';
  }
  panelStatusLabel(status){
    return status==='online'?this.t('На связи','Online','מחובר'):status==='unconfirmed'?this.t('Нет подтверждения связи (0 W)','Connection unconfirmed (0 W)','החיבור לא אומת (0 W)'):this.t('Нет данных','No data','אין נתונים');
  }
  onlineText(panels){
    const statuses=panels.map(p=>this.panelStatus(p));
    const online=statuses.filter(s=>s==='online').length,unknown=statuses.filter(s=>s==='unconfirmed').length;
    return online+' / '+panels.length+(unknown?' · '+unknown+' '+this.t('не подтверждено','unconfirmed','לא אומתו'):'');
  }
  markerTitle(p){
    const power=this.num(p,'power');
    return p.id+' · '+(power===null?'—':this.fmt(power,0)+' W')+' · '+this.panelStatusLabel(this.panelStatus(p));
  }
  // Compute display-only automatic positions. All saved coordinates are
  // reserved before sorting/placing automatic markers; their values never
  // change. A rotated marker's bounding box is used to avoid near-overlaps.
  roofPositions(panels=this.orderedPanels(),width=1350,height=759,scale=1){
    width=Math.max(1,width);height=Math.max(1,height);scale=Math.max(.01,scale);
    const boxes=new Map(panels.map(p=>{
      const cfg=this.styleFor(p);
      const w=Math.max(32,Math.min(220,Number(cfg.width)||64))*scale;
      const h=Math.max(28,Math.min(180,Number(cfg.height)||64))*scale;
      const angle=this.normalizeRotation(cfg.rotation)*Math.PI/180;
      const c=Math.abs(Math.cos(angle)),d=Math.abs(Math.sin(angle));
      return [p.id,{rx:(w*c+h*d)/2/width*100,ry:(w*d+h*c)/2/height*100}];
    }));
    const has=v=>v!=null&&Number.isFinite(Number(v));
    const maxX=Math.max(1,...Array.from(boxes.values(),b=>b.rx));
    const maxY=Math.max(1,...Array.from(boxes.values(),b=>b.ry));
    const cols=Math.max(1,Math.min(40,Math.floor(100/(2*maxX+1))));
    const rows=Math.max(1,Math.min(40,Math.floor(100/(2*maxY+1))));
    const grid=(nx,ny,coord)=>Array.from({length:nx*ny},(_,i)=>coord(i%nx,Math.floor(i/nx)));
    const preferred=grid(8,7,(c,r)=>({x:8+c*11,y:12+r*13}));
    const adaptive=grid(cols,rows,(c,r)=>({x:(c+.5)*100/cols,y:(r+.5)*100/rows}));
    const gap=.25;
    const attempt=slots=>{
      const positions=new Map(),occupied=[],overflow=[];
      const set=(p,point)=>{
        positions.set(p.id,point);
        occupied.push({...point,...boxes.get(p.id)});
      };
      const overlap=(a,b)=>Math.abs(a.x-b.x)<a.rx+b.rx+gap&&Math.abs(a.y-b.y)<a.ry+b.ry+gap;
      for(const p of panels)if(has(p.x)&&has(p.y))set(p,{x:Number(p.x),y:Number(p.y)});
      const pending=panels.filter(p=>!positions.has(p.id));
      // Partly positioned markers have fewer possible slots than fully auto markers.
      pending.sort((a,b)=>Number(has(b.x)||has(b.y))-Number(has(a.x)||has(a.y)));
      for(const p of pending){
        const box=boxes.get(p.id);
        const candidate=slot=>({...box,x:has(p.x)?Number(p.x):slot.x,y:has(p.y)?Number(p.y):slot.y});
        const fits=a=>(has(p.x)||(a.x>=box.rx&&a.x<=100-box.rx))&&(has(p.y)||(a.y>=box.ry&&a.y<=100-box.ry))&&!occupied.some(b=>overlap(a,b));
        let point;
        for(const slot of slots){const a=candidate(slot);if(fits(a)){point={x:a.x,y:a.y};break;}}
        if(!point){
          // No non-overlapping slot exists on this grid at the current
          // marker size; keep the marker visible and report the limitation.
          overflow.push(p.id);
          const a=candidate(slots[(positions.size)%slots.length]||{x:50,y:50});
          point={x:a.x,y:a.y};
        }
        set(p,point);
      }
      return {positions,overflow};
    };
    const initial=attempt(preferred);
    if(!initial.overflow.length)return initial;
    const alternate=attempt(adaptive);
    return alternate.overflow.length<initial.overflow.length?alternate:initial;
  }
  applyAutoLayout(){
    const roof=this.shadowRoot.querySelector('#roof');
    if(!roof)return;
    const bounds=roof.getBoundingClientRect();
    if(!bounds.width||!bounds.height)return;
    const scale=Number(roof.style.getPropertyValue('--mobile-marker-scale'))||1;
    const {positions,overflow}=this.roofPositions(this.orderedPanels(),bounds.width,bounds.height,scale);
    for(const el of roof.querySelectorAll('.marker')){
      const pos=positions.get(el.dataset.id);
      if(pos){el.style.left=pos.x+'%';el.style.top=pos.y+'%';}
    }
    const warning=this.shadowRoot.querySelector('#autoLayoutWarning');
    if(warning)warning.hidden=overflow.length===0;
  }
  async discover(auto=true){try {const result=await this.call('discover',{source:this.discoverySource||'auto'});this.found=result.panels; if(auto) this.render();else if(this.found.length){this.data.panels=this.found;this.selected=this.found[0].id;this.render();this.message=this.t('Панели обнаружены. Нажмите «Сохранить».','Panels detected. Click Save.','הפאנלים זוהו. יש לשמור את השינויים.');this.render();}else this.render();}catch(e){this.error(e);}}
  async addFound(){if(!this.found)await this.discover();const existing=new Set(this.data.panels.map(p=>p.id));for(const p of this.found||[])if(!existing.has(p.id))this.data.panels.push(p);this.selected??=this.data.panels[0]?.id;this.render();await this.save();}
  async save(){if(this.busy)return;this.busy=true;for(const btn of this.shadowRoot.querySelectorAll('#editorSave')){btn.disabled=true;btn.textContent=this.t('Сохранение…','Saving…','שומר…');}try {this.data=await this.call('save',{panels:this.data.panels,settings:{...this.data.settings,language:this.language}});this.ensureSettings();this.editorSnapshot=null;this._editorRoofReferenceWidth=null;this.message=this.t('Сохранено','Saved','השינויים נשמרו');this.edit=false;this.editorOpen=false;this.settingsOpen=false;this.groupMoveMode=false;this.closeWidgetPicker();}catch(e){this.message=this.t('Ошибка сохранения: ','Save failed: ','השמירה נכשלה: ')+String(e.message||e);}finally{this.busy=false;this.render();if(['all','detail'].includes(this.viewMode))void this.loadPanelTrend();}}
  cancelEditing(){if(this.busy)return;if(this.editorSnapshot){this.data=this.editorSnapshot.data;this.language=this.editorSnapshot.language;this.selected=this.editorSnapshot.selected;this.ensureSettings();}this.editorSnapshot=null;this._editorRoofReferenceWidth=null;this.edit=false;this.editorOpen=false;this.settingsOpen=false;this.groupMoveMode=false;this.resetGroupSpacing();this.message='';this.render();}
  // Add an existing Tigo widget to a chosen storage-mode Lovelace dashboard.
  async openWidgetPicker(view){
    if(!this.hass.user?.is_admin){this.message=this.t('Для изменения Dashboard нужны права администратора','Administrator access is required','נדרשות הרשאות מנהל לעריכת לוח הבקרה');this.render();return;}
    this.widgetView=view||'roof';
    this.widgetDashboards=[];
    this.widgetError='';
    this.widgetBusy=true;
    this.renderWidgetPicker();
    try{
      const raw=await this.hass.connection.sendMessagePromise({type:'lovelace/dashboards/list'});
      const list=Array.isArray(raw)?raw:(raw?.dashboards||[]);
      // The built-in dashboard may not appear in the dashboard registry.
      const all=[{url_path:null,title:this.t('Обзор (основной)','Overview (default)','סקירה כללית (ברירת מחדל)'),mode:'storage'},...list];
      this.widgetDashboards=all.filter((d,i)=>all.findIndex(x=>(x.url_path||null)===(d.url_path||null))===i && d.mode!=='yaml');
      if(!this.widgetDashboards.length)throw new Error('No editable storage dashboards');
    }catch(e){this.widgetError=String(e.message||e);}
    this.widgetBusy=false;this.renderWidgetPicker();
  }
  closeWidgetPicker(){this.shadowRoot.querySelector('#widgetPicker')?.remove();}
  renderWidgetPicker(){
    let modal=this.shadowRoot.querySelector('#widgetPicker');
    if(!modal){modal=document.createElement('div');modal.id='widgetPicker';this.shadowRoot.appendChild(modal);}
    const options=this.widgetDashboards.map((d,i)=>`<option value="${i}">${this.esc(d.title||d.url_path||'Overview')}</option>`).join('');
    modal.innerHTML=`<div class="widgetShade"><div class="widgetDialog" role="dialog" aria-modal="true" aria-label="${this.t('Добавить виджет Tigo','Add Tigo widget','הוספת כרטיס Tigo')}">
      <h2>${this.t('Добавить виджет','Add widget','הוספת כרטיס')}</h2>
      <p>${this.t('Выбери Dashboard и страницу. Карточка добавится автоматически.','Choose a dashboard and a view. The card will be added automatically.','בחרו לוח בקרה ותצוגה. הכרטיס יתווסף אוטומטית.')}</p>
      <label>${this.t('Раздел виджета','Widget section','סוג הכרטיס')} <select id="widgetType"><option value="roof" ${this.widgetView==='roof'?'selected':''}>${this.t('Карта крыши','Roof layout','מפת הגג')}</option><option value="roof-wide">${this.t('Карта крыши на всю ширину','Full-width roof','מפת הגג ברוחב מלא')}</option><option value="stats">${this.t('Общая статистика','Overall statistics','נתוני המערכת')}</option><option value="strings">${this.t('Строки','Strings','סטרינגים')}</option><option value="detail">${this.t('Параметры панели','Panel details','נתוני הפאנל')}</option></select></label>
      <label>${this.t('Dashboard','Dashboard','לוח בקרה')} <select id="widgetDashboard" ${this.widgetBusy?'disabled':''}>${options}</select></label>
      <label>${this.t('Страница','View','תצוגה')} <select id="widgetTargetView" ${this.widgetBusy?'disabled':''}></select></label>
      ${this.widgetError?`<p class="widgetError">${this.esc(this.widgetError)}</p>`:''}
      <div class="widgetActions"><button class="btn" id="widgetCancel">${this.t('Отмена','Cancel','ביטול')}</button><button class="btn primary" id="widgetConfirm" ${this.widgetBusy||this.widgetError?'disabled':''}>${this.widgetBusy?'…':this.t('Добавить','Add','הוספה')}</button></div>
    </div></div>`;
    modal.querySelector('#widgetCancel').onclick=()=>this.closeWidgetPicker();
    modal.querySelector('.widgetShade').onclick=e=>{if(e.target===e.currentTarget)this.closeWidgetPicker();};
    modal.querySelector('#widgetType').onchange=e=>{this.widgetView=e.target.value;};modal.querySelector('#widgetDashboard').onchange=()=>this.loadWidgetViews();
    modal.querySelector('#widgetConfirm').onclick=()=>this.addWidgetToDashboard();
    if(!this.widgetBusy&&!this.widgetError)this.loadWidgetViews();
  }
  async loadWidgetViews(){
    const modal=this.shadowRoot.querySelector('#widgetPicker');if(!modal)return;
    const select=modal.querySelector('#widgetDashboard');const target=modal.querySelector('#widgetTargetView');
    const index=Number(select.value)||0;const dashboard=this.widgetDashboards[index];if(!dashboard)return;
    const request=this._widgetRequest=(this._widgetRequest||0)+1;
    target.disabled=true;target.innerHTML='<option>…</option>';
    modal.querySelector('#widgetConfirm').disabled=true;
    try{
      const args={type:'lovelace/config'};if(dashboard.url_path)args.url_path=dashboard.url_path;
      const config=await this.hass.connection.sendMessagePromise(args);
      if(request!==this._widgetRequest||!modal.isConnected)return;
      if(!Array.isArray(config.views)||!config.views.length)throw new Error('No views in this dashboard');
      this.widgetConfig=config;this.widgetDashboard=dashboard;
      target.innerHTML=config.views.map((v,i)=>`<option value="${i}">${this.esc(v.title||v.path||'View '+(i+1))}</option>`).join('');
      target.disabled=false;modal.querySelector('#widgetConfirm').disabled=false;
      modal.querySelector('.widgetError')?.remove();
    }catch(e){if(request!==this._widgetRequest||!modal.isConnected)return;this.widgetConfig=null;
      const error=modal.querySelector('.widgetError')||document.createElement('p');error.className='widgetError';error.textContent=this.t('Не удалось открыть Dashboard: ','Cannot open dashboard: ','לא ניתן לפתוח את לוח הבקרה: ')+String(e.message||e);modal.querySelector('.widgetActions').before(error);}
  }
  async ensureWidgetResource(){
    const url='/tigo_solar_dashboard/tigo-dashboard.js?v='+TIGO_FRONTEND_VERSION;
    const result=await this.hass.connection.sendMessagePromise({type:'lovelace/resources'});
    const resources=Array.isArray(result)?result:(result?.resources||[]);
    const existing=resources.find(r=>String(r.url||'').startsWith('/tigo_solar_dashboard/tigo-dashboard.js'));
    if(existing){
      if(existing.url!==url&&existing.id)await this.hass.connection.sendMessagePromise({type:'lovelace/resources/update',resource_id:existing.id,url,res_type:'module'});
      return;
    }
    await this.hass.connection.sendMessagePromise({type:'lovelace/resources/create',url,res_type:'module'});
  }
  async ensureManagedDashboard(){
    if(!this.hass?.user?.is_admin || this instanceof TigoSolarCard)return;
    try{
      await this.ensureWidgetResource();
      const raw=await this.hass.connection.sendMessagePromise({type:'lovelace/dashboards/list'});
      const dashboards=Array.isArray(raw)?raw:(raw?.dashboards||[]);
      const urlPath='tigo-solar-dashboard';
      const managedConfig={
        title:'Tigo Solar',
        views:[{
          title:'Tigo Solar',
          path:'overview',
          icon:'mdi:solar-panel-large',
          panel:true,
          cards:[{type:'custom:tigo-solar-dashboard-card'}]
        }]
      };
      const existing=dashboards.find(d=>d.url_path===urlPath);
      if(!existing){
        await this.hass.connection.sendMessagePromise({
          type:'lovelace/dashboards/create',
          url_path:urlPath,
          title:'Tigo Solar',
          icon:'mdi:solar-panel-large',
          show_in_sidebar:false,
          require_admin:false
        });
        await this.hass.connection.sendMessagePromise({type:'lovelace/config/save',url_path:urlPath,config:managedConfig});
        return;
      }
      try{
        const current=await this.hass.connection.sendMessagePromise({type:'lovelace/config',url_path:urlPath});
        const first=current?.views?.[0]?.cards?.[0];
        const isOldManaged=first?.type==='custom:tigo-solar-card'&&first?.view==='all';
        const isNewManaged=first?.type==='custom:tigo-solar-dashboard-card';
        if(isOldManaged&&!isNewManaged){
          await this.hass.connection.sendMessagePromise({type:'lovelace/config/save',url_path:urlPath,config:managedConfig});
        }
      }catch(_){
        await this.hass.connection.sendMessagePromise({type:'lovelace/config/save',url_path:urlPath,config:managedConfig});
      }
    }catch(e){
      console.warn('Tigo Solar: could not create or migrate managed Lovelace dashboard',e);
    }
  }
  async addWidgetToDashboard(){
    const modal=this.shadowRoot.querySelector('#widgetPicker');if(!modal||!this.widgetConfig||!this.widgetDashboard)return;
    const btn=modal.querySelector('#widgetConfirm');btn.disabled=true;
    const index=Number(modal.querySelector('#widgetTargetView').value);
    try{
      if(!Number.isInteger(index)||!this.widgetConfig.views[index])throw new Error('Invalid view');
      const config=JSON.parse(JSON.stringify(this.widgetConfig));
      const view=config.views[index];
      const card={type:'custom:tigo-solar-card',view:this.widgetView,height:320,columns:12,rows:5,zoom:100};
      if(this.widgetView==='detail'&&this.selected)card.panel=this.selected;
      if(this.widgetView==='strings'&&this.filter!=='ALL')card.string=this.filter;
      // Lovelace Sections use sections[].cards; masonry/panel views use views[].cards.
      if(view.type==='sections'){
        if(!Array.isArray(view.sections))view.sections=[];
        if(!view.sections.length)view.sections.push({type:'grid',cards:[]});
        if(!Array.isArray(view.sections[0].cards))view.sections[0].cards=[];
        card.grid_options={columns:6,rows:5};view.sections[0].cards.push(card);
      }else if(view.type==='panel'){
        // A panel view only supports one card. Never replace an existing one.
        if(Array.isArray(view.cards)&&view.cards.length)throw new Error(this.t('Эта страница допускает только одну карточку. Выбери другую страницу.','This panel view supports only one card. Choose another view.','בתצוגה זו אפשר להציג כרטיס אחד בלבד. יש לבחור תצוגה אחרת.'));
        view.cards=[card];
      }else{if(!Array.isArray(view.cards))view.cards=[];view.cards.push(card);}
      await this.ensureWidgetResource();
      const save={type:'lovelace/config/save',config};if(this.widgetDashboard.url_path)save.url_path=this.widgetDashboard.url_path;
      await this.hass.connection.sendMessagePromise(save);
      this.closeWidgetPicker();this.message=this.t('Виджет добавлен на выбранный Dashboard','Widget added to selected dashboard','הכרטיס נוסף ללוח הבקרה שנבחר');this.render();
    }catch(e){const error=modal.querySelector('.widgetError')||document.createElement('p');error.className='widgetError';error.textContent=this.t('Не удалось добавить: ','Could not add: ','ההוספה נכשלה: ')+String(e.message||e);modal.querySelector('.widgetActions').before(error);btn.disabled=false;}
  }
  async upload(file){if(!file)return;if(file.size>8000000){this.message=this.t('Максимум 8 МБ','Maximum 8 MB','גודל הקובץ המרבי הוא 8 MB');this.render();return;}try{const b64=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(file);});const v=await this.call('upload_roof',{image:b64});this.data.roof=v.roof;await this.loadRoofImage();this.message=this.t('Фото сохранено','Photo saved','תמונת הגג נשמרה');this.render();}catch(e){this.error(e);}}
  async select(id){this.selected=id;const panel=this.data.panels.find(p=>p.id===id);const metric=this.panelTrendMetrics(panel)[0]?.[0];this.panelTrendSelection=metric?[metric]:[];this.panelTrendPanels=panel?[panel.id]:[];this.panelTrendError='';this.render();this.loadPanelTrend().catch(()=>{});if(window.matchMedia('(max-width: 700px)').matches){this.shadowRoot.querySelector('.detail')?.scrollIntoView({behavior:'smooth',block:'start'});}}
  addPanel(){const id=prompt(this.t('ID панели (например D01)','Panel ID (e.g. D01)','מזהה הפאנל (לדוגמה D01)'));if(!id||!/^[a-z0-9_-]+$/i.test(id)||this.data.panels.some(p=>p.id===id.toUpperCase()))return;const string=prompt(this.t('Имя строки','String name','שם הסטרינג'),id.replace(/[0-9]+$/,'')||'Other');if(string===null)return;this.data.panels.push({id:id.toUpperCase(),string:string||'Other',entities:{},x:null,y:null});this.selected=id.toUpperCase();this.render();this.save();}
  editMapping(){const p=this.data.panels.find(p=>p.id===this.selected);if(!p)return;const fields=['power','voltage_in','voltage_out','current_in','current_out','temperature','energy','rssi','duty_cycle','timestamp','node_serial','gateway_address'];const field=prompt(this.t('Поле:\n','Field:\n','שדה:\\n')+fields.join(', '),'power');if(!field||!fields.includes(field))return;const entity=prompt(this.t('Entity ID (пусто — удалить привязку)','Entity ID (blank removes mapping)','מזהה ישות ב־Home Assistant (להסרת השיוך יש להשאיר ריק)'),p.entities[field]||'');if(entity===null)return;if(entity&&!/^sensor\.[a-z0-9_]+$/.test(entity)){alert(this.t('Неверный sensor entity ID','Invalid sensor entity ID','מזהה החיישן אינו תקין'));return;}if(entity)p.entities[field]=entity;else delete p.entities[field];this.render();this.save();}
  updateLive(){if(this.loading||!this.shadowRoot.querySelector('.app'))return;for(const el of this.shadowRoot.querySelectorAll('[data-live]')){const p=this.data.panels.find(p=>p.id===el.dataset.panel);if(!p)continue;const v=this.num(p,el.dataset.live);el.textContent=this.fmt(v,1)+(v===null?'':' '+this.fieldUnit(el.dataset.live,p));}this.updateTotals();this.updateMarkers();this.updateBars();this.updateStringDetail();const summary=this.shadowRoot.querySelector('.summaryDetail');if(summary){summary.outerHTML=this.summaryDetail();}this.fitMarkerText();}
  updateTotals(){const panels=this.data.panels;const powers=panels.map(p=>this.num(p,'power')).filter(x=>x!==null);const total=powers.reduce((a,b)=>a+b,0);const online=this.onlineText(panels);const el=this.shadowRoot.querySelector('#total');if(el)el.textContent=powers.length?this.fmt(total/1000,2)+' kW':'—';const on=this.shadowRoot.querySelector('#online');if(on)on.textContent=online;for(const s of new Set(panels.map(p=>p.string))){const e=[...this.shadowRoot.querySelectorAll('[data-string-total]')].find(x=>x.dataset.stringTotal===s);if(e){const vals=panels.filter(p=>p.string===s).map(p=>this.num(p,'power')).filter(x=>x!==null);e.textContent=vals.length?this.fmt(vals.reduce((a,b)=>a+b,0)/1000,2)+' kW':'—';}}}
  fieldLabel(key){return ({power:this.t('Мощность','Power','הספק'),voltage_in:this.t('Напряжение вход','Voltage in','מתח כניסה'),voltage_out:this.t('Напряжение выход','Voltage out','מתח יציאה'),current_in:this.t('Ток вход','Current in','זרם כניסה'),current_out:this.t('Ток выход','Current out','זרם יציאה'),temperature:this.t('Температура','Temperature','טמפרטורה'),energy:this.t('Энергия','Energy','אנרגיה מצטברת'),rssi:'RSSI',duty_cycle:this.t('Коэффициент заполнения','Duty cycle','מחזור עבודה')})[key]||key;}
  fieldUnit(key,p){
    if(key==='rssi'&&p){
      const unit=this.state(p.entities?.rssi)?.attributes?.unit_of_measurement;
      if(typeof unit==='string'&&unit)return unit;
      if(this.isRS485(p,'rssi'))return this.t('без ед.','raw','ללא יחידה');
    }
    return ({power:'W',voltage_in:'V',voltage_out:'V',current_in:'A',current_out:'A',temperature:'°C',energy:'kWh',rssi:'dBm',duty_cycle:'%'})[key]||'';}
  markerColor(p){
    const status=this.panelStatus(p);
    if(status==='offline')return {background:'#653c40',border:'#e38b91'};
    if(status==='unconfirmed')return {background:'#52606b',border:'#9ca3af'};
    const cfg=this.data.settings;
    if(!cfg.gradient)return {background:'#115a4d',border:'#34d399'};
    const field=cfg.gradientField||'power';
    const value=this.num(p,field);
    if(value===null)return {background:'#52606b',border:'#9ca3af'};
    const values=this.data.panels.filter(x=>this.panelStatus(x)==='online'&&this.fieldUnit(field,x)===this.fieldUnit(field,p)).map(x=>this.num(x,field)).filter(Number.isFinite);
    if(!values.length)return {background:'#52606b',border:'#9ca3af'};
    const min=Math.min(...values),max=Math.max(...values);
    const ratio=max===min?1:Math.max(0,Math.min(1,(value-min)/(max-min)));
    const low=/^#[0-9a-f]{6}$/i.test(cfg.gradientColorLow||'')?cfg.gradientColorLow:'#1e3a8a';
    const high=/^#[0-9a-f]{6}$/i.test(cfg.gradientColor||'')?cfg.gradientColor:'#10b981';
    const from=[1,3,5].map(i=>parseInt(low.slice(i,i+2),16));
    const to=[1,3,5].map(i=>parseInt(high.slice(i,i+2),16));
    const rgb=from.map((v,i)=>Math.round(v+(to[i]-v)*ratio));
    const edge=rgb.map(c=>Math.round(c+(255-c)*.28));
    return {background:`rgb(${rgb.join(',')})`,border:`rgb(${edge.join(',')})`};
  }
  styleFor(p){const g=this.data.settings;return {width:g.markerWidth??g.markerSize??64,height:g.markerHeight??g.markerSize??64,rotation:g.markerRotation??0,layout:g.markerLayout||'vertical',...g.stringStyles?.[p.string],...g.panelStyles?.[p.id]};}
  editStyle(){
    const g=this.data.settings;
    if(this.displayScope==='STRING')return g.stringStyles[this.displayTarget]||{};
    if(this.displayScope==='PANEL')return g.panelStyles[this.displayTarget]||{};
    if(this.displayScope==='GROUP'){
      const p=this.data.panels.find(x=>(this.displayGroup||[]).includes(x.id));
      return p?this.styleFor(p):{};
    }
    return g;
  }
  applyStyle(key,value){
    const g=this.data.settings;
    if(key==='rotation')value=this.normalizeRotation(value);
    if(this.displayScope==='STRING'){
      g.stringStyles[this.displayTarget]??={};
      g.stringStyles[this.displayTarget][key]=value;
      for(const p of this.data.panels.filter(x=>x.string===this.displayTarget)){
        if(g.panelStyles[p.id])delete g.panelStyles[p.id][key];
      }
    }else if(this.displayScope==='PANEL'){
      if(!this.displayTarget)return;
      g.panelStyles[this.displayTarget]??={};g.panelStyles[this.displayTarget][key]=value;
    }else if(this.displayScope==='GROUP'){
      for(const id of this.displayGroup||[]){
        g.panelStyles[id]??={};g.panelStyles[id][key]=value;
      }
    }else{
      const globalKey=({width:'markerWidth',height:'markerHeight',rotation:'markerRotation',layout:'markerLayout'})[key]||key;
      g[globalKey]=value;
      for(const style of Object.values(g.stringStyles||{}))if(style)delete style[key];
      for(const style of Object.values(g.panelStyles||{}))if(style)delete style[key];
    }
  }
  marker(p,position){const {x,y}=position;const status=this.panelStatus(p);const color=this.markerColor(p);const title=this.markerTitle(p);const fields=this.data.settings.markerFields||['power'];const rotating=this.data.settings.rotateFields&&fields.length>Number(this.data.settings.rotateThreshold||3);const cfg=this.styleFor(p);const w=Math.max(32,Math.min(220,Number(cfg.width)||64)),h=Math.max(28,Math.min(180,Number(cfg.height)||64)),rotation=this.normalizeRotation(cfg.rotation);const font=Math.max(7,Math.min(15,Math.floor(Math.min(w/6,h/(fields.length+1))*.78)));return `<button class="marker ${cfg.layout==='horizontal'?'horizontal':'vertical'} ${status} ${p.id===this.selected?'selected':''} ${this.edit?'movable':''}" data-id="${this.esc(p.id)}" style="left:${x}%;top:${y}%;--marker-width:${w}px;--marker-height:${h}px;--marker-rotation:${rotation}deg;--field-font:${font}px;background:${color.background};border-color:${color.border}" title="${this.esc(title)}"><span class="markerName" ${this.data.settings.showPanelNames===false?'hidden':''}>${this.esc(p.id)}</span><span class="markerReadings ${rotating?'rotating':''}">${fields.map((k,idx)=>`<small data-rotation-index="${idx}" data-live="${this.esc(k)}" data-panel="${this.esc(p.id)}" data-unit=" ${this.esc(this.fieldUnit(k,p))}">${this.num(p,k)===null?'—':this.fmt(this.num(p,k),k==='power'?0:1)+' '+this.esc(this.fieldUnit(k,p))}</small>`).join('')}</span>${this.data.settings.barField!=='none'?`<span class="markerBar"><span class="markerBarFill" style="width:${this.barValue(p)===null?0:Math.max(0,Math.min(100,(this.barValue(p)-Number(this.data.settings.barMin??0))/(Number(this.data.settings.barMax??500)-Number(this.data.settings.barMin??0))*100))}%"></span></span>`:''}${this.edit?`<span class="rotateHandle" title="${this.t('Повернуть панель','Rotate panel','סיבוב פאנל')} ${this.esc(p.id)}">↻</span><span class="resizeHandle" title="Resize ${this.esc(p.id)}">↘</span>`:''}</button>`;}
  barValue(p){const field=this.data.settings.barField;if(!field||field==='none')return null;return this.num(p,field);}
  updateBars(){for(const el of this.shadowRoot.querySelectorAll('.marker')){const p=this.data.panels.find(p=>p.id===el.dataset.id);const bar=el.querySelector('.markerBarFill');if(!p||!bar)continue;const v=this.barValue(p),lo=Number(this.data.settings.barMin??0),hi=Number(this.data.settings.barMax??500);bar.style.width=(v===null?0:Math.max(0,Math.min(100,(v-lo)/(hi-lo)*100)))+'%';bar.parentElement.title=v===null?'Unavailable':`${this.fmt(v,1)} / ${this.fmt(hi,1)}`;}}
  editPanelControls(){const p=this.data.panels.find(x=>x.id===this.selected);if(!p||!this.edit)return '';const cfg=this.styleFor(p);const rotation=this.normalizeRotation(cfg.rotation);return `<div class="quickEdit"><div class="sectionTitle">${this.t('Размер и поворот панели','Panel size and rotation','גודל וסיבוב הפאנל')} ${this.esc(p.id)}</div><div class="quickGrid"><label>${this.t('Ширина','Width','רוחב')} <output id="editWidthValue">${cfg.width} px</output><input id="editWidth" type="range" min="32" max="220" value="${cfg.width}"></label><label>${this.t('Высота','Height','גובה')} <output id="editHeightValue">${cfg.height} px</output><input id="editHeight" type="range" min="28" max="180" value="${cfg.height}"></label><label>${this.t('Поворот','Rotation','סיבוב')} <output id="editRotationValue">${rotation}°</output><input id="editRotation" type="range" min="-180" max="180" step="1" value="${rotation}"></label></div><div class="help">${this.t('Можно также тянуть за значок ↻ на самой панели.','You can also drag the ↻ handle on the panel itself.','אפשר גם לגרור את ידית ↻ שעל הפאנל עצמו.')}</div></div>`;}
  bindPanelControls(){const q=s=>this.shadowRoot.querySelector(s),p=this.data.panels.find(x=>x.id===this.selected);if(!p||!this.edit)return;for(const [key,id,out] of [['width','editWidth','editWidthValue'],['height','editHeight','editHeightValue']]){const input=q('#'+id);if(input)input.oninput=e=>{this.data.settings.panelStyles[p.id]??={};this.data.settings.panelStyles[p.id][key]=Number(e.target.value);q('#'+out).textContent=e.target.value+' px';this.renderMarkersOnly();};}const rotation=q('#editRotation');if(rotation)rotation.oninput=e=>{const v=this.normalizeRotation(e.target.value);this.data.settings.panelStyles[p.id]??={};this.data.settings.panelStyles[p.id].rotation=v;q('#editRotationValue').textContent=v+'°';this.renderMarkersOnly();};}
  startResize(e,el){if(!this.edit)return;e.preventDefault();e.stopPropagation();const p=this.data.panels.find(x=>x.id===el.dataset.id);if(!p)return;this.selected=p.id;const cfg=this.styleFor(p),startW=Number(cfg.width),startH=Number(cfg.height),markerScale=Math.max(.01,Number(getComputedStyle(el).getPropertyValue('--mobile-marker-scale'))||1),scaleX=markerScale,scaleY=markerScale,x=e.clientX,y=e.clientY;const handle=e.currentTarget;handle.setPointerCapture(e.pointerId);const move=ev=>{const w=Math.max(32,Math.min(220,Math.round(startW+(ev.clientX-x)/scaleX))),h=Math.max(28,Math.min(180,Math.round(startH+(ev.clientY-y)/scaleY)));this.data.settings.panelStyles[p.id]??={};Object.assign(this.data.settings.panelStyles[p.id],{width:w,height:h});el.style.setProperty('--marker-width',w+'px');el.style.setProperty('--marker-height',h+'px');this.fitMarkerText();};const end=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',end);this.drag=null;this.render();};handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);this.drag=p.id;}
  startRotate(e,el){
    if(!this.edit)return;
    e.preventDefault();e.stopPropagation();
    const p=this.data.panels.find(x=>x.id===el.dataset.id);if(!p)return;
    this.selected=p.id;
    const rect=el.getBoundingClientRect(),cx=rect.left+rect.width/2,cy=rect.top+rect.height/2;
    const startAngle=Math.atan2(e.clientY-cy,e.clientX-cx)*180/Math.PI;
    const base=this.normalizeRotation(this.styleFor(p).rotation);
    const handle=e.currentTarget;handle.setPointerCapture(e.pointerId);
    const move=ev=>{
      const angle=Math.atan2(ev.clientY-cy,ev.clientX-cx)*180/Math.PI;
      const rotation=Math.round(this.normalizeRotation(base+angle-startAngle));
      this.data.settings.panelStyles[p.id]??={};this.data.settings.panelStyles[p.id].rotation=rotation;
      el.style.setProperty('--marker-rotation',rotation+'deg');
    };
    const end=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',end);this.drag=null;this.render();};
    handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);this.drag=p.id;
  }
  updateMobileScale(){
    const roof=this.shadowRoot.querySelector('#roof');
    const viewport=this.shadowRoot.querySelector('.roofViewport');
    if(!roof||!viewport)return;
    // Markers and photo share one coordinate system. A marker's configured
    // dimensions are in desktop roof pixels; scale those dimensions to match
    // the *actual rendered* roof width on narrow screens. Never use the phone's
    // physical pixel size or a fixed minimum scale: both caused overlaps.
    const touchDevice=window.matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints>0;const mobile=touchDevice || (this instanceof TigoSolarCard && viewport.clientWidth<950) || window.matchMedia('(max-width:700px)').matches;
    const compact=this.data.settings.mobileCompact!==false;
    const baseWidth=mobile?1350:Math.max(1,viewport.clientWidth);
    const renderedWidth=roof.getBoundingClientRect().width;
    const editorScale=!mobile&&this.editorOpen&&this._editorRoofReferenceWidth ? Math.min(1,renderedWidth/this._editorRoofReferenceWidth) : 1;
    const factor=mobile&&compact?(renderedWidth/baseWidth)*(this instanceof TigoSolarCard ? .70 : .84):(this.roofZoom/100)*editorScale;
    roof.style.setProperty('--mobile-marker-scale',String(Math.max(.08,Math.min(5,factor))));
  }
  isMobileRoof(){return window.matchMedia('(pointer:coarse)').matches || window.matchMedia('(max-width:700px)').matches;}
  fitRoofGeometry(){
    const viewport=this.shadowRoot.querySelector('.roofViewport');
    const roof=this.shadowRoot.querySelector('#roof');
    if(!viewport||!roof)return;
    const img=roof.querySelector('img');
    const ratio=img?.naturalWidth&&img?.naturalHeight?img.naturalWidth/img.naturalHeight:16/9;
    const available=Math.max(200,viewport.clientWidth);
    // Desktop: the roof container follows the image's intrinsic aspect ratio.
    // Mobile: keep a bounded viewport so pinch zoom and one-finger panning work.
    const mobile=this.isMobileRoof();
    const maxHeight=this instanceof TigoSolarCard ? Math.max(180,Math.min(900,Number(this.cardConfig?.height)||320)) : Math.max(260,Math.round(window.innerHeight*.84));
    const fitHeight=mobile?Math.min(maxHeight,Math.ceil(available/ratio)):Math.ceil(available/ratio);
    const fitWidth=mobile?Math.min(available,fitHeight*ratio):available;
    if(!mobile)this.roofZoom=100;
    viewport.style.height=(mobile?(this instanceof TigoSolarCard?maxHeight:Math.ceil(fitHeight)):Math.ceil(fitHeight))+'px';
    roof.style.aspectRatio=String(ratio);
    roof.style.width=(fitWidth*this.roofZoom/100)+'px';
    roof.style.height=(fitWidth*this.roofZoom/100/ratio)+'px';
    this.updateMobileScale();
    this.applyAutoLayout();
    if(!this._roofFitPending){this._roofFitPending=true;requestAnimationFrame(()=>{this._roofFitPending=false;this.fitMarkerText();});}
  }
  setRoofZoom(value, center=false){
    const viewport=this.shadowRoot.querySelector('.roofViewport');
    const old=this.roofZoom;
    const next=Math.max(50,Math.min(500,Math.round(value/5)*5));
    if(!viewport || !this.isMobileRoof() || old===next)return;
    const relativeX=(viewport.scrollLeft+viewport.clientWidth/2)/Math.max(1,viewport.scrollWidth);
    const relativeY=(viewport.scrollTop+viewport.clientHeight/2)/Math.max(1,viewport.scrollHeight);
    this.roofZoom=next;
    const roof=this.shadowRoot.querySelector('#roof');
    this.fitRoofGeometry();
    roof.style.setProperty('--roof-scale',String(next/100));
    this.updateMobileScale();
    const valueEl=this.shadowRoot.querySelector('#zoomValue');
    if(valueEl)valueEl.textContent=next+'%';const zoomInput=this.shadowRoot.querySelector('#zoomPercent');if(zoomInput&&document.activeElement!==zoomInput)zoomInput.value=next;
    // Preserve the current viewport center while zooming, including on mobile.
    viewport.scrollLeft=Math.max(0,relativeX*viewport.scrollWidth-viewport.clientWidth/2);
    viewport.scrollTop=Math.max(0,relativeY*viewport.scrollHeight-viewport.clientHeight/2);
  }
  setupZoom(){
    const viewport=this.shadowRoot.querySelector('.roofViewport');
    if(!viewport)return;
    viewport.addEventListener('touchstart',e=>{
      if(e.touches.length===2){this.pan=null;const [a,b]=e.touches;this.pinch={distance:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),zoom:this.roofZoom};}
    },{passive:true});
    viewport.addEventListener('touchmove',e=>{
      if(e.touches.length===2&&this.pinch){
        e.preventDefault();const [a,b]=e.touches;
        const distance=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
        this.setRoofZoom(this.pinch.zoom*distance/Math.max(1,this.pinch.distance));
      }
    },{passive:false});
    viewport.addEventListener('touchend',e=>{if(e.touches.length<2)this.pinch=null;},{passive:true});
    // Drag the zoomed roof with one finger without scrolling the entire dashboard.
    // Edit mode retains pointer gestures for moving and resizing individual panels.
    viewport.addEventListener('pointerdown',e=>{if(this.edit||e.pointerType!=='touch'||this.pinch)return;this.pan={id:e.pointerId,x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop,moved:false};viewport.setPointerCapture(e.pointerId);});
    viewport.addEventListener('pointermove',e=>{const p=this.pan;if(!p||p.id!==e.pointerId||this.edit||this.pinch)return;const dx=e.clientX-p.x,dy=e.clientY-p.y;if(Math.abs(dx)+Math.abs(dy)>5)p.moved=true;viewport.scrollLeft=p.left-dx;viewport.scrollTop=p.top-dy;});
    for(const event of ['pointerup','pointercancel'])viewport.addEventListener(event,e=>{if(this.pan?.id===e.pointerId){if(this.pan.moved)this.suppressTapUntil=Date.now()+350;this.pan=null;}});
    viewport.addEventListener('click',e=>{if(Date.now()<(this.suppressTapUntil||0)){e.preventDefault();e.stopPropagation();}},true);
  }
  // Fit the largest readable font inside each marker without changing its width/height.
  // Measure untransformed layout, so mobile roof zoom scales the photo and text together.
  fitMarkerText(){
    const canvas=this._fontCanvas||(this._fontCanvas=document.createElement('canvas'));
    const ctx=canvas.getContext('2d');
    if(!ctx)return;
    for(const el of this.shadowRoot.querySelectorAll('.marker')){
      const title=el.querySelector('.markerName');
      const readings=el.querySelector('.markerReadings');
      if(!title||!readings)continue;
      const rows=[...readings.querySelectorAll('small:not([hidden])')];
      const horizontal=el.classList.contains('horizontal');
      const w=el.clientWidth, h=el.clientHeight;
      if(w<=0||h<=0)continue;
      const innerW=Math.max(1,w-8),innerH=Math.max(1,h-6-(el.querySelector('.markerBar')?9:0));
      const texts=rows.map(row=>row.textContent||'');
      const titleText=title.hidden?'':(title.textContent||'');
      const fits=(font)=>{
        const titleSize=title.hidden?0:Math.min(28,font*1.18);
        ctx.font=`700 ${titleSize}px system-ui, sans-serif`;
        const titleWidth=ctx.measureText(titleText).width;
        ctx.font=`600 ${font}px system-ui, sans-serif`;
        const widest=Math.max(0,...texts.map(t=>ctx.measureText(t).width));
        const lineH=font*1.08;
        if(horizontal){
          const space=rows.length?3:0;
          return titleWidth+widest+space<=innerW &&
            Math.max(titleSize,rows.length*lineH)<=innerH;
        }
        return Math.max(titleWidth,widest)<=innerW &&
          titleSize+(rows.length?rows.length*lineH+1:0)<=innerH;
      };
      let lo=4,hi=30;
      // Binary search for the largest font that fits the actual text and field count.
      for(let i=0;i<12;i++){
        const mid=(lo+hi)/2;
        if(fits(mid))lo=mid;else hi=mid;
      }
      const size=Math.floor(lo*10)/10;
      el.style.setProperty('--field-font',size+'px');
      el.style.setProperty('--title-font',(title.hidden?0:Math.min(28,size*1.18))+'px');
    }
  }
  updateEditSelectionHighlights(){
    const enabled=this.edit&&this.settingsOpen;
    const ids=new Set();
    if(enabled){
      if(this.displayScope==='ALL')this.data.panels.forEach(p=>ids.add(p.id));
      else if(this.displayScope==='STRING')this.data.panels.filter(p=>p.string===this.displayTarget).forEach(p=>ids.add(p.id));
      else if(this.displayScope==='PANEL'&&this.displayTarget)ids.add(this.displayTarget);
      else if(this.displayScope==='GROUP')(this.displayGroup||[]).forEach(id=>ids.add(id));
    }
    for(const el of this.shadowRoot.querySelectorAll('.marker')){
      const chosen=enabled&&ids.has(el.dataset.id);
      el.classList.toggle('editGroupSelected',chosen);
      el.setAttribute('aria-description',chosen?this.t('Выбрана для изменения','Selected for editing','נבחר לעריכה'):'');
    }
  }
  resetGroupSpacing(){this.groupSpacing=0;this.groupSpacingBase=null;}
  adjustGroupSpacing(gap){
    const ids=new Set(this.displayGroup||[]);
    const panels=this.data.panels.filter(p=>ids.has(p.id));
    const roof=this.shadowRoot.querySelector('#roof');
    if(!roof||panels.length<2)return;
    const w=Math.max(1,roof.clientWidth),h=Math.max(1,roof.clientHeight);
    const key=panels.map(p=>p.id).sort().join('|');
    // Snapshot the original layout once per selection, so moving the slider
    // does not accumulate positional rounding or incremental drift.
    if(!this.groupSpacingBase||this.groupSpacingBase.key!==key){
      const nodes=[...this.shadowRoot.querySelectorAll('.marker')];
      const base=panels.map(p=>{
        const el=nodes.find(e=>e.dataset.id===p.id);
        const box=el?.getBoundingClientRect();
        const r=roof.getBoundingClientRect();
        const x=(p.x!=null?Number(p.x):parseFloat(el?.style.left)||50)*w/100;
        const y=(p.y!=null?Number(p.y):parseFloat(el?.style.top)||50)*h/100;
        return {id:p.id,x,y,width:box?.width||Number(this.styleFor(p).width)||60,height:box?.height||Number(this.styleFor(p).height)||60};
      });
      this.groupSpacingBase={key,base};
    }
    const points=this.groupSpacingBase.base;
    const median=arr=>{const sorted=[...arr].sort((a,b)=>a-b);return sorted[Math.floor(sorted.length/2)]||0;};
    const rowTolerance=Math.max(10,median(points.map(p=>p.height))*.65);
    const rows=[];
    // Preserve physical row membership and arrange neighbors at equal
    // edge-to-edge distances, rather than multiplying original offsets.
    for(const point of [...points].sort((a,b)=>a.y-b.y)){
      const row=rows.find(row=>Math.abs(row.cy-point.y)<=rowTolerance);
      if(row){row.items.push(point);row.cy=row.items.reduce((sum,p)=>sum+p.y,0)/row.items.length;}
      else rows.push({cy:point.y,items:[point]});
    }
    rows.sort((a,b)=>a.cy-b.cy);
    const desired=Math.max(0,Math.min(80,Number(gap)||0));
    const proposed=new Map();
    for(const row of rows){
      const items=[...row.items].sort((a,b)=>a.x-b.x);
      const cx=items.reduce((sum,p)=>sum+p.x,0)/items.length;
      const total=items.reduce((sum,p)=>sum+p.width,0)+desired*(items.length-1);
      let edge=cx-total/2;
      for(const p of items){proposed.set(p.id,{x:edge+p.width/2,y:row.cy});edge+=p.width+desired;}
    }
    // Equal edge-to-edge vertical distances between row bands too.
    if(rows.length>1){
      const center=rows.reduce((sum,r)=>sum+r.cy,0)/rows.length;
      const totalHeight=rows.reduce((sum,r)=>sum+Math.max(...r.items.map(p=>p.height)),0)+desired*(rows.length-1);
      let edge=center-totalHeight/2;
      for(const row of rows){
        const bandHeight=Math.max(...row.items.map(p=>p.height));
        const cy=edge+bandHeight/2;
        for(const p of row.items)proposed.get(p.id).y=cy;
        edge+=bandHeight+desired;
      }
    }
    // Keep the complete adjusted group inside the roof where possible.
    const extents=[...points].map(p=>({p,pos:proposed.get(p.id)}));
    const minX=Math.min(...extents.map(o=>o.pos.x-o.p.width/2));
    const maxX=Math.max(...extents.map(o=>o.pos.x+o.p.width/2));
    const minY=Math.min(...extents.map(o=>o.pos.y-o.p.height/2));
    const maxY=Math.max(...extents.map(o=>o.pos.y+o.p.height/2));
    const dx=maxX-minX<=w?(minX<0?-minX:(maxX>w?w-maxX:0)):0;
    const dy=maxY-minY<=h?(minY<0?-minY:(maxY>h?h-maxY:0)):0;
    for(const {p,pos} of extents){
      const panel=this.data.panels.find(item=>item.id===p.id);
      if(!panel)continue;
      panel.x=Math.round((pos.x+dx)/w*10000)/100;
      panel.y=Math.round((pos.y+dy)/h*10000)/100;
      const el=[...this.shadowRoot.querySelectorAll('.marker')].find(e=>e.dataset.id===p.id);
      if(el){el.style.left=panel.x+'%';el.style.top=panel.y+'%';}
    }
    this.groupSpacing=desired;
    this.applyAutoLayout();
    this.updateEditSelectionHighlights();
  }
  bindRoofGroupSelection(){
    const area=this.shadowRoot.querySelector('#roofGroupSelector');
    if(!area)return;
    area.onpointerdown=e=>{
      if(e.button!==0||!this.edit||this.displayScope!=='GROUP')return;
      e.preventDefault();
      const rect=area.getBoundingClientRect();
      const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
      const xy=ev=>({x:clamp(ev.clientX-rect.left,0,rect.width),y:clamp(ev.clientY-rect.top,0,rect.height)});
      const start=xy(e),shape=area.querySelector('#roofGroupRect');
      if(this.groupMoveMode && this.displayGroup.length){
        const ids=new Set(this.displayGroup);
        const selected=this.data.panels.filter(p=>ids.has(p.id)).map(p=>{
          const element=[...this.shadowRoot.querySelectorAll('.marker')].find(el=>el.dataset.id===p.id);
          return {panel:p,x:p.x??(parseFloat(element?.style.left)||0),y:p.y??(parseFloat(element?.style.top)||0),originalX:p.x,originalY:p.y,element};
        });
        const minX=Math.min(...selected.map(p=>p.x)),maxX=Math.max(...selected.map(p=>p.x));
        const minY=Math.min(...selected.map(p=>p.y)),maxY=Math.max(...selected.map(p=>p.y));
        area.setPointerCapture(e.pointerId);
        const move=ev=>{
          const pt=xy(ev);
          const dx=Math.max(2-minX,Math.min(98-maxX,(pt.x-start.x)/rect.width*100));
          const dy=Math.max(3-minY,Math.min(97-maxY,(pt.y-start.y)/rect.height*100));
          for(const item of selected){
            item.panel.x=Math.round((item.x+dx)*100)/100;
            item.panel.y=Math.round((item.y+dy)*100)/100;
            if(item.element){item.element.style.left=item.panel.x+'%';item.element.style.top=item.panel.y+'%';}
          }
        };
        const finish=ev=>{
          if(ev.type==='pointercancel'){for(const item of selected){item.panel.x=item.originalX;item.panel.y=item.originalY;if(item.element){item.element.style.left=item.x+'%';item.element.style.top=item.y+'%';}}}
          else move(ev);
          area.removeEventListener('pointermove',move);
          area.removeEventListener('pointerup',finish);
          area.removeEventListener('pointercancel',finish);
          if(area.hasPointerCapture(e.pointerId))area.releasePointerCapture(e.pointerId);
          this.groupSpacingBase=null;
          this.applyAutoLayout();
          this.updateEditSelectionHighlights();
        };
        area.addEventListener('pointermove',move);
        area.addEventListener('pointerup',finish);
        area.addEventListener('pointercancel',finish);
        return;
      }
      area.setPointerCapture(e.pointerId);
      shape.hidden=false;
      const paint=ev=>{
        const pt=xy(ev),left=Math.min(start.x,pt.x),top=Math.min(start.y,pt.y),width=Math.abs(pt.x-start.x),height=Math.abs(pt.y-start.y);
        Object.assign(shape.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
        const chosen=[];
        for(const el of this.shadowRoot.querySelectorAll('.marker')){
          const r=el.getBoundingClientRect();
          const overlap=r.right>=rect.left+left&&r.left<=rect.left+left+width&&r.bottom>=rect.top+top&&r.top<=rect.top+top+height;
          if(overlap)chosen.push(el.dataset.id);
        }
        this.displayGroup=chosen;
        this.resetGroupSpacing();
        this.updateEditSelectionHighlights();
        const count=this.shadowRoot.querySelector('#displayGroupCount');
        if(count)count.textContent=this.t('Выбрано панелей','Selected panels','פאנלים שנבחרו')+': '+chosen.length;
      };
      const move=ev=>paint(ev);
      const finish=ev=>{
        if(ev.type==='pointerup')paint(ev);
        area.removeEventListener('pointermove',move);
        area.removeEventListener('pointerup',finish);
        area.removeEventListener('pointercancel',finish);
        if(area.hasPointerCapture(e.pointerId))area.releasePointerCapture(e.pointerId);
        shape.hidden=true;
        if(ev.type==='pointercancel')this.updateEditSelectionHighlights();const slider=this.shadowRoot.querySelector('#groupSpacing');if(slider){slider.value='0';slider.disabled=this.displayGroup.length<2;}const value=this.shadowRoot.querySelector('#groupSpacingValue');if(value)value.textContent='0 px';
      };
      area.addEventListener('pointermove',move);
      area.addEventListener('pointerup',finish);
      area.addEventListener('pointercancel',finish);
      paint(e);
    };
  }
  renderMarkersOnly(){for(const el of this.shadowRoot.querySelectorAll('.marker')){const p=this.data.panels.find(p=>p.id===el.dataset.id);if(!p)continue;const cfg=this.styleFor(p);const w=Math.max(32,Math.min(220,Number(cfg.width)||64)),h=Math.max(28,Math.min(180,Number(cfg.height)||64)),rotation=this.normalizeRotation(cfg.rotation);const fields=this.data.settings.markerFields||['power'];el.style.setProperty('--marker-width',w+'px');el.style.setProperty('--marker-height',h+'px');el.style.setProperty('--marker-rotation',rotation+'deg');el.style.setProperty('--field-font',Math.max(7,Math.min(15,Math.floor(Math.min(w/6,h/(fields.length+1))*.78)))+'px');el.classList.toggle('horizontal',cfg.layout==='horizontal');el.classList.toggle('vertical',cfg.layout!=='horizontal');}this.applyAutoLayout();this.fitMarkerText();this.updateEditSelectionHighlights();}
  startRotation(){clearInterval(this._rotationTimer);this._rotationTimer=setInterval(()=>{if(!this.data.settings.rotateFields||this.data.settings.markerFields.length<=Number(this.data.settings.rotateThreshold||3))return;this.carouselIndex=(this.carouselIndex+Number(this.data.settings.rotateThreshold||3))%this.data.settings.markerFields.length;this.updateRotation();},Math.max(1,Number(this.data.settings.rotateSeconds)||4)*1000);this.updateRotation();}
  updateRotation(){for(const el of this.shadowRoot.querySelectorAll('.markerReadings.rotating')){const rows=[...el.querySelectorAll('small')],count=rows.length;rows.forEach((row,i)=>row.hidden=!(Array.from({length:Math.min(count,Number(this.data.settings.rotateThreshold||3))},(_,j)=>j).some(j=>(this.carouselIndex+j)%count===i)));}this.fitMarkerText();}
  stringMetrics(string){const panels=this.data.panels.filter(p=>p.string===string);const onlinePanels=panels.filter(p=>this.num(p,'power')!==null);const vals=k=>onlinePanels.map(p=>this.num(p,k)).filter(v=>v!==null);const temperatures=vals('temperature'),powers=vals('power');return {count:panels.length,online:panels.filter(p=>this.panelStatus(p)==='online').length,total:powers.reduce((a,b)=>a+b,0),tempMin:temperatures.length?Math.min(...temperatures):null,tempMax:temperatures.length?Math.max(...temperatures):null,tempAvg:temperatures.length?temperatures.reduce((a,b)=>a+b,0)/temperatures.length:null,powerMin:powers.length?Math.min(...powers):null,powerMax:powers.length?Math.max(...powers):null,powerAvg:powers.length?powers.reduce((a,b)=>a+b,0)/powers.length:null};}
  stringDetail(){if(this.filter==='ALL')return '';const m=this.stringMetrics(this.filter);return `<section class="detail stringDetail"><h2>${this.t('Строка','String','סטרינג')} ${this.esc(this.filter)}</h2><div class="readings">${[['power',this.t('Общая мощность','Total power','הספק כולל'),m.total,'W'],['power',this.t('Средняя мощность панели','Average panel power','הספק ממוצע לפאנל'),m.powerAvg,'W'],['power',this.t('Минимальная мощность','Minimum power','הספק מינימלי'),m.powerMin,'W'],['power',this.t('Максимальная мощность','Maximum power','הספק מרבי'),m.powerMax,'W'],['temperature',this.t('Средняя температура','Average temperature','טמפרטורה ממוצעת'),m.tempAvg,'°C'],['temperature',this.t('Минимальная температура','Minimum temperature','טמפרטורה מינימלית'),m.tempMin,'°C'],['temperature',this.t('Максимальная температура','Maximum temperature','טמפרטורה מרבית'),m.tempMax,'°C']].map(([k,label,v,unit])=>`<div class="reading"><span>${label}</span><b>${this.fmt(v,1)} ${v===null?'':unit}</b></div>`).join('')}<div class="reading"><span>${this.t('На связи','Online','מחוברים')}</span><b>${m.online}/${m.count}</b></div></div></section>`;}
  summaryPanels(){
    const selection=this.summarySelection||{strings:[],panels:[]};
    const selectedStrings=selection.strings||[], selectedPanels=selection.panels||[];
    const isAll=!selectedStrings.length&&!selectedPanels.length;
    return this.data.panels.filter(p=>(isAll||selectedStrings.includes(p.string)||selectedPanels.includes(p.id))&&this.num(p,'power')!==null);
  }
  openEntityHistory(entityId){
    if(!entityId)return;
    const ev=new CustomEvent('hass-more-info',{detail:{entityId},bubbles:true,composed:true});
    const haRoot=document.querySelector('home-assistant');
    (haRoot||this).dispatchEvent(ev);
  }
  bindPanelReadingHistory(){
    this.shadowRoot.querySelectorAll('[data-panel-history]').forEach(el=>{
      el.onclick=()=>this.openEntityHistory(el.dataset.panelHistory);
      el.onkeydown=e=>{
        if(e.key==='Enter'||e.key===' '){
          e.preventDefault();
          this.openEntityHistory(el.dataset.panelHistory);
        }
      };
    });
  }
  trendPanels(){
    const ids=(this.panelTrendPanels||[]).filter(id=>this.data.panels.some(p=>p.id===id));
    if(!ids.length){
      const fallback=this.selected||this.data.panels[0]?.id;
      if(fallback)this.panelTrendPanels=[fallback];
    }
    const selectedIds=new Set(this.panelTrendPanels||[]);
    return this.data.panels.filter(p=>selectedIds.has(p.id));
  }
  trendPanelColor(panelId){
    const palette=['#ff8c2a','#3b82f6','#14b8a6','#a855f7','#ef4444','#22c55e','#eab308','#ec4899','#06b6d4','#8b5cf6','#84cc16','#f97316'];
    const index=Math.max(0,this.data.panels.findIndex(p=>p.id===panelId));
    return palette[index%palette.length];
  }
  trendDash(key){
    return ({power:'',voltage_in:'10 4',voltage_out:'4 3',current_in:'12 3 2 3',current_out:'7 3',temperature:'2 4',energy:'14 4',rssi:'6 2 1 2'})[key]||'';
  }
  trendPanelPicker(){
    const selected=new Set((this.panelTrendPanels||[]).filter(Boolean));
    const strings=[...new Set(this.data.panels.map(p=>p.string))].sort();
    const names=[...selected];
    const summary=names.length<=3?names.join(', '):names.slice(0,3).join(', ')+' +'+(names.length-3);
    const groups=strings.map(st=>{
      const items=this.orderedPanels().filter(p=>p.string===st).map(p=>'<label class="trendPanelChoice"><input type="checkbox" data-trend-panel="'+this.esc(p.id)+'" '+(selected.has(p.id)?'checked':'')+'><i style="--panel-color:'+this.trendPanelColor(p.id)+'"></i><span>'+this.esc(p.id)+'</span></label>').join('');
      return '<div class="trendPanelGroup"><b>'+this.t('Строка','String','סטרינג')+' '+this.esc(st)+'</b><div>'+items+'</div></div>';
    }).join('');
    return '<details class="trendPanelPicker"><summary><span>'+this.t('Сравнить панели','Compare panels','השוואת פאנלים')+'</span><b id="trendPanelCount">'+selected.size+'</b><small id="trendPanelNames">'+this.esc(summary)+'</small></summary><div class="trendPanelPickerBody">'+groups+'</div></details>';
  }
  toggleTrendPanel(id,checked,input){
    const set=new Set(this.panelTrendPanels||[]);
    if(checked)set.add(id);else if(set.size>1)set.delete(id);else{if(input)input.checked=true;return;}
    this.panelTrendPanels=[...set];
    this.updateTrendPanelPicker();
    this.loadPanelTrend().catch(()=>{});
  }
  updateTrendPanelPicker(){
    const set=new Set(this.panelTrendPanels||[]);
    const count=this.shadowRoot.querySelector('#trendPanelCount');if(count)count.textContent=String(set.size);
    const names=this.shadowRoot.querySelector('#trendPanelNames');
    if(names){
      const arr=[...set];
      names.textContent=arr.length<=3?arr.join(', '):arr.slice(0,3).join(', ')+' +'+(arr.length-3);
    }
    this.shadowRoot.querySelectorAll('[data-trend-panel]').forEach(el=>{el.checked=set.has(el.dataset.trendPanel);});
  }
  trendActiveSeries(){
    const base=this.data.panels.find(p=>p.id===this.selected)||this.data.panels[0];
    if(!base)return [];
    const defs=this.panelTrendMetrics(base).filter(([key])=>this.panelTrendSelection.includes(key));
    const panels=this.trendPanels();
    const multiPanel=panels.length>1;
    const result=[];
    for(const panel of panels){
      for(const [key,label,unit] of defs){
        if(!panel.entities?.[key])continue;
        result.push({
          panelId:panel.id,key,label:(multiPanel?panel.id+' · ':'')+label,metricLabel:label,unit:this.fieldUnit(key,panel),
          color:multiPanel?this.trendPanelColor(panel.id):this.trendColor(key),
          dash:multiPanel?this.trendDash(key):'',
          points:this.panelTrendCache.get(this.panelTrendCacheKey(panel.id,key))||[]
        });
      }
    }
    return result;
  }
  downloadTrendBlob(blob,name){
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  trendRequest() {
    const {start,end}=this.trendRangeBounds();
    return {
      start:start.getTime(),
      end:end.getTime(),
      series:this.trendActiveSeries().map(({panelId,key})=>({panel:panelId,metric:key}))
    };
  }
  async exportTrendCsv() {
    const args=this.trendRequest();
    if(this.trendExporting||!args.series.length||args.start>=args.end)return;
    const name='tigo-trend-'+this.trendRangeKey().replace(/[^a-z0-9_-]+/gi,'-')+'.csv';
    this.trendExporting=true;
    this.trendExportError='';
    this.renderTrendStatus();
    try {
      const response=await this.hass.fetchWithAuth('/api/tigo_solar_dashboard/history/csv',{
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(args)
      });
      if(!response.ok)throw new Error('HTTP '+response.status);
      this.downloadTrendBlob(await response.blob(),name);
    }catch(error){
      this.trendExportError=this.t('Не удалось экспортировать CSV','CSV export failed','ייצוא CSV נכשל')+
        ' ('+(error?.message||error)+')';
    }finally{
      this.trendExporting=false;
      this.renderTrendStatus();
    }
  }
  async exportTrendPng(){
    const source=this.shadowRoot.querySelector('#panelTrendSvg');if(!source)return;
    const clone=source.cloneNode(true);
    clone.querySelector('#panelTrendCursor')?.remove();clone.querySelector('#panelTrendHit')?.remove();
    clone.setAttribute('xmlns','http://www.w3.org/2000/svg');clone.setAttribute('width','1600');clone.setAttribute('height','432');
    clone.querySelectorAll('.trendGrid').forEach(el=>{el.setAttribute('stroke','#d7dde5');el.setAttribute('stroke-width','1');});
    clone.querySelectorAll('.trendAxis').forEach(el=>{el.setAttribute('fill','#667085');el.setAttribute('font-size','13');el.setAttribute('font-family','Arial, sans-serif');});
    clone.querySelectorAll('.trendLine').forEach(el=>{el.setAttribute('fill','none');el.setAttribute('stroke-width','3');el.setAttribute('stroke-linejoin','round');el.setAttribute('stroke-linecap','round');});
    const svgText=new XMLSerializer().serializeToString(clone),url=URL.createObjectURL(new Blob([svgText],{type:'image/svg+xml;charset=utf-8'}));
    try{
      const img=new Image();
      await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});
      const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=432;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png',0.95));
      if(blob)this.downloadTrendBlob(blob,'tigo-trend-'+this.trendRangeKey().replace(/[^a-z0-9_-]+/gi,'-')+'.png');
    }finally{URL.revokeObjectURL(url);}
  }
  panelTrendMetrics(panel){
    const defs=[
      ['power',this.t('Мощность','Power','הספק'),'W'],
      ['voltage_in',this.t('Напряжение вход','Input voltage','מתח כניסה'),'V'],
      ['voltage_out',this.t('Напряжение выход','Output voltage','מתח יציאה'),'V'],
      ['current_in',this.t('Ток вход','Input current','זרם כניסה'),'A'],
      ['current_out',this.t('Ток выход','Output current','זרם יציאה'),'A'],
      ['temperature',this.t('Температура','Temperature','טמפרטורה'),'°C'],
      ['energy',this.t('Энергия','Energy','אנרגיה מצטברת'),'kWh'],
      ['rssi','RSSI','dBm'],
      ['duty_cycle',this.fieldLabel('duty_cycle'),'%']
    ];
    return defs.filter(([key])=>panel?.entities?.[key]).map(([key,label])=>[key,label,this.fieldUnit(key,panel)]);
  }
  trendColor(key){
    return ({power:'#ff8c2a',voltage_in:'#8b5cf6',voltage_out:'#14b8a6',current_in:'#eab308',current_out:'#ec4899',temperature:'#ef4444',energy:'#22c55e',rssi:'#0ea5e9'})[key]||'#64748b';
  }
  trendLocale(){return this.language==='ru'?'ru-RU':this.language==='he'?'he-IL':'en-US';}
  localDateInput(date){
    const d=new Date(date),p=n=>String(n).padStart(2,'0');
    return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());
  }
  parseLocalDate(value){
    const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value||'');
    return m?new Date(Number(m[1]),Number(m[2])-1,Number(m[3]),0,0,0,0):null;
  }
  trendRangeBounds(){
    const now=new Date(),mode=this.panelTrendMode||'day';
    const anchor=this.panelTrendAnchor instanceof Date?new Date(this.panelTrendAnchor):new Date();
    let start,end;
    if(mode==='day'){
      start=new Date(anchor.getFullYear(),anchor.getMonth(),anchor.getDate());
      end=new Date(start);end.setDate(end.getDate()+1);
    }else if(mode==='week'){
      start=new Date(anchor.getFullYear(),anchor.getMonth(),anchor.getDate());
      start.setDate(start.getDate()-((start.getDay()+6)%7));
      end=new Date(start);end.setDate(end.getDate()+7);
    }else if(mode==='month'){
      start=new Date(anchor.getFullYear(),anchor.getMonth(),1);
      end=new Date(anchor.getFullYear(),anchor.getMonth()+1,1);
    }else if(mode==='year'){
      start=new Date(anchor.getFullYear(),0,1);
      end=new Date(anchor.getFullYear()+1,0,1);
    }else if(mode==='lifetime'){
      end=new Date(now);start=new Date(0);
    }else{
      const de=new Date(now.getFullYear(),now.getMonth(),now.getDate()),ds=new Date(de);ds.setDate(ds.getDate()-6);
      start=this.parseLocalDate(this.panelTrendCustomStart)||ds;
      const chosenEnd=this.parseLocalDate(this.panelTrendCustomEnd)||de;
      end=new Date(chosenEnd);end.setDate(end.getDate()+1);
    }
    if(end>now)end=now;
    return {start,end};
  }
  trendRangeKey(){
    const mode=this.panelTrendMode||'day';
    if(mode==='custom')return 'custom:'+(this.panelTrendCustomStart||'')+':'+(this.panelTrendCustomEnd||'');
    if(mode==='lifetime')return 'lifetime';
    return mode+':'+this.localDateInput(this.panelTrendAnchor||new Date());
  }
  trendRangeLabel(){
    const b=this.trendRangeBounds(),start=b.start,end=b.end,locale=this.trendLocale(),mode=this.panelTrendMode||'day';
    if(mode==='lifetime')return this.t('Вся доступная история','All available history','כל ההיסטוריה הזמינה');
    if(mode==='year')return String(start.getFullYear());
    if(mode==='month')return start.toLocaleDateString(locale,{month:'long',year:'numeric'});
    if(mode==='day')return start.toLocaleDateString(locale,{day:'2-digit',month:'short',year:'numeric'});
    const last=new Date(Math.max(start.getTime(),end.getTime()-1));
    return start.toLocaleDateString(locale,{day:'2-digit',month:'short',year:'numeric'})+' — '+last.toLocaleDateString(locale,{day:'2-digit',month:'short',year:'numeric'});
  }
  trendCanNext(){
    if(this.panelTrendMode==='lifetime')return false;
    return this.trendRangeBounds().end.getTime()<Date.now()-60000;
  }
  setTrendPeriod(mode){
    if(!['day','week','month','year','lifetime','custom'].includes(mode))return;
    this.panelTrendMode=mode;this.panelTrendAnchor=new Date();this.panelTrendError='';
    if(mode==='custom'&&(!this.panelTrendCustomStart||!this.panelTrendCustomEnd)){
      const e=new Date(),a=new Date();a.setDate(a.getDate()-6);
      this.panelTrendCustomStart=this.localDateInput(a);this.panelTrendCustomEnd=this.localDateInput(e);
    }
    this.render();this.loadPanelTrend().catch(()=>{});
  }
  shiftTrendPeriod(direction){
    const dir=direction<0?-1:1,mode=this.panelTrendMode||'day';
    if(mode==='lifetime'||(dir>0&&!this.trendCanNext()))return;
    if(mode==='custom'){
      const b=this.trendRangeBounds(),days=Math.max(1,Math.round((b.end-b.start)/86400000));
      const a=new Date(b.start),z=new Date(b.end.getTime()-1);a.setDate(a.getDate()+dir*days);z.setDate(z.getDate()+dir*days);
      const today=new Date();today.setHours(0,0,0,0);
      if(dir>0&&z>today){const correction=Math.ceil((z-today)/86400000);a.setDate(a.getDate()-correction);z.setDate(z.getDate()-correction);}
      this.panelTrendCustomStart=this.localDateInput(a);this.panelTrendCustomEnd=this.localDateInput(z);
    }else{
      const a=new Date(this.panelTrendAnchor||new Date());
      if(mode==='day')a.setDate(a.getDate()+dir);
      else if(mode==='week')a.setDate(a.getDate()+dir*7);
      else if(mode==='month'){a.setDate(1);a.setMonth(a.getMonth()+dir);}
      else if(mode==='year')a.setFullYear(a.getFullYear()+dir);
      this.panelTrendAnchor=a;
    }
    this.panelTrendError='';this.render();this.loadPanelTrend().catch(()=>{});
  }
  applyCustomTrendRange(){
    const from=this.shadowRoot.querySelector('#trendCustomFrom')?.value,to=this.shadowRoot.querySelector('#trendCustomTo')?.value;
    const a=this.parseLocalDate(from),b=this.parseLocalDate(to);
    if(!a||!b||a>b){this.panelTrendError=this.t('Неверный диапазон дат','Invalid date range','טווח תאריכים לא תקין');this.renderPanelTrend();return;}
    this.panelTrendMode='custom';this.panelTrendCustomStart=from;this.panelTrendCustomEnd=to;this.panelTrendError='';
    this.render();this.loadPanelTrend().catch(()=>{});
  }
  directTrendPickerType(){
    return this.panelTrendMode==='month'?'month':'date';
  }
  directTrendPickerValue(){
    const a=this.panelTrendAnchor instanceof Date?this.panelTrendAnchor:new Date();
    if(this.panelTrendMode==='month'){
      const p=n=>String(n).padStart(2,'0');
      return a.getFullYear()+'-'+p(a.getMonth()+1);
    }
    return this.localDateInput(a);
  }
  openTrendDatePicker(){
    if(this.panelTrendMode==='lifetime'){
      return;
    }
    if(this.panelTrendMode==='custom'){
      const input=this.shadowRoot.querySelector('#trendCustomFrom');
      if(!input)return;
      try{if(typeof input.showPicker==='function')input.showPicker();else{input.focus();input.click();}}catch(_){input.focus();}
      return;
    }
    const input=this.shadowRoot.querySelector('#trendDirectDate');
    if(!input)return;
    try{if(typeof input.showPicker==='function')input.showPicker();else{input.focus();input.click();}}catch(_){input.focus();}
  }
  applyDirectTrendDate(value){
    if(!value)return;
    let date=null;
    if(this.panelTrendMode==='month'){
      const m=/^(\d{4})-(\d{2})$/.exec(value);
      if(m)date=new Date(Number(m[1]),Number(m[2])-1,1);
    }else{
      date=this.parseLocalDate(value);
    }
    if(!date||Number.isNaN(date.getTime())||date>Date.now())return;
    this.panelTrendAnchor=date;this.panelTrendError='';
    this.render();this.loadPanelTrend().catch(()=>{});
  }
  panelTrendControls(){
    const modes=[['day',this.t('День','Day','יום')],['week',this.t('Неделя','Week','שבוע')],['month',this.t('Месяц','Month','חודש')],['year',this.t('Год','Year','שנה')],['lifetime',this.t('За всё время','Lifetime','כל התקופה')],['custom',this.t('Диапазон','Custom','טווח')]];
    let tabs='<div class="trendPeriodTabs">';
    for(const item of modes)tabs+='<button type="button" class="trendPeriodBtn '+(this.panelTrendMode===item[0]?'active':'')+'" data-trend-period="'+item[0]+'">'+item[1]+'</button>';
    tabs+='</div>';
    const directPicker=(this.panelTrendMode==='lifetime'||this.panelTrendMode==='custom')?'':'<input id="trendDirectDate" class="trendDirectDateInput" type="'+this.directTrendPickerType()+'" value="'+this.esc(this.directTrendPickerValue())+'" max="'+this.esc(this.panelTrendMode==='month'?this.localDateInput(new Date()).slice(0,7):this.localDateInput(new Date()))+'">';
    const nav='<div class="trendDateNav"><button type="button" class="trendNavBtn" id="trendPrev">‹</button><button type="button" class="trendRangeLabel trendRangeButton" id="trendRangeButton" '+(this.panelTrendMode==='lifetime'?'disabled':'')+' title="'+this.t('Выбрать дату','Choose date','בחירת תאריך')+'">'+this.esc(this.trendRangeLabel())+'</button>'+directPicker+'<button type="button" class="trendNavBtn" id="trendNext" '+(this.trendCanNext()?'':'disabled')+'>›</button></div>';
    let custom='';
    if(this.panelTrendMode==='custom')custom='<div class="trendCustomRange"><label>'+this.t('От','From','מ־')+' <input id="trendCustomFrom" type="date" max="'+this.esc(this.localDateInput(new Date()))+'" value="'+this.esc(this.panelTrendCustomStart)+'"></label><label>'+this.t('До','To','עד')+' <input id="trendCustomTo" type="date" max="'+this.esc(this.localDateInput(new Date()))+'" value="'+this.esc(this.panelTrendCustomEnd)+'"></label><button type="button" class="btn primary" id="trendCustomApply">'+this.t('Применить','Apply','החל')+'</button></div>';
    const exportMenu='<details class="trendExportMenu"><summary title="'+this.t('Экспорт','Export','ייצוא')+'">⇩ '+this.t('Экспорт','Export','ייצוא')+'</summary><div><button type="button" id="trendExportCsv">CSV</button><button type="button" id="trendExportPng">PNG</button></div></details>';
    return '<div class="trendToolbar">'+tabs+'<div class="trendToolbarRight">'+nav+exportMenu+'</div></div>'+
      custom+this.trendPanelPicker()+this.archiveHelp();
  }
  formatTrendTick(ts,span){
    const d=new Date(ts),locale=this.trendLocale();
    if(span<=2*86400000)return d.toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit'});
    if(span<=45*86400000)return d.toLocaleDateString(locale,{day:'2-digit',month:'2-digit'});
    if(span<=500*86400000)return d.toLocaleDateString(locale,{day:'2-digit',month:'short'});
    return d.toLocaleDateString(locale,{month:'short',year:'2-digit'});
  }
  roofGuide(){
    return this.t(
      'Под картой раскройте «История крыши». Ведите мышью или пальцем по графику. Щелчок фиксирует время, повторный снимает фиксацию. LIVE или сворачивание вернёт текущие данные.',
      'Expand Roof history below the map. Hover or drag to review all panels. Click to pin or unpin. LIVE or closing the graph restores live data.',
      'פתחו את היסטוריית הגג מתחת למפה. עברו עם העכבר או גררו באצבע. לחיצה מקבעת את הזמן ולחיצה נוספת משחררת אותו. לחצו על LIVE או סגרו את הגרף לחזרה לנתונים בזמן אמת.');
  }
  roofArchiveGuide(){
    return this.t(
      'График показывает приближённую сумму доступных мощностей. На карте — последнее измерение до конца выбранной минуты, не старше 15 минут. Энергия — последнее значение за выбранный день. Прочерк означает отсутствие данных. Время и даты местные для браузера.',
      'The curve estimates total available power. The map uses the last reading through the selected minute, up to 15 minutes old. Energy uses the last reading that day. A dash means no data. Dates and times use the browser timezone.',
      'הגרף מציג אומדן של סכום ההספקים הזמינים. במפה מוצגת הקריאה האחרונה עד סוף הדקה שנבחרה, עד 15 דקות אחורה. באנרגיה מוצגת הקריאה האחרונה מאותו יום. מקף מציין שאין נתונים. השעות והתאריכים לפי אזור הזמן של הדפדפן.');
  }
  roofTimeline(){
    if(this.editorOpen||!['all','roof'].includes(this.viewMode)||!this.data.panels.length)return '';
    const r=this.replay??={mode:'day',open:false,cache:new Map()};
    const today=this.localDateInput(new Date());
    return `<details class="roofTime" ${r.open?'open':''}>
      <summary>${this.t('История крыши','Roof history','היסטוריית הגג')} · <bdi class="roofStamp">LIVE</bdi></summary>
      <div class="roofRow">
        <select class="period" aria-label="${this.t('Период','Period','תקופה')}">
        ${[['day',this.t('День','Day','יום')],['week',this.t('Неделя','Week','שבוע')],['month',this.t('Месяц','Month','חודש')],['custom',this.t('Свой период','Custom','מותאם אישית')]].map(([k,v])=>`<option value="${k}" ${k===r.mode?'selected':''}>${v}</option>`).join('')}
        </select>
        <input class="fromDate" type="date" aria-label="${this.t('От','From','מתאריך')}" max="${today}" value="${r.from||today}">
        <input class="toDate" type="date" aria-label="${this.t('До','Through','עד תאריך')}" max="${today}" value="${r.to||today}">
        <button type="button" class="liveBtn">LIVE</button>
      </div>
      <div class="roofPlot" dir="ltr" tabindex="0" role="slider" aria-label="${this.t('Время на карте','Roof time','זמן במפה')}">
        <svg viewBox="0 0 1000 80" preserveAspectRatio="none" aria-hidden="true"></svg><i hidden></i>
      </div>
      <div class="roofTicks" dir="ltr"></div>
      <div class="roofRow" dir="ltr">
        <button type="button" class="backMinute">−1 ${this.t('мин','min','דק׳')}</button>
        <button type="button" class="playRoof" aria-label="${this.t('Пуск / пауза','Play / pause','ניגון / השהיה')}">▶</button>
        <button type="button" class="nextMinute">+1 ${this.t('мин','min','דק׳')}</button>
        <select class="roofSpeed" aria-label="${this.t('Скорость','Speed','מהירות')}">${[1,5,15,60].map(n=>`<option value="${n}" ${n===(r.speed||5)?'selected':''}>${n} ${this.t('мин/с','min/s','דק׳/שנ׳')}</option>`).join('')}</select>
      </div>
      <div class="roofNote"></div>
    </details>`;
  }
  roofBounds(r){
    const last=this.parseLocalDate(r.to),first=r.mode==='custom'?this.parseLocalDate(r.from):new Date(last);
    if(!last||!first||last>Date.now())return null;
    if(r.mode==='week')first.setDate(first.getDate()-6);
    if(r.mode==='month')first.setDate(first.getDate()-29);
    last.setDate(last.getDate()+1);
    return +first>=0&&first<last&&first<=Date.now()&&last-first<=366*86400000+3600000
      ? {start:+first,end:+last}:null;
  }
  roofLive(){
    const r=this.replay;
    if(!r)return;
    clearInterval(r.timer);clearTimeout(r.wait);
    r.timer=r.wait=r.cursor=r.values=r.pending=r.failure=null;
    r.pinned=false;r.cache.clear();
    this.paintRoofTime();
    this.updateLive();
  }
  closeRoofTime(){
    const r=this.replay;
    if(!r)return;
    clearInterval(r.timer);clearTimeout(r.wait);
    this.replay=null;
  }
  bindRoofTime(){
    const host=this.shadowRoot.querySelector('.roofTime');
    if(!host)return;
    const r=this.replay,q=s=>host.querySelector(s),plot=q('.roofPlot');
    const load=()=>{
      r.mode=q('.period').value;r.to=q('.toDate').value;r.from=q('.fromDate').value;
      q('.fromDate').hidden=r.mode!=='custom';
      r.bounds=this.roofBounds(r);
      this.roofLive();this.loadRoofCurve();
    };
    host.ontoggle=()=>{
      if(!host.isConnected||r!==this.replay||r.open===host.open)return;
      r.open=host.open;
      if(r.open)load();else{r.curveToken=null;r.curve=null;this.roofLive();}
    };
    for(const el of host.querySelectorAll('input,.period'))el.onchange=load;
    q('.roofSpeed').onchange=e=>r.speed=Number(e.target.value);
    q('.liveBtn').onclick=()=>{this.roofLive();this.loadRoofCurve();};
    const pause=()=>{clearInterval(r.timer);r.timer=null;};
    const seek=e=>{
      if(!r.bounds)return;
      const rect=plot.getBoundingClientRect();
      const x=Math.min(1,Math.max(0,(e.clientX-rect.left)/rect.width));
      this.seekRoof(r.bounds.start+x*(r.bounds.end-r.bounds.start));
    };
    let pointer=null;
    plot.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return;
      pause();pointer=e.pointerId;plot.setPointerCapture(pointer);
      r.pinned=e.pointerType!=='mouse'||!r.pinned;seek(e);
    };
    plot.onpointermove=e=>{
      if(pointer===e.pointerId||(!r.pinned&&!r.timer&&e.pointerType==='mouse'))seek(e);
    };
    plot.onlostpointercapture=()=>pointer=null;
    const step=n=>{
      if(!r.bounds)return;
      pause();r.pinned=true;
      this.seekRoof((r.cursor??Math.min(Date.now(),r.bounds.end-60000))+n*60000);
    };
    q('.backMinute').onclick=()=>step(-1);
    q('.nextMinute').onclick=()=>step(1);
    plot.onkeydown=e=>{
      if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();step(e.key==='ArrowLeft'?-1:1);}
      if(e.key==='Escape')this.roofLive();
    };
    q('.playRoof').onclick=()=>{
      if(!r.bounds)return;
      if(r.timer){pause();this.paintRoofTime();return;}
      const last=Math.floor(Math.min(Date.now(),r.bounds.end-1)/60000)*60000;
      r.pinned=true;
      r.timer=setInterval(()=>{
        if(r.pending!=null)return;
        const next=r.cursor+(r.speed||5)*60000;
        if(next>=last)pause();
        this.seekRoof(Math.min(next,last));
      },1000);
      this.seekRoof(r.cursor==null||r.cursor>=last?r.bounds.start:r.cursor);
    };
    q('.fromDate').hidden=r.mode!=='custom';
    if(r.open){this.drawRoofCurve();this.paintRoofTime();}
  }
  async loadRoofCurve(){
    const r=this.replay,token=r.curveToken={};
    r.curve=null;r.curveError=false;
    this.drawRoofCurve();
    if(!r.bounds)return;
    const series=this.data.panels.filter(p=>p.entities?.power).map(p=>({panel:p.id,metric:'power'}));
    try{
      const response=series.length?await this.call('history',{...r.bounds,series}):{series:[]};
      if(this.replay!==r||token!==r.curveToken)return;
      r.curve=this.roofBuckets(response.series,r.bounds);
    }catch{
      if(this.replay!==r||token!==r.curveToken)return;
      r.curveError=true;
    }
    this.drawRoofCurve();
  }
  roofBuckets(series,{start,end}){
    // Average each panel separately so frequent reporters do not dominate.
    const size=Math.min(360,Math.ceil((end-start)/60000)),bins=Array(size).fill(null);
    for(const line of series){
      const sums=new Map();
      for(const {t,v} of line.points){
        const i=Math.floor((t-start)*size/(end-start));
        if(i<0||i>=size)continue;
        const b=sums.get(i)||[0,0];b[0]+=v;b[1]++;sums.set(i,b);
      }
      for(const [i,[sum,count]] of sums)bins[i]=(bins[i]??0)+sum/count;
    }
    return bins;
  }
  drawRoofCurve(){
    const r=this.replay,host=this.shadowRoot.querySelector('.roofTime');
    if(!host)return;
    const svg=host.querySelector('svg'),ticks=host.querySelector('.roofTicks');
    svg.innerHTML='';ticks.textContent='';
    if(!r.bounds){ticks.textContent=this.t('Проверьте даты (до 366 дней)','Check dates (up to 366 days)','בדקו תאריכים (עד 366 ימים)');return;}
    const {start,end}=r.bounds;
    if(!r.curve?.some(Number.isFinite)){
      ticks.textContent=r.curveError?this.t('Ошибка архива','Archive error','שגיאת ארכיון'):r.curve?this.t('Нет данных мощности','No power data','אין נתוני הספק'):this.t('Загрузка…','Loading…','בטעינה…');
      return;
    }
    const max=Math.max(1,...r.curve),w=1000/r.curve.length;
    svg.innerHTML=r.curve.map((v,i)=>v==null?'':`<rect x="${i*w}" y="${78-v/max*74}" width="${w+.2}" height="${1+v/max*74}" fill="currentColor"/>`).join('');
    const day=end-start<=25*3600000;
    ticks.innerHTML=[0,.25,.5,.75,1].map(x=>{
      const d=new Date(start+(end-start)*x-(x===1?1:0));
      return '<span>'+this.esc(day?d.toLocaleTimeString(this.trendLocale(),{hour:'2-digit',minute:'2-digit',hour12:false}):d.toLocaleDateString(this.trendLocale(),{day:'2-digit',month:'2-digit'}))+'</span>';
    }).join('');
  }
  roofReadings(series,cursor){
    const values=new Map(),midnight=new Date(cursor).setHours(0,0,0,0);
    for(const {panel,metric,points} of series){
      const point=points.findLast(p=>p.t<cursor+60000);
      if(!point||point.t<(metric==='energy'?midnight:cursor-15*60000))continue;
      values.set(panel+'/'+metric,point.v);
    }
    return values;
  }
  seekRoof(time){
    const r=this.replay;
    const t=Math.floor(Math.max(r.bounds.start,Math.min(time,r.bounds.end-1,Date.now()))/60000)*60000;
    if(r.cursor===t&&!r.failure){this.paintRoofTime();return;}
    r.cursor=t;r.failure=false;
    const width=r.width??=Math.min(30,Math.floor(48000/Math.max(1,this.data.panels.length*9))-1)*60000;
    const start=Math.floor(t/width)*width;
    if(r.cache.has(start)){clearTimeout(r.wait);this.showRoofWindow(r,start);return;}
    const clear=r.values!=null||r.pending==null;
    const waiting=r.pending!=null;
    r.pending=start;r.values=null;
    this.paintRoofTime();
    if(clear)this.updateLive();
    if(!r.busy&&!waiting)r.wait=setTimeout(()=>this.fetchRoofWindow(r),55);
  }
  async fetchRoofWindow(r){
    if(r!==this.replay||r.pending==null||r.busy)return;
    const start=r.pending,end=start+r.width;
    r.busy=true;
    try{
      const series=this.data.panels.flatMap(p=>this.panelTrendMetrics(p).map(([metric])=>({panel:p.id,metric})));
      const result=series.length?await this.call('history',{start,end,series,roof_window:true}):{series:[]};
      if(this.replay!==r||r.cursor==null)return;
      if(r.cache.size>=6)r.cache.delete(r.cache.keys().next().value);
      r.cache.set(start,result.series);
      if(start===r.pending)this.showRoofWindow(r,start);
    }catch{
      if(this.replay===r&&start===r.pending){
        r.failure=true;r.pending=null;clearInterval(r.timer);r.timer=null;this.paintRoofTime();
      }
    }finally{
      r.busy=false;
      if(r===this.replay&&r.pending!=null)this.fetchRoofWindow(r);
    }
  }
  showRoofWindow(r,start){
    r.pending=null;r.values=this.roofReadings(r.cache.get(start),r.cursor);
    this.updateLive();this.paintRoofTime();
  }
  paintRoofTime(){
    const r=this.replay,host=this.shadowRoot.querySelector('.roofTime');
    if(!host)return;
    const plot=host.querySelector('.roofPlot'),line=plot.querySelector('i');
    const active=r.cursor!=null;
    const stamp=active?new Date(r.cursor).toLocaleString(this.trendLocale(),{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):'LIVE';
    for(const el of this.shadowRoot.querySelectorAll('.roofStamp'))el.textContent=stamp;
    line.hidden=!active;
    if(r.bounds){
      const {start,end}=r.bounds,at=r.cursor??Math.min(end-1,Date.now());
      line.style.left=100*(at-start)/(end-start)+'%';
      plot.setAttribute('aria-valuemin',start);plot.setAttribute('aria-valuemax',end-1);
      plot.setAttribute('aria-valuenow',at);plot.setAttribute('aria-valuetext',stamp);
    }
    host.querySelector('.playRoof').textContent=r.timer?'Ⅱ':'▶';
    const note=host.querySelector('.roofNote');
    const power=active?this.data.panels.map(p=>this.num(p,'power')).filter(Number.isFinite):[];
    note.textContent=r.failure?this.t('Ошибка архива','Archive error','שגיאת ארכיון'):r.pending!=null?this.t('Загрузка…','Loading…','בטעינה…'):active?
      (r.pinned?'🔒 ':'')+(power.length?this.fmt(power.reduce((a,b)=>a+b,0)/1000,2)+' kW':'—')+' · '+power.length+'/'+this.data.panels.length+' '+this.t('с мощностью','with power','עם נתוני הספק'):
      this.t('Сумма мощностей · Проведите по графику','Total power · Hover or drag on the chart','סך ההספק · עברו עם העכבר או גררו על הגרף');
  }
  dashboardHelp(){
    return `<details class="help" id="dashboardHelp" ${this.dashboardHelpOpen?'open':''}>
      <summary>${this.t('Справка','Help','עזרה')} · v${TIGO_FRONTEND_VERSION}</summary>
      <p>${this.roofGuide()}</p>
      <p>${this.t('Откройте редактор, выберите источник панелей (Авто, TapTap / Tigo или Tigo RS485), нажмите «Найти панели», добавьте найденные панели и сохраните. Авто предпочитает прежний источник при совпадении ID; сохранённые привязки не заменяются.','Open Edit, choose Panel source (Auto, TapTap / Tigo or Tigo RS485), click Find panels, add detected panels and save. Auto prefers the legacy source for matching IDs; saved mappings are not replaced.','פתחו את העורך, בחרו מקור פאנלים (אוטומטי, TapTap / Tigo או Tigo RS485), לחצו על איתור פאנלים, הוסיפו את הפאנלים ושמרו. מצב אוטומטי מעדיף את המקור הקודם כאשר המזהים זהים; שיוכים שמורים אינם מוחלפים.')}</p>
      <p>${this.t('RS485: ток и мощность — входные; дневная энергия сбрасывается в полночь. Current Out необязателен: отсутствующие показания не вычисляются и не заменяются нулём.','RS485: current and power are input measurements; daily energy resets at midnight. Current Out is optional: missing readings are not estimated or replaced with zero.','RS485: הזרם וההספק הם ערכי כניסה; האנרגיה היומית מתאפסת בחצות. זרם יציאה (Current Out) אינו חובה: כאשר החיישן חסר, לא מוצגים חישוב או אפס במקומו.')}</p>
      <p>${this.t('RS485 поддерживает имена с подчёркиваниями, например A_12 и DACH_LINKS_3. Стринг определяется из имени при обнаружении. RSSI без указанной единицы — исходное значение; при необходимости включите диагностический датчик в HA. Нулевые W без подтверждающей телеметрии — неподтверждённая связь, а не доказанный обрыв.','RS485 supports labels with underscores, e.g. A_12 and DACH_LINKS_3. Strings are inferred from names at discovery. RSSI without a declared unit is raw; enable its diagnostic sensor in HA if needed. Zero W without confirming telemetry means unconfirmed connection, not a proven outage.','RS485 תומך במזהים עם קו תחתון, למשל A_12 ו־DACH_LINKS_3. הסטרינג נגזר מהשם בעת האיתור. RSSI ללא יחידה מוגדרת הוא ערך גולמי; במידת הצורך הפעילו את חיישן האבחון ב־HA. אפס ואט ללא מדידות מאמתות מציין חיבור שלא אומת, ולא בהכרח ניתוק.')}</p>
      <p>${this.t('Панели в списках и на автоматической схеме сортируются по стрингам и номерам (A1, A2, … A10). Ручные координаты сохраняются; автоматические маркеры занимают свободные места.','Panel lists and the automatic layout are sorted by string and numeric panel ID (A1, A2, … A10). Manual markers keep their coordinates; automatic markers use free slots.','רשימות הפאנלים והפריסה האוטומטית ממוינות לפי סטרינג ומספר פאנל (A1, A2, … A10). המיקומים הידניים נשמרים; סמנים אוטומטיים ממוקמים במקומות פנויים.')}</p>
      <p>${this.t('История хранится в локальном архиве. После обновления через HACS перезапустите Home Assistant и обновите страницу. Версия в заголовке должна совпадать с версией в HACS. Если виджеты устарели, откройте боковую панель Tigo Solar от имени администратора, затем перезагрузите Dashboard.','History is stored in the local archive. After a HACS update, restart Home Assistant and reload the page. The header version should match HACS. If widgets are stale, open the Tigo Solar sidebar as an administrator first, then reload the dashboard.','ההיסטוריה נשמרת בארכיון מקומי. לאחר עדכון דרך HACS הפעילו מחדש את Home Assistant ורעננו את הדף. הגרסה בכותרת צריכה להתאים ל־HACS. אם הכרטיסים מיושנים, פתחו תחילה את Tigo Solar מתפריט הצד כמנהל ולאחר מכן רעננו את לוח הבקרה.')}</p>
      <p><a href="https://github.com/EvgenyKrinets/tigo-solar-dashboard#readme" target="_blank" rel="noopener noreferrer">${this.t('Полная документация','Full documentation','תיעוד מלא')}</a></p>
    </details>`;
  }
  archiveHelp() {
    return `<div id="trendArchiveStatus" class="help" role="status"></div>
      <details class="help"><summary>${this.t('Справка об архиве','Archive help','עזרה על הארכיון')}</summary>
      <p>${this.roofArchiveGuide()}</p>
      <p>${this.t('В CSV для исходного RSSI RS485 единица измерения не указана, если датчик не передаёт её.','For raw RS485 RSSI, the CSV unit is blank when the sensor does not declare one.','ב־CSV יחידת RSSI גולמי של RS485 נשארת ריקה כאשר החיישן אינו מגדיר יחידה.')}</p>
      <p>${this.t(
        'Числовые показания хранятся бессрочно в локальной базе',
        'Numeric readings are kept indefinitely in the local database',
        'המדידות המספריות נשמרות ללא הגבלת זמן במסד הנתונים המקומי'
      )} <code>.storage/tigo_solar_dashboard_history.sqlite3</code>.</p>
      <p>${this.t(
        'После обновления данные привязанных датчиков копируются из Recorder. Повторный перенос не создаёт дубликатов. Доступная дата начала отображается для выбранных датчиков.',
        'After updating, the archive copies retained Recorder data for mapped sensors. Repeating the import does not create duplicates. The start date shown is for the selected sensors.',
        'לאחר השדרוג מועתקים נתוני Recorder שנשמרו לחיישנים המשויכים. ייבוא חוזר אינו יוצר כפילויות. תאריך ההתחלה המוצג מתייחס לחיישנים שנבחרו.'
      )}</p>
      <p>${this.t(
        'Выберите панель и используйте «Диапазон» или «За всё время» для данных старше 14 дней. «Экспорт → CSV» сохраняет исходные показания, даже если график усреднён.',
        'Select a panel and use Custom or Lifetime for data older than 14 days. Export → CSV saves the original readings even when the chart is averaged.',
        'בחרו פאנל והשתמשו בטווח מותאם או בכל התקופה להצגת נתונים מלפני יותר מ־14 יום. ייצוא ← CSV שומר את המדידות המקוריות גם כאשר הגרף מציג ממוצעים.'
      )}</p></details>`;
  }
  renderTrendStatus() {
    const host=this.shadowRoot.querySelector('#trendArchiveStatus');
    if(!host)return;
    const messages=[], archive=this.trendArchive;
    if(archive?.oldest!=null)messages.push(
      this.t('Архив выбранных датчиков с','Archive for selected sensors starts','תחילת הארכיון לחיישנים שנבחרו')+
      ' '+new Date(archive.oldest).toLocaleString(this.trendLocale())
    );
    if(archive?.status==='importing')messages.push(this.t(
      'Перенос истории из Recorder…','Importing Recorder history…','מייבא היסטוריה מ־Recorder…'
    ));
    if(archive?.status==='error')messages.push(this.t(
      'Перенос истории прерван. Повторится автоматически.',
      'History import interrupted. It will retry automatically.',
      'ייבוא ההיסטוריה הופסק וינוסה שוב באופן אוטומטי.'
    ));
    if(archive?.reduced)messages.push(this.t(
      'График усреднён. CSV содержит исходные записи.',
      'Chart values are averaged. CSV contains the original readings.',
      'הגרף מציג ממוצעים. קובץ CSV כולל את המדידות המקוריות.'
    ));
    if(this.trendExporting)messages.push(this.t('Подготовка CSV…','Preparing CSV…','מכין קובץ CSV…'));
    if(this.trendExportError)messages.push(this.trendExportError);
    host.textContent=messages.join(' · ');
    const button=this.shadowRoot.querySelector('#trendExportCsv');
    if(button)button.disabled=this.trendExporting||!this.panelTrendSelection.length;
  }
  panelTrendCacheKey(panelId,key){return panelId+'|'+key;}
  async loadPanelTrend() {
    const request=++this.panelTrendRequest;
    clearTimeout(this.trendPoll);
    const args=this.trendRequest();
    this.panelTrendCache.clear();
    this.trendArchive=null;
    this.trendExportError='';
    this.panelTrendError=args.start>=args.end
      ? this.t('Неверный диапазон дат','Invalid date range','טווח תאריכים לא תקין') : '';
    this.panelTrendLoading=Boolean(args.series.length&&!this.panelTrendError);
    this.renderPanelTrend();
    if(!this.panelTrendLoading)return;
    try {
      const result=await this.call('history',args);
      if(request!==this.panelTrendRequest)return;
      const {series,...archive}=result;
      this.trendArchive=archive;
      for(const item of series){
        this.panelTrendCache.set(this.panelTrendCacheKey(item.panel,item.metric),item.points);
      }
      if(archive.status!=='idle')this.watchArchiveImport(request);
    }catch(error){
      if(request!==this.panelTrendRequest)return;
      this.panelTrendError=this.t('Не удалось загрузить архив','Could not load the archive','טעינת הארכיון נכשלה')+
        ' ('+(error?.message||error)+')';
    }
    this.panelTrendLoading=false;
    this.renderPanelTrend();
  }
  watchArchiveImport(request) {
    this.trendPoll=setTimeout(async()=>{
      if(!this.isConnected||request!==this.panelTrendRequest)return;
      try{
        const status=await this.call('history_status');
        if(request!==this.panelTrendRequest)return;
        if(status==='idle'){
          await this.loadPanelTrend();
          return;
        }
        this.trendArchive.status=status;
        this.renderTrendStatus();
        this.watchArchiveImport(request);
      }catch(error){
        if(request===this.panelTrendRequest)this.watchArchiveImport(request);
      }
    },4000);
  }
  togglePanelTrend(key){
    const set=new Set(this.panelTrendSelection);
    set.has(key)?set.delete(key):set.add(key);
    this.panelTrendSelection=[...set];
    this.updatePanelTrendLegend();
    this.loadPanelTrend().catch(()=>{});
  }
  bindPanelTrend(){
    this.shadowRoot.querySelectorAll('[data-panel-trend]').forEach(el=>{el.onclick=()=>this.togglePanelTrend(el.dataset.panelTrend);});
    this.shadowRoot.querySelectorAll('[data-trend-period]').forEach(el=>{el.onclick=()=>this.setTrendPeriod(el.dataset.trendPeriod);});
    const prev=this.shadowRoot.querySelector('#trendPrev');if(prev)prev.onclick=()=>this.shiftTrendPeriod(-1);
    const next=this.shadowRoot.querySelector('#trendNext');if(next)next.onclick=()=>this.shiftTrendPeriod(1);
    const rangeButton=this.shadowRoot.querySelector('#trendRangeButton');if(rangeButton)rangeButton.onclick=()=>this.openTrendDatePicker();
    const directDate=this.shadowRoot.querySelector('#trendDirectDate');if(directDate)directDate.onchange=e=>this.applyDirectTrendDate(e.target.value);
    const apply=this.shadowRoot.querySelector('#trendCustomApply');if(apply)apply.onclick=()=>this.applyCustomTrendRange();
    this.shadowRoot.querySelectorAll('[data-trend-panel]').forEach(el=>{el.onchange=()=>this.toggleTrendPanel(el.dataset.trendPanel,el.checked,el);});
    const exportCsv=this.shadowRoot.querySelector('#trendExportCsv');if(exportCsv)exportCsv.onclick=()=>this.exportTrendCsv();
    const exportPng=this.shadowRoot.querySelector('#trendExportPng');if(exportPng)exportPng.onclick=()=>this.exportTrendPng();
    this.updatePanelTrendLegend();this.updateTrendPanelPicker();this.renderPanelTrend();
  }
  updatePanelTrendLegend(){
    const active=new Set(this.panelTrendSelection);
    this.shadowRoot.querySelectorAll('[data-panel-trend]').forEach(el=>{
      el.classList.toggle('active',active.has(el.dataset.panelTrend));
      el.setAttribute('aria-pressed',active.has(el.dataset.panelTrend)?'true':'false');
    });
  }
  nearestTrendPoint(points,t){
    if(!points?.length)return null;
    let lo=0,hi=points.length-1;
    while(lo<hi){const mid=(lo+hi)>>1;if(points[mid].t<t)lo=mid+1;else hi=mid;}
    const a=points[lo],b=lo>0?points[lo-1]:null;
    const candidate=b&&Math.abs(b.t-t)<Math.abs(a.t-t)?b:a;
    if(!candidate)return null;
    if(points._tigoGapTolerance==null){
      const diffs=[];
      const step=Math.max(1,Math.floor((points.length-1)/240));
      for(let i=step;i<points.length;i+=step){
        const d=points[i].t-points[Math.max(0,i-step)].t;
        if(d>0)diffs.push(d/step);
      }
      diffs.sort((x,y)=>x-y);
      const median=diffs.length?diffs[Math.floor(diffs.length/2)]:60000;
      points._tigoGapTolerance=Math.max(15*60000,median*5);
    }
    return Math.abs(candidate.t-t)<=points._tigoGapTolerance?candidate:null;
  }
  renderPanelTrend(){
    this.renderTrendStatus();
    const host=this.shadowRoot.querySelector('#panelTrendChart');if(!host)return;
    const base=this.data.panels.find(p=>p.id===this.selected)||this.data.panels[0];
    if(!base){host.innerHTML='';return;}
    const activeMetrics=this.panelTrendMetrics(base).filter(([key])=>this.panelTrendSelection.includes(key));
    if(!activeMetrics.length){
      host.innerHTML=`<div class="trendEmpty">${this.t('Выбери датчики под графиком','Select sensors below the chart','בחרו חיישנים מתחת לגרף')}</div>`;return;
    }
    const series=this.trendActiveSeries();
    if(this.panelTrendLoading&&!series.some(x=>x.points.length)){
      host.innerHTML=`<div class="trendEmpty">${this.t('Загрузка истории…','Loading history…','טוען היסטוריה…')}</div>`;return;
    }
    if(this.panelTrendError&&!series.some(x=>x.points.length)){
      host.innerHTML=`<div class="trendEmpty">${this.esc(this.panelTrendError)}</div>`;return;
    }
    const valid=series.filter(x=>x.points.length);
    if(!valid.length){
      host.innerHTML=`<div class="trendEmpty">${this.t('Для выбранных панелей и датчиков история недоступна','History is unavailable for the selected panels and sensors','אין היסטוריה לפאנלים ולחיישנים שנבחרו')}</div>`;return;
    }
    const bounds=this.trendRangeBounds(),minT=this.trendArchive?.start??bounds.start.getTime(),maxT=bounds.end.getTime(),span=Math.max(1,maxT-minT);
    const H=270,W=Math.max(340,Math.round(host.getBoundingClientRect().width-12)),L=64,R=46,T=18,B=42,plotW=W-L-R,plotH=H-T-B;
    const unitGroups=Object.create(null);
    for(const ser of valid){
      const scale=unitGroups[ser.unit]??={lo:-10,hi:-Infinity};
      for(const {v} of ser.points){
        scale.lo=Math.min(scale.lo,v);
        scale.hi=Math.max(scale.hi,v);
      }
    }
    const scales=Object.create(null);
    for(const [unit,range] of Object.entries(unitGroups)){
      const lo=range.lo;
      let hi=range.hi;
      const pad=Math.max(1,(hi-lo)*.08);
      hi=Math.max(-9,hi+pad);
      scales[unit]={lo,hi};
    }
    const unitList=Object.keys(scales),x=t=>L+(t-minT)/span*plotW,y=(v,u)=>T+(scales[u].hi-v)/(scales[u].hi-scales[u].lo)*plotH;
    const grid=[0,1,2,3,4].map(i=>{const yy=T+i*plotH/4;return `<line x1="${L}" y1="${yy}" x2="${W-R}" y2="${yy}" class="trendGrid"/>`;}).join('');
    const firstUnit=unitList[0],secondUnit=unitList[1];
    const leftLabels=firstUnit?[0,1,2,3,4].map(i=>{const v=scales[firstUnit].hi-i*(scales[firstUnit].hi-scales[firstUnit].lo)/4,yy=T+i*plotH/4+4;return `<text x="${L-8}" y="${yy}" text-anchor="end" class="trendAxis">${this.fmt(v,1)}</text>`;}).join(''):'';
    const rightLabels=secondUnit?[0,1,2,3,4].map(i=>{const v=scales[secondUnit].hi-i*(scales[secondUnit].hi-scales[secondUnit].lo)/4,yy=T+i*plotH/4+4;return `<text x="${W-R+8}" y="${yy}" text-anchor="start" class="trendAxis">${this.fmt(v,1)}</text>`;}).join(''):'';
    const paths=valid.map(ser=>{
      const pts=ser.points.map(p=>`${x(p.t).toFixed(1)},${y(p.v,ser.unit).toFixed(1)}`).join(' ');
      const dash=ser.dash?` stroke-dasharray="${ser.dash}"`:'';
      return `<polyline class="trendLine" data-trend-line="${this.esc(ser.panelId+'-'+ser.key)}" fill="none" stroke="${ser.color}"${dash} points="${pts}"/>`;
    }).join('');
    const ticks=[0,.25,.5,.75,1].map(frac=>{const ts=minT+span*frac;return `<text x="${x(ts)}" y="${H-12}" text-anchor="${frac===0?'start':frac===1?'end':'middle'}" class="trendAxis">${this.esc(this.formatTrendTick(ts,span))}</text>`;}).join('');
    const panelLegend=this.trendPanels().length>1?`<div class="trendSeriesLegend">${this.trendPanels().map(p=>`<span><i style="--trend-color:${this.trendPanelColor(p.id)}"></i>${this.esc(p.id)}</span>`).join('')}</div>`:'';
    host.innerHTML=`<div class="trendCanvas"><svg id="panelTrendSvg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-label="${this.t('Тренд панелей','Panel trend','מגמת הפאנלים')}">${grid}${leftLabels}${rightLabels}${paths}${ticks}<line id="panelTrendCursor" x1="0" y1="${T}" x2="0" y2="${T+plotH}" class="trendCursor" hidden/><rect id="panelTrendHit" x="${L}" y="${T}" width="${plotW}" height="${plotH}" fill="transparent"/></svg><div class="trendAxisTitles"><span>${this.esc(firstUnit||'')}</span><span>${this.esc(secondUnit||'')}</span></div></div>${panelLegend}<div id="panelTrendReadout" class="trendReadout">${unitList.length>2?this.t('Для 3+ единиц каждая серия масштабируется по своей шкале.','With 3+ units, each series uses its own scale.','ב־3 יחידות ומעלה כל סדרה משתמשת בסקאלה משלה.') : this.t('Наведи мышь на график для значений','Hover over the chart to inspect values','עברו עם העכבר על הגרף להצגת ערכים')}</div>`;
    const svg=host.querySelector('#panelTrendSvg'),hit=host.querySelector('#panelTrendHit'),cursor=host.querySelector('#panelTrendCursor'),readout=host.querySelector('#panelTrendReadout');
    if(!svg||!hit||!cursor||!readout)return;
    const locale=this.trendLocale();
    const inspect=ev=>{
      const rect=svg.getBoundingClientRect(),px=(ev.clientX-rect.left)/rect.width*W,clamped=Math.max(L,Math.min(W-R,px)),ts=minT+(clamped-L)/plotW*span;
      cursor.hidden=false;cursor.setAttribute('x1',clamped);cursor.setAttribute('x2',clamped);
      const when=new Date(ts).toLocaleString(locale,{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
      const values=valid.map(ser=>{const p=this.nearestTrendPoint(ser.points,ts);return `<span><i style="--trend-color:${ser.color}"></i><b>${this.esc(ser.label)}</b> ${p?this.fmt(p.v,1)+' '+this.esc(ser.unit):this.t('Нет данных','No data','אין נתונים')}</span>`;}).join('');
      readout.innerHTML=`<strong>${when}</strong>${values}`;
    };
    hit.addEventListener('pointermove',inspect);hit.addEventListener('pointerdown',inspect);hit.addEventListener('pointerleave',()=>{cursor.hidden=true;});
  }
  summaryDetail(){
    const allStrings=[...new Set(this.data.panels.map(p=>p.string))].sort();
    const selection=this.summarySelection||{strings:[],panels:[]};
    const selectedStrings=selection.strings||[];
    const selectedPanels=selection.panels||[];
    const isAll=!selectedStrings.length&&!selectedPanels.length;
    const panels=this.summaryPanels();
    const fields=(this.data.settings.summaryMetrics||[]).filter(k=>['power','temperature','voltage_in','voltage_out','current_in','current_out','energy','rssi'].includes(k));
    if(!fields.length)return '';
    const rows=fields.flatMap(k=>{
      const groups=new Map();
      for(const p of panels){
        const v=this.num(p,k);if(v===null)continue;
        const unit=this.fieldUnit(k,p);
        if(!groups.has(unit))groups.set(unit,[]);
        groups.get(unit).push(v);
      }
      if(!groups.size)groups.set('',[]);
      const label=this.fieldLabel(k);
      return Array.from(groups,([unit,values])=>{
        const stats=values.length?[[this.t('Минимум','Minimum','מינימום'),Math.min(...values)],[this.t('Максимум','Maximum','מקסימום'),Math.max(...values)],[this.t('Среднее','Average','ממוצע'),values.reduce((a,b)=>a+b,0)/values.length]]:[];
        return `<div class="summaryMetric"><b>${this.esc(label+(groups.size>1?' · '+unit:''))}</b><div class="summaryReadings">${stats.map(([name,v])=>`<div class="reading summaryStat"><span>${name}</span><b>${this.fmt(v,1)} ${this.esc(unit)}</b></div>`).join('')||`<div class="muted">${this.t('Нет данных','No data','אין נתונים')}</div>`}</div></div>`;
      });
    }).join('');
    const scope=isAll?this.t('Все панели','All panels','כל הפאנלים'):[...selectedStrings.map(x=>this.t('Строка','String','סטרינג')+' '+x),...selectedPanels].join(', ');
    return `<section class="detail summaryDetail"><h2>${this.t('Сводка текущих показателей','Current readings summary','סיכום מדדים נוכחיים')}</h2><div class="muted">${this.esc(scope)} · ${panels.length} ${this.t('панелей','panels','פאנלים')}</div><div class="summaryMetrics">${rows}</div></section>`;
  }
  summarySelector(strings,panels){
    const sel=this.summarySelection||{strings:[],panels:[]};
    const all=!sel.strings.length&&!sel.panels.length;
    return `<section class="summarySelector"><div class="sectionTitle">${this.t('Выбор для статистики','Statistics selection','בחירת פאנלים לסטטיסטיקה')}</div><div class="summaryChoices"><button class="btn ${all?'primary':''}" id="summaryAll">${this.t('Все панели','All panels','כל הפאנלים')}</button>${strings.map(st=>`<label><input type="checkbox" data-summary-pick-string="${this.esc(st)}" ${sel.strings.includes(st)?'checked':''}> ${this.t('Строка','String','סטרינג')} ${this.esc(st)}</label>`).join('')}</div><details class="summaryPanelPicker"><summary>${this.t('Выбрать отдельные панели','Choose individual panels','בחירת פאנלים בודדים')} (${sel.panels.length})</summary><div class="summaryChoices">${strings.map(st=>`<div class="summaryPanelGroup"><b>${this.t('Строка','String','סטרינג')} ${this.esc(st)}</b><div>${panels.filter(p=>p.string===st).map(p=>`<label><input type="checkbox" data-summary-pick-panel="${this.esc(p.id)}" ${sel.panels.includes(p.id)?'checked':''}>${this.esc(p.id)}</label>`).join('')}</div></div>`).join('')}</div></details></section>`;
  }
  updateStringDetail(){const host=this.shadowRoot.querySelector('.stringDetail');if(host)host.outerHTML=this.stringDetail();}
  updateMarkers(){for(const el of this.shadowRoot.querySelectorAll('.marker')){const p=this.data.panels.find(p=>p.id===el.dataset.id);if(!p)continue;const c=this.markerColor(p);el.style.background=c.background;el.style.borderColor=c.border;const status=this.panelStatus(p);for(const key of ['online','offline','unconfirmed'])el.classList.toggle(key,status===key);el.title=this.markerTitle(p);}}
  render(){
    if(this.editorOpen||!['all','roof'].includes(this.viewMode))this.closeRoofTime();
    this.ensureSettings();const panels=this.orderedPanels(),layout=this.roofPositions(panels),strings=[...new Set(panels.map(p=>p.string))],selected=panels.find(p=>p.id===this.selected)||panels[0];if(selected&&!this.selected)this.selected=selected.id;const visible=this.filter==='ALL'?panels:panels.filter(p=>p.string===this.filter);const sum=panels.map(p=>this.num(p,'power')).filter(x=>x!==null).reduce((a,b)=>a+b,0);const online=this.onlineText(panels);
    this.shadowRoot.innerHTML=`<style>
      :host{display:block;color:#e7edf5;font:14px system-ui,-apple-system,Segoe UI,sans-serif;min-height:100%;background:#101923}*{box-sizing:border-box}button,input,select{font:inherit}button{cursor:pointer}button:disabled{opacity:.45}.app{padding:24px;max-width:1800px;margin:auto}.head{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:24px}.head h1{margin:0;font-size:27px;letter-spacing:-.5px}.subtitle,.muted{color:#95a9bd}.head .subtitle{margin-top:4px}.actions{display:flex;gap:8px;flex-wrap:wrap}.btn{border:1px solid #425369;background:#253446;color:#e7edf5;padding:9px 13px;border-radius:9px}.btn:hover{background:#35485d}.primary{background:#137e64;border-color:#199a7b}.primary:hover{background:#169778}.danger{background:#66343a}.kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:16px}.tile,.panel,.detail,.string{background:#192632;border:1px solid #2d4052;border-radius:15px;padding:18px}.tile label,.string label{display:block;color:#9ab0c3;font-size:12px;letter-spacing:1px;text-transform:uppercase}.tile strong{display:block;font-size:27px;margin-top:8px}.strings{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px}.string{min-width:155px;flex:1;cursor:pointer}.string.active{border-color:#34d399}.string b{display:block;font-size:21px;margin:8px 0}.main{display:grid;grid-template-columns:minmax(0,1.9fr) minmax(300px,1fr);gap:16px}.sectionTitle{font-size:18px;font-weight:700;margin-bottom:12px}.roof{position:relative;width:100%;aspect-ratio:16/9;background:#111b25;border:1px dashed #3b5365;border-radius:12px;overflow:hidden;touch-action:none}.roof img{width:100%;height:100%;object-fit:contain;pointer-events:none}.empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;color:#94aabe;padding:25px}.marker{position:absolute;width:var(--marker-width,64px);height:var(--marker-height,64px);min-width:0;max-width:none;overflow:hidden;transform:translate(-50%,-50%) scale(var(--mobile-marker-scale,1)) rotate(var(--marker-rotation,0deg));border:1px solid #34d399;background:#115a4de6;color:white;border-radius:8px;padding:5px;display:flex;flex-direction:column;align-items:center;gap:1px;box-shadow:0 3px 10px #0007;z-index:1;user-select:none;touch-action:none}.markerName[hidden]{display:none!important}.marker small{font-size:var(--field-font,10px);line-height:1.05;color:#e6fff2;white-space:nowrap}.marker span{font-size:clamp(9px,var(--field-font,10px),18px);line-height:1.05;font-weight:700}.marker.horizontal{flex-direction:row;justify-content:center}.marker.vertical{flex-direction:column;justify-content:center}.markerReadings{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:0;overflow:hidden;gap:0}.marker.horizontal .markerReadings{align-items:flex-start}.marker.offline{background:#6d3d3fe6;border-color:#e18c8c}.marker.selected{outline:2px solid white;z-index:2}.marker.movable{cursor:grab}.marker.movable:active{cursor:grabbing}.roof.editing{outline:2px solid #fbbf24}.roofcontrols{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center;margin:13px 0}.file{display:inline-block;cursor:pointer}.file input{display:none}.details h2{margin:0 0 6px}.details .muted{margin-bottom:18px}.readings{display:grid;grid-template-columns:1fr 1fr;gap:9px}.reading{border:1px solid #2b4052;background:#14212d;padding:11px;border-radius:9px}.reading span{display:block;color:#9bb1c4;font-size:12px;margin-bottom:5px}.reading b{font-size:18px}.history{margin-top:20px}.history svg{width:100%;height:135px}.chartlabels{display:flex;justify-content:space-between;color:#91a5b7;font-size:11px}.groupList{display:grid;gap:12px;margin-top:16px}.groupTitle{font-size:13px;font-weight:750;color:#bbd4e2;margin:0 0 7px}.list{display:flex;flex-wrap:wrap;gap:7px}.chip{border:1px solid #425569;background:#253647;color:#e7edf5;padding:7px 10px;border-radius:8px}.chip.active{border-color:#34d399}.notice{padding:9px 12px;background:#213e40;border-radius:8px;margin-bottom:14px}.help{line-height:1.6;color:#a4b8ca;font-size:12px;margin-top:12px}.settings{display:flex;align-items:center;gap:8px}.displaySettings{margin:12px 0;padding:14px;border:1px solid #425569;border-radius:10px;background:#152330}.displaySettings label{display:flex;align-items:center;gap:8px}.displayGroupPicker{margin:10px 0;padding:10px;border:1px solid var(--divider-color,#405368);border-radius:9px}.displayGroupActions,.displayGroupChoices{display:flex;gap:8px;flex-wrap:wrap}.displayGroupChoices{margin-top:9px}.displayGroupChoices label{padding:5px 8px;border:1px solid var(--divider-color,#405368);border-radius:999px;cursor:pointer}.fieldOptions{display:flex;flex-wrap:wrap;gap:12px;margin:12px 0}.sizeControl{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.sizeControl input{max-width:240px;flex:1}.roofViewport{width:100%;overflow:auto;overscroll-behavior:contain;border-radius:12px}.roof{min-width:0}.mobileTip{display:none}.settings select{background:#263747;color:#fff;border:1px solid #405368;border-radius:7px;padding:8px}@media(max-width:1000px){.main{grid-template-columns:1fr}.kpis{grid-template-columns:repeat(2,1fr)}}@media(max-width:700px){.app{padding:10px}.head{gap:10px;margin-bottom:14px}.head h1{font-size:23px}.actions{gap:6px}.btn{padding:9px 10px;min-height:40px}.kpis{gap:7px}.tile,.panel,.detail,.string{padding:11px;border-radius:11px}.tile strong{font-size:21px}.strings{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.string{min-width:0}.string b{font-size:17px}.main{display:flex;flex-direction:column}.roofViewport{overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch}.roof{min-width:680px;aspect-ratio:16/9}.mobileTip{display:block;color:#9ab0c3;font-size:12px;margin:6px 0}.marker{padding:4px}.readings{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.reading{padding:9px;min-width:0;overflow-wrap:anywhere}.reading b{font-size:15px}.detail{order:2}.chip{min-height:36px}.groupList{gap:16px}}@media(max-width:380px){.kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.tile strong{font-size:18px}.readings{grid-template-columns:1fr 1fr}}

      .scopeControls{display:flex;gap:14px;flex-wrap:wrap;margin:12px 0}.scopeControls select{background:#263747;color:#fff;border:1px solid #405368;border-radius:7px;padding:8px;min-width:125px}.marker{width:var(--marker-size,64px);height:var(--marker-size,64px);min-width:0;max-width:none;padding:2px 3px;gap:0;justify-content:center;overflow:hidden;line-height:1.05}.marker>span:first-child{display:block;flex:none;font-size:clamp(8px,calc(var(--marker-size) * .18),16px);line-height:1.05}.markerReadings{display:flex;flex-direction:column;gap:0;width:100%;min-height:0;overflow:hidden;justify-content:center;align-items:center}.marker .markerReadings small{display:block;font-size:var(--field-font,9px);line-height:1;white-space:nowrap;overflow:hidden;text-overflow:clip;max-width:100%;font-variant-numeric:tabular-nums}.marker.horizontal{flex-direction:row;gap:2px}.marker.horizontal>span:first-child{font-size:clamp(8px,calc(var(--marker-size) * .16),15px)}.marker.horizontal .markerReadings{flex:1;min-width:0;align-items:flex-start}.marker.horizontal .markerReadings small{max-width:100%}@media(max-width:700px){.scopeControls{gap:8px}.scopeControls label{flex-wrap:wrap}.scopeControls select{min-width:105px}.marker{padding:2px}}

      /* Independent width and height. Compact text never expands a marker. */
      .marker{width:var(--marker-width,64px);height:var(--marker-height,64px);min-width:0;min-height:0;max-width:none;max-height:none;gap:0;padding:1px 2px;line-height:1;overflow:hidden}
      .marker>span:first-child{font-size:var(--title-font,12px);line-height:1;flex-shrink:0}
      .markerReadings{display:flex;flex-direction:column;gap:0;min-height:0;min-width:0;overflow:hidden;justify-content:center}
      .marker .markerReadings small{font-size:var(--field-font,9px);line-height:1;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:clip}
      .marker.horizontal{flex-direction:row;gap:2px}.marker.horizontal .markerReadings{flex:1;align-items:flex-start}
      .sizeControls{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:12px 0}
      .sizeControls .sizeControl{display:flex;flex-direction:column;align-items:stretch;gap:5px}.sizeControls input{width:100%;max-width:none}
      @media(max-width:700px){.roof{min-width:0}.mobileTip{line-height:1.45}.roofcontrols .btn{font-size:12px}.sizeControls{grid-template-columns:1fr}.marker{padding:1px}}
      .roofViewport{overflow:auto;overscroll-behavior:contain;max-width:100%;touch-action:pan-x pan-y;scrollbar-width:thin}
      .roof{flex-shrink:0;--roof-scale:1}
      .zoomControls{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:10px 0}
      .zoomControls button{min-width:40px;min-height:40px}
      .zoomControls output{min-width:48px;text-align:center;font-weight:700}
      .compactToggle{display:none;align-items:center;gap:6px;font-size:12px;color:#bbd4e2}
      @media(max-width:700px){.compactToggle{display:flex}.zoomControls{gap:6px}.zoomControls button{min-width:38px}}
      .marker{position:absolute}.markerBar{position:absolute;bottom:2px;left:5px;right:5px;height:5px;border-radius:5px;background:#0008;overflow:hidden;display:block!important}.markerBarFill{display:block;height:100%;background:linear-gradient(90deg,#9be7c4,#f0f77e);border-radius:5px;transition:width .25s}.resizeHandle{position:absolute;right:0;bottom:0;width:19px;height:19px;display:flex;align-items:center;justify-content:center;background:#fbbf24;color:#17212a;font-size:14px;font-weight:900;border-radius:6px 0 0 0;cursor:nwse-resize;touch-action:none;z-index:4}.rotateHandle{position:absolute;right:0;top:0;width:19px;height:19px;display:flex;align-items:center;justify-content:center;background:#60a5fa;color:#102033;font-size:14px;font-weight:900;border-radius:0 0 0 6px;cursor:grab;touch-action:none;z-index:4}.rotateHandle:active{cursor:grabbing}.marker:has(.resizeHandle) .markerBar{right:21px}.quickEdit{border:1px solid #3b5a67;background:#152b36;padding:13px;border-radius:10px;margin:12px 0}.quickGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.quickGrid label{display:flex;flex-direction:column;gap:5px;min-width:0}.quickGrid input{width:100%;min-width:0;background:#263747;color:#fff;border:1px solid #456074;border-radius:6px;padding:7px}.quickGrid input[type=range]{padding:0}@media(max-width:700px){.quickGrid{grid-template-columns:1fr}.resizeHandle{width:24px;height:24px}}

      /* v2: full-width roof, compact summary and two-row detail tiles. */
      .kpis{gap:7px;margin-bottom:8px}.tile{padding:9px 12px;border-radius:9px}.tile label,.string label{font-size:10px;letter-spacing:.6px}.tile strong{font-size:19px;margin-top:3px}
      .strings{gap:7px;margin-bottom:10px}.string{padding:8px 12px;border-radius:9px;min-width:0}.string b{font-size:16px;margin:3px 0}
      .main{display:flex;flex-direction:column;gap:12px}.main>.panel,.main>.detail{width:100%;min-width:0}
      .readings{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px}.reading{min-width:0;padding:9px;overflow-wrap:anywhere}.reading span{font-size:11px}.reading b{font-size:15px}
      .roofViewport{position:relative;overflow:auto;overscroll-behavior:contain;touch-action:none;max-height:none;-webkit-overflow-scrolling:touch}
      .roof{min-width:0;aspect-ratio:16/9}.roof img{display:block}
      .zoomPercent{width:76px;min-height:39px;text-align:center;border:1px solid #425369;background:#253446;color:#e7edf5;border-radius:8px}
      @media(max-width:700px){.app{padding:8px}.kpis{gap:5px}.tile{padding:8px}.tile strong{font-size:17px}.strings{gap:5px}.string{padding:8px}.string b{font-size:15px}.roof{min-width:0}.roofViewport{max-height:65vh}.readings{grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}.reading{padding:7px}.reading b{font-size:13px}.detail{order:initial}.zoomControls{position:sticky;bottom:0;background:#192632e8;padding:5px;border-radius:8px;z-index:4}}
    
/* Native Home Assistant theme: honor the active light/dark theme and custom theme tokens. */
:host{color:var(--primary-text-color,#e7edf5);background:var(--primary-background-color,#101923);font-family:var(--paper-font-body1_-_font-family,system-ui,-apple-system,Segoe UI,sans-serif)}
.app{color:var(--primary-text-color,#e7edf5)}
.subtitle,.muted,.help,.mobileTip,.chartlabels{color:var(--secondary-text-color,#95a9bd)}
.tile,.panel,.detail,.string,.groupList{background:var(--card-background-color,#192632);border-color:var(--divider-color,#2d4052);color:var(--primary-text-color,#e7edf5)}
.tile label,.string label,.groupTitle,.reading span{color:var(--secondary-text-color,#9ab0c3)}
.btn,.chip,.settings select,.displaySettings select,.zoomPercent{background:var(--secondary-background-color,#253446);border-color:var(--divider-color,#425369);color:var(--primary-text-color,#e7edf5)}
.btn:hover,.chip:hover{background:var(--state-icon-color,var(--secondary-background-color,#35485d))}
.primary{background:var(--primary-color,#137e64);border-color:var(--primary-color,#199a7b);color:var(--text-primary-color,#fff)}
.primary:hover{filter:brightness(1.1);background:var(--primary-color,#169778)}
.danger{background:var(--error-color,#a54c53);color:var(--text-primary-color,#fff)}
.reading,.displaySettings{background:var(--secondary-background-color,#14212d);border-color:var(--divider-color,#2b4052)}
.summaryStat{display:block;width:100%;text-align:left;color:var(--primary-text-color);font:inherit;cursor:default}.panelTrend{margin-top:16px}.trendToolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:10px}.trendToolbarRight{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.trendPanelPicker{margin:0 0 10px;border:1px solid var(--divider-color,#d8dde3);border-radius:9px;background:var(--card-background-color,#fff)}.trendPanelPicker>summary{display:flex;align-items:center;gap:8px;cursor:pointer;padding:8px 11px;list-style:none}.trendPanelPicker>summary::-webkit-details-marker{display:none}.trendPanelPicker>summary b{min-width:24px;text-align:center;border-radius:999px;padding:2px 7px;background:var(--secondary-background-color,#eef2f6);color:var(--primary-text-color)}.trendPanelPicker>summary small{color:var(--secondary-text-color);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.trendPanelPickerBody{padding:8px 11px 11px;border-top:1px solid var(--divider-color,#d8dde3);max-height:230px;overflow:auto}.trendPanelGroup{margin:7px 0}.trendPanelGroup>b{font-size:12px}.trendPanelGroup>div{display:flex;gap:7px;flex-wrap:wrap;margin-top:5px}.trendPanelChoice{display:inline-flex;align-items:center;gap:5px;padding:5px 7px;border:1px solid var(--divider-color,#d8dde3);border-radius:999px;cursor:pointer;font-size:12px}.trendPanelChoice i,.trendSeriesLegend i{width:9px;height:9px;border-radius:50%;background:var(--panel-color,var(--trend-color));display:inline-block;flex:none}.trendExportMenu{position:relative}.trendExportMenu>summary{list-style:none;cursor:pointer;border:1px solid var(--divider-color,#d8dde3);border-radius:8px;padding:7px 10px;color:var(--primary-text-color);background:var(--card-background-color,#fff)}.trendExportMenu>summary::-webkit-details-marker{display:none}.trendExportMenu>div{position:absolute;right:0;top:calc(100% + 5px);z-index:20;min-width:120px;padding:5px;background:var(--card-background-color,#fff);border:1px solid var(--divider-color,#d8dde3);border-radius:8px;box-shadow:0 8px 24px #0002}.trendExportMenu button{display:block;width:100%;text-align:left;padding:7px 9px;border:0;border-radius:6px;background:transparent;color:var(--primary-text-color);cursor:pointer}.trendExportMenu button:hover{background:var(--secondary-background-color,#eef2f6)}.trendSeriesLegend{display:flex;justify-content:center;gap:10px;flex-wrap:wrap;padding:5px 8px;color:var(--secondary-text-color);font-size:12px}.trendSeriesLegend span{display:inline-flex;align-items:center;gap:4px}.trendPeriodTabs{display:flex;gap:3px;flex-wrap:wrap}.trendPeriodBtn,.trendNavBtn{border:1px solid var(--divider-color,#d8dde3);background:var(--card-background-color,#fff);color:var(--secondary-text-color,#6b7280);font:inherit;cursor:pointer}.trendPeriodBtn{padding:7px 12px;border-radius:7px}.trendPeriodBtn.active{color:var(--primary-text-color);border-color:var(--primary-color);box-shadow:inset 0 -2px 0 var(--primary-color)}.trendDateNav{display:flex;align-items:center;border:1px solid var(--divider-color,#d8dde3);border-radius:9px;overflow:hidden;background:var(--card-background-color,#fff)}.trendNavBtn{border:0;border-radius:0;padding:7px 11px;font-size:18px;line-height:1}.trendNavBtn:disabled{opacity:.3;cursor:default}.trendRangeLabel{min-width:190px;text-align:center;padding:7px 12px;font-weight:650;color:var(--primary-text-color);border:0;border-left:1px solid var(--divider-color,#d8dde3);border-right:1px solid var(--divider-color,#d8dde3);background:transparent;font:inherit}.trendRangeButton:not(:disabled){cursor:pointer}.trendRangeButton:not(:disabled):hover{background:color-mix(in srgb,var(--primary-color) 8%,transparent)}.trendRangeButton:disabled{cursor:default;opacity:1}.trendDirectDateInput{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;clip-path:inset(50%)}.trendCustomRange{display:flex;align-items:end;gap:8px;flex-wrap:wrap;margin:-2px 0 10px}.trendCustomRange label{display:flex;flex-direction:column;gap:4px;color:var(--secondary-text-color);font-size:11px}.trendCustomRange input{min-height:34px;padding:5px 8px;border:1px solid var(--divider-color,#d8dde3);border-radius:7px;background:var(--card-background-color,#fff);color:var(--primary-text-color)}@media(max-width:700px){.trendToolbar{align-items:stretch}.trendToolbarRight{width:100%}.trendToolbarRight .trendDateNav{flex:1}.trendPeriodTabs{width:100%}.trendPeriodBtn{flex:1 1 auto;padding:7px 8px}.trendDateNav{width:100%}.trendRangeLabel{min-width:0;flex:1}.trendCustomRange label{flex:1 1 130px}.trendCustomRange input{width:100%}}.panelTrendTitle{font-size:15px;font-weight:750;margin-bottom:8px}.panelTrendChart{border:1px solid var(--divider-color,#d8dde3);border-radius:10px;background:var(--card-background-color,#fff);padding:6px;min-height:250px}.trendCanvas{position:relative}.panelTrendChart svg{display:block;width:100%;height:270px;overflow:visible}.trendGrid{stroke:var(--divider-color,#d8dde3);stroke-width:1}.trendAxis{fill:var(--secondary-text-color,#6b7280);font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:13px;font-weight:400}.trendLine{stroke-width:3;vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round}.trendCursor{stroke:var(--primary-text-color,#111827);stroke-width:1;stroke-dasharray:4 4;vector-effect:non-scaling-stroke;pointer-events:none}.trendAxisTitles{display:flex;justify-content:space-between;padding:0 10px;color:var(--secondary-text-color,#6b7280);font:13px system-ui,-apple-system,Segoe UI,sans-serif}.trendReadout{display:flex;flex-wrap:wrap;align-items:center;gap:10px;min-height:34px;padding:7px 10px;color:var(--secondary-text-color,#6b7280);font:13px system-ui,-apple-system,Segoe UI,sans-serif}.trendReadout strong{color:var(--primary-text-color)}.trendReadout span{display:inline-flex;align-items:center;gap:4px}.trendReadout i,.trendLegendBtn i{width:9px;height:9px;border-radius:50%;background:var(--trend-color);display:inline-block;flex:none}.trendEmpty{min-height:238px;display:flex;align-items:center;justify-content:center;text-align:center;color:var(--secondary-text-color,#6b7280);padding:20px}.panelTrendLegend{display:flex;gap:7px;flex-wrap:wrap;justify-content:center;margin-top:9px}.trendLegendBtn{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--divider-color,#d8dde3);border-radius:999px;padding:6px 10px;background:var(--card-background-color,#fff);color:var(--secondary-text-color,#6b7280);font:inherit;font-size:12px;cursor:pointer;opacity:.48}.trendLegendBtn.active{opacity:1;color:var(--primary-text-color);border-color:var(--trend-color);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--trend-color) 55%,transparent)}.trendLegendBtn small{font-size:10px;opacity:.7}.trendLegendBtn:focus-visible{outline:2px solid var(--primary-color);outline-offset:2px}@media(max-width:700px){.panelTrendChart svg{height:230px}.trendLegendBtn{padding:7px 9px}.panelTrendChart{min-height:218px}}.summaryStat:hover{border-color:var(--primary-color);filter:brightness(1.08)}.summaryStat:focus-visible{outline:2px solid var(--primary-color);outline-offset:2px}.summaryChartShade{position:fixed;inset:0;background:#0009;z-index:10000;display:flex;align-items:center;justify-content:center;padding:20px}.summaryChartDialog{width:min(1000px,96vw);background:var(--card-background-color,#192632);border:1px solid var(--divider-color,#2d4052);border-radius:14px;padding:18px}.summaryChartDialog svg{width:100%;height:300px;margin-top:15px}.summaryChartHead{display:flex;align-items:center;justify-content:space-between;gap:12px}
.reading b{color:var(--primary-text-color,#e7edf5)}
.roof,.roofViewport{background:var(--secondary-background-color,#111b25);border-color:var(--divider-color,#3b5365)}
.notice{background:var(--secondary-background-color,#213e40);color:var(--primary-text-color,#e7edf5)}
.string.active,.chip.active{border-color:var(--primary-color,#34d399)}
/* v2.3: mobile viewport remains fixed while zoomed image scrolls inside. */
.version{font-size:12px;font-weight:500;opacity:.7;vertical-align:middle}.editorMenu{margin:12px 0}.editorTools[hidden],.editorMenu[hidden]{display:none!important}.markerReadings small[hidden]{display:none!important}.chartReadout{font-weight:700;margin:6px 0}.roofViewport{height:auto;min-height:250px;max-height:none!important}.zoomControls .btn{padding:5px 8px;min-width:0;min-height:32px}.zoomPercent{min-height:32px}.head .actions .btn{padding:7px 12px}@media(max-width:700px){.roofViewport{height:auto;min-height:210px;max-height:none!important}.zoomControls .btn{padding:5px 8px;min-height:32px}.editorMenu .actions{display:flex;flex-wrap:wrap}}
.unifiedSave{display:flex;justify-content:flex-end;margin:16px 0 4px;padding:12px 0;border-top:1px solid var(--divider-color,#3b4855)}.unifiedSave{position:relative;z-index:25}.unifiedSave button{position:relative;z-index:26;min-height:44px;pointer-events:auto;touch-action:manipulation}.unifiedSave .btn{min-width:180px}.displaySettings{margin-top:14px}.editorMenu,.roofcontrols{margin-top:12px}.widgetExport{display:block;margin:0 0 8px auto;padding:6px 10px;border:1px solid var(--primary-color,#03a9f4);border-radius:8px;color:var(--primary-text-color);background:var(--card-background-color);cursor:pointer;font-size:12px}.widgetExport[hidden]{display:none!important}.kpis,.strings{position:relative}.kpis>.widgetExport,.strings>.widgetExport{grid-column:1/-1}.widgetShade{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px}.widgetDialog{width:min(450px,100%);max-height:90vh;overflow:auto;background:var(--card-background-color);color:var(--primary-text-color);border:1px solid var(--divider-color);border-radius:14px;padding:22px;box-shadow:0 12px 48px #0005}.widgetDialog label{display:block;margin:14px 0}.widgetDialog select{display:block;width:100%;padding:10px;margin-top:6px;color:var(--primary-text-color);background:var(--secondary-background-color);border:1px solid var(--divider-color);border-radius:8px}.widgetActions{display:flex;justify-content:flex-end;gap:10px;margin-top:18px}.widgetError{color:var(--error-color,#e53935);overflow-wrap:anywhere}.summaryDetail{margin:0 0 14px}.summaryMetrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin-top:12px}.summaryMetric{min-width:0}.summaryReadings{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:7px}.summaryReadings .reading{min-width:0;padding:8px}.summaryReadings .reading b{font-size:14px}@media(max-width:700px){.summaryMetrics{grid-template-columns:1fr}.summaryReadings .reading{padding:7px}}/* Order: full-width roof, selected-panel details, then string panel selectors. */
.main{display:flex;flex-direction:column;gap:12px}
.main>.panel,.main>.detail,.main>.groupList{width:100%;min-width:0}
.groupList{border:1px solid var(--divider-color,#2d4052);border-radius:15px;padding:14px;margin-top:0}
.readings{grid-template-columns:repeat(6,minmax(0,1fr))}
@media(max-width:1000px){.readings{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:600px){.readings{grid-template-columns:repeat(2,minmax(0,1fr))}.groupList{padding:11px}}
/* v2.7: compact selected-panel and string readings, aligned to the left. */
.detail .readings{display:grid;grid-template-columns:repeat(auto-fill,92px);justify-content:start;gap:5px}
.detail .reading{padding:6px;min-width:0;min-height:43px;border-radius:7px}
.detail .reading span{font-size:10px;line-height:1.15;margin-bottom:3px}
.detail .reading b{font-size:13px;line-height:1.2;overflow-wrap:anywhere}
@media(max-width:700px){.detail .readings{grid-template-columns:repeat(auto-fill,92px);gap:5px}.detail .reading{min-height:43px;padding:6px}}

.summarySelector{margin:0 0 12px;padding:12px;background:var(--card-background-color);border:1px solid var(--divider-color,#ccc);border-radius:12px}.summarySelector .sectionTitle{margin-bottom:8px}.summaryChoices{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.summaryChoices label{display:inline-flex;align-items:center;gap:4px;cursor:pointer}.summaryPanelPicker{margin-top:8px}.summaryPanelPicker summary{cursor:pointer;color:var(--primary-color,#03a9f4)}.summaryPanelPicker>.summaryChoices{padding-top:10px}.summaryPanelGroup{width:100%;margin:4px 0}.summaryPanelGroup>div{display:flex;gap:8px;flex-wrap:wrap;margin-top:5px}.summaryMetrics{display:flex;flex-wrap:wrap;gap:10px}.summaryMetric{min-width:190px;flex:1}.summaryReadings{display:flex;gap:5px;flex-wrap:wrap}.summaryReadings>.reading{min-width:85px;flex:1}@media(max-width:600px){.summarySelector{padding:9px}.summaryMetric{min-width:140px}}

/* v2.17: persist summary metrics; mobile zoom control is automatic. */
@media (pointer:coarse), (max-width:700px){.desktopOnly{display:none!important}}
/* v2.16: selection and statistics live together immediately above the roof. */
.compactStrings{display:flex!important;flex-wrap:wrap;align-items:stretch;gap:7px;margin:0 0 8px!important}
.compactStrings>.string{flex:0 1 158px!important;min-width:118px!important;max-width:185px!important;padding:7px 10px!important;min-height:60px;cursor:pointer}
.compactStrings>.string label{font-size:10px!important;letter-spacing:.2px!important;pointer-events:none}
.compactStrings>.string b{font-size:15px!important;margin:3px 0!important;line-height:1.2}
.compactStrings>.string .muted{font-size:11px}
.compactStrings>.inlinePanelPicker{flex:0 0 auto;align-self:stretch;position:relative;min-width:150px;max-width:100%;border:1px solid var(--divider-color,#ccc);border-radius:9px;padding:10px;background:var(--card-background-color)}
.inlinePanelPicker summary{cursor:pointer;font-size:12px;font-weight:600;color:var(--primary-text-color)}
.inlinePanelPicker[open]{flex-basis:100%;max-width:100%}
.inlinePanelGroups{display:flex;flex-wrap:wrap;gap:12px;margin-top:10px}
.inlinePanelGroup{min-width:180px;flex:1}
.inlinePanelGroup>div{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}
.inlinePanelGroup label{display:inline-flex;align-items:center;gap:3px;border:1px solid var(--divider-color,#ccc);border-radius:6px;padding:5px;font-size:11px;cursor:pointer}
.summaryDetail{margin:0 0 10px!important;padding:10px!important}
.summaryDetail h2{font-size:15px!important;margin:0 0 3px!important}
.summaryMetrics{grid-template-columns:repeat(auto-fit,minmax(210px,1fr))!important;gap:7px!important;margin-top:8px!important}
.summaryReadings .reading{padding:6px!important}
@media(max-width:700px){.compactStrings>.string{flex:1 1 calc(50% - 5px)!important;max-width:none!important;min-width:0!important}.compactStrings>.inlinePanelPicker{flex:1 1 100%}.summaryMetrics{grid-template-columns:1fr!important}}

${this.viewMode==='roof'?':host{min-height:0}.app>.kpis,.app>.strings,.app>.main>.detail,.app>.main>.groupList,.app>.head,.app>.summaryDetail,.app>.summarySelector{display:none!important} .app{padding:0} .main>.panel{padding:8px} .mobileTip{display:none} .roofViewport{min-height:0!important}':this.viewMode==='stats'?'.app>.head,.app>.summaryDetail,.app>.summarySelector,.app>.main{display:none!important}.app{padding:0}':this.viewMode==='detail'?'.app>.head,.app>.summaryDetail,.app>.summarySelector,.app>.kpis,.app>.strings,.app>.main>.panel,.app>.main>.groupList,.app>.main>.stringDetail{display:none!important}.app{padding:0}':this.viewMode==='strings'?'.app>.head,.app>.kpis,.app>.main>.panel,.app>.main>.detail:not(.stringDetail){display:none!important}.app{padding:0}':''}/* Zoom controls are mobile-only; desktop always fits the whole image. */
      .mobileZoomOnly{display:none!important}
      @media (max-width:700px),(pointer:coarse){.mobileZoomOnly{display:flex!important}}
      .panelReading{display:block;text-align:left;color:inherit;font:inherit;cursor:pointer}.panelReading:hover{border-color:var(--primary-color,#03a9f4)!important;filter:brightness(1.08)}.panelReading:focus-visible{outline:2px solid var(--primary-color,#03a9f4);outline-offset:2px}
      .roofViewport{max-width:100%}
      .overviewRow{display:grid;grid-template-columns:repeat(var(--overview-count),minmax(0,1fr));gap:7px;margin-bottom:10px;align-items:stretch}
      .overviewRow>.tile,.overviewRow>.string{margin:0;min-width:0;height:100%;padding:9px 12px;border-radius:9px}
      .overviewRow .tile label,.overviewRow .string label{font-size:10px;letter-spacing:.6px}
      .overviewRow .tile strong{font-size:19px;margin-top:3px}
      .overviewRow .string b{font-size:16px;margin:3px 0}
      .displaySettings .sectionTitle{font-size:21px!important;line-height:1.35;font-weight:750}
      .displaySettings .help{font-size:13px;line-height:1.5}
      .groupSpacingControl{margin-top:12px;padding:12px;border:1px solid var(--divider-color,#667);border-radius:9px}
      .groupSpacingControl>label{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:15px;font-weight:600}
      .groupSpacingControl input[type=range]{width:100%;margin-top:12px;accent-color:var(--primary-color,#03a9f4)}
      .roofGroupSelector{position:absolute;inset:0;z-index:9;cursor:crosshair;touch-action:none}
      .roofGroupSelector.moving{cursor:move}.roofGroupRect{position:absolute;border:2px dashed #ffde17;background:#ffe03333;box-shadow:0 0 0 1px #252525;pointer-events:none}
      .roofGroupRect[hidden]{display:none!important}
      .marker.editGroupSelected{outline:3px solid #ffd400!important;outline-offset:2px;box-shadow:0 0 0 2px #17212a,0 0 0 6px #ffd40099,0 5px 15px #0008!important;z-index:5}
      .marker.editGroupSelected.selected{outline-color:#ffd400!important}
      /* Dedicated statistics typography: Minimum / Maximum / Average labels. */
      .summaryDetail .summaryReadings .reading.summaryStat span{font-size:14px!important;line-height:1.35!important;margin-bottom:4px!important;font-weight:500!important;opacity:1!important}
      .summaryDetail .summaryReadings .reading.summaryStat b{font-size:16px!important;line-height:1.35!important}
      .summaryDetail .summaryReadings .reading.summaryStat{padding:9px 11px!important;min-height:58px}
      @media(max-width:700px){.summaryDetail .summaryReadings .reading.summaryStat span{font-size:13px!important}.summaryDetail .summaryReadings .reading.summaryStat b{font-size:15px!important}}
      /* Unified legible typography in compact KPI, panel readings and trend controls. */
      .overviewRow .tile label,.overviewRow .string label{font-size:13px;letter-spacing:.2px}
      .overviewRow .tile strong{font-size:20px}
      .overviewRow .string b{font-size:17px}
      .readings .reading span{font-size:13px;line-height:1.25}
      .readings .reading b{font-size:16px;line-height:1.25}
      .trendLegendBtn{font-size:14px;line-height:1.4;opacity:.65}
      .trendLegendBtn.active{opacity:1}
      .trendLegendBtn small{font-size:12px;opacity:.9}
      .trendPanelChoice,.trendPanelGroup>b,.trendSeriesLegend{font-size:14px}
      .trendPanelPicker>summary,.trendPanelPicker>summary small,.trendExportMenu>summary{font-size:14px}
      .trendPeriodBtn,.trendRangeLabel,.trendCustomRange label{font-size:14px}
      .trendReadout,.trendAxisTitles{font-size:14px}
      .trendAxis{font-size:14px}
      /* Desktop mouse wheel scrolls the Home Assistant page even while the pointer is over the roof. */
      .roofViewport{overscroll-behavior:auto!important;touch-action:auto!important}
      @media (max-width:1000px){.overviewRow{grid-template-columns:repeat(3,minmax(0,1fr))}}
      @media (max-width:700px),(pointer:coarse){.roofViewport{overscroll-behavior:contain!important;touch-action:none!important}}
      @media (max-width:700px){.overviewRow{grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}.overviewRow>.tile,.overviewRow>.string{padding:8px}}

      /* v2.23.48 - full-width, readable low-profile sensor tiles */
      .main{grid-template-columns:minmax(0,1fr)!important}
      .main>.detail{min-width:0}
      .detail .readings{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(155px,1fr))!important;gap:9px!important;width:100%}
      .detail .readings>.reading{min-width:0;min-height:66px!important;max-width:none!important;padding:10px 13px!important;border-radius:9px;display:flex;flex-direction:column;justify-content:center;overflow-wrap:normal;word-break:normal}
      .detail .readings>.reading span{font-size:13px!important;line-height:1.3!important;overflow-wrap:break-word}
      .detail .readings>.reading b{font-size:18px!important;line-height:1.3!important;overflow-wrap:break-word}
      .mainEditing>.panel{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(340px,390px);column-gap:16px;align-items:start}
      .mainEditing>.panel>:not(.editSidebar){grid-column:1;min-width:0}
      .mainEditing>.panel>.editSidebar{grid-column:2;grid-row:1 / span 20;align-self:start;position:sticky;top:12px;max-height:calc(100vh - 24px);overflow-y:auto;overscroll-behavior:contain;min-width:0;padding:0 5px 4px 0;scrollbar-width:thin}
      .editSidebar>.displaySettings{margin:0 0 12px;padding:12px}
      .editSidebar .sectionTitle{font-size:17px!important;margin-bottom:10px}
      .editSidebar .fieldOptions{gap:8px;margin:8px 0}
      .editSidebar .displaySettings .help{font-size:12px}
      .editSidebar .sizeControl{gap:7px}
      .mainEditing .roofViewport{width:100%;min-width:0}
      @media(max-width:950px){
        .mainEditing>.panel{display:block!important}
        .mainEditing>.panel>.editSidebar{position:static;max-height:none;overflow:visible;padding:0}
        .detail .readings{grid-template-columns:repeat(auto-fit,minmax(145px,1fr))!important}
      }
      @media(max-width:500px){.detail .readings{grid-template-columns:repeat(2,minmax(0,1fr))!important}.detail .readings>.reading b{font-size:16px!important}}
      /* Aggregated history modal (does not open an unrelated panel's HA entity) */
      .totalPowerTile{cursor:pointer}.totalPowerTile:hover{outline:2px solid var(--primary-color,#03a9f4)}.totalPowerTile:focus-visible{outline:3px solid var(--primary-color,#03a9f4)}
      .aggregateOverlay{position:fixed;inset:0;background:#0009;z-index:99999;display:flex;justify-content:center;align-items:center;padding:18px}
      .aggregateModal{width:min(740px,100%);max-height:85vh;overflow:auto;background:var(--card-background-color,#fff);color:var(--primary-text-color,#222);border-radius:14px;padding:20px;box-shadow:0 12px 45px #0006}
      .aggregateHeading{display:flex;justify-content:space-between;align-items:center;gap:16px;font-size:20px}.aggregateChart{margin-top:16px;min-height:280px}.aggregateChart svg{width:100%;height:245px;display:block}.aggregateAxis{display:flex;justify-content:space-between;gap:8px;font-size:12px;margin:8px 0 16px}.aggregateValue{font-size:22px;font-weight:700;margin-bottom:12px}
      .roofTime{margin:10px 0;border-block:1px solid var(--divider-color,#546574);padding:6px 0;min-width:0}
      .roofTime summary{cursor:pointer;font-size:14px;font-weight:600;padding:6px 0}
      .roofStamp{font:600 13px system-ui;color:var(--primary-text-color,#e7edf5);font-variant-numeric:tabular-nums}
      .roofRow,.roofTicks{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:5px}
      .roofTime .roofRow :is(button,input,select){border:1px solid var(--divider-color,#546574);background:var(--secondary-background-color,#223345);color:inherit;border-radius:7px;min-height:34px;padding:4px 6px;font:13px system-ui;width:auto;min-width:0;max-width:100%;cursor:pointer}
      .roofTime .roofRow .liveBtn{background:#087b5b;color:white;font-weight:700}
      .roofPlot{height:76px;margin:5px 2px 0;position:relative;cursor:crosshair;touch-action:none;user-select:none;border-bottom:1px solid var(--divider-color,#546574);background:linear-gradient(transparent,#10b98112)}
      .roofPlot svg{width:100%;height:100%;color:#15a678;pointer-events:none}
      .roofPlot i{position:absolute;top:0;bottom:0;width:2px;transform:translateX(-50%);background:currentColor;pointer-events:none}
      .roofPlot i:after{content:'';position:absolute;top:0;left:-4px;width:10px;height:10px;background:currentColor;border-radius:50%}
      .roofTicks{justify-content:space-between;font-size:11px;margin:2px 0 6px}
      .roofNote{text-align:center;font-size:12px;margin:5px 0}
      .roofTime [hidden]{display:none!important}
      </style><div class="app" dir="${this.language==='he'?'rtl':'ltr'}"><div class="head"><div><h1>☀️ Tigo Solar <span class="version">v${TIGO_FRONTEND_VERSION}</span></h1><div class="subtitle">${this.t('Мониторинг оптимизаторов Tigo','Tigo optimizer monitoring','ניטור אופטימייזרים של Tigo')}</div>${this.dashboardHelp()}</div><div class="actions"><button class="btn" id="addWidgetGlobal" ${this.editorOpen?'':'hidden'}>${this.t('Добавить виджет на другой Dashboard','Add widget to another dashboard','הוספת כרטיס ללוח בקרה אחר')}</button>${this.editorOpen?`<button type="button" class="btn primary" id="editorSave">${this.t('Сохранить','Save','שמירה')}</button><button type="button" class="btn" id="editorCancel">${this.t('Отмена','Cancel','ביטול')}</button>`:`<button type="button" class="btn" id="editorToggle">⚙ ${this.t('Редактирование','Edit','עריכה')}</button>`}<div class="settings"><select id="language" aria-label="${this.t('Язык','Language','שפה')}"><option value="ru" ${this.language==='ru'?'selected':''}>RU</option><option value="en" ${this.language==='en'?'selected':''}>EN</option><option value="he" ${this.language==='he'?'selected':''}>HE</option></select></div></div></div>
    ${this.message?`<div class="notice">${this.esc(this.message)}</div>`:''}
    <div class="overviewRow" style="--overview-count:${3+strings.length}"><div class="tile overviewTile totalPowerTile"><label>${this.t('Мощность','Total power','הספק')}</label><strong id="total">${panels.length?this.fmt(sum/1000,2)+' kW':'—'}</strong></div><div class="tile overviewTile"><label>${this.t('Панели онлайн','Panel Online','פאנלים מחוברים')}</label><strong id="online">${this.esc(online)}</strong></div><div class="string overviewString ${!this.summarySelection.strings.length&&!this.summarySelection.panels.length?'active':''}" data-filter="ALL" role="button" tabindex="0"><label>${this.t('Все строки','All strings','כל הסטרינגים')}</label><b>${panels.length} ${this.t('панелей','panels','פאנלים')}</b></div>${strings.map(s=>`<div class="string overviewString ${this.summarySelection.strings.includes(s)?'active':''}" data-filter="${this.esc(s)}" role="button" tabindex="0"><label>${this.t('Строка','String','סטרינג')} ${this.esc(s)}</label><b data-string-total="${this.esc(s)}">${this.fmt(panels.filter(p=>p.string===s).map(p=>this.num(p,'power')).filter(x=>x!==null).reduce((a,b)=>a+b,0)/1000,2)} kW</b><span class="muted">${panels.filter(p=>p.string===s).length} ${this.t('панелей','panels','פאנלים')}</span></div>`).join('')}</div>
    ${this.summaryDetail()}<div class="main ${this.editorOpen?'mainEditing':''}"><section class="panel"><div class="sectionTitle">${this.t('Карта крыши','Roof layout','מפת הגג')}</div><div class="mobileTip">${this.t('Увеличивайте и уменьшайте карту кнопками или двумя пальцами. Масштабируются фото и панели вместе.','Zoom the roof with buttons or two fingers. The photo and markers scale together.','אפשר להגדיל ולהקטין באמצעות הכפתורים או בצביטה בשתי אצבעות. התמונה וסמני הפאנלים משתנים יחד.')}</div><div class="roofViewport"><div class="roof ${this.edit?'editing':''}" id="roof" style="--marker-size:${this.data.settings.markerSize}px;--roof-scale:${this.roofZoom/100};">${this.roofImage?`<img src="${this.esc(this.roofImage)}" alt="Roof">`:`<div class="empty">${this.t('Загрузите фотографию крыши или разместите панели на пустой схеме','Upload a roof photo or arrange panels on the blank layout','העלו תמונת גג או מקמו את הפאנלים על תרשים ריק')}</div>`}${visible.map((p,i)=>this.marker(p,layout.positions.get(p.id))).join('')}${this.edit&&this.settingsOpen&&this.displayScope==='GROUP'?`<div id="roofGroupSelector" class="roofGroupSelector ${this.groupMoveMode?'moving':''}"><div id="roofGroupRect" class="roofGroupRect" hidden></div></div>`:''}</div></div><div id="autoLayoutWarning" class="notice" role="status" ${layout.overflow.length?'':'hidden'}>${this.t('Не все автоматические маркеры помещаются без наложения. Уменьшите размер панелей или расставьте их вручную.','Some automatic markers do not fit without overlap. Reduce marker size or position them manually.','אין די מקום לכל הסמנים האוטומטיים ללא חפיפה. הקטינו את הסמנים או מקמו אותם ידנית.')}</div><div class="zoomControls mobileZoomOnly"><button class="btn" id="zoomOut" title="Zoom out">−</button><label>${this.t('Масштаб','Zoom','תקריב')} <input class="zoomPercent" id="zoomPercent" type="number" inputmode="numeric" min="50" max="500" step="5" value="${this.roofZoom}" aria-label="Roof zoom percent">%</label><button class="btn" id="zoomIn" title="Zoom in">+</button><button class="btn" id="zoomFit">${this.t('Вся крыша','Fit roof','התאמה לגג המלא')}</button><label class="compactToggle desktopOnly"><input type="checkbox" id="mobileCompact" ${this.data.settings.mobileCompact!==false?'checked':''}> ${this.t('Масштабировать маркеры с крышей','Scale markers with roof','שינוי גודל הסמנים יחד עם הגג')}</label></div>${this.roofTimeline()}<div class="editorMenu" ${this.editorOpen?'':'hidden'}><div class="actions"><label>${this.t('Источник панелей','Panel source','מקור פאנלים')} <select id="tigoDiscoverySource"><option value="auto" ${(this.discoverySource||'auto')==='auto'?'selected':''}>${this.t('Авто','Auto','אוטומטי')}</option><option value="legacy" ${this.discoverySource==='legacy'?'selected':''}>TapTap / Tigo</option><option value="rs485" ${this.discoverySource==='rs485'?'selected':''}>Tigo RS485</option></select></label><button class="btn" id="discover">${this.t('Найти панели','Find panels','איתור פאנלים')}</button><button class="btn" id="addfound" ${this.found?.length?'':'disabled'}>${this.t('Добавить найденные','Add detected','הוספת הפאנלים שזוהו')} ${this.found?.length?'('+this.found.length+')':''}</button><button class="btn" id="add">+ ${this.t('Панель','Panel','פאנל')}</button><button class="btn" id="mapping" ${selected?'':'disabled'}>${this.t('Привязать датчик','Map sensor','שיוך חיישן')}</button><button class="btn danger" id="remove" ${selected?'':'disabled'}>${this.t('Удалить панель','Remove panel','מחיקת פאנל')}</button></div></div><div class="roofcontrols editorTools" ${this.editorOpen?'':'hidden'}><label class="btn file">📷 ${this.t('Загрузить фото','Upload photo','העלאת תמונה')}<input id="upload" type="file" accept="image/jpeg,image/png,image/webp"></label><div class="actions"></div></div><div class="help">${this.edit?this.t('Перетаскивайте маркеры мышкой или пальцем. Позиция не меняет привязку к Tigo.','Drag markers with mouse or touch. Positions never change Tigo entity mapping.','גררו את סמני הפאנלים בעכבר או באצבע. שינוי המיקום אינו משנה את שיוך החיישנים.'):this.t('Нажмите на панель, чтобы увидеть её параметры.','Click a panel to see its details.','לחצו על פאנל להצגת הנתונים שלו.')}</div>
    ${this.editorOpen?'<aside class="editSidebar"> ':''}
    ${this.settingsOpen?`<div class="displaySettings"><div class="sectionTitle">${this.t('Настройки отображения панелей','Panel display settings','הגדרות תצוגת הפאנלים')}</div><div class="scopeControls"><label>${this.t('Изменить','Apply to','החלה על')} <select id="displayScope"><option value="ALL" ${this.displayScope==='ALL'?'selected':''}>${this.t('Все панели','All panels','כל הפאנלים')}</option><option value="STRING" ${this.displayScope==='STRING'?'selected':''}>${this.t('Одну строку','One string','סטרינג אחד')}</option><option value="GROUP" ${this.displayScope==='GROUP'?'selected':''}>${this.t('Свободную группу','Custom group','קבוצה חופשית')}</option><option value="PANEL" ${this.displayScope==='PANEL'?'selected':''}>${this.t('Одну панель','One panel','פאנל אחד')}</option></select></label>${this.displayScope==='STRING'?`<label>${this.t('Строка','String','סטרינג')} <select id="displayTarget">${strings.map(v=>`<option value="${this.esc(v)}" ${v===this.displayTarget?'selected':''}>${this.esc(v)}</option>`).join('')}</select></label>`:''}${this.displayScope==='PANEL'?`<label>${this.t('Панель','Panel','פאנל')} <select id="displayTarget">${panels.map(v=>`<option value="${this.esc(v.id)}" ${v.id===this.displayTarget?'selected':''}>${this.esc(v.id)}</option>`).join('')}</select></label>`:''}</div>${this.displayScope==='GROUP'?`<div class="displayGroupPicker"><div class="displayGroupActions"><button type="button" class="btn" id="displayGroupAll">${this.t('Выбрать все','Select all','בחירת הכל')}</button><button type="button" class="btn" id="displayGroupClear">${this.t('Очистить','Clear','ניקוי')}</button><button type="button" class="btn ${this.groupMoveMode?'primary':''}" id="displayGroupMove" aria-pressed="${this.groupMoveMode?'true':'false'}" ${(this.displayGroup||[]).length?'':'disabled'}>${this.groupMoveMode?this.t('✓ Перемещение','✓ Move group','✓ הזזת קבוצה'):this.t('↔ Переместить группу','↔ Move group','↔ הזזת קבוצה')}</button></div><div class="help">${this.t('Нарисуй прямоугольник мышью поверх нужных панелей на карте. Панели внутри рамки выделятся жёлтым. Новый прямоугольник заменяет предыдущую группу.','Drag a rectangle over the desired roof panels. Selected panels receive a yellow outline. A new rectangle replaces the previous group.','גררו מלבן על הפאנלים הרצויים במפת הגג. הפאנלים שנבחרו יודגשו בצהוב. מלבן חדש יחליף את הבחירה.')}</div><div class="help" id="displayGroupCount">${this.t('Выбрано панелей','Selected panels','פאנלים שנבחרו')}: ${(this.displayGroup||[]).length}</div><div class="groupSpacingControl"><label for="groupSpacing">${this.t('Расстояние между панелями','Spacing between panels','מרווח בין הפאנלים')}: <strong id="groupSpacingValue">${this.groupSpacing>0?'+':''}${this.groupSpacing} px</strong></label><input type="range" id="groupSpacing" min="0" max="80" step="1" value="${this.groupSpacing}" ${(this.displayGroup||[]).length<2?'disabled':''}><div class="help">${this.t('Одинаковый зазор между соседними панелями и рядами. Расположение выравнивается относительно исходной группы.','Equal edge-to-edge gaps between neighboring panels and rows, aligned around the original group.','מרווח שווה בין פאנלים סמוכים ובין שורות, תוך יישור סביב הקבוצה המקורית.')}</div></div></div>`:''}<div class="sizeControls"><div class="sizeControl"><label for="markerWidth">${this.t('Ширина','Width','רוחב')}: <strong id="widthValue">${this.displayScope==='ALL'?this.data.settings.markerWidth:(this.editStyle().width??this.data.settings.markerWidth)} px</strong></label><input id="markerWidth" type="range" min="32" max="220" step="2" value="${this.displayScope==='ALL'?this.data.settings.markerWidth:(this.editStyle().width??this.data.settings.markerWidth)}"></div><div class="sizeControl"><label for="markerHeight">${this.t('Высота','Height','גובה')}: <strong id="heightValue">${this.displayScope==='ALL'?this.data.settings.markerHeight:(this.editStyle().height??this.data.settings.markerHeight)} px</strong></label><input id="markerHeight" type="range" min="28" max="180" step="2" value="${this.displayScope==='ALL'?this.data.settings.markerHeight:(this.editStyle().height??this.data.settings.markerHeight)}"></div><div class="sizeControl"><label for="markerRotation">${this.t('Поворот','Rotation','סיבוב')}: <strong id="rotationValue">${this.normalizeRotation(this.displayScope==='ALL'?this.data.settings.markerRotation:(this.editStyle().rotation??this.data.settings.markerRotation??0))}°</strong></label><input id="markerRotation" type="range" min="-180" max="180" step="1" value="${this.normalizeRotation(this.displayScope==='ALL'?this.data.settings.markerRotation:(this.editStyle().rotation??this.data.settings.markerRotation??0))}"></div></div><div class="scopeControls"><label>${this.t('Расположение','Layout','סידור הנתונים')} <select id="markerLayout"><option value="vertical" ${(this.displayScope==='ALL'?this.data.settings.markerLayout:(this.editStyle().layout??this.data.settings.markerLayout))==='vertical'?'selected':''}>${this.t('Вертикальное','Vertical','אנכי')}</option><option value="horizontal" ${(this.displayScope==='ALL'?this.data.settings.markerLayout:(this.editStyle().layout??this.data.settings.markerLayout))==='horizontal'?'selected':''}>${this.t('Горизонтальное','Horizontal','אופקי')}</option></select></label></div><label class="panelNameToggle"><input type="checkbox" id="showPanelNames" ${this.data.settings.showPanelNames!==false?'checked':''}> ${this.t('Показывать названия панелей (A01, B01...)','Show panel names (A01, B01...)','הצגת מזהי הפאנלים (A01, B01...)')}</label><div class="sectionTitle" style="font-size:14px;margin-top:14px">${this.t('Данные на маркерах (для всех панелей)','Marker data (all panels)','נתונים על סמני הפאנלים (לכל הפאנלים)')}</div><div class="fieldOptions">${['power','voltage_in','voltage_out','current_in','current_out','temperature','energy','rssi'].map(k=>`<label><input type="checkbox" data-marker-field="${k}" ${this.data.settings.markerFields.includes(k)?'checked':''}>${this.fieldLabel(k)}</label>`).join('')}</div><div class="scopeControls"><label><input id="rotateFields" type="checkbox" ${this.data.settings.rotateFields?'checked':''}>${this.t('Чередовать параметры, если больше','Rotate readings when more than','החלפת מדדים כאשר מוצגים יותר מ־')}</label><label>${this.t('Порог','Threshold','סף')} <select id="rotateThreshold">${[2,3,4].map(n=>`<option value="${n}" ${Number(this.data.settings.rotateThreshold||3)===n?'selected':''}>${n}</option>`).join('')}</select></label><label>${this.t('Интервал (сек.)','Interval (seconds)','מרווח החלפה (שניות)')} <input id="rotateSeconds" type="number" min="1" max="120" step="1" value="${this.data.settings.rotateSeconds||4}" style="width:70px"></label></div><div class="barSettings"><div class="sectionTitle" style="font-size:14px;margin-top:14px">${this.t('Bar graph (для всех панелей)','Bar graph (all panels)','מחוון עמודה (לכל הפאנלים)')}</div><div class="scopeControls"><label>${this.t('Датчик','Sensor','חיישן')} <select id="globalBarField"><option value="none" ${this.data.settings.barField==='none'?'selected':''}>${this.t('Выключено','Off','כבוי')}</option>${['power','voltage_in','voltage_out','current_in','current_out','temperature','energy','rssi'].map(k=>`<option value="${k}" ${this.data.settings.barField===k?'selected':''}>${this.fieldLabel(k)}</option>`).join('')}</select></label><label>${this.t('Минимум','Minimum','מינימום')} <input id="globalBarMin" type="number" step="any" value="${this.data.settings.barMin??0}"></label><label>${this.t('Максимум','Maximum','מקסימום')} <input id="globalBarMax" type="number" step="any" value="${this.data.settings.barMax??500}"></label></div><div class="help">${this.t('Один тип датчика для всех панелей; каждая панель использует собственную привязку. Отсутствующие датчики показывают пустую шкалу.','One sensor type for all panels; each panel uses its own mapped entity. Missing sensors show an empty bar.','אותו סוג מדד לכל הפאנלים; כל פאנל מציג את נתוני החיישן המשויך אליו. אם אין חיישן משויך, המחוון יישאר ריק.')}</div></div><div class="gradientSettings"><label><input type="checkbox" id="gradient" ${this.data.settings.gradient?'checked':''}>${this.t('Градиент по показаниям датчика','Sensor-based gradient','מדרג צבע לפי נתוני החיישן')}</label><div class="scopeControls"><label>${this.t('Показатель градиента','Gradient metric','מדד למדרג')} <select id="gradientField">${['power','voltage_in','voltage_out','current_in','current_out','temperature','energy','rssi'].map(k=>`<option value="${k}" ${this.data.settings.gradientField===k?'selected':''}>${this.fieldLabel(k)}</option>`).join('')}</select></label><label>${this.t('Цвет при минимуме','Low-value color','צבע לערך נמוך')} <input type="color" id="gradientColorLow" value="${/^#[0-9a-f]{6}$/i.test(this.data.settings.gradientColorLow||'')?this.data.settings.gradientColorLow:'#1e3a8a'}"></label><label>${this.t('Цвет при максимуме','High-value color','צבע לערך גבוה')} <input type="color" id="gradientColor" value="${/^#[0-9a-f]{6}$/i.test(this.data.settings.gradientColor||'')?this.data.settings.gradientColor:'#10b981'}"></label></div><div class="help">${this.t('Цвет плавно меняется от первого ко второму по значениям выбранного показателя среди панелей на связи.','Colors transition smoothly from the low-value color to the high-value color, using readings from online panels.','הצבע משתנה בהדרגה בין שני הצבעים לפי מדידות הפאנלים המחוברים בלבד.')}</div></div><div class="help">${this.t('Настройки применяются после нажатия OK.','Settings are saved when you press OK.','ההגדרות יחולו לאחר לחיצה על אישור.')}</div></div>`:''}
    ${this.editorOpen?`<section class="displaySettings summarySettings"><div class="sectionTitle">${this.t('Параметры статистики','Statistics metrics','מדדים לסטטיסטיקה')}</div><div class="help">${this.t('Здесь выбираются только показатели. Строки и панели выбираются непосредственно на Dashboard.','Choose metrics here; select strings and panels directly on the dashboard.','כאן בוחרים את המדדים בלבד. את הסטרינגים והפאנלים בוחרים ישירות בלוח הבקרה.')}</div><div class="fieldOptions">${['power','temperature','voltage_in','voltage_out','current_in','current_out','energy','rssi'].map(k=>`<label><input type="checkbox" data-summary-metric="${k}" ${(this.data.settings.summaryMetrics||[]).includes(k)?'checked':''}> ${this.fieldLabel(k)}</label>`).join('')}</div></section>`:''}

    ${this.editorOpen?'</aside>':''}
</section>
    <section class="detail">${selected?`<div class="details"><h2>${this.esc(selected.id)} ${this.replay?'<bdi class="roofStamp"></bdi>':''}</h2><div class="muted">${this.t('Строка','String','סטרינג')} ${this.esc(selected.string)} · ${this.esc(Object.keys(selected.entities||{}).length)} ${this.t('датчиков','sensors','חיישנים')}</div><div class="readings">${[['power',this.t('Мощность','Power','הספק'),'W'],['voltage_in',this.t('Напряжение вход','Input voltage','מתח כניסה'),'V'],['voltage_out',this.t('Напряжение выход','Output voltage','מתח יציאה'),'V'],['current_in',this.t('Ток вход','Input current','זרם כניסה'),'A'],['current_out',this.t('Ток выход','Output current','זרם יציאה'),'A'],['temperature',this.t('Температура','Temperature','טמפרטורה'),'°C'],['energy',this.t('Энергия','Energy','אנרגיה מצטברת'),'kWh'],['rssi','RSSI','dBm'],['node_serial',this.t('Серийный номер оптимизатора','Optimizer serial number','מספר סידורי של האופטימייזר'),' ']].filter(([key])=>selected.entities?.[key]).map(([key,label])=>{const entity=selected.entities[key];const unit=this.fieldUnit(key,selected);const textual=['timestamp','node_serial','gateway_address'].includes(key);const value=this.esc(textual?(this.val(selected,key)||'—'):this.fmt(this.num(selected,key))+(this.num(selected,key)===null?'':' '+unit));if(textual)return `<div class="reading"><span>${label}</span><b>${value}</b></div>`;return `<button type="button" class="reading panelReading" data-panel-history="${this.esc(entity)}" title="${this.t('Открыть график Home Assistant','Open Home Assistant graph','פתיחת גרף ב־Home Assistant')}"><span>${label}</span><b data-live="${key}" data-panel="${this.esc(selected.id)}" data-unit=" ${this.esc(unit)}">${value}</b></button>`;}).join('')||`<div class="muted">${this.t('Привяжите датчики панели','Map this panel’s sensors','יש לשייך חיישנים לפאנל')}</div>`}</div><div class="panelTrend">${this.panelTrendControls()}<div class="panelTrendTitle">${this.t('Тренд','Trend','מגמה')} · ${this.esc(this.trendRangeLabel())}</div><div id="panelTrendChart" class="panelTrendChart"></div><div class="panelTrendLegend">${this.panelTrendMetrics(selected).map(([key,label,unit])=>`<button type="button" class="trendLegendBtn ${this.panelTrendSelection.includes(key)?'active':''}" data-panel-trend="${key}" aria-pressed="${this.panelTrendSelection.includes(key)?'true':'false'}" style="--trend-color:${this.trendColor(key)}"><i></i><span>${this.esc(label)}</span><small>${this.esc(unit)}</small></button>`).join('')}</div></div></div></div>`:`<div class="muted">${this.t('Найдите панели Tigo или добавьте их вручную.','Discover Tigo panels or add them manually.','אפשר לאתר פאנלים של Tigo או להוסיף אותם ידנית.')}</div>`}</section></div>`;
    const q=s=>this.shadowRoot.querySelector(s);q('#dashboardHelp')&&(q('#dashboardHelp').ontoggle=e=>{this.dashboardHelpOpen=e.target.open;});q('#tigoDiscoverySource')&&(q('#tigoDiscoverySource').onchange=e=>{this.discoverySource=e.target.value;this.found=[];this.render();});q('#addWidgetGlobal')&&(q('#addWidgetGlobal').onclick=()=>this.openWidgetPicker('roof'));this.shadowRoot.querySelectorAll('[data-widget]').forEach(el=>el.onclick=()=>this.openWidgetPicker(el.dataset.widget));q('#editorToggle')&&(q('#editorToggle').onclick=()=>{if(this.busy)return;this._editorRoofReferenceWidth=this.shadowRoot.querySelector('#roof')?.getBoundingClientRect().width||1350;this.editorSnapshot={data:structuredClone(this.data),language:this.language,selected:this.selected};this.editorOpen=true;this.edit=true;this.settingsOpen=true;if(!this.displayTarget)this.displayTarget=this.selected||panels[0]?.id||'';this.render();});q('#editorSave')&&(q('#editorSave').onclick=()=>{void this.save();});q('#editorCancel')&&(q('#editorCancel').onclick=()=>this.cancelEditing());q('#summaryAll')&&(q('#summaryAll').onclick=()=>{this.summarySelection={strings:[],panels:[]};this.render();});this.shadowRoot.querySelectorAll('[data-summary-pick-string]').forEach(el=>el.onchange=()=>{const v=el.dataset.summaryPickString;const current=new Set(this.summarySelection.strings);el.checked?current.add(v):current.delete(v);this.summarySelection.strings=[...current];this.render();});this.shadowRoot.querySelectorAll('[data-summary-pick-panel]').forEach(el=>el.onchange=()=>{const v=el.dataset.summaryPickPanel;const current=new Set(this.summarySelection.panels);el.checked?current.add(v):current.delete(v);this.summarySelection.panels=[...current];this._panelPickerOpen=true;this.render();});this.bindPanelReadingHistory();this.bindPanelTrend();this.shadowRoot.querySelectorAll('[data-summary-metric]').forEach(el=>el.onchange=()=>{this.data.settings.summaryMetrics=[...this.shadowRoot.querySelectorAll('[data-summary-metric]:checked')].map(x=>x.dataset.summaryMetric);this.shadowRoot.querySelector('.summaryDetail')?.remove();this.shadowRoot.querySelector('.strings')?.insertAdjacentHTML('afterend',this.summaryDetail());});q('#displayScope')&&(q('#displayScope').onchange=e=>{this.displayScope=e.target.value;this.resetGroupSpacing();this.groupMoveMode=false;this.displayTarget=this.displayScope==='STRING'?strings[0]||'':this.displayScope==='PANEL'?this.selected||panels[0]?.id||'':'';if(this.displayScope==='GROUP'&&!(this.displayGroup||[]).length)this.displayGroup=[this.selected||panels[0]?.id].filter(Boolean);this.render();});q('#displayTarget')&&(q('#displayTarget').onchange=e=>{this.displayTarget=e.target.value;this.render();});q('#displayGroupAll')&&(q('#displayGroupAll').onclick=()=>{this.displayGroup=panels.map(p=>p.id);this.resetGroupSpacing();this.render();});q('#displayGroupClear')&&(q('#displayGroupClear').onclick=()=>{this.displayGroup=[];this.groupMoveMode=false;this.resetGroupSpacing();this.render();});q('#displayGroupMove')&&(q('#displayGroupMove').onclick=()=>{if(!this.displayGroup.length)return;this.groupMoveMode=!this.groupMoveMode;this.render();});q('#groupSpacing')&&(q('#groupSpacing').oninput=e=>{const v=Number(e.target.value);this.adjustGroupSpacing(v);q('#groupSpacingValue').textContent=(v>0?'+':'')+v+' px';});for(const [key,field,label,suffix] of [['width','markerWidth','widthValue',' px'],['height','markerHeight','heightValue',' px'],['rotation','markerRotation','rotationValue','°']]){const input=q('#'+field);if(input)input.oninput=e=>{const v=key==='rotation'?this.normalizeRotation(e.target.value):Number(e.target.value);this.applyStyle(key,v);q('#'+label).textContent=v+suffix;this.renderMarkersOnly();};}q('#markerLayout')&&(q('#markerLayout').onchange=e=>{this.applyStyle('layout',e.target.value);this.renderMarkersOnly();});this.shadowRoot.querySelectorAll('[data-marker-field]').forEach(el=>el.onchange=()=>{this.data.settings.markerFields=[...this.shadowRoot.querySelectorAll('[data-marker-field]:checked')].map(x=>x.dataset.markerField);this.carouselIndex=0;this.render();});q('#globalBarField')&&(q('#globalBarField').onchange=e=>{this.data.settings.barField=e.target.value;this.render();});for(const [id,key] of [['globalBarMin','barMin'],['globalBarMax','barMax']]){q('#'+id)&&(q('#'+id).onchange=e=>{const v=Number(e.target.value),other=Number(this.data.settings[key==='barMin'?'barMax':'barMin']);if(!Number.isFinite(v)||Math.abs(v)>1e9||(key==='barMin'?v>=other:v<=other)){this.message=this.t('Максимум должен быть больше минимума','Maximum must exceed minimum','הערך המרבי חייב להיות גדול מהערך המזערי');this.render();return;}this.data.settings[key]=v;this.updateBars();});}q('#rotateFields')&&(q('#rotateFields').onchange=e=>{this.data.settings.rotateFields=e.target.checked;this.render();});q('#rotateThreshold')&&(q('#rotateThreshold').onchange=e=>{this.data.settings.rotateThreshold=Number(e.target.value);this.carouselIndex=0;this.render();});q('#rotateSeconds')&&(q('#rotateSeconds').onchange=e=>{this.data.settings.rotateSeconds=Math.max(1,Math.min(120,Number(e.target.value)||4));this.startRotation();});q('#showPanelNames')&&(q('#showPanelNames').onchange=e=>{this.data.settings.showPanelNames=e.target.checked;this.shadowRoot.querySelectorAll('.markerName').forEach(n=>n.hidden=!e.target.checked);this.fitMarkerText();});q('#gradient')&&(q('#gradient').onchange=e=>{this.data.settings.gradient=e.target.checked;this.updateMarkers();});q('#gradientField')&&(q('#gradientField').onchange=e=>{this.data.settings.gradientField=e.target.value;this.updateMarkers();});q('#gradientColorLow')&&(q('#gradientColorLow').oninput=e=>{this.data.settings.gradientColorLow=e.target.value;this.updateMarkers();});q('#gradientColor')&&(q('#gradientColor').oninput=e=>{this.data.settings.gradientColor=e.target.value;this.updateMarkers();});q('#zoomOut').onclick=()=>this.setRoofZoom(this.roofZoom-10);q('#zoomIn').onclick=()=>this.setRoofZoom(this.roofZoom+10);q('#zoomFit').onclick=()=>{this.roofZoom=100;this.fitRoofGeometry();const z=q('#zoomPercent');if(z)z.value=100;const v=q('.roofViewport');if(v){v.scrollLeft=0;v.scrollTop=0;}};q('#zoomPercent').onchange=e=>{this.setRoofZoom(Number(e.target.value)||100);e.target.value=this.roofZoom;};q('#mobileCompact')&&(q('#mobileCompact').onchange=e=>{this.data.settings.mobileCompact=e.target.checked;this.updateMobileScale();});this.setupZoom();q('#roof img')?.addEventListener('load',()=>this.fitRoofGeometry(),{once:true});this.fitRoofGeometry();this.fitMarkerText();q('#discover').onclick=()=>this.discover();q('#addfound').onclick=()=>this.addFound();q('#add').onclick=()=>this.addPanel();q('#language').onchange=e=>{this.language=e.target.value;this.render();};q('#upload').onchange=e=>this.upload(e.target.files[0]);q('#mapping')&&(q('#mapping').onclick=()=>this.editMapping());q('#remove')&&(q('#remove').onclick=()=>{if(confirm(this.t('Удалить панель?','Remove panel?','למחוק את הפאנל?'))){this.data.panels=this.data.panels.filter(p=>p.id!==this.selected);this.selected=this.data.panels[0]?.id||null;this.render();this.save();}});
    this.shadowRoot.querySelectorAll('[data-select]').forEach(el=>el.onclick=()=>this.select(el.dataset.select));this.shadowRoot.querySelectorAll('[data-filter]').forEach(el=>{el.onclick=()=>{const v=el.dataset.filter;if(v==='ALL'){this.summarySelection={strings:[],panels:[]};this.filter='ALL';}else{const chosen=new Set(this.summarySelection.strings);chosen.has(v)?chosen.delete(v):chosen.add(v);this.summarySelection.strings=[...chosen];this.filter=this.summarySelection.strings.length===1?this.summarySelection.strings[0]:'ALL';}this.render();};el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();el.click();}};});this.shadowRoot.querySelectorAll('.marker').forEach(el=>{el.onclick=()=>{if(!this.drag)this.select(el.dataset.id);};el.onpointerdown=e=>{if(!e.target.closest('.resizeHandle,.rotateHandle'))this.startDrag(e,el);};el.querySelector('.resizeHandle')?.addEventListener('pointerdown',e=>this.startResize(e,el));el.querySelector('.rotateHandle')?.addEventListener('pointerdown',e=>this.startRotate(e,el));});this.bindPanelControls();this.bindRoofGroupSelection();this.bindRoofTime();this.updateEditSelectionHighlights();this.fitMarkerText();this.updateBars();this.startRotation();
  }
  startDrag(e,el){if(!this.edit)return;e.preventDefault();const roof=this.shadowRoot.querySelector('#roof'),p=this.data.panels.find(p=>p.id===el.dataset.id);if(!p)return;el.setPointerCapture(e.pointerId);let moved=false;const move=ev=>{moved=true;const r=roof.getBoundingClientRect();p.x=Math.round(Math.max(2,Math.min(98,(ev.clientX-r.left)/r.width*100))*100)/100;p.y=Math.round(Math.max(3,Math.min(97,(ev.clientY-r.top)/r.height*100))*100)/100;el.style.left=p.x+'%';el.style.top=p.y+'%';};const end=()=>{el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',end);el.removeEventListener('pointercancel',end);if(!moved)this.selected=p.id;this.drag=null;this.render();};el.addEventListener('pointermove',move);el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);this.drag=p.id;}
}
if(!customElements.get(TIGO_PANEL_TAG))customElements.define(TIGO_PANEL_TAG,TigoSolarPanel);
for(const legacyTag of ['tigo-solar-panel','tigo-solar-panel-v2-23-10','tigo-solar-panel-v2-23-11','tigo-solar-panel-v2-23-12','tigo-solar-panel-v2-23-13','tigo-solar-panel-v2-23-14','tigo-solar-panel-v2-23-15','tigo-solar-panel-v2-23-16','tigo-solar-panel-v2-23-17','tigo-solar-panel-v2-23-18','tigo-solar-panel-v2-23-19','tigo-solar-panel-v2-23-20','tigo-solar-panel-v2-23-21','tigo-solar-panel-v2-23-22','tigo-solar-panel-v2-23-23','tigo-solar-panel-v2-23-24','tigo-solar-panel-v2-23-25','tigo-solar-panel-v2-23-26','tigo-solar-panel-v2-23-27','tigo-solar-panel-v2-23-28','tigo-solar-panel-v2-23-29','tigo-solar-panel-v2-23-30','tigo-solar-panel-v2-23-31','tigo-solar-panel-v2-23-32','tigo-solar-panel-v2-23-33','tigo-solar-panel-v2-23-34','tigo-solar-panel-v2-23-35','tigo-solar-panel-v2-23-36','tigo-solar-panel-v2-23-37','tigo-solar-panel-v2-23-38','tigo-solar-panel-v2-23-39','tigo-solar-panel-v2-23-40','tigo-solar-panel-v2-23-41','tigo-solar-panel-v2-23-42','tigo-solar-panel-v2-23-43','tigo-solar-panel-v2-23-44','tigo-solar-panel-v2-23-45','tigo-solar-panel-v2-23-48','tigo-solar-panel-v2-23-49','tigo-solar-panel-v2-23-50','tigo-solar-panel-v2-23-51','tigo-solar-panel-v2-23-52','tigo-solar-panel-v2-23-53','tigo-solar-panel-v2-23-54','tigo-solar-panel-v2-23-55']){
  if(!customElements.get(legacyTag))customElements.define(legacyTag,class extends TigoSolarPanel{});
}

// Optional independent Lovelace cards, backed by the same Tigo integration and settings.
class TigoSolarCard extends TigoSolarPanel {
  constructor(){super();this.cardConfig={view:'roof',size:100};this._cardResizeObserver=null;}
  connectedCallback(){
    super.connectedCallback();
    if(typeof ResizeObserver!=='undefined'&&!this._cardResizeObserver){
      this._cardResizeObserver=new ResizeObserver(()=>{if(this.shadowRoot.querySelector('.roofViewport'))this.fitRoofGeometry();});
      this._cardResizeObserver.observe(this);
    }
  }
  disconnectedCallback(){super.disconnectedCallback();this._cardResizeObserver?.disconnect();this._cardResizeObserver=null;}
  setConfig(config){
    const view=config.view||'roof';
    if(!['all','roof','roof-wide','stats','detail','strings'].includes(view))throw new Error('Invalid Tigo card view');
    // Migrate existing grid configuration. The size slider controls the card's
    // OUTER grid dimensions; roofZoom is independent and always starts at 100%.
    const legacy=config.size===undefined&&config.columns!==undefined;
    const size=legacy?Math.round(Number(config.columns)/12*200):Number(config.size??100);
    this.cardConfig={...config,view,size:Math.max(50,Math.min(200,Number.isFinite(size)?size:100))};
    this.cardConfig.height=Math.round((view==='roof-wide'?660:320)*this.cardConfig.size/100);
    this.viewMode=view==='roof-wide'?'roof':view;
    this.roofZoom=100;
    if(config.panel)this.selected=config.panel;
    if(config.string)this.filter=config.string;
    if(this.loaded){this.render();if(['all','detail'].includes(this.viewMode))this.loadPanelTrend();}
  }
  static getConfigElement(){return document.createElement('tigo-solar-card-editor');}
  static getStubConfig(){return {view:'roof',size:100};}
  getGridOptions(){
    const scale=this.cardConfig.size/100;
    const wide=this.cardConfig.view==='roof-wide'||this.cardConfig.view==='all';
    return {columns:wide?12:Math.max(2,Math.min(12,Math.round(6*scale))),rows:this.cardConfig.view==='all'?12:(wide?Math.max(6,Math.min(12,Math.round(8*scale))):Math.max(2,Math.min(12,Math.round(5*scale)))),min_columns:wide?12:2,min_rows:this.cardConfig.view==='all'?8:(wide?6:2)};
  }
  getCardSize(){return this.getGridOptions().rows;}
}
class TigoSolarCardEditor extends HTMLElement {
  constructor(){super();this.attachShadow({mode:'open'});this._config={view:'roof',size:100};}
  set hass(value){const old=this._hass?.language;this._hass=value;if(old!==value?.language&&this.shadowRoot.querySelector('#view'))this.render();}
  setConfig(config){
    const legacy=config.size===undefined&&config.columns!==undefined;
    const size=legacy?Math.round(Number(config.columns)/12*200):Number(config.size??100);
    this._config={...config,view:config.view||'roof',size:Math.max(50,Math.min(200,size||100))};
    this.render();
  }
  render(){
    const c=this._config;
    const language=String(this._hass?.language||'en').split('-')[0];
    const t=(ru,en,he)=>language==='ru'?ru:language==='he'?he:en;
    const labels={all:t('Весь Tigo Solar','Entire Tigo Solar','כל Tigo Solar'),roof:t('Карта крыши','Roof layout','מפת הגג'),'roof-wide':t('Карта крыши — на всю ширину','Full-width roof layout','מפת הגג ברוחב מלא'),stats:t('Общая статистика','Overall statistics','סטטיסטיקה כללית'),detail:t('Параметры панели','Panel details','פרטי פאנל'),strings:t('Строки','Strings','סטרינגים')};
    this.shadowRoot.innerHTML=`<style>
      :host{display:block;font:14px var(--paper-font-body1_-_font-family,Arial);color:var(--primary-text-color);direction:${language==='he'?'rtl':'ltr'}}
      label{display:flex;flex-direction:column;gap:9px;margin-bottom:20px}
      select{width:100%;padding:10px;border:1px solid var(--divider-color,#aaa);border-radius:8px;background:var(--card-background-color,#fff);color:var(--primary-text-color)}
      .sizeRow{display:flex;align-items:center;gap:14px}.sizeRow input{flex:1;min-width:0;accent-color:var(--primary-color,#03a9f4)}
      output{min-width:52px;font-weight:700;font-variant-numeric:tabular-nums}
      p{font-size:12px;line-height:1.5;color:var(--secondary-text-color,#666)}
    </style>
    <p>Tigo Solar Dashboard · v${TIGO_FRONTEND_VERSION}</p>
    <label>${t('Раздел','View','תצוגה')}<select id="view">${Object.keys(labels).map(v=>`<option value="${v}" ${v===c.view?'selected':''}>${labels[v]}</option>`).join('')}</select></label>
    <label>${t('Размер всего виджета','Widget size','גודל הכרטיס')}<div class="sizeRow"><input id="size" type="range" min="50" max="200" step="10" value="${c.size}"><output id="percent">${c.size}%</output></div></label>
    <p>${t('Ползунок изменяет ширину и высоту всей карточки, а не масштаб фото. В Sections размер ограничен доступными колонками; в других раскладках ширину определяет Home Assistant.','The slider changes the width and height of the whole card, not the photo zoom. In Sections, size is limited by available columns; other layouts are sized by Home Assistant.','המחוון משנה את רוחב וגובה הכרטיס כולו, לא את תקריב התמונה. בתצוגת Sections הגודל מוגבל לפי העמודות הזמינות; בפריסות אחרות Home Assistant קובע את הרוחב.')}</p>`;
    const notify=()=>this.dispatchEvent(new CustomEvent('config-changed',{detail:{config:{...this._config}},bubbles:true,composed:true}));
    this.shadowRoot.querySelector('#view').addEventListener('change',e=>{this._config.view=e.target.value;notify();});
    this.shadowRoot.querySelector('#size').addEventListener('input',e=>{
      this._config.size=Number(e.target.value);this.shadowRoot.querySelector('#percent').textContent=e.target.value+'%';notify();
    });
  }
}
class TigoSolarDashboardCard extends TigoSolarCard {
  constructor(){super();this.cardConfig={view:'all',size:200};this.viewMode='all';}
  setConfig(config){super.setConfig({...config,view:'all',size:200});}
  static getStubConfig(){return {};}
  getGridOptions(){return {columns:12,rows:12,min_columns:12,min_rows:8};}
  getCardSize(){return 12;}
}
class TigoSolarWideRoofCard extends TigoSolarCard {
  constructor(){super();this.cardConfig={view:'roof-wide',size:100};this.viewMode='roof';}
  setConfig(config){super.setConfig({...config,view:'roof-wide'});}
  static getStubConfig(){return {view:'roof-wide',size:100};}
}
if(!customElements.get('tigo-solar-dashboard-card'))customElements.define('tigo-solar-dashboard-card',TigoSolarDashboardCard);
if(!customElements.get('tigo-solar-roof-wide'))customElements.define('tigo-solar-roof-wide',TigoSolarWideRoofCard);
if(!customElements.get('tigo-solar-card-editor'))customElements.define('tigo-solar-card-editor',TigoSolarCardEditor);
if(!customElements.get('tigo-solar-card'))customElements.define('tigo-solar-card',TigoSolarCard);
window.customCards=window.customCards||[];
if(!window.customCards.some(c=>c.type==='tigo-solar-card'))window.customCards.push({type:'tigo-solar-card',name:'Tigo Solar',description:'Tigo roof, statistics, panel detail or strings card'});
if(!window.customCards.some(c=>c.type==='tigo-solar-roof-wide'))window.customCards.push({type:'tigo-solar-roof-wide',name:'Tigo Solar — Full-width Roof',description:'Full-width roof map with proportional panel markers'});
