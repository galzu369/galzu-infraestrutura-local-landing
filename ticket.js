(()=>{
const form=document.querySelector('#sim'), el=id=>document.getElementById(id);
const fmt=(x,unit='')=>x.toLocaleString('pt-PT',{maximumFractionDigits:2,minimumFractionDigits:unit&&x%1?2:0}).replace(/^(\d)(\d{3})(?=,|$)/,'$1 $2')+unit;
function update(){
 const vals=['covers','days','extra','share','cost'].map(id=>el(id).valueAsNumber);
 const valid=[...form.querySelectorAll('input')].every(i=>i.validity.valid);
 el('out').hidden=!valid;el('warn').hidden=valid;
 if(!valid)return;
 const [n,d,p,s,c]=vals, units=n*d*s/100, gross=units*p, expense=units*c;
 const euro=x=>fmt(Math.round((x+Number.EPSILON)*100)/100,' €');
 el('total').textContent=euro(gross);
 el('math').textContent=fmt(n)+' clientes/dia × '+d+' dias × '+fmt(s)+'% × '+euro(p);
 el('avg').textContent=euro(p*s/100);
 el('volume').textContent=fmt(units);
 el('expense').textContent=euro(expense);
 el('diff').textContent=euro(gross-expense);
 el('fill').style.width=s+'%';
 el('proportion').textContent=fmt(s)+' em cada 100 clientes compram o extra';
}
form.addEventListener('input',update);form.addEventListener('submit',e=>e.preventDefault());
for(const a of form.querySelectorAll('button'))a.onclick=()=>{form.reset();el('share').value=a.dataset.rate;update()};
update();
})();
