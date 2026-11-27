const escapeBills = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const euroBills = cents => new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(cents / 100);
function localBillsDate() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}
class HouseholdBillsCard extends HTMLElement {
  static getStubConfig(){ return {}; }
  constructor(){
    super();
    this.root = this.attachShadow({mode:'open'});
    this.period = localBillsDate().slice(0,7);
    this.view = 'month';
    this.root.addEventListener('click',e=>this.clickAction(e));
    this.root.addEventListener('submit',e=>this.save(e));
    this.root.addEventListener('change',e=>{
      if(e.target.name==='period' && e.target.value){
        this.period = this.view==='year' ? e.target.value+'-01' : e.target.value;
        this.render();
      }
    });
  }
  setConfig(config){this.titleText=config.title || 'Household bills';this.render();}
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
  summary(title,amounts){
    return '<section><h3>'+title+'</h3>'+Array.from(amounts,([name,cents])=>'<div class="line"><span>'+escapeBills(name)+'</span><strong>'+euroBills(cents)+'</strong></div>').join('')+'</section>';
  }
  overview(){
    const prefix=this.view==='month'?this.period:this.period.slice(0,4);
    const entries=Object.entries(this.data.bills).filter(([,b])=>b.date.startsWith(prefix)).sort((a,b)=>b[1].date.localeCompare(a[1].date));
    const categories=new Map(), payers=new Map();
    let total=0;
    for(const [,b] of entries){
      total+=b.cents;
      categories.set(b.category,(categories.get(b.category)||0)+b.cents);
      for(const [n,v] of Object.entries(b.amounts))payers.set(n,(payers.get(n)||0)+v);
    }
    let html='<nav>'+['month','year'].map(v=>'<button data-action="'+v+'" aria-pressed="'+(v===this.view)+'">'+(v==='month'?'Month':'Year')+'</button>').join('')+'<input aria-label="Period" name="period" type="'+(this.view==='month'?'month':'number')+'" value="'+escapeBills(prefix)+'"></nav>';
    html+='<div class="total"><span>Total after credits</span><b>'+euroBills(total)+'</b></div>';
    html+='<nav><button class="primary" data-action="new">Add bill or credit</button><button data-action="settings">Payer shares</button><button data-action="refresh">Refresh</button></nav>';
    if(!entries.length)return html+'<p>No entries for this period.</p>';
    html+='<div class="columns">'+this.summary('Who owes what',payers)+this.summary('Categories',categories)+'</div>';
    if(this.view==='year'){
      const months=new Map();
      for(const [,b] of entries){const m=b.date.slice(0,7);months.set(m,(months.get(m)||0)+b.cents);}
      return html+'<h3>Months</h3>'+Array.from(months,([m,v])=>'<button class="entry" data-action="open-month" data-id="'+escapeBills(m)+'">'+m+'<strong>'+euroBills(v)+'</strong></button>').join('');
    }
    return html+'<h3>Entries</h3>'+entries.map(([id,b])=>'<button class="entry" data-action="edit" data-id="'+escapeBills(id)+'"><span>'+escapeBills(b.category)+'<small>'+escapeBills(b.date)+' '+escapeBills(b.note)+'</small></span><strong>'+euroBills(b.cents)+'</strong></button>').join('');
  }
  form(){
    const settings=this.mode==='settings', b=this.data.bills[this.key], split=b?.weights || this.data.weights;
    const names=Array.from(new Set([...Object.keys(this.data.weights),...Object.keys(split)]));
    let fields='';
    if(!settings){
      const date=b?.date || (this.period===localBillsDate().slice(0,7)?localBillsDate():this.period+'-01');
      fields='<label>Date<input required type="date" name="date" value="'+escapeBills(date)+'"></label><label>Category<input required maxlength="80" list="bill-categories" name="category" value="'+escapeBills(b?.category || '')+'"></label><datalist id="bill-categories">'+['Electricity','Internet','Waste','Printers','Other','Re-turn'].map(v=>'<option>'+v+'</option>').join('')+'</datalist><label>Amount (€)<input required type="number" min="0.01" step="0.01" name="amount" value="'+(b?(Math.abs(b.cents)/100).toFixed(2):'')+'"></label><label>Entry type<select name="kind"><option>Bill</option><option '+(b?.cents<0?'selected':'')+'>Credit</option></select></label><label>Comment<input maxlength="2000" name="note" value="'+escapeBills(b?.note)+'"></label>';
    }
    fields+='<h3>Shares covered</h3><p>'+ (settings?'Set the default for future bills.':'Use 0 to leave a payer out. For a personal cost, give just that payer 1 share.')+'</p>'+names.map(n=>'<label>'+escapeBills(n)+'<input data-payer="'+escapeBills(n)+'" type="number" min="0" max="1000" required value="'+(split[n]||0)+'"></label>').join('');
    if(settings)fields+='<label>Add payer (optional)<input name="newpayer" maxlength="80"></label><label>New payer shares<input type="number" name="newshares" min="1" max="1000" value="1"></label>';
    return '<form><h3>'+(settings?'Default payer shares':b?'Edit entry':'New entry')+'</h3>'+fields+'<nav><button class="primary" type="submit">Save</button><button type="button" data-action="cancel">Cancel</button>'+(b&&!settings?'<button type="button" data-action="remove">Delete</button>':'')+'</nav></form>';
  }
  render(){
    if(!this.root)return;
    this.root.innerHTML='<style>:host{display:block}ha-card{display:block;padding:18px;color:var(--primary-text-color)}h2,h3{margin:0 0 12px}h3{font-size:1em;margin-top:16px}nav,.line,.entry,.total{display:flex;align-items:center;gap:8px;flex-wrap:wrap}nav{margin:12px 0}button,input,select{font:inherit;color:inherit;border:1px solid var(--divider-color,#999);background:var(--card-background-color);border-radius:8px;padding:7px;min-width:0}button{cursor:pointer}.primary,button[aria-pressed=true]{background:var(--primary-color);color:var(--text-primary-color,white)}.total,.entry,.line{justify-content:space-between}.total{padding:12px;background:var(--secondary-background-color);border-radius:10px}.total b{font-size:1.5em}.columns{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:14px}.line,.entry{padding:6px 0}.entry{border:0;border-bottom:1px solid var(--divider-color);width:100%;text-align:left}.entry span{flex:1;overflow-wrap:anywhere}small{display:block;color:var(--secondary-text-color)}label{display:grid;gap:4px;margin:8px 0}p{font-size:.9em} [role=alert]{color:var(--error-color)}</style><ha-card><h2>'+escapeBills(this.titleText || 'Household bills')+'</h2><div role="alert">'+escapeBills(this.error)+'</div>'+(this.data?(this.mode?this.form():this.overview()):'<button data-action="refresh">Load bills</button>')+'</ha-card>';
  }
  async clickAction(e){
    const target=e.target.closest('[data-action]');if(!target||this.busy)return;
    const action=target.dataset.action;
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
    for(const input of form.querySelectorAll('[data-payer]'))if(+input.value)weights[input.dataset.payer]=+input.value;
    const extra=f.get('newpayer')?.trim();
    if(extra)weights[extra]=Number(f.get('newshares'));
    if(!Object.keys(weights).length){this.root.querySelector('[role=alert]').textContent='Choose at least one payer.';return;}
    if(this.mode==='settings'){await this.change('settings',{weights});return;}
    this.key ||= crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
    await this.change('save',{key:this.key,weights,date:f.get('date'),category:f.get('category'),note:f.get('note'),cents:Math.round(Number(f.get('amount'))*100)*(f.get('kind')==='Credit'?-1:1)});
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

