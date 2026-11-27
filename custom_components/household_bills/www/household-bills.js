const escapeBills = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const euroBills = cents => new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(cents / 100);
function printerCharge(payer,cents){
  return payer+' pays '+euroBills(cents)+' for printer use';
}
function localBillsDate() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}
function billKey(){
  return crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), x=>x.toString(16).padStart(2,'0')).join('');
}
const billsLabelGroups = {
  "Headings": {
    "title": "Household bills",
    "total": "Total after credits",
    "payers": "Who owes what",
    "categories": "Categories",
    "entries": "Entries",
    "months": "Months"
  },
  "Navigation and buttons": {
    "month": "Month",
    "year": "Year",
    "add_bill": "Add bill or credit",
    "settings": "Household settings",
    "refresh": "Refresh"
  },
  "Re-turn": {
    "wallet": "Re-turn balance",
    "opening": "Carried in",
    "added": "Added",
    "spent": "Spent",
    "refund": "Add refund",
    "spend": "Record spending",
    "transactions": "Transactions"
  }
};
const billsDefaultLabels = Object.assign({}, ...Object.values(billsLabelGroups));

const defaultOrder=['title','period','total','actions','payers','categories','wallet','list'];
function orderedSections(value){
  const valid=Array.isArray(value)?value.filter(key=>defaultOrder.includes(key)):[];
  return [...new Set([...valid,...defaultOrder])];
}

class HouseholdBillsEditor extends HTMLElement {
  constructor(){
    super();
    this.root=this.attachShadow({mode:'open'});
    this.root.innerHTML=`<style>
      label{display:grid;gap:4px;margin:12px 0;color:var(--secondary-text-color)}
      input{box-sizing:border-box;width:100%;font:inherit;padding:10px;border-radius:8px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color)}
      summary{cursor:pointer;font-weight:600;padding:10px 0}
      .order-row{display:flex;align-items:center;gap:6px;margin:6px 0}
      .order-row span{flex:1}.order-row button{font:inherit;color:inherit;background:var(--secondary-background-color);border:1px solid var(--divider-color);border-radius:6px;padding:4px 10px;cursor:pointer}
      .order-row button:disabled{opacity:.35}
    </style><details><summary>Section order</summary><div data-order></div></details>`+Object.entries(billsLabelGroups).map(([group,fields],index)=>
      `<details ${index===0?'open':''}><summary>${group}</summary>${Object.entries(fields).map(([key,label])=>
        `<label>${key==='title'?'Card title':label}<input data-key="${key}" placeholder="${label}"></label>`).join('')}</details>`
    ).join('');
    this.root.addEventListener('click',event=>{
      const button=event.target.closest('[data-step]');
      if(!button)return;
      const order=orderedSections(this.config.section_order);
      const from=order.indexOf(button.dataset.section), to=from+Number(button.dataset.step);
      if(from<0 || to<0 || to>=order.length)return;
      [order[from],order[to]]=[order[to],order[from]];
      this.emitConfig({...this.config,section_order:order});
    });
    this.root.addEventListener('input',event=>{
      const key=event.target.dataset.key;
      if(!key)return;
      const config={...this.config};
      const target=key==='title'?config:{...config.labels};
      if(event.target.value.trim())target[key]=event.target.value;
      else delete target[key];
      if(key!=='title'){
        if(Object.keys(target).length)config.labels=target;
        else delete config.labels;
      }
      this.emitConfig(config);
    });
  }
  emitConfig(config){
    this.setConfig(config);
    this.dispatchEvent(new CustomEvent('config-changed',{detail:{config},bubbles:true,composed:true}));
  }
  setConfig(config){
    this.config=config;
    const order=orderedSections(config.section_order);
    const names={period:'Month / Year navigation',actions:'Action buttons',list:'Entries / Months list'};
    this.root.querySelector('[data-order]').innerHTML=order.map((key,i)=>{
      const base=names[key] || billsDefaultLabels[key];
      const custom=key==='title'?config.title:config.labels?.[key];
      const label=escapeBills(custom && custom!==base?custom+' ('+base+')':base);
      const move=(step,direction,disabled)=>`<button type="button" data-section="${key}" data-step="${step}" aria-label="Move ${label} ${direction}" ${disabled?'disabled':''}>${step<0?'↑':'↓'}</button>`;
      return `<div class="order-row"><span>${label}</span>${move(-1,'up',i===0)}${move(1,'down',i===order.length-1)}</div>`;
    }).join('');
    for(const input of this.root.querySelectorAll('[data-key]')){
      const key=input.dataset.key;
      const value=(key==='title'?config.title:config.labels?.[key]) ?? '';
      if(input.value!==value)input.value=value;
    }
  }
}
if(!customElements.get('household-bills-editor'))customElements.define('household-bills-editor',HouseholdBillsEditor);

