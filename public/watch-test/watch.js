export const FTP=250
const Z=[55,75,90,105,120,150]
export const zone=w=>{const p=w/FTP*100;const i=Z.findIndex(z=>p<=z);return (i<0?6:i)+1}
export const clock=s=>{s=Math.max(0,Math.ceil(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
/** state: {iv:[{d,w}], t, power, hr, trace:[[t,w]]} */
export function at(iv,t){let s=0;for(let i=0;i<iv.length;i++){if(t<s+iv[i].d)return{i,left:s+iv[i].d-t,start:s};s+=iv[i].d}return{i:iv.length-1,left:0,start:s}}
export function make(doc,kind){
  const el=doc.createElement('div');el.className='w '+(kind===1?'card':'strip')
  el.innerHTML=kind===1?
  `<div class="pic"></div><div class="in"><span class="l zn"></span><span class="l r">Time left</span><span class="n pow"></span><div><div class="n time"></div><div class="n hr"></div></div><div class="bar"><i></i><u></u></div><div class="l next"></div></div>`:
  `<div class="pic"></div><div class="fill"></div><div class="in"><span class="n pow"></span><div class="mid"><svg preserveAspectRatio="none" viewBox="0 0 1000 100"></svg><div class="say"></div></div><div class="right"><span class="l tg"></span><span class="l hr"></span><span class="n time"></span></div></div>`
  const q=s=>el.querySelector(s)
  const draw=s=>{
    const a=at(s.iv,s.t),c=s.iv[a.i],n=s.iv[a.i+1],z=`var(--z${zone(s.power)})`
    q('.pow').innerHTML=`${s.power}<small>W</small>`
    if(kind===1){
      q('.pow').style.color=z
      q('.zn').innerHTML=`<b>Hold ${c.w} W</b>`
      q('.time').textContent=clock(a.left)
      q('.hr').innerHTML=`${s.hr}<small>bpm</small>`
      const max=c.w*1.4
      q('.bar i').style.cssText=`width:${Math.min(100,s.power/max*100)}%;background:${z}`
      q('.bar u').style.left=100/1.4+'%'
      q('.next').innerHTML=n?`<span><b>Next</b> ${n.w} W for ${clock(n.d)}</span>`:'<span>Last one</span>'
      return
    }
    const off=s.power-c.w,far=Math.abs(off)>c.w*.1
    const soon=n&&a.left<=10
    el.classList.toggle('soon',!!soon)
    el.classList.toggle('down',!soon&&!far&&!s.up)
    q('.pow').style.color=z
    q('.time').textContent=soon?Math.ceil(a.left):clock(a.left)
    q('.tg').innerHTML=far&&!soon?`${off<0?'Add':'Ease off'}<b>${Math.abs(off)} W</b>`:`Hold<b>${c.w} W</b>`
    q('.hr').innerHTML=`Heart<b>${s.hr}</b>`
    if(soon)q('.say').innerHTML=`<span><b>${n.w} W</b> for ${clock(n.d)}</span>`
    const f=q('.fill');f.style.background=n?`var(--z${zone(n.w)})`:'';f.style.transform=`scaleX(${soon?(10-a.left)/10:0})`
    f.style.opacity=soon?.34:0
    // the workout sliding by: 5 minutes, a fifth of it ridden
    const span=s.span||300,x=t=>(t-s.t+span*.2)/span*1000,y=w=>100-w/(FTP*1.3)*100
    let u=0,g='';for(const b of s.iv){if(x(u+b.d)>0&&x(u)<1000)g+=`<rect x="${x(u)+1.2}" y="${y(b.w)}" width="${Math.max(0,x(u+b.d)-x(u)-2.4)}" height="${100-y(b.w)}" fill="var(--z${zone(b.w)})" opacity="${u+b.d<=s.t?.4:.85}"/>`;u+=b.d}
    g+=`<polyline points="${s.trace.filter(p=>x(p[0])>-20).map(p=>x(p[0]).toFixed(1)+','+y(p[1]).toFixed(1)).join(' ')}" fill="none" stroke="#f0ece4" stroke-width="2.5" vector-effect="non-scaling-stroke"/><rect x="199" y="0" width="2.4" height="100" fill="#f0ece4"/>`
    q('svg').innerHTML=g
  }
  return{el,draw}
}
