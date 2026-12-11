(() => {
  const stage = document.querySelector('.field-stage');
  if (!stage) return;
  const canvas = stage.querySelector('.field-canvas');
  const ctx = canvas.getContext('2d');
  const controls = stage.querySelector('.motion-controls');
  const button = controls.querySelector('button');
  const meter = controls.querySelector('.current-trace');
  const trace = meter.getContext('2d');
  if (!ctx || !trace || typeof Path2D === 'undefined') return;
  const phaseLabel = controls.querySelector('.phase');
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  const tau = 2 * Math.PI;
  const cycle = 9.6;
  const stroke = .39;
  const poleFace = -.22;
  const closedFace = .23;
  const ramp = t => (1 - Math.cos(Math.PI * Math.max(0, Math.min(t, 1)))) / 2;

  // Normalized stages for a slow visual explanation, without product ratings.
  function current(t) {
    if (t < 1.9) return ramp((t - .40) / 1.50);
    if (t < 2.85) return 1;
    if (t < 3.7) return 1 - .56 * ramp((t - 2.85) / .85);
    if (t < 6.3) return .44;
    return .44 * (1 - ramp((t - 6.3) / 1.02));
  }
  function travel(t) {
    if (t < 2.32) return ramp((t - 1.00) / 1.32);
    return 1 - ramp((t - 6.68) / 1.24);
  }
  function state(t) {
    if (t < .40 || t >= 7.92) return 'Off · Seated';
    if (t < 1.00) return 'Pull-in · Seated';
    if (t < 2.32) return 'Pull-in · Opening';
    if (t < 2.85) return 'Pull-in · Open';
    if (t < 6.3) return 'Hold · Open';
    return t < 6.68 ? 'Cutoff · Open' : 'Release · Closing';
  }
  function project(x, radius, angle) {
    const depth = radius * Math.cos(angle);
    return [x + .30 * depth, -radius * Math.sin(angle) + .13 * depth];
  }
  function polygon(points) {
    const p = new Path2D();
    p.moveTo(...points[0]);
    for (const point of points.slice(1)) p.lineTo(...point);
    p.closePath();
    return p;
  }
  const stationaryPole = polygon([[-1.04,-.14],[-.96,-.21],[poleFace,-.21],
    [poleFace,.21],[-.96,.21],[-1.04,.14]]);
  const armature = polygon([[closedFace,-.21],[.81,-.21],[.93,-.13],[.93,.13],
    [.81,.21],[closedFace,.21]]);
  const stem = polygon([[.89,-.044],[1.84,-.044],[1.84,.044],[.89,.044]]);
  const poppet = polygon([[1.78,-.19],[1.82,-.25],[1.88,-.25],[2.24,-.07],
    [2.24,.07],[1.88,.25],[1.82,.25],[1.78,.19]]);
  function seat(sign) {
    // Its chamfer matches the poppet between x=2.06 and 2.12 in the seated pose.
    return polygon([[2.06,sign*.16],[2.12,sign*.13],[2.40,sign*.13],
      [2.40,sign*.42],[2.06,sign*.42]]);
  }
  const seats = [seat(1), seat(-1)];
  const guides = [-1,1].map(s => polygon([[.99,s*.078],[1.05,s*.078],
    [1.05,s*.24],[.99,s*.24]]));
  const turns = 22, coilRadius = .39, halfLength = .78;
  const rearWire = new Path2D(), nearWire = new Path2D(), leads = new Path2D();
  function wirePoint(a) {
    return project(-halfLength + 2*halfLength*a/(turns*tau), coilRadius, a);
  }
  for (let k=0; k<turns*4; k++) {
    const a=k*Math.PI/2;
    const path=Math.cos(a+Math.PI/4)>0 ? nearWire : rearWire;
    path.moveTo(...wirePoint(a));
    for(let j=1; j<=12; j++) path.lineTo(...wirePoint(a+j*Math.PI/24));
  }
  for (const [end,sign] of [[0,-1],[turns*tau,1]]) {
    const [x,y] = wirePoint(end);
    leads.moveTo(x,y);
    leads.bezierCurveTo(x+.05*sign,y+.01,x+.12*sign,y+.09,x+.22*sign,y+.09);
  }
  const planes = [
    {angle:2.18, count:6, depth:.27}, {angle:-2.18, count:6, depth:.27},
    {angle:Math.PI/2, count:12, depth:1}, {angle:-Math.PI/2, count:12, depth:1}
  ];
  // Illustrative closed loops. Gap length drives the fringe; both pole faces
  // constrain the bundle. The right-hand return bend follows the armature tail.
  function fluxPath(f, angle, lift) {
    const face=closedFace-lift, gap=face-poleFace;
    const bore=.18-.16*f, tail=.89-lift;
    const fringe=gap*(.10+.60*(bore/.18));
    const outer=.52+1.00*f, reach=1.02+.85*f;
    const left=-reach-.10, right=tail+.19+.76*f;
    const P=(x,r)=>project(x,r,angle);
    const p=new Path2D();
    p.moveTo(...P(-.95,bore)); p.lineTo(...P(poleFace,bore));
    p.bezierCurveTo(...P(poleFace+gap*.33,bore+fringe),...P(face-gap*.33,bore+fringe),...P(face,bore));
    p.lineTo(...P(tail,bore));
    p.bezierCurveTo(...P(right,bore),...P(right,outer*.43),...P(right,outer*.55));
    p.bezierCurveTo(...P(right,outer*.86),...P(right*.70,outer),...P(0,outer));
    p.bezierCurveTo(...P(left*.70,outer),...P(left,outer*.86),...P(left,outer*.55));
    p.bezierCurveTo(...P(left,outer*.29),...P(left,bore),...P(-.95,bore));
    p.closePath();
    return p;
  }
  // Reuse the closed/open geometry during dwell. Only moving frames need new paths.
  let cachedLift=-1, loops=[];
  function field(lift, amps) {
    if (amps <= .001) return;
    if (lift !== cachedLift) {
      loops=[];
      for(const {angle,count,depth} of planes) {
        for (let i=0; i<count; i++) {
          const f=i/(count-1);
          loops.push({path:fluxPath(f,angle,lift), depth:depth*(1-.40*f)});
        }
      }
      cachedLift=lift;
    }
    const intensity=Math.min(1, amps*(1+.65*lift/stroke));
    ctx.strokeStyle='#b3e9f7';
    ctx.lineWidth=1.05/scale;
    for (const {path,depth} of loops) {
      ctx.globalAlpha=intensity*depth*.86;
      ctx.stroke(path);
    }
    ctx.globalAlpha=1;
  }
  function metal(path,top,bottom,radius) {
    const g=ctx.createLinearGradient(0,-radius,0,radius);
    g.addColorStop(0,top); g.addColorStop(.5,bottom); g.addColorStop(1,top);
    ctx.fillStyle=g; ctx.fill(path);
    ctx.lineWidth=1/scale; ctx.strokeStyle=top; ctx.stroke(path);
  }
  function wire(path,base,highlight,width) {
    ctx.lineWidth=width; ctx.strokeStyle=base; ctx.stroke(path);
    ctx.lineWidth=width*.47; ctx.strokeStyle=highlight; ctx.stroke(path);
  }
  function spring(lift) {
    const from=1.05, end=1.78-lift, p=new Path2D();
    p.moveTo(from,-.12); p.lineTo(from+.02,-.12);
    for (let j=0; j<=80; j++) {
      const a=j/80, phi=a*5*tau;
      p.lineTo(from+.02+(end-from-.04)*a+.018*Math.sin(phi),-.12*Math.cos(phi));
    }
    p.lineTo(end,-.12);
    wire(p,'#394d57','#b0c1c7',.023);
  }
  function leader(label,x,y,dx,dy) {
    const start = ctx.getTransform().transformPoint({x,y});
    ctx.save();
    ctx.setTransform(ratio,0,0,ratio,0,0);
    const sx=start.x/ratio, sy=start.y/ratio;
    const lx=sx+dx, ly=sy+dy;
    ctx.strokeStyle='rgba(178,207,218,.67)';ctx.lineWidth=.8;
    ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(lx,ly);ctx.lineTo(lx+8,ly);ctx.stroke();
    ctx.fillStyle='#dbe6e8';ctx.font='500 12px system-ui, sans-serif';
    ctx.textBaseline='middle';ctx.fillText(label,lx+12,ly);
    ctx.restore();
  }
  const chart=new Path2D();
  for(let i=0;i<=144;i++) {
    const x=3+97*i/144, y=24-19*current(cycle*i/144);
    if(i===0) chart.moveTo(x,y); else chart.lineTo(x,y);
  }
  function meterAt(t,amps) {
    trace.setTransform(meter.width/104,0,0,meter.height/28,0,0);
    trace.clearRect(0,0,104,28);
    trace.strokeStyle='#526773';trace.lineWidth=.7;
    trace.beginPath();trace.moveTo(1,24);trace.lineTo(103,24);trace.stroke();
    trace.strokeStyle='#b2ccd2';trace.lineWidth=1.2;trace.stroke(chart);
    trace.fillStyle='#efb582';trace.beginPath();trace.arc(3+97*t/cycle,24-19*amps,2.4,0,tau);trace.fill();
    const label=state(t);
    if (phaseLabel.textContent!==label) phaseLabel.textContent=label;
  }

  let width=0, height=0, ratio=1, scale=1, time=0;
  let frame=0, last=null, visible=false, paused=motionPreference.matches;
  // A still should communicate both field and lift on first view.
  if (paused) time=2.58;
  function paint() {
    const t=time%cycle, amps=current(t), lift=stroke*travel(t);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,width,height);
    const stacked=width<900;
    const centerX=stacked ? .51 : .735;
    ctx.translate(width*centerX,height*(stacked ? .235 : .47));
    ctx.scale(scale,scale);ctx.rotate(-.25);
    ctx.lineCap='round';ctx.lineJoin='round';
    wire(rearWire,'#4d352c','#986b50',.031);
    metal(stationaryPole,'#79909b','#304552',.21);
    // The fixed seat is shown in section. A break in the upper wall opens into the chamber.
    ctx.strokeStyle='#526773'; ctx.lineWidth=1.25/scale;
    ctx.beginPath();
    ctx.moveTo(1.02,.23);ctx.lineTo(1.02,.42);ctx.lineTo(2.38,.42);
    ctx.moveTo(1.02,-.23);ctx.lineTo(1.02,-.42);ctx.lineTo(1.21,-.42);
    ctx.moveTo(1.59,-.42);ctx.lineTo(2.38,-.42);ctx.stroke();
    for(const fixedSeat of seats) {
      metal(fixedSeat,'#79919c','#344b58',.43);
      ctx.save();ctx.clip(fixedSeat);
      ctx.strokeStyle='#9bb0b977';ctx.lineWidth=.7/scale;
      ctx.beginPath();
      for (let x=1.6;x<3;x+=.065) {
        ctx.moveTo(x,-.45);ctx.lineTo(x-.56,.45);
      }
      ctx.stroke();ctx.restore();
    }
    ctx.save();ctx.translate(-lift,0);
    metal(stem,'#b7cbd2','#667f8d',.05);
    metal(armature,'#a9c2cc','#527180',.21);
    metal(poppet,'#e1e8e2','#8a9da3',.25);
    ctx.restore();
    for(const g of guides) metal(g,'#7a909a','#3c515a',.24);
    spring(lift);
    field(lift,amps);
    // Section away the front middle of the winding to expose the working gap.
    ctx.save();
    ctx.beginPath();ctx.rect(-1.15,-.65,2.2,.50);ctx.rect(-1.15,.15,2.2,.50);ctx.clip();
    wire(nearWire,'#69432e','#edb07c',.034);
    ctx.restore();
    wire(leads,'#5b3928','#c49573',.024);
    if (width>=950) {
      leader('Pole gap',(poleFace+closedFace-lift)/2,-.12,-37,-49);
      leader('Poppet',1.86-lift,.21,-10,45);
      leader('Seat',2.16,-.32,-33,-27);
    }
    meterAt(t,amps);
    canvas.dataset.painted='true';
  }
  function resize() {
    ({width,height}=stage.getBoundingClientRect());
    ratio=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.round(width*ratio); canvas.height=Math.round(height*ratio);
    meter.width=Math.round(104*ratio);meter.height=Math.round(28*ratio);
    scale=width<900 ? Math.min(width*.177,height*.197) : Math.min(width*.105,height*.25);
    paint();
  }
  function tick(now) {
    if(last===null) last=now;
    if(now-last>=1000/24) {
      time+=Math.min((now-last)/1000,.15); last=now; paint();
    }
    frame=requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);last=null;
    if(!paused && visible && !document.hidden) frame=requestAnimationFrame(tick);
    button.textContent=paused?'Play motion':'Pause motion';
    button.toggleAttribute('data-paused',paused);
  }
  resize();
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();}).observe(stage);
  document.addEventListener('visibilitychange',sync);
  motionPreference.addEventListener('change',e=>{paused=e.matches;sync();});
  button.addEventListener('click',()=>{paused=!paused;sync();});
  sync();controls.hidden=false;
})();