class HouseholdBillsCard extends HTMLElement {
  static getConfigElement(){return document.createElement('household-bills-editor');}
  static getStubConfig(){ return {}; }
  constructor(){
    super();
    this.root = this.attachShadow({mode:'open'});
    this.period = localBillsDate().slice(0,7);
    this.view = 'month';
    this.root.addEventListener('click',e=>this.clickAction(e));
    this.root.addEventListener('input', () => this.updatePreview());
    this.root.addEventListener('submit',e=>this.save(e));
    this.root.addEventListener('change',e=>{
      if(e.target.name==='category' && e.target.value==='Re-turn'){
        if(this.mode==='new'){
          const form=e.target.form;
          this.walletDraft={date:form.elements.date.value,note:form.elements.note.value,cents:Math.round(Number(form.elements.amount.value)*100)};
          this.mode='wallet-add';this.render();return;
        }
        e.target.form.elements.kind.value='Credit';
      }
      if(e.target.name==='category')e.target.form.querySelector('[data-custom-category]').hidden=e.target.value!=='Other';
      this.updatePreview();
      if(e.target.name==='period' && e.target.value && e.target.validity.valid){
        this.period = this.view==='year' ? e.target.value.padStart(4,'0')+this.period.slice(4) : e.target.value;
        this.render();
      }
    });
  }
  label(key){return escapeBills(this.labels?.[key]?.trim?.() || billsDefaultLabels[key]);}
  setConfig(config){this.order=orderedSections(config.section_order);this.labels=config.labels;this.titleText=config.title || 'Household bills';this.render();}
  set hass(value){
    const changed=this.ha?.connection!==value.connection;
    this.ha=value;
    if(changed)this.load();
  }
  async load(){
    try{this.data=await this.ha.callWS({type:'household_bills/get'});this.error='';}
    catch(e){this.error=e.message || 'Could not load the ledger.';}
    this.render();
  }
  summary(title,amounts,details=new Map()){
    return '<section><h3>'+title+'</h3>'+Array.from(amounts,([name,cents])=>
      '<div class="summary-row"><span>'+escapeBills(name)+'</span><strong>'+euroBills(cents)+'</strong>'+
      (details.get(name)||[]).map(line=>'<small>'+escapeBills(line)+'</small>').join('')+'</div>'
    ).join('')+'</section>';
  }
  billTypes(includeRemoved=false){
    const removed=new Map(Object.entries(this.data.removed_types || {}));
    const keys=new Set(['Electricity','Internet','Waste','Printers','Server','Other','Re-turn',
      ...removed.keys(),...Object.keys(this.data.bill_types || {}),...Object.values(this.data.bills).map(b=>b.category)]);
    const labels=new Map(Object.entries(this.data.bill_types || {}));
    return new Map([...keys].filter(key=>includeRemoved || !removed.has(key)).map(key=>[key,labels.get(key) || removed.get(key) || key]));
  }
  typeRow(key,label){
    return `<div class="type-row"><label>Bill type name<input required maxlength="80" data-type-key="${escapeBills(key)}" value="${escapeBills(label)}"></label><button type="button" data-action="remove-type" aria-label="Remove ${escapeBills(label || 'bill type')}">Remove</button></div>`;
  }
  overview(){
    const types=this.billTypes(true);
    const prefix=this.view==='month'?this.period:this.period.slice(0,4);
    const entries=Object.entries(this.data.bills).filter(([,b])=>b.date.startsWith(prefix)).sort((a,b)=>b[1].date.localeCompare(a[1].date));
    const categories=new Map(), payers=new Map();
    const printerPayers=new Map();
    let total=0;
    for(const [,b] of entries){
      total+=b.cents;
      if(b.category==='Electricity' && b.printer_cents){
        printerPayers.set(b.printer_payer,(printerPayers.get(b.printer_payer)||0)+b.printer_cents);
      }
      categories.set(b.category,(categories.get(b.category)||0)+b.cents);
      for(const [n,v] of Object.entries(b.amounts))payers.set(n,(payers.get(n)||0)+v);
    }
    const monthView=this.view==='month';
    const unit=monthView?'month':'year';
    const tabs=['month','year'].map(view=>
      `<button data-action="${view}" aria-pressed="${view===this.view}">${this.label(view)}</button>`
    ).join('');
    const arrow=(action,label,icon)=>`<button class="arrow" data-action="${action}" aria-label="${label} ${unit}" title="${label} ${unit}"><ha-icon icon="mdi:chevron-${icon}" aria-hidden="true"></ha-icon></button>`;
    const sections={title:'<h2>'+escapeBills(this.titleText || 'Household bills')+'</h2>'};
    sections.period=`<nav class="period-bar" aria-label="Billing period"><div class="tabs">${tabs}</div>
      <div class="stepper">${arrow('prev','Previous','left')}
        <input aria-label="Select ${unit}" name="period" type="${monthView?'month':'number'}" min="${monthView?'0001-01':'1'}" max="${monthView?'9999-12':'9999'}" value="${escapeBills(prefix)}">
        ${arrow('next','Next','right')}</div></nav>`;
    sections.total='<div class="total"><span>'+this.label('total')+'</span><b>'+euroBills(total)+'</b></div>';
    sections.actions='<nav><button class="primary" data-action="new">'+this.label('add_bill')+'</button><button data-action="settings">'+this.label('settings')+'</button><button data-action="refresh">'+this.label('refresh')+'</button></nav>';
    if(entries.length){
      sections.payers=this.summary(this.label('payers'),payers);
      const details=new Map();
      if(printerPayers.size){
        const lines=Array.from(printerPayers,([name,cents])=>printerCharge(name,cents));
        const printerTotal=[...printerPayers.values()].reduce((sum,cents)=>sum+cents,0);
        lines.push('Left to split: '+euroBills(categories.get('Electricity')-printerTotal));
        details.set(types.get('Electricity'),lines);
      }
      sections.categories=this.summary(this.label('categories'),Array.from(categories,([key,value])=>[types.get(key),value]),details);
    }
    sections.wallet=this.walletOverview(prefix);
    if(!entries.length)sections.list='<p>No bills for this period.</p>';
    else if(this.view==='year'){
      const months=new Map();
      for(const [,b] of entries){const m=b.date.slice(0,7);months.set(m,(months.get(m)||0)+b.cents);}
      sections.list='<h3>'+this.label('months')+'</h3>'+Array.from(months,([m,v])=>'<button class="entry" data-action="open-month" data-id="'+escapeBills(m)+'">'+m+'<strong>'+euroBills(v)+'</strong></button>').join('');
    }
    else sections.list='<h3>'+this.label('entries')+'</h3>'+entries.map(([id,b])=>'<button class="entry" data-action="edit" data-id="'+escapeBills(id)+'"><span>'+escapeBills(b.name || types.get(b.category))+(b.printer_cents?'<small>'+escapeBills(printerCharge(b.printer_payer,b.printer_cents))+'</small><small>Left to split: '+euroBills(b.cents-b.printer_cents)+'</small>':'')+'<small>'+escapeBills(b.date)+' '+escapeBills(b.note)+'</small></span><strong>'+euroBills(b.cents)+'</strong></button>').join('');
    const output=[];
    const order=this.order || defaultOrder;
    for(let i=0;i<order.length;i++){
      const key=order[i];
      if(!sections[key])continue;
      if(key==='payers'||key==='categories'){
        let panels=sections[key];
        if(['payers','categories'].includes(order[i+1]))panels+=sections[order[++i]];
        output.push('<div class="columns">'+panels+'</div>');
      }else output.push(sections[key]);
    }
    return output.join('');
  }
  walletOverview(prefix){
    const transactions=Object.entries(this.data.wallet || {});
    let opening=0, added=0, spent=0;
    const rows=[];
    for(const [id,tx] of transactions){
      const period=tx.date.slice(0,prefix.length);
      if(period<prefix)opening+=tx.cents;
      if(period!==prefix)continue;
      if(tx.cents>0)added+=tx.cents;else spent-=tx.cents;
      rows.push([id,tx]);
    }
    rows.sort((a,b)=>b[1].date.localeCompare(a[1].date));
    return `<section class="wallet"><div class="line"><h3>${this.label('wallet')}</h3><strong>${euroBills(opening+added-spent)}</strong></div>
      <small>${this.label('opening')} ${euroBills(opening)} · ${this.label('added')} ${euroBills(added)} · ${this.label('spent')} ${euroBills(spent)}</small>
      <nav><button data-action="wallet-add">+ ${this.label('refund')}</button><button data-action="wallet-spend">− ${this.label('spend')}</button></nav>
      ${rows.length?`<details><summary>${this.label('transactions')} (${rows.length})</summary>${rows.map(([id,tx])=>`<button class="entry" data-action="wallet-edit" data-id="${escapeBills(id)}"><span>${escapeBills(tx.note || (tx.cents>0?'Bottle refund':'Spending'))}<small>${escapeBills(tx.date)}</small></span><strong>${tx.cents>0?'+':''}${euroBills(tx.cents)}</strong></button>`).join('')}</details>`:''}</section>`;
  }
  walletForm(){
    const tx=this.data.wallet?.[this.key] || this.walletDraft;
    const spend=this.mode==='wallet-spend'||(this.mode==='wallet-edit' && tx?.cents<0);
    const date=tx?.date || (this.period===localBillsDate().slice(0,7)?localBillsDate():this.period+'-01');
    return `<form><h3>Re-turn · ${this.label(spend?'spend':'refund')}</h3>
      <label>Amount (€)<input required name="amount" type="number" min="0.01" max="100000000" step="0.01" value="${tx?.cents?(Math.abs(tx.cents)/100).toFixed(2):''}"></label>
      <label>Date<input required type="date" name="date" value="${escapeBills(date)}"></label>
      <label>Comment<input name="note" maxlength="2000" placeholder="${spend?'What did you use it for?':'Bottle return'}" value="${escapeBills(tx?.note)}"></label>
      <nav><button type="submit" class="primary">Save</button><button type="button" data-action="cancel">Cancel</button>
      ${this.mode==='wallet-edit'?'<button type="button" data-action="wallet-delete">Delete</button>':''}</nav></form>`;
  }
  payerRow(name='', people=1){
    return `<div class="payer-row"><label>Payer name<input required maxlength="80" data-name value="${escapeBills(name)}"></label>
      <label>People covered<input required type="number" min="1" max="1000" data-count value="${people}"></label>
      <button type="button" data-action="drop-payer" aria-label="Remove payer">Remove</button></div>`;
  }
  form(){
    if(this.mode?.startsWith('wallet-'))return this.walletForm();
    const settings=this.mode==='settings', bill=this.data.bills[this.key];
    const defaults=this.data.weights;
    let fields;
    if(settings){
      const total=Object.values(defaults).reduce((a,b)=>a+b,0);
      fields=`<label>People living here<input name="residents" type="number" min="1" max="50000" required value="${total}"></label>
        <p>Count each resident once. A payer who covers themselves and their partner covers 2 people.</p>
        <div data-payers>${Object.entries(defaults).map(([n,w])=>this.payerRow(n,w)).join('')}</div>
        <button type="button" data-action="add-payer">Add payer</button>
        <h3>Bill types</h3><div data-types>${Array.from(this.billTypes(),([key,label])=>this.typeRow(key,label)).join('')}</div>
        <button type="button" data-action="add-type">Add bill type</button>`;
    }else{
      const split=bill?.weights || defaults;
      const names=[...new Set([...Object.keys(defaults),...Object.keys(split),...(bill?.printer_payer?[bill.printer_payer]:[])])];
      const date=bill?.date || (this.period===localBillsDate().slice(0,7)?localBillsDate():this.period+'-01');
      const categories=this.billTypes();
      if(bill && !categories.has(bill.category))categories.set(bill.category,this.billTypes(true).get(bill.category));
      fields=`<label>Bill type<select required name="category"><option value="">Choose bill type</option>${Array.from(categories,([key,label])=>`<option value="${escapeBills(key)}" ${key===bill?.category?'selected':''}>${escapeBills(label)}</option>`).join('')}</select></label>
        <label>Bill name (optional)<input name="billName" maxlength="80" value="${escapeBills(bill?.name || '')}" placeholder="e.g. November electricity"></label>
        <label data-custom-category ${bill?.category==='Other'?'':'hidden'}>Other bill type (optional)<input name="customCategory" maxlength="80"></label>
        <label>Amount (€)<input required type="number" min="0.01" max="100000000" step="0.01" name="amount" value="${bill?(Math.abs(bill.cents)/100).toFixed(2):''}"></label>
        <label>Date<input required type="date" name="date" value="${escapeBills(date)}"></label>
        <label>Entry type<select name="kind"><option>Bill</option><option ${bill?.cents<0?'selected':''}>Credit</option></select></label>
        <fieldset data-printer><legend>3D printer electricity</legend>
          <label>Printer cost already included in this bill (€)<input name="printer" type="number" min="0" step="0.01" placeholder="0.00" value="${bill?.printer_cents?(bill.printer_cents/100).toFixed(2):''}"></label>
          <label>Who pays for the printer?<select name="printerPayer"><option value="">Choose payer</option>${names.map(n=>`<option ${n===bill?.printer_payer?'selected':''}>${escapeBills(n)}</option>`).join('')}</select></label>
        </fieldset>
        <label>Comment<input name="note" maxlength="2000" value="${escapeBills(bill?.note||'')}"></label>
        <h3>Split this entry</h3><p>Use the household split, or leave someone out by setting their count to 0.</p>
        ${names.map(n=>`<label>${escapeBills(n)} · people covered<input data-payer="${escapeBills(n)}" type="number" min="0" max="1000" required value="${Object.hasOwn(split,n)?split[n]:0}"></label>`).join('')}`;
    }
    return `<form><h3>${settings?this.label('settings'):bill?'Edit entry':'New entry'}</h3>${fields}
      <div data-preview aria-live="polite"></div><nav><button class="primary" type="submit">Save</button>
      <button type="button" data-action="cancel">Cancel</button>${bill&&!settings?'<button type="button" data-action="remove">Delete</button>':''}</nav></form>`;
  }
  updatePreview(){
    const form=this.root.querySelector('form');
    if(!form || this.mode?.startsWith('wallet-'))return;
    const preview=form.querySelector('[data-preview]');
    if(this.mode==='settings'){
      const covered=[...form.querySelectorAll('[data-count]')].reduce((sum,i)=>sum+Number(i.value),0);
      preview.textContent=covered+' of '+form.elements.residents.value+' residents covered';
      return;
    }
    const shares=[...form.querySelectorAll('[data-payer]')].map(i=>({name:i.dataset.payer,w:Number(i.value)})).filter(p=>p.w>0);
    const elements=form.elements;
    const enabled=elements.category.value==='Electricity' && elements.kind.value==='Bill';
    const group=form.querySelector('[data-printer]');
    group.hidden=group.disabled=!enabled;
    const gross=Math.round(Number(elements.amount.value)*100);
    const printer=enabled?Math.round(Number(elements.printer.value)*100):0;
    elements.printer.max=elements.amount.value || '100000000';
    elements.printerPayer.required=enabled && printer>0;
    const cents=gross-printer;
    const total=shares.reduce((sum,p)=>sum+p.w,0);
    if(!total||!gross||!elements.amount.validity.valid||(enabled && (!elements.printer.validity.valid || !elements.printerPayer.validity.valid))){preview.textContent='';return;}
    for(const p of shares){
      p.cents=Math.floor(cents*p.w/total);
      p.remainder=cents*p.w%total;
    }
    const leftover=cents-shares.reduce((sum,p)=>sum+p.cents,0);
    for(const p of [...shares].sort((a,b)=>b.remainder-a.remainder).slice(0,leftover))p.cents++;
    const sign=form.elements.kind.value==='Credit'?-1:1;
    const amounts=new Map(shares.map(p=>[p.name,sign*p.cents]));
    if(printer){
      const owner=elements.printerPayer.value;
      amounts.set(owner,(amounts.get(owner)||0)+printer);
    }
    preview.innerHTML=(printer?'<p>Shared electricity: '+euroBills(cents)+' · Printer: '+euroBills(printer)+'</p>':'')+this.summary('Split preview',amounts);
  }
  render(){
    if(!this.root)return;
    this.root.innerHTML=`<style>:host{display:block}ha-card{display:block;padding:18px;color:var(--primary-text-color)}h2,h3{margin:0 0 12px}h3{font-size:1em;margin-top:16px}
nav,.line,.entry,.total{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
nav{margin:12px 0}button,input,select{font:inherit;color:inherit;border:1px solid var(--divider-color,#999);background:var(--card-background-color);border-radius:8px;padding:7px;min-width:0}button{cursor:pointer}
.primary,button[aria-pressed=true]{background:var(--primary-color);color:var(--text-primary-color,white)}
.total,.entry,.line{justify-content:space-between}
.total{padding:12px;background:var(--secondary-background-color);border-radius:10px}
.total b{font-size:1.5em}
.columns{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:14px}
.line,.entry{padding:6px 0}
.entry{border:0;border-bottom:1px solid var(--divider-color);width:100%;text-align:left}
.entry span{flex:1;overflow-wrap:anywhere}small{display:block;color:var(--secondary-text-color)}label{display:grid;gap:4px;margin:8px 0}p{font-size:.9em}  [hidden]{display:none!important}
.payer-row{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr) auto;gap:6px;align-items:end}
.payer-row button{margin-bottom:8px}[data-preview]{margin-top:12px;padding:8px;background:var(--secondary-background-color);border-radius:8px}[data-preview]:empty{display:none}[role=alert]{color:var(--error-color)}
:host{container-type:inline-size;font-variant-numeric:tabular-nums}
h2{font-size:1.32rem;letter-spacing:-.02em}
.period-bar{justify-content:space-between;gap:8px;margin:12px 0 16px}
.tabs,.stepper{display:inline-flex;align-items:center;max-width:100%;padding:3px;border-radius:12px;background:var(--secondary-background-color)}
.tabs button,.stepper button,.stepper input{border:0;background:transparent}
.tabs button{padding:8px 12px;color:var(--secondary-text-color)}
.tabs button[aria-pressed=true]{color:var(--primary-text-color);background:var(--card-background-color);box-shadow:0 1px 4px #0002;font-weight:600}
.stepper input{width:10em;text-align:center}
.stepper input[type=number]{width:6em}
.arrow{width:38px;height:38px;display:grid;place-items:center;color:var(--primary-color)}
.arrow ha-icon{--mdc-icon-size:22px}
button:focus-visible,input:focus-visible{outline:2px solid var(--primary-color);outline-offset:1px}
.arrow:hover,.entry:hover{background:var(--secondary-background-color);filter:brightness(1.12)}
.total{padding:16px;border-inline-start:4px solid var(--primary-color);background:color-mix(in srgb,var(--primary-color) 9%,var(--card-background-color))}
.total b{font-size:1.8em;letter-spacing:-.03em}
.type-row{display:flex;align-items:center;gap:8px}.type-row label{flex:1;min-width:0}.wallet{border:1px solid var(--divider-color);border-radius:12px;padding:12px}.wallet h3{margin:0}.wallet summary{cursor:pointer}.columns{gap:10px;margin:16px 0}
.columns section{min-width:0;padding:12px;border:1px solid var(--divider-color);border-radius:12px}
.columns h3{margin:0 0 8px}
.summary-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 6px;padding:6px 0;overflow-wrap:anywhere}.summary-row small{grid-column:1/-1}.summary-row strong{text-align:end}
.line{padding:6px 0;overflow-wrap:anywhere}
.entry{border-radius:0;padding:10px 4px;line-height:1.4}
.entry small{margin-top:2px}
@container(max-width:360px){.period-bar{align-items:flex-start}.columns{grid-template-columns:1fr}.stepper{flex:1;justify-content:space-between}.stepper input{width:auto;max-width:10em}}
</style>`+'<ha-card>'+(this.mode||!this.data?'<h2>'+escapeBills(this.titleText || 'Household bills')+'</h2>':'')+'<div role="alert">'+escapeBills(this.error)+'</div>'+(this.data?(this.mode?this.form():this.overview()):'<button data-action="refresh">Load bills</button>')+'</ha-card>';
    this.updatePreview();
  }
  async clickAction(e){
    const target=e.target.closest('[data-action]');if(!target||this.busy)return;
    const action=target.dataset.action;
    if(action==='prev'||action==='next'){
      const [year,month]=this.period.split('-').map(Number);
      const stride=this.view==='month'?1:12;
      const index=year*12+month-1+(action==='prev'?-stride:stride);
      const nextYear=Math.floor(index/12);
      if(nextYear<1||nextYear>9999)return;
      this.period=String(nextYear).padStart(4,'0')+'-'+String(index%12+1).padStart(2,'0');
      this.render();
      this.root.querySelector(`[data-action="${action}"]`)?.focus();
      return;
    }
    if(action==='remove-type'){target.closest('.type-row').remove();return;}
    if(action==='add-type'){
      const list=this.root.querySelector('[data-types]');
      list.insertAdjacentHTML('beforeend',this.typeRow('',''));
      list.lastElementChild.querySelector('input').focus();
      return;
    }
    if(action==='add-payer'||action==='drop-payer'){
      if(action==='prev'||action==='next'){
      const [year,month]=this.period.split('-').map(Number);
      const stride=this.view==='month'?1:12;
      const index=year*12+month-1+(action==='prev'?-stride:stride);
      const nextYear=Math.floor(index/12);
      if(nextYear<1||nextYear>9999)return;
      this.period=String(nextYear).padStart(4,'0')+'-'+String(index%12+1).padStart(2,'0');
      this.render();
      this.root.querySelector(`[data-action="${action}"]`)?.focus();
      return;
    }
    if(action==='add-payer' )this.root.querySelector('[data-payers]').insertAdjacentHTML('beforeend',this.payerRow());
      else target.closest('.payer-row').remove();
      this.updatePreview();
      return;
    }
    if(action==='wallet-delete'){
      if(window.confirm('Delete this Re-turn transaction?'))await this.change('wallet_remove',{key:this.key});
      return;
    }
    if(['wallet-add','wallet-spend','wallet-edit'].includes(action)){
      this.error='';this.walletDraft=null;this.key=target.dataset.id || null;this.mode=action;this.render();return;
    }
    if(action==='refresh'){await this.load();return;}
    if(action==='remove'){
      if(window.confirm('Delete this entry?'))await this.change('remove',{key:this.key});return;
    }
    this.error='';
    if(action==='new'||action==='edit'||action==='settings'){
      this.key=action==='edit'?target.dataset.id:null;this.mode=action;
    }else if(action==='open-month'){this.view='month';this.period=target.dataset.id;}
    else if(action==='cancel'){this.mode=null;this.key=null;}
    else this.view=action;
    this.render();
  }
  async save(e){
    e.preventDefault();if(this.busy)return;
    const form=e.target,f=new FormData(form), weights=Object.create(null);
    if(this.mode.startsWith('wallet-')){
      const spend=this.mode==='wallet-spend'||(this.mode==='wallet-edit' && this.data.wallet[this.key].cents<0);
      this.key ||= billKey();
      await this.change('wallet_save',{key:this.key,date:f.get('date'),note:f.get('note'),cents:Math.round(Number(f.get('amount'))*100)*(spend?-1:1)});
      return;
    }
    for(const input of form.querySelectorAll('[data-payer]'))if(+input.value)weights[input.dataset.payer]=+input.value;
    const error=this.root.querySelector('[role=alert]');
    if(this.mode==='settings'){
      let covered=0;
      for(const row of form.querySelectorAll('.payer-row')){
        const name=row.querySelector('[data-name]').value.trim();
        if(!name||Object.hasOwn(weights,name)){error.textContent='Use a different name for each payer.';return;}
        const count=Number(row.querySelector('[data-count]').value);
        weights[name]=count;
        covered+=count;
      }
      if(covered!==Number(f.get('residents'))){error.textContent='The people covered must add up to the number living here.';return;}
      const types=Object.create(null), used=new Set();
      for(const input of form.querySelectorAll('[data-type-key]')){
        const name=input.value.trim();
        if(!name || used.has(name.toLowerCase())){error.textContent='Give each bill type a different name.';return;}
        used.add(name.toLowerCase());
        const restored=Object.entries(this.data.removed_types || {}).find(([,label])=>label.toLowerCase()===name.toLowerCase());
        const key=input.dataset.typeKey || restored?.[0] || (this.billTypes(true).has(name)||Object.hasOwn(types,name)?billKey():name);
        types[key]=name;
      }
      const removed=Object.fromEntries([...this.billTypes(true)].filter(([key])=>!Object.hasOwn(types,key)));
      await this.change('settings',{weights,bill_types:types,removed_types:removed});return;
    }
    if(!Object.keys(weights).length){error.textContent='Choose at least one payer.';return;}
    this.key ||= billKey();
    let category=f.get('category');
    const custom=f.get('customCategory')?.trim();
    if(category==='Other' && custom){
      const match=Array.from(this.billTypes()).find(([,label])=>label.toLowerCase()===custom.toLowerCase());
      category=match?match[0]:custom;
    }
    await this.change('save',{key:this.key,weights,name:f.get('billName'),printer_cents:Math.round(Number(f.get('printer'))*100),printer_payer:f.get('printerPayer'),date:f.get('date'),category,note:f.get('note'),cents:Math.round(Number(f.get('amount'))*100)*(f.get('kind')==='Credit'?-1:1)});
  }
  async change(action,fields){
    this.busy=true;
    try{
      this.data=await this.ha.callWS({type:'household_bills/change',version:this.data.version,action,fields});
      if(fields.date)this.period=fields.date.slice(0,7);
      this.mode=null;this.key=null;this.error='';this.render();
    }catch(e){this.root.querySelector('[role=alert]').textContent=e.message || 'Save failed.';}
    finally{this.busy=false;}
  }
}
if(!customElements.get('household-bills-card'))customElements.define('household-bills-card',HouseholdBillsCard);
window.customCards=window.customCards || [];
window.customCards.push({type:'household-bills-card',name:'Household Bills',description:'Monthly and yearly household bills and payer shares'});


