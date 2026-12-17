/* Canvas renderer for the bright, original village railway world. */
'use strict';

(function (root) {
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, t) => a + (b - a) * t;
  const isLiteGraphics = () => (root.window?.classroomConfig ?? root.classroomConfig)?.graphicsQuality === 'lite';

  const schoolIdentity=()=>{
    const config=root.window?.classroomConfig??root.classroomConfig??{};
    const identity=config.identity||{};
    return {school:identity.school||'四川省科学城春蕾学校',author:identity.author||'信息科技李老师',crest:identity.crest||'assets/art/crest-white.png'};
  };
  function paintSchoolBoard(ctx, width, height, bg = '#effcff', fg = '#285e50') {
    const identity=schoolIdentity();
    ctx.save();
    ctx.fillStyle = bg; ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#b68c4f'; ctx.lineWidth = height * .04;ctx.strokeRect(2,2,width-4,height-4);
    ctx.strokeStyle = '#fff9e8';ctx.lineWidth = height*.014;ctx.strokeRect(height*.07,height*.07,width-height*.14,height-height*.14);
    const image=root.document?.getElementById?.('school-crest');
    const crestW=height*.68,crestX=height*.18,crestY=(height-crestW)/2;
    if(image?.complete&&image.naturalWidth){ctx.drawImage(image,crestX,crestY,crestW,crestW);}
    else{
      ctx.save();ctx.translate(crestX+crestW/2,crestY+crestW/2);const radius=crestW*.46;
      ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();ctx.lineWidth=height*.035;ctx.strokeStyle='#d4ad55';ctx.stroke();
      ctx.beginPath();ctx.arc(0,0,radius*.76,-Math.PI/2,Math.PI*1.5);ctx.strokeStyle='#42a5a0';ctx.lineWidth=height*.08;ctx.stroke();
      ctx.fillStyle='#dc785f';ctx.font=`bold ${height*.42}px sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('春',0,1);ctx.restore();
    }
    ctx.fillStyle = fg; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = `bold ${height * .21}px "Microsoft YaHei", sans-serif`;
    ctx.fillText(identity.school, height*1.02, height*.37, width-height*1.13);
    ctx.font = `600 ${height * .17}px "Microsoft YaHei", sans-serif`;
    ctx.fillText(identity.author, height*1.02, height*.70, width-height*1.13);
    ctx.restore();
  }

  function magneticProgress(object, elapsed) {
    const flight = object.magnetFlight;
    return flight ? clamp((elapsed - flight.at) / flight.duration, 0, 1) : 0;
  }

  // Only warn about a collision on the current lane; clearing the lane,
  // a protective shield or a well-timed jump cancels the warning.
  function incoming(snapshot){
    if(snapshot.shield||snapshot.status!=='running')return null;
    let nearest=null;
    for(const o of snapshot.objects||[]){
      if(o.kind!=='obstacle'||o.lane!==snapshot.playerLane||o.z>=1)continue;
      if(o.action==='jump' && snapshot.pendingJump && snapshot.pendingJump.targetId===o.id)continue;
      const eta=(1-o.z)*60/Math.max(1,snapshot.speed);
      if(eta>2.15)continue;
      const age=snapshot.elapsed+eta-snapshot.jumpAt;
      if(o.action==='jump'&&age>=.12&&age<=snapshot.jumpDuration-.12)continue;
      if(!nearest||o.z>nearest.z)nearest=o;
    }
    return nearest;
  }

  // All HUD coordinates are in CSS pixels, independent of world perspective and DPR.
  function hudLayout(width) {
    const pad=10, height=44, y=32, size=32, step=37;
    const hearts=[0,1,2].map(i=>pad+step*(i+.5)+7);
    const coin=hearts[2]+step+10;
    const right = width - pad - height - 6;
    const lower = pad + height + 5;
    const layout={ width, pad, height, y, size, hearts, coin, right, lower,
      leftWidth: coin - pad + size / 2 + (56),
      timeWidth: 188, shield: pad + 17, magnet: pad + 46 };
    // Handle a temporarily collapsed canvas during resize without overlapping plates.
    if(width<500){
      const fit=width/500;
      for(const k of ['pad','height','y','size','coin','lower','leftWidth','timeWidth','shield','magnet'])layout[k]*=fit;
      layout.hearts=hearts.map(x=>x*fit);layout.right=width-60*fit;
    }
    return layout;
  }

  function hudValues(s) {
    const seconds = Math.max(0, Math.floor(s.elapsed));
    return { time: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
      distance: Math.round(s.distance), speed: s.speed.toFixed(1), combo: s.combo,
      accuracy: Math.round(s.acc), coins: s.coins, lives: s.lives,
      shield: !!s.shield, magnet: Math.ceil(s.magnetRemaining) };
  }

  // Plates and numbers share one small transparent texture. The 2D renderer draws
  // the same plates directly, with vector substitutes for the six solid meshes.
  function paintHud(ctx, layout, v, flat) {
    const { width, pad, height, y, size, hearts, coin, right, lower, leftWidth, timeWidth } = layout;
    ctx.save();
    const plate = (x, top, w, h) => {
      const r = h * .43;
      ctx.beginPath(); ctx.moveTo(x + r, top); ctx.arcTo(x + w, top, x + w, top + h, r);
      ctx.arcTo(x + w, top + h, x, top + h, r); ctx.arcTo(x, top + h, x, top, r);
      ctx.arcTo(x, top, x + w, top, r); ctx.closePath();
      ctx.fillStyle = 'rgba(13,47,50,.91)'; ctx.fill(); ctx.strokeStyle = '#ffffff8c'; ctx.lineWidth = 1; ctx.stroke();
    };
    const label = (text, x, cy, fontSize, maxWidth, color = '#f4fcff') => {
      ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `bold ${fontSize}px "Noto Sans SC Variable", "Microsoft YaHei", sans-serif`;
      ctx.fillText(String(text), x, cy + 1, maxWidth);
    };
    plate(pad, pad, leftWidth, height);
    label(v.coins, coin + size / 2 + (25), y, 23, 45, '#f4fcff');
    plate(right - timeWidth, pad, timeWidth, height);
    label(v.time, right - (43), y, 22, 76);
    label(`${v.distance} m`, right - 135, y, 22, 88, '#aaf7da');
    const stats = [];
    stats.push(`连击 ${v.combo}`);
    stats.push(`正确率 ${v.accuracy}%`);
    stats.push(`${v.speed} m/s`);
    const statWidth = Math.min(width - 104, (94) * stats.length);
    plate(width - pad - statWidth, lower, statWidth, 27);
    const slot = statWidth / stats.length;
    stats.forEach((text, i) => label(text, width - pad - statWidth + slot * (i + .5), lower + 13, 14, slot - 6));
    if (v.shield || v.magnet) {
      plate(pad, lower, v.magnet ? 82 : 34, 27);
      if (v.magnet) label(`${v.magnet}s`, pad + 68, lower + 13, 13, 22, '#a9efff');
    }
    if (flat) {
      hearts.forEach((x, i) => {
        ctx.save(); ctx.translate(x, y); ctx.scale(size, size);
        ctx.beginPath(); ctx.moveTo(0, .45);
        ctx.bezierCurveTo(-1, -.2, -.25, -.72, 0, -.28);
        ctx.bezierCurveTo(.25, -.72, 1, -.2, 0, .45);
        const red = ctx.createLinearGradient(0, -.45, 0, .45);
        red.addColorStop(0, '#ff8c90'); red.addColorStop(.4, '#ff3045'); red.addColorStop(1, '#ae0929');
        ctx.fillStyle = i < v.lives ? red : '#536969'; ctx.fill();
        ctx.strokeStyle = i < v.lives ? '#ffd0be' : '#91aaa8'; ctx.lineWidth = .045; ctx.stroke(); ctx.restore();
      });
      ctx.beginPath(); ctx.arc(coin, y, size * .43, 0, Math.PI * 2); ctx.fillStyle = '#f5ac17'; ctx.fill();
      ctx.strokeStyle = '#ffe88b'; ctx.lineWidth = 2; ctx.stroke(); label('★', coin, y, size * .62, size * .72, '#fff6b6');
      if (v.shield) label('盾', layout.shield, lower + 13, 15, 19, '#94e8ff');
      if (v.magnet) label('磁', layout.magnet, lower + 13, 15, 19, '#ffb999');
    }
    ctx.restore();
  }

  class RunnerWorld2D {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas?.getContext?.('2d', { alpha: false });
      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.drawFrames=[];this.lastDrawAt=null;this.lastDrawMs=0;
      this.resizeObserver = typeof ResizeObserver === 'function' && canvas?.parentElement
        ? new ResizeObserver(() => this.resize()) : null;
      this.resizeObserver?.observe(canvas.parentElement);
      this.resize();
    }

    resize() {
      if (!this.canvas || !this.ctx) return;
      const parent = this.canvas.parentElement;
      const rect = parent?.getBoundingClientRect?.() || this.canvas.getBoundingClientRect();
      const width = Math.round(parent?.clientWidth || rect.width || 0);
      const height = Math.round(parent?.clientHeight || rect.height || 0);
      if (width <= 0 || height <= 0) return;
      const dpr = Math.min(1, 1280 / width, 720 / height);
      if (this.width === width && this.height === height && this.dpr === dpr) return;
      this.dpr = dpr;
      this.width = width;
      this.height = height;
      this.layout = hudLayout(width);
      this.canvas.width = Math.max(1, Math.round(width * dpr));
      this.canvas.height = Math.max(1, Math.round(height * dpr));
      const sx = this.canvas.width / width, sy = this.canvas.height / height;
      this.ctx.setTransform(sx, 0, 0, sy, 0, 0);
      this.spread = Math.min(width * .259, height * .45);
      this.laneAt = (lane, z) => width * .5 + (lane - 1) * this.spread * (.11 + .89 * z * z);
      this.objectY = z => height * (.3 + .59 * z * z);
      // Keep the entire static station in one opaque, pixel-aligned backing store.
      this.background ??= root.document?.createElement('canvas');
      if (this.background) {
        this.background.width = this.canvas.width;
        this.background.height = this.canvas.height;
        const bg = this.background.getContext('2d', { alpha: false });
        bg.setTransform(sx, 0, 0, sy, 0, 0);
        this.drawBackground(bg);
      }
    }

    oval(ctx, x, y, rx, ry, color) {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }

    gradient(ctx, top, bottom, a, b) {
      const gradient = ctx.createLinearGradient(0, top, 0, bottom);
      gradient.addColorStop(0, a); gradient.addColorStop(1, b);
      return gradient;
    }

    drawRoundedRect(ctx, x, y, width, height, radius, fill, stroke) {
      const r = Math.min(radius, width / 2, height / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + width, y, x + width, y + height, r);
      ctx.arcTo(x + width, y + height, x, y + height, r);
      ctx.arcTo(x, y + height, x, y, r);
      ctx.arcTo(x, y, x + width, y, r);
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
    }

    drawTree(ctx, x, y, size) {
      ctx.save(); ctx.translate(x, y); ctx.scale(size / 100, size / 100);
      const bark=ctx.createLinearGradient(-8,0,9,0);bark.addColorStop(0,'#654638');bark.addColorStop(.46,'#a77b54');bark.addColorStop(1,'#584238');
      this.oval(ctx, 8, 1, 39, 7, '#173c3a45');ctx.fillStyle=bark;ctx.fillRect(-5,-59,10,59);
      ctx.lineCap='round';ctx.strokeStyle='#815a43';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(-1,-34);ctx.lineTo(-17,-62);ctx.moveTo(2,-41);ctx.lineTo(22,-68);ctx.stroke();
      const crown=(x,y,rx,ry,a,b,c)=>{const f=ctx.createRadialGradient(x-rx*.35,y-ry*.55,1,x,y,rx*1.2);f.addColorStop(0,a);f.addColorStop(.55,b);f.addColorStop(1,c);this.oval(ctx,x+3,y+5,rx+2,ry+2,'#244c4770');this.oval(ctx,x,y,rx,ry,f);};
      crown(0,-57,37,29,'#a5e4a0','#4aa978','#205d5e');
      crown(-20,-69,24,23,'#b5e79b','#63b97d','#25715f');
      crown(21,-72,26,25,'#b4e59a','#4aa675','#236957');
      crown(1,-89,23,22,'#d3ef9e','#7cc67e','#347758');
      for(const [lx,ly,r,color] of [[-17,-78,2.8,'#f3d28a'],[13,-90,2.2,'#fff0b3'],[28,-62,2.4,'#f6d194'],[-27,-60,2,'#fff0b3']]){this.oval(ctx,lx,ly,r*1.5,r*.7,'#fff5d888');this.oval(ctx,lx,ly,r,r,color);}
      ctx.restore();
    }

    drawRoadside(ctx,distance){
      const {width:w,height:h,laneAt,objectY,spread}=this,unit=Math.min(w*.11,h*.21);
      const first=Math.floor(distance/34)+1;
      for(let i=first;i<first+5;i++){
        const ahead=i*34-distance,z=clamp(1-ahead/155,.04,1.04);
        if(ahead<2||ahead>155)continue;
        const base=objectY(z),size=unit*(.16+1.28*z);
        this.drawTree(ctx,laneAt(-1.65,z),base,size*(.82+(i%3)*.12));
        this.drawTree(ctx,laneAt(3.65,z),base,size*(.93+((i+1)%3)*.10));
        if(i%2===0){
          const x=laneAt(i%4===0?-.9:2.9,z),flower=base-size*.08;
          ctx.save();ctx.globalAlpha=.34+.56*z;this.oval(ctx,x,flower,size*.09,size*.035,'#f7d896');
          this.oval(ctx,x-size*.11,flower-size*.02,size*.045,size*.035,'#f7fff0');ctx.restore();
        }
      }
      const candidate=Math.ceil(distance/1000)*1000;
      const delta=candidate-distance;
      if(candidate<1000||Math.abs(delta)>115)return;
      const z=clamp(1-delta/142,.03,1.12),base=objectY(z),scale=.16+1.08*z;
      const panelW=clamp(spread*.77*scale,50,250),panelH=panelW*.34,postW=Math.max(2,panelW*.035);
      const sign=(x,mode)=>{
        const top=base-panelH*.95,postH=panelH*1.2;
        ctx.save();ctx.globalAlpha=clamp(.45+z*.65,0,1);
        this.oval(ctx,x,base+1,panelW*.44,Math.max(1,postW*.7),'#163b3b55');
        ctx.fillStyle='#765439';ctx.fillRect(x-panelW*.31,base-postH,postW,postH);ctx.fillRect(x+panelW*.29,base-postH,postW,postH);
        this.drawRoundedRect(ctx,x-panelW/2-3,top-3,panelW+6,panelH+6,panelH*.12,'#624b37','#e7cf9c');
        const board=ctx.createLinearGradient(x-panelW/2,top,x+panelW/2,top+panelH);board.addColorStop(0,'#315c54');board.addColorStop(.52,'#47765e');board.addColorStop(1,'#274b49');
        this.drawRoundedRect(ctx,x-panelW/2,top,panelW,panelH,panelH*.1,board);
        ctx.strokeStyle='#e4c889';ctx.lineWidth=Math.max(1,postW*.45);ctx.strokeRect(x-panelW/2+postW,top+postW,panelW-2*postW,panelH-2*postW);
        ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff6dc';
        if(mode==='identity'){
          const image=root.document?.getElementById?.('school-crest'),cw=panelH*.72,cx=x-panelW*.34,cy=top+panelH*.5;
          if(image?.complete&&image.naturalWidth)ctx.drawImage(image,cx-cw/2,cy-cw/2,cw,cw);
          else{ctx.beginPath();ctx.arc(cx,cy,cw*.42,0,Math.PI*2);ctx.fillStyle='#f5e8c2';ctx.fill();ctx.fillStyle='#376958';ctx.font=`bold ${Math.max(6,panelH*.36)}px sans-serif`;ctx.fillText('春',cx,cy);}
          const ident=schoolIdentity();ctx.fillStyle='#fff6dc';ctx.textAlign='left';ctx.font=`bold ${Math.max(6,panelH*.19)}px "Microsoft YaHei",sans-serif`;
          ctx.fillText(ident.school,x-panelW*.14,top+panelH*.39,panelW*.63);ctx.font=`600 ${Math.max(5,panelH*.15)}px "Microsoft YaHei",sans-serif`;ctx.fillText(ident.author,x-panelW*.14,top+panelH*.70,panelW*.62);
        }else{
          ctx.font=`900 ${Math.max(8,panelH*.42)}px "Microsoft YaHei",sans-serif`;ctx.fillText(candidate.toLocaleString('zh-CN')+' 米',x,top+panelH*.43,panelW*.88);
          ctx.fillStyle='#f4d38b';ctx.font=`700 ${Math.max(6,panelH*.17)}px "Microsoft YaHei",sans-serif`;ctx.fillText('✦ 旅程里程碑 ✦',x,top+panelH*.76,panelW*.9);
        }
        ctx.restore();
      };
      sign(laneAt(-1.32,z),'identity');sign(laneAt(3.32,z),'distance');
    }

    drawHouse(ctx, x, y, size, coral) {
      ctx.save(); ctx.translate(x, y); ctx.scale(size / 100, size / 100);
      ctx.fillStyle = '#f5fcff'; ctx.fillRect(-44, -58, 88, 58);
      ctx.fillStyle = '#b5d7e6'; ctx.fillRect(20, -58, 24, 58);
      ctx.fillRect(-44, -58, 88, 8);
      ctx.fillStyle = coral ? '#de685d' : '#407192';
      ctx.beginPath(); ctx.moveTo(-53, -56); ctx.lineTo(-12, -92);
      ctx.lineTo(28, -92); ctx.lineTo(54, -56); ctx.closePath(); ctx.fill();
      ctx.fillStyle = coral ? '#ff9180' : '#69a7bf';
      ctx.beginPath(); ctx.moveTo(-53, -56); ctx.lineTo(-12, -92); ctx.lineTo(29, -56); ctx.fill();
      for (const dx of [-34, -13, 8, 29]) {
        ctx.fillStyle = '#457494'; ctx.fillRect(dx, -41, 11, 18);
        ctx.fillStyle = '#99d7eb'; ctx.fillRect(dx + 2, -38, 7, 10);
      }
      ctx.fillStyle = '#416175'; ctx.fillRect(-16, -19, 15, 19);
      ctx.restore();
    }

    drawBackground(ctx) {
      const { width: w, height: h, laneAt, objectY, spread } = this;
      const horizon = objectY(0), unit = Math.min(w * .11, h * .21);
      ctx.fillStyle = this.gradient(ctx, 0, horizon, '#77c6f5', '#e2fbff');
      ctx.fillRect(0, 0, w, h);
      for (const [u, v, scale] of [[.24,.16,.65], [.58,.1,.8], [.83,.21,.45]]) {
        const x = w * u, y = h * v, r = unit * scale;
        this.oval(ctx, x, y, r, r * .15, '#f5fdff');
        this.oval(ctx, x - r * .21, y - r * .15, r * .36, r * .25, '#f5fdff');
        this.oval(ctx, x + r * .19, y - r * .09, r * .28, r * .19, '#f5fdff');
      }
      for (let i = 0; i < 9; i++) {
        this.oval(ctx, w * i / 8, horizon + unit * .3, w * .14,
          unit * (.62 + .25 * Math.sin(i * 2)), i % 2 ? '#8bc9c5' : '#abd9d9');
      }
      ctx.fillStyle = this.gradient(ctx, horizon, h, '#a1e1bb', '#48ad90');
      ctx.fillRect(0, horizon, w, h - horizon);
      for (const side of [-1, 1]) {
        const x = t => w * (.5 + side * t);
        this.drawHouse(ctx, x(.16), horizon + unit * .12, unit * .62, side > 0);
        this.drawHouse(ctx, x(.32), horizon + unit * .32, unit * 1.28, side < 0);
      }
      // Low contrast gravel beneath the paired steel rails.
      const end = Math.sqrt(.7 / .59);
      ctx.fillStyle = this.gradient(ctx, horizon, h, '#bfdae1', '#6e879e');
      ctx.beginPath(); ctx.moveTo(laneAt(-.53, 0), horizon); ctx.lineTo(laneAt(2.53, 0), horizon);
      ctx.lineTo(laneAt(2.53, end), h); ctx.lineTo(laneAt(-.53, end), h); ctx.closePath(); ctx.fill();
      for (let i = 1; i <= 680; i++) {
        const z = end * Math.sqrt(i / 680), lane = 1 + 1.48 * Math.sin(i * 78.233);
        const r = .3 + spread * z * z * .012;
        this.oval(ctx, laneAt(lane, z), objectY(z), r, r * .55, i % 2 ? '#ffffff30' : '#35516e30');
      }
    }

    drawTracks(ctx, distance) {
      const { laneAt, objectY, height, spread } = this;
      const end = Math.sqrt(.7 / .59);
      ctx.fillStyle = '#50657d';
      for (let k = 0; k < 17; k++) {
        const z = (k + distance / 4 % 1) / 15;
        if (z < .14 || z > end) continue;
        const y = objectY(z), thickness = Math.max(1, spread * .039 * z * z);
        for (let lane = 0; lane < 3; lane++) {
          const x = laneAt(lane - .32, z);
          ctx.fillRect(x, y, laneAt(lane + .32, z) - x, thickness);
        }
      }
      const steel = this.gradient(ctx, objectY(0), height, '#a3bbc6', '#d7e9f1');
      ctx.beginPath();
      for (let lane = 0; lane < 3; lane++) for (const side of [-.2,.2]) {
        const center = lane + side;
        ctx.moveTo(laneAt(center, 0), objectY(0));
        ctx.lineTo(laneAt(center + .018, end), height);
        ctx.lineTo(laneAt(center - .018, end), height); ctx.closePath();
      }
      ctx.strokeStyle = '#415b70'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = steel; ctx.fill();
    }

    drawPlayer(ctx, x, y, scale, lift, phase, lean) {
      const stride = Math.sin(phase) * (1 - lift);
      const bob = 2 * Math.abs(stride);
      ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
      this.oval(ctx, 0, 39, 22 - lift * 7, 5, '#1c344f66');
      ctx.translate(0, -64 * lift - bob); ctx.rotate(lean + stride * .032);
      const rect = (x, y, w, h, r, color) => this.drawRoundedRect(ctx, x, y, w, h, r, color);
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        const step = side * stride, foot = 33 - Math.max(0, step) * 10 - lift * (8 + side * 4);
        ctx.strokeStyle = '#233858'; ctx.lineWidth = 9;
        ctx.beginPath(); ctx.moveTo(6 * side, 14); ctx.lineTo((8 + lift * 4) * side, foot); ctx.stroke();
        rect((8 + lift * 4) * side - 6, foot - 1, 12, 8, 3, '#effaff');
        rect((8 + lift * 4) * side - 6, foot - 3, 12, 6, 3, '#ee594d');
        const handX = side * (17 + lift * 9), handY = 13 + step * 6 - lift * 18;
        ctx.lineWidth = 8; ctx.strokeStyle = '#167e83';
        ctx.beginPath(); ctx.moveTo(side * 11, 0); ctx.lineTo(handX, handY); ctx.stroke();
        this.oval(ctx, handX, handY, 4, 4, '#ffc1a4');
      }
      rect(-14, -7, 28, 28, 9, '#105064');
      rect(-13, -8, 26, 26, 8, '#30c5b5');
      rect(-11, -4, 22, 23, 6, '#8f3549');
      rect(-10, -5, 20, 21, 6, '#ff775f');
      rect(-8, 5, 16, 10, 3, '#de4748');
      rect(-4, 1, 8, 3, 1.5, '#fff');
      for (const side of [-1,1]) this.oval(ctx, side * 14, -13, 4, 5, '#ffbc9e');
      this.oval(ctx, 0, -16, 16, 14, '#29314a');
      this.oval(ctx, 0, -23, 17, 13, '#175771');
      this.oval(ctx, -2, -25, 15, 11, '#29b4b5');
      this.oval(ctx, -6, -30, 7, 3, '#77e5d4');
      rect(-17, -21, 34, 7, 3, '#103d5b');
      rect(-6, -20, 12, 4, 2, '#b7eeeb');
      ctx.restore();
    }

    drawObject(ctx, object, x, y, scale, phase = 0) {
      ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
      const obstacle = object.kind === 'obstacle';
      if (!object.magnetFlight) this.oval(ctx, 0, 1, obstacle ? 42 : 15, 5, '#203f5744');
      if (!obstacle) ctx.translate(0, Math.sin(phase) * 2);
      if (object.kind === 'coin') {
        ctx.translate(0, -26); ctx.scale(.66 + .34 * Math.cos(phase), 1);
        this.oval(ctx, 0, 1, 19, 20, '#ab591d');
        this.oval(ctx, 0, -1, 18, 19, '#ffec91');
        this.oval(ctx, 0, -1, 15, 16, this.gradient(ctx, -17, 15, '#ffcf39', '#e88b13'));
        ctx.fillStyle = '#fff8b9'; ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = i * Math.PI / 5, r = i % 2 ? 5 : 12;
          ctx.lineTo(Math.sin(a) * r, -1 - Math.cos(a) * r);
        }
        ctx.fill();
      } else if (object.kind === 'shield') {
        ctx.fillStyle = this.gradient(ctx, -53, -7, '#62def9', '#1665b9'); ctx.strokeStyle = '#e3fbff'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(0, -53); ctx.lineTo(22, -44); ctx.lineTo(16, -20); ctx.lineTo(0, -7); ctx.lineTo(-16, -20); ctx.lineTo(-22, -44); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#f3ffff'; ctx.fillRect(-3, -42, 6, 22); ctx.fillRect(-11, -34, 22, 6);
      } else if (object.kind === 'magnet') {
        ctx.strokeStyle = '#dc414e'; ctx.lineWidth = 11; ctx.lineCap = 'square';
        ctx.beginPath(); ctx.moveTo(-14, -43); ctx.lineTo(-14, -24); ctx.arc(0, -24, 14, Math.PI, 0, true); ctx.lineTo(14, -43); ctx.stroke();
        ctx.strokeStyle = '#e0f1f5'; ctx.beginPath(); ctx.moveTo(-14, -43); ctx.lineTo(-14, -35); ctx.moveTo(14, -43); ctx.lineTo(14, -35); ctx.stroke();
      } else if (object.action === 'lane') {
        this.drawRoundedRect(ctx, -36, -71, 72, 72, 5, this.gradient(ctx, -71, 0, '#8e6173', '#593d54'));
        ctx.strokeStyle = '#cbd9ec'; ctx.lineWidth = 7; ctx.strokeRect(-32, -67, 64, 64);
        ctx.beginPath(); ctx.moveTo(-30, -65); ctx.lineTo(30, -5); ctx.moveTo(30, -65); ctx.lineTo(-30, -5); ctx.stroke();
        this.drawRoundedRect(ctx, -35, -71, 70, 6, 2, '#ea5147');
      } else {
        for (const x of [-39, 32]) this.drawRoundedRect(ctx, x, -30, 7, 33, 2, '#354d67');
        this.drawRoundedRect(ctx, -43, -31, 86, 17, 4, this.gradient(ctx, -31, -14, '#ff7862', '#bd3042'));
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-8, -19); ctx.lineTo(0, -26); ctx.lineTo(8, -19); ctx.stroke();
      }
      ctx.restore();
    }

    render(snapshot,now=performance.now()) {
      if (!this.ctx || !snapshot) return;
      const renderStart=performance.now();
      if (!this.width || !this.height) this.resize();
      if (!this.width || !this.height) return;
      const ctx = this.ctx, w = this.width, h = this.height;
      if (this.background) ctx.drawImage(this.background, 0, 0, w, h);
      else this.drawBackground(ctx);
      const { spread, laneAt, objectY } = this;
      this.drawTracks(ctx, snapshot.distance);
      this.drawRoadside(ctx,snapshot.distance);
      const action = snapshot.lastAction;
      const age = (snapshot.elapsed - (action?.at || 0)) * 1000;
      const jumpAge = snapshot.elapsed - snapshot.jumpAt;
      const lift = jumpAge >= 0 && jumpAge < snapshot.jumpDuration ? Math.sin(jumpAge / snapshot.jumpDuration * Math.PI) : 0;
      const laneAction = snapshot.laneAction || action;
      const t = clamp((snapshot.elapsed - (laneAction?.at || 0)) / .22, 0, 1);
      const moving = laneAction?.type === 'lane' && t < 1;
      const visualLane = moving ? lerp(laneAction.fromLane, laneAction.toLane, t * t * (3 - 2 * t)) : snapshot.playerLane;
      const lean = moving ? Math.sin(t * Math.PI) * (laneAction.toLane - laneAction.fromLane) * .2 : 0;
      const playerScale = Math.min(spread / 72, h / 306);
      const playerX = laneAt(visualLane, 1), groundY = objectY(1) - 38 * playerScale;
      const playerY = groundY - lift * 64 * playerScale;
      const hazard=incoming(snapshot);
      for (const object of snapshot.objects.slice().sort((a, b) => a.z - b.z)) {
        const flight = object.magnetFlight, pull = magneticProgress(object, snapshot.elapsed);
        const p = flight ? flight.z : clamp(object.z, 0, 1);
        const x = lerp(laneAt(object.lane, p), playerX, pull);
        const targetY = playerY + 10 * playerScale;
        const y = lerp(objectY(p), targetY, pull) - Math.sin(pull * Math.PI) * 24;
        const scale = lerp((.17 + p * p * .83) * spread / 100, spread / 110, pull) * (1 - pull * .6);
        this.drawObject(ctx, object, x, y, scale, snapshot.elapsed * 5 + (object.id || 0));
        if(object===hazard){
          const top=y-(object.action==='jump'?44:83)*scale;
          ctx.fillStyle='#b53524';ctx.beginPath();ctx.arc(x,top,12,0,Math.PI*2);ctx.fill();
          ctx.fillStyle='#ffffff';ctx.fillRect(x-2,top-8,4,9);ctx.fillRect(x-2,top+4,4,3);
        }
      }
      const impactAge = snapshot.lastImpact ? snapshot.elapsed - snapshot.lastImpact.at : 10;
      const hitShake = snapshot.lastImpact?.type === 'hit' && impactAge >= 0 && impactAge < .34;
      const shake = hitShake ? Math.sin(impactAge * 105) * (1 - impactAge / .34) * 7 : 0;
      this.drawPlayer(ctx, playerX + shake, groundY, playerScale, lift, snapshot.elapsed * 8 + snapshot.distance * 1.25, lean);
      if (snapshot.lastCoinAt != null && snapshot.elapsed - snapshot.lastCoinAt < 1.15) {
        const age = snapshot.elapsed - snapshot.lastCoinAt, y = playerY - 58 * playerScale - age * 34 * playerScale;
        ctx.save(); ctx.translate(playerX + shake, y);
        ctx.globalAlpha = Math.min(1, (1.15 - age) * 4);
        ctx.scale(.15 + .85 * Math.abs(Math.cos(age * 8)), 1);
        ctx.fillStyle = '#efbd3c'; ctx.strokeStyle = '#fff3b5'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.ellipse(0, 0, 11 * playerScale, 14 * playerScale, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#946b19'; ctx.fillRect(-1.5 * playerScale, -7 * playerScale, 3 * playerScale, 14 * playerScale); ctx.restore();
      }
      if (snapshot.shield || snapshot.magnetRemaining > 0) {
        ctx.save(); ctx.strokeStyle = snapshot.shield ? '#70b8d1' : '#c8807a'; ctx.lineWidth = 3;
        ctx.globalAlpha = .65; ctx.beginPath(); ctx.ellipse(playerX, playerY, 32 * playerScale, 44 * playerScale, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }
      const pickupAge = snapshot.lastPickup ? snapshot.elapsed - snapshot.lastPickup.at : 5;
      if (pickupAge >= 0 && pickupAge < .8) {
        ctx.save(); ctx.globalAlpha = 1 - pickupAge / .8; ctx.strokeStyle = '#65f2df'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(playerX, playerY - 20, 20 + pickupAge * 100, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }
      const breakAge = snapshot.lastImpact?.type === 'shield' ? snapshot.elapsed - snapshot.lastImpact.at : 10;
      if (breakAge >= 0 && breakAge < .48) {
        ctx.save(); ctx.globalAlpha = 1 - breakAge / .48; ctx.fillStyle = '#9ce8f2';
        for (let i = 0; i < 8; i++) {
          const angle = i * Math.PI / 4, distance = (18 + breakAge * 110) * playerScale;
          const sx = playerX + Math.cos(angle) * distance, sy = playerY - 18 * playerScale + Math.sin(angle) * distance;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(angle + breakAge * 5);
          ctx.beginPath(); ctx.moveTo(0, -6 * playerScale); ctx.lineTo(5 * playerScale, 4 * playerScale); ctx.lineTo(-5 * playerScale, 4 * playerScale); ctx.closePath(); ctx.fill(); ctx.restore();
        }
        ctx.restore();
      }
      if (action?.type && action.type !== 'run' && age >= 0 && age < 500) {
        ctx.save(); ctx.globalAlpha = 1 - age / 500; ctx.strokeStyle = action.type === 'jump' ? '#94f6e4' : '#76c9fa'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(playerX, playerY - 28, 28 + age * .04, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }
      paintHud(ctx, this.layout, hudValues(snapshot), true);
      this.lastDrawMs=performance.now()-renderStart;
      if(this.lastDrawAt!==null&&now>this.lastDrawAt){this.drawFrames.push(now-this.lastDrawAt);if(this.drawFrames.length>180)this.drawFrames.shift();}
      this.lastDrawAt=now;
    }

    stats(){const frames=[...this.drawFrames].sort((a,b)=>a-b),pct=p=>frames.length?frames[Math.max(0,Math.ceil(frames.length*p)-1)]:0;return {renderer:'Canvas2D',mode:'lite-2d',resolution:this.width+'x'+this.height,backingPixels:this.canvas?.width*this.canvas?.height||0,targetFps:30,fps:frames.length?+(1000/(frames.reduce((a,b)=>a+b,0)/frames.length)).toFixed(1):null,frameIntervalMs:{p95:+pct(.95).toFixed(2)},drawMs:+(this.lastDrawMs||0).toFixed(2)};}

    destroy() {
      this.resizeObserver?.disconnect();
      this.background = this.canvas = this.ctx = null;
    }
  }

  /* Three.js diorama, loaded on demand through the page importmap. RunnerWorld2D stays as the fallback. */
  function build3D(THREE, kit) {
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const ease = t => t * t * (3 - 2 * t);
    const LANE_W = 4.4, SEG_L = 40, SEG_N = 8, OBJ_FAR = 60, SLEEPER_GAP = 1.8, SLEEPER_N = 180;
    const matCache = new Map(), geoCache = new Map();
    let activeWorlds = 0;
    const mat = (color, o) => { const k = color + JSON.stringify(o || {}); if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial(Object.assign({ color, roughness: .78, metalness: .02 }, o || {}))); return matCache.get(k); };
    const geom = (key, make) => { if (!geoCache.has(key)) geoCache.set(key, make()); return geoCache.get(key); };
    const boxG = (w, h, d) => geom('b' + [w, h, d], () => new THREE.BoxGeometry(w, h, d));
    const cylG = (rt, rb, h, n) => geom('c' + [rt, rb, h, n], () => new THREE.CylinderGeometry(rt, rb, h, n));
    const sphG = (r, d) => geom('s' + [r, d], () => new THREE.IcosahedronGeometry(r, d));
    const rng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const put = (parent, g, m, x, y, z, shadow = true) => { const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = shadow; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
    const box = (p, w, h, d, c, x, y, z, o, sh) => put(p, boxG(w, h, d), mat(c, o), x, y, z, sh);
    const cyl = (p, rt, rb, h, c, x, y, z, o, n = 14) => put(p, cylG(rt, rb, h, n), mat(c, o), x, y, z);
    const ball = (p, r, c, x, y, z, o, d = 2) => put(p, sphG(r, d), mat(c, o), x, y, z);
    const canvasTex = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    const roundRect = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
    const uvTile = (geo, w, h, d, t) => { const uv = geo.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let f = 0; f < 6; f++) for (let j = 0; j < 4; j++) { const k = f * 4 + j; uv.setXY(k, uv.getX(k) * dims[f][0] / t, uv.getY(k) * dims[f][1] / t); } uv.needsUpdate = true; };
    /* Merges the static pieces of one scenery segment into one mesh per material to keep draw calls low. */
    const mergeBatches = (parent, batches) => {
      for (const e of batches.values()) {
        let vc = 0, ic = 0;
        for (const g of e.list) { vc += g.attributes.position.count; ic += g.index ? g.index.count : g.attributes.position.count; }
        const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), uv = new Float32Array(vc * 2), idx = new Uint32Array(ic);
        let vo = 0, io = 0;
        for (const g of e.list) {
          const n = g.attributes.position.count;
          pos.set(g.attributes.position.array, vo * 3); nor.set(g.attributes.normal.array, vo * 3); uv.set(g.attributes.uv.array, vo * 2);
          if (g.index) { const a = g.index.array; for (let k = 0; k < a.length; k++) idx[io + k] = a[k] + vo; io += a.length; } else { for (let k = 0; k < n; k++) idx[io + k] = vo + k; io += n; }
          vo += n; g.dispose();
        }
        const bg = new THREE.BufferGeometry();
        bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bg.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); bg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); bg.setIndex(new THREE.BufferAttribute(idx, 1));
        const mesh = new THREE.Mesh(bg, e.m); mesh.userData.stationPart=true; mesh.castShadow = !!e.m.userData.shadow; mesh.receiveShadow = true; parent.add(mesh);
      }
    };

    class RunnerWorld3D {
      constructor(canvas) {
        this.canvas = canvas; this.dpr = 1; this.width = 0; this.height = 0; this.lost = false;
        const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      this.renderer = r;
      this.lastFrameNow=null;this.lastRenderMs=0;this.frameSamples=[];
        r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.08;
        r.shadowMap.autoUpdate=false; r.shadowMap.needsUpdate=true;
        this.shadowElapsed=-Infinity;
        r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
        canvas.addEventListener('webglcontextlost', this.onLost = e => { e.preventDefault(); this.lost = true; });
        canvas.addEventListener('webglcontextrestored', this.onRestored = () => { this.lost = false; });
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(52, 16 / 9, .1, 700);
        this.scroll = 0; this.trainZ = -140;
        activeWorlds++;
        this.objects = new Map(); this.objectPool = new Map(); this.segments = []; this.clouds = [];
        this.glowTex = canvasTex(64, 64, (c, w, h) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(207,238,255,.9)'); g.addColorStop(1, 'rgba(207,238,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
        this.glowMat = new THREE.SpriteMaterial({ map: this.glowTex, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
        this.signMat = new THREE.MeshStandardMaterial({ map: canvasTex(768, 256, (c, w, h) => paintSchoolBoard(c, w, h)), roughness: .5 });
        this.buildTextures(); this.buildSky(); this.buildGround(); this.buildTracks(); this.buildSegments();
        this.buildTrain(); this.buildPlayer(); this.buildFx(); this.buildHud();
        this.resizeObserver = typeof ResizeObserver === 'function' && canvas.parentElement ? new ResizeObserver(() => this.resize()) : null;
        this.resizeObserver?.observe(canvas.parentElement);
        this.resize();
      }

      buildTextures() {
        const rep = t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }, rnd = rng(31);
        const speck = (c, w, h, n, cols, rmax) => { for (let i = 0; i < n; i++) { c.fillStyle = cols[i % cols.length]; c.beginPath(); c.arc(rnd() * w, rnd() * h, .6 + rnd() * rmax, 0, 7); c.fill(); } };
        const ballast = rep(canvasTex(256, 256, (c, w, h) => {
          c.fillStyle = '#8696a4'; c.fillRect(0, 0, w, h);
          speck(c, w, h, 1600, ['#42576b88', '#b9cbd877', '#687b9088', '#d5e4ec55'], 2.4);
        }));
        const roofT = rep(canvasTex(64, 64, (c, w, h) => {
          c.fillStyle = '#56869a'; c.fillRect(0, 0, w, h);
          speck(c, w, h, 80, ['#e0faff29', '#17375425'], 1.4);
        }));
        const brick = rep(canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#e0d2b6'; c.fillRect(0, 0, w, h); for (let row = 0; row < 8; row++) for (let col = -1; col < 4; col++) { const x = col * 32 + (row % 2) * 16, y = row * 16; c.fillStyle = ['#b9806a', '#c28b72', '#ae7761'][(row * 3 + col + 8) % 3]; c.fillRect(x + 1, y + 1, 30, 14); } speck(c, w, h, 160, ['rgba(255,236,210,.12)', 'rgba(70,40,30,.1)'], 1.4); }));
        const facade = (wall, glass, lit) => rep(canvasTex(128, 128, (c, w, h) => { c.fillStyle = wall; c.fillRect(0, 0, w, h); speck(c, w, h, 120, ['rgba(255,244,220,.12)', 'rgba(90,70,50,.08)'], 2); for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) { const x = 10 + i * 40, y = 12 + j * 60; c.fillStyle = '#a3bac9'; c.fillRect(x - 3, y + 44, 30, 5); c.fillStyle = '#6d6a60'; c.fillRect(x - 2, y - 2, 28, 46); c.fillStyle = rnd() > .78 ? lit : glass; c.fillRect(x, y, 24, 42); c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(x + 2, y + 2, 6, 38); c.fillStyle = '#6d6a60'; c.fillRect(x + 11, y, 2, 42); } }));
        const sm = (o, tile, shadow) => { const m = new THREE.MeshStandardMaterial(o); m.userData.tile = tile || 0; m.userData.shadow = !!shadow; return m; };
        const board = (bg, fg) => { const t = canvasTex(768, 256, (c, w, h) => paintSchoolBoard(c, w, h, bg, fg)); return new THREE.MeshStandardMaterial({ map: t, roughness: .5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .32 }); };
        this.signMat.emissive.setHex(0xffffff); this.signMat.emissiveMap = this.signMat.map; this.signMat.emissiveIntensity = .32;
        this.sm = {
          conc: sm({ color: 0x97acbb, roughness: .95 }, 0, true), edge: sm({ color: 0xc3d6e0, roughness: .8 }, 0, false),
          dark: sm({ color: 0x3f4a47, roughness: .6 }, 0, false), steel: sm({ color: 0x5d6b66, roughness: .45, metalness: .55 }, 0, true), cream: sm({ color: 0xd4e6ed, roughness: .6 }, 0, true),
          roof: sm({ map: roofT, roughness: .62 }, 3, true), under: sm({ color: 0xadc7d3, roughness: .8 }, 0, false), wood: sm({ color: 0x936566, roughness: .85 }, 0, false),
          hedge: sm({ color: 0x7fae72, roughness: .95 }, 0, false), brick: sm({ map: brick, roughness: .95 }, 4, false), ballast: sm({ map: ballast, roughness: 1 }, 3, false),
          rail: sm({ color: 0xc8ced0, metalness: .75, roughness: .32 }, 0, false), flange: sm({ color: 0x59605f, metalness: .5, roughness: .5 }, 0, false), sleeper: sm({ color: 0x586579, roughness: .92 }, 0, false),
          facadeA: sm({ map: facade('#dce7ed', '#8fb7b8', '#dcfaff'), roughness: .9 }, 8, false), facadeB: sm({ map: facade('#cad7e2', '#9ab4c4', '#dcfaff'), roughness: .9 }, 8, false), cap: sm({ color: 0x94b1bd, roughness: .9 }, 0, false),
          trunk: sm({ color: 0x9b7b5b, roughness: .9 }, 0, false), leafA: sm({ color: 0x79ac7f, roughness: .85 }, 0, false), leafB: sm({ color: 0x93bd88, roughness: .85 }, 0, false), leafC: sm({ color: 0xa8c796, roughness: .85 }, 0, false),
          lamp: new THREE.MeshStandardMaterial({ color: 0xe3f8ff, emissive: 0xd6f4ff, emissiveIntensity: 1.8, toneMapped: false }),
          glow: new THREE.MeshBasicMaterial({ map: this.glowTex, transparent: true, opacity: .4, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
          boardA: this.signMat, boardB: board('#e8f1e2', '#2f6a59'), boardC: board('#e0f2fc', '#8a4a34'), ad1: board('#d8f6f2', '#235573'), ad2: board('#dff0ea', '#3f7a68')
        };
      }

      refreshIdentity(){
        const boards=[['boardA','#effcff','#285e50'],['boardB','#e8f1e2','#2f6a59'],['boardC','#e0f2fc','#8a4a34'],['ad1','#d8f6f2','#235573'],['ad2','#dff0ea','#3f7a68']];
        for(const [key,bg,fg]of boards){const texture=this.sm[key]?.map,canvas=texture?.image,ctx=canvas?.getContext?.('2d');if(!ctx)continue;paintSchoolBoard(ctx,canvas.width,canvas.height,bg,fg);texture.needsUpdate=true;}
      }

      buildSky() {
        // Only the camera-independent horizon is baked. Clouds, the moving
        // railway and every playable object remain in the live scene.
        const s = this.horizon = new THREE.Scene();
        s.fog = this.scene.fog = new THREE.Fog(0xe0f4ff, 85, 325);
        const g = new THREE.SphereGeometry(450, 32, 18), pos = g.attributes.position, col = [], top = new THREE.Color(0x8fcad0), mid = new THREE.Color(0xd3f0fc), hor = new THREE.Color(0xe0f4ff), tmp = new THREE.Color();
        for (let i = 0; i < pos.count; i++) { const t = clamp(pos.getY(i) / 450, 0, 1); if (t < .35) tmp.copy(hor).lerp(mid, t / .35); else tmp.copy(mid).lerp(top, (t - .35) / .65); col.push(tmp.r, tmp.g, tmp.b); }
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false })));
        const sun = new THREE.Mesh(new THREE.SphereGeometry(16, 24, 16), new THREE.MeshBasicMaterial({ color: 0xf9ffff, fog: false, toneMapped: false })); sun.position.set(110, 95, -330); s.add(sun);
        const halo = new THREE.Mesh(new THREE.SphereGeometry(36, 24, 16), new THREE.MeshBasicMaterial({ color: 0xdef6ff, transparent: true, opacity: .2, fog: false, depthWrite: false, toneMapped: false })); halo.position.copy(sun.position); s.add(halo);
        const r = rng(11), greens = [0x9dbd86, 0xb2cc98, 0x8fb57f];
        for (let i = 0; i < 9; i++) { const h = new THREE.Mesh(new THREE.SphereGeometry(55 + r() * 40, 28, 14), new THREE.MeshStandardMaterial({ color: greens[i % 3], roughness: 1 })); h.scale.y = .42; h.position.set(-340 + i * 85 + r() * 30, -8, -270 - r() * 40); s.add(h); }
        const cloudMat = new THREE.MeshBasicMaterial({ color: 0xfffaf0, transparent: true, opacity: .92, fog: false, toneMapped: false });
        for (let i = 0; i < 7; i++) { const c = new THREE.Group(); for (let k = 0; k < 5; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(10 + r() * 9, 18, 12), cloudMat); b.position.set(k * 13 - 26, r() * 5, r() * 8); b.scale.y = .6; c.add(b); } c.position.set(-300 + i * 95, 75 + r() * 35, -250 - r() * 120); this.scene.add(c); this.clouds.push(c); }
        this.buildLighting(this.scene);
        // Duplicate the same light colours for the one-time mountain pass.
        this.buildLighting(s);
        s.traverse(o=>{if(o.isLight)o.castShadow=false;});
      }

      bakeHorizon(){
        const r=this.renderer;
        r.render(this.horizon,this.camera);
        const cv=document.createElement('canvas');
        cv.width=this.canvas.width;cv.height=this.canvas.height;
        cv.getContext('2d').drawImage(this.canvas,0,0);
        const tex=new THREE.CanvasTexture(cv);
        tex.colorSpace=THREE.SRGBColorSpace;
        tex.generateMipmaps=false;tex.minFilter=THREE.LinearFilter;
        this.scene.background?.dispose?.();
        this.scene.background=tex;
        r.shadowMap.needsUpdate=true;
      }

      buildLighting(s){
        let light = null;
        if (kit && kit.sunnyLights) light = kit.sunnyLights(s, 55);
        else { s.add(new THREE.HemisphereLight(0xf4fcff, 0x91aa82, 2.5)); light = new THREE.DirectionalLight(0xf2faff, 3); light.castShadow = true; Object.assign(light.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 150 }); light.shadow.normalBias = .045; s.add(light); }
        light.position.set(-26, 42, 22); if (light.color) light.color.setHex(0xf6fbff); light.target.position.set(0, 0, -18); s.add(light.target); light.shadow.mapSize.set(2048, 2048); light.shadow.camera.far = 140; light.shadow.camera.updateProjectionMatrix();
        const fill = new THREE.DirectionalLight(0xbcd8e8, .5); fill.position.set(30, 18, -20); s.add(fill);
      }

      buildGround() {
        const r = rng(7);
        const tex = canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#a9c78a'; c.fillRect(0, 0, w, h); const cols = ['rgba(120,164,98,.16)', 'rgba(204,222,150,.18)', 'rgba(150,190,120,.14)']; for (let i = 0; i < 520; i++) { c.fillStyle = cols[i % 3]; c.beginPath(); c.arc(r() * w, r() * h, 2 + r() * 9, 0, 7); c.fill(); } });
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(50, 50); this.grassTex = tex;
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ map: tex, roughness: .95 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -.05; ground.receiveShadow = true; this.scene.add(ground);
        { const bw = LANE_W * 3 + 2.4, bg = new THREE.BoxGeometry(bw, .3, 460); uvTile(bg, bw, .3, 460, 3); put(this.scene, bg, this.sm.ballast, 0, .05, -170, false); }
      }

      buildTracks() {
        for (let l = 0; l < 3; l++) for (const s of [-.78, .78]) { put(this.scene, boxG(.14, .18, 460), this.sm.rail, (l - 1) * LANE_W + s, .3, -170, false); put(this.scene, boxG(.34, .05, 460), this.sm.flange, (l - 1) * LANE_W + s, .23, -170, false); }
        this.sleepers = new THREE.InstancedMesh(boxG(2.5, .14, .5), this.sm.sleeper, 3 * SLEEPER_N); this.sleepers.receiveShadow = true; this.sleepers.frustumCulled = false; this.scene.add(this.sleepers);
        // The repeating track needs only one translation per frame, not hundreds of matrix writes.
        const matrix = new THREE.Matrix4();
        for (let lane = 0; lane < 3; lane++) for (let k = 0; k < SLEEPER_N; k++) {
          this.sleepers.setMatrixAt(lane * SLEEPER_N + k, matrix.makeTranslation((lane - 1) * LANE_W, .25, 10 - k * SLEEPER_GAP));
        }
      }

      buildSegments() {
        const repeated=new Map();
        for(let i=0;i<SEG_N;i++){
          const segment=this.makeSegment(i);
          segment.traverse(o=>{if(o!==segment){o.updateMatrix();o.matrixAutoUpdate=false;}});
          this.scene.add(segment);this.segments.push(segment);
          for(const o of segment.children){
            if(!o.userData.stationPart)continue;
            if(!repeated.has(o.material))repeated.set(o.material,[]);
            repeated.get(o.material).push(o);
          }
        }
        // Identical platforms repeat every SEG_L. Different trees, facades and
        // village meshes stay attached to their original, seeded segments.
        this.platform=new THREE.Group();
        this.scene.add(this.platform);
        const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
        const offset=new THREE.Matrix4();
        for(const [material,parts] of repeated){
          if(parts.length!==SEG_N)continue;
          const g=parts[0].geometry;
          if(!parts.every(({geometry:h})=>same(h.index.array,g.index.array)&&
             ['position','uv','normal'].every(k=>same(h.attributes[k].array,g.attributes[k].array))))continue;
          const batch=new THREE.InstancedMesh(g,material,SEG_N);
          batch.castShadow=parts[0].castShadow;batch.receiveShadow=true;
          parts.forEach((part,i)=>{
            batch.setMatrixAt(i,offset.makeTranslation(0,0,-SEG_L*i));
            part.removeFromParent();if(i)part.geometry.dispose();
          });
          this.platform.add(batch);
        }
      }

      tree(g, x, z, s, r) {
        const t = new THREE.Group(); t.position.set(x, 0, z); t.scale.setScalar(s); g.add(t);
        cyl(t, .22, .38, 3.2, 0x9b7b5b, 0, 1.6, 0, {}, 8);
        const cols = [0x79ac7f, 0x93bd88, 0xa8c796];
        for (let k = 0; k < 4; k++) { const c = ball(t, 1.5 + r() * .6, cols[k % 3], (r() - .5) * 1.8, 3.6 + k * .55, (r() - .5) * 1.8, { roughness: .85 }, 2); c.scale.y = .88; }
      }

      fallbackHouse(g, x, z, s, rot, rv) {
        const h = new THREE.Group(); h.position.set(x, 0, z); h.rotation.y = rot; g.add(h);
        box(h, s * .9, s * .62, s * .9, 0xdfeaf1, 0, s * .31, 0);
        const roof = cyl(h, 0, s * .72, s * .4, rv > .5 ? 0xc9785a : 0x53889b, 0, s * .82, 0, {}, 4); roof.rotation.y = Math.PI / 4;
        box(h, s * .2, s * .34, .1, 0x87a58a, 0, s * .17, -s * .46);
      }

      makeSegment(i) {
        const g = new THREE.Group(), r = rng(100 + i * 31), L = SEG_L, hl = L / 2, S = this.sm, B = new Map();
        const add = (m, geo, x, y, z, ry, rz) => { if (ry || rz) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, ry || 0, rz || 0))); geo.translate(x, y, z); let e = B.get(m); if (!e) { e = { m, list: [] }; B.set(m, e); } e.list.push(geo); };
        const bx = (m, w, h, d, x, y, z, ry, rz) => { const geo = new THREE.BoxGeometry(w, h, d); if (m.userData.tile) uvTile(geo, w, h, d, m.userData.tile); add(m, geo, x, y, z, ry, rz); };
        const pn = (m, w, h, x, y, z, ry) => add(m, new THREE.PlaneGeometry(w, h), x, y, z, ry, 0);
        const place = (name, x, z, size, rot) => { const m = kit && kit.village && kit.village.place(g, name, x, 0, z, size, rot); if (!m) this.fallbackHouse(g, x, z, size, rot, r()); return m; };
        const tree = (x, z, sc) => { const lc = [S.leafA, S.leafB, S.leafC]; add(S.trunk, new THREE.CylinderGeometry(.22 * sc, .38 * sc, 3.2 * sc, 6), x, 1.6 * sc, z); for (let k = 0; k < 4; k++) { const bg = new THREE.IcosahedronGeometry((1.5 + r() * .6) * sc, 1); bg.scale(1, .88, 1); add(lc[k % 3], bg, x + (r() - .5) * 1.8 * sc, (3.6 + k * .55) * sc, z + (r() - .5) * 1.8 * sc); } };
        /* Platform, canopy, hanging school boards and bench */
        const platform = (s, boards, benchZ) => {
          const cx = s * 11.4, ry = -s * Math.PI / 2, lx = s * 10.4;
          bx(S.conc, 5, 1.1, L, cx, .55, 0);
          for (const z of [-15, -5, 5, 15]) { bx(S.steel, .26, 3.9, .26, s * 13.3, 3.05, z); bx(S.edge, .5, .16, .5, s * 13.3, 1.18, z); bx(S.steel, 5.2, .26, .2, cx + s * .2, 4.93, z); }
          bx(S.roof, 5.8, .18, L, s * 11.9, 5.12, 0, 0, s * .07); bx(S.under, 5.5, .05, L, s * 11.9, 4.99, 0, 0, s * .07); bx(S.cream, .22, .42, L, s * 9.0, 4.93, 0);
          for (const o of [-1.9, 0, 1.9]) bx(S.steel, .12, .14, L, cx + o, 4.84, 0);
          for (const z of [-10, 0, 10]) { bx(S.lamp, .5, .06, 1.4, lx, 4.84, z); pn(S.glow, 3.4, 3.4, lx, 4.5, z, 0); }
          for (const b of boards) { const m = b[0], z = b[1]; bx(S.cream, .24, 1.3, 3.6, s * 9.55, 3.55, z); bx(S.steel, .05, .62, .05, s * 9.55, 4.51, z - 1.3); bx(S.steel, .05, .62, .05, s * 9.55, 4.51, z + 1.3); pn(m, 3.3, 1.15, s * 9.42, 3.55, z, ry); }
          bx(S.wood, .65, .1, 2.3, s * 12.5, 1.6, benchZ); bx(S.wood, .1, .55, 2.3, s * 12.85, 1.95, benchZ); for (const dz of [-.9, .9]) bx(S.dark, .5, .5, .1, s * 12.5, 1.35, benchZ + dz);
        };
        platform(1, [[S.boardA, -4], [S.boardB, 11]], 2);
        platform(-1, [[S.boardC, 5], [S.boardA, -11]], -7);
        /* right: brick back wall with light boxes and planters */
        bx(S.brick, .5, 3.6, L, 14.4, 1.9, 0); bx(S.edge, .7, .14, L, 14.4, 3.77, 0);
        for (const a of [[S.ad1, -12], [S.ad2, 0], [S.ad1, 12]]) { bx(S.dark, .12, 1.5, 3.5, 14.1, 2.6, a[1]); pn(a[0], 3.3, 1.24, 14.02, 2.6, a[1], -Math.PI / 2); }
        for (const z of [-10, 10]) { bx(S.wood, .8, .5, 5, 13.5, 1.35, z); bx(S.hedge, .7, .5, 4.7, 13.5, 1.85, z); }
        /* left: platform fence, crates, parallel track with ballast, rails and sleepers, retaining wall */
        for (let k = 0; k <= 10; k++) bx(S.cream, .14, 1.3, .14, -14.6, 1.75, -hl + k * L / 10);
        for (const y of [1.8, 2.3]) bx(S.cream, .08, .1, L, -14.6, y, 0);
        bx(S.wood, 1.1, 1.1, 1.1, -13.1, 1.65, 10); bx(S.wood, .9, .9, .9, -13.2, 2.65, 10);
        bx(S.ballast, 3.8, .3, L, -18, .05, 0);
        for (const s2 of [-.78, .78]) { bx(S.rail, .14, .18, L, -18 + s2, .3, 0); bx(S.flange, .32, .05, L, -18 + s2, .23, 0); }
        for (let k = 0; k < 22; k++) bx(S.sleeper, 2.5, .14, .5, -18, .25, -hl + (k + .5) * L / 22);
        bx(S.brick, .5, 2.2, L, -21, .9, 0); bx(S.edge, .7, .14, L, -21, 2.07, 0);
        /* distant street blocks with windowed facades fade into the warm fog */
        for (const s2 of [-1, 1]) for (let k = 0; k < 2; k++) {
          const w = 8 + r() * 6, d = 12 + r() * 8, h = 12 + r() * 16 - k * 3, x = s2 * (42 + k * 22 + r() * 6), z = -hl + 10 + k * 20 + (r() - .5) * 6;
          bx(r() > .5 ? S.facadeA : S.facadeB, w, h, d, x, h / 2 - .1, z); bx(S.cap, w + .5, .5, d + .5, x, h + .15, z);
        }
        /* village beyond the platforms */
        place(r() > .5 ? 'building-small-a' : 'building-small-b', 25.5 + r() * 2, -9 - r() * 3, 9.5, -Math.PI / 2);
        place(r() > .5 ? 'building-garage' : 'building-small-a', 25 + r() * 3, 9 + r() * 5, 9, -Math.PI / 2);
        place(r() > .5 ? 'building-small-b' : 'building-small-a', -30 - r() * 2, -8 + r() * 4, 9.5, Math.PI / 2);
        place('building-garage', -29 - r() * 3, 10 + r() * 4, 9, Math.PI / 2);
        if (kit && kit.village) { kit.village.place(g, 'grass-trees', 19, 0, 0, 9, r() * 6); kit.village.place(g, 'grass-trees-tall', -24, 0, -3, 9, r() * 6); }
        for (let k = 0; k < 5; k++) { tree(17 + r() * 3 + (k % 2) * 13, -hl + 4 + k * 8 + r() * 3, .8 + r() * .5); tree(-24 - r() * 6, -hl + 3 + k * 8 + r() * 3, .8 + r() * .5); }
        mergeBatches(g, B);
        return g;
      }

      buildCar(first) {
        const c = new THREE.Group();
        box(c, 3.2, 1.9, 10, 0xd8785a, 0, 1.55, 0); box(c, 3.2, 1.9, 10, 0xe7f4ff, 0, 3.4, 0); box(c, 3.26, .2, 10.04, 0x5f7f6e, 0, 2.5, 0);
        const roof = cyl(c, 1.6, 1.6, 10, 0xbdced8, 0, 4.35, 0, { roughness: .5 }, 24); roof.rotation.x = Math.PI / 2; roof.scale.set(1, 1, .3);
        for (const s of [-1, 1]) for (let k = 0; k < 5; k++) box(c, .06, 1, 1.4, 0x86b8b6, s * 1.62, 3.55, -3.8 + k * 1.9, { emissive: 0xa5d6d0, emissiveIntensity: .22, roughness: .12, metalness: .3 }, false);
        for (const z of [-3.2, 3.2]) { box(c, 2.5, .45, 2.4, 0x39413f, 0, .85, z); for (const s of [-1, 1]) for (const dz of [-.8, .8]) { const w = cyl(c, .5, .5, .26, 0x2b2f2f, s * 1.25, .62, z + dz, { metalness: .5, roughness: .4 }, 18); w.rotation.z = Math.PI / 2; } }
        if (first) for (const s of [-1, 1]) ball(c, .28, 0xedfcff, s * .85, 2.3, -5.06, { emissive: 0xd6f8ff, emissiveIntensity: 1.6, toneMapped: false }, 1);
        return c;
      }

      buildTrain() {
        const t = new THREE.Group(), n = 8, L = 10.6;
        for (let k = 0; k < n; k++) { const c = this.buildCar(k === 0); c.position.z = (k - (n - 1) / 2) * L; t.add(c); }
        // All eight carriages move as one. Keep the original materials and
        // matrices, but submit each identical part once.
        const parts=new Map();
        t.updateMatrixWorld(true);
        t.traverse(o=>{
          if(!o.isMesh)return;
          const key=o.geometry.id+':'+o.material.id+':'+o.castShadow;
          if(!parts.has(key))parts.set(key,[]);
          parts.get(key).push(o);
        });
        t.clear();
        for(const group of parts.values()){
          const first=group[0],mesh=new THREE.InstancedMesh(first.geometry,first.material,group.length);
          group.forEach((o,i)=>mesh.setMatrixAt(i,o.matrixWorld));
          mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow;
          t.add(mesh);
        }
        t.position.set(-18, .3, this.trainZ); this.scene.add(t); this.train = t;
      }

      buildPlayer() {
        const g = new THREE.Group(); this.player = g; this.legs = []; this.arms = [];
        const skin = 0xf0c8a2, shirt = 0x4f9a82, pants = 0x5d6f8f, shoe = 0xd8785a, hair = 0x8b5a42;
        put(g, new THREE.CapsuleGeometry(.4, .62, 8, 20), mat(shirt, { roughness: .6 }), 0, 1.65, 0);
        cyl(g, .43, .43, .12, 0x7a5a3c, 0, 1.28, 0, {}, 20);
        ball(g, .4, skin, 0, 2.5, 0, { roughness: .55 }, 3);
        put(g, new THREE.SphereGeometry(.43, 28, 18, 0, Math.PI * 2, 0, Math.PI * .56), mat(hair, { roughness: .7 }), 0, 2.54, .05);
        for (const s of [-1, 1]) ball(g, .045, 0x2b2b2b, s * .14, 2.5, -.36, {}, 1);
        const scarf = put(g, new THREE.TorusGeometry(.36, .09, 10, 24), mat(0xe6f8ff), 0, 2.12, 0); scarf.rotation.x = Math.PI / 2;
        box(g, .62, .76, .32, 0xd8785a, 0, 1.7, .5); box(g, .12, .8, .06, 0x8a5a44, -.22, 1.75, -.3);
        for (const s of [-1, 1]) {
          const lg = new THREE.Group(); lg.position.set(s * .2, 1.12, 0); g.add(lg);
          put(lg, new THREE.CapsuleGeometry(.14, .56, 6, 12), mat(pants), 0, -.4, 0); put(lg, boxG(.3, .18, .5), mat(shoe), 0, -.86, -.08); this.legs.push(lg);
          const am = new THREE.Group(); am.position.set(s * .56, 2.0, 0); g.add(am);
          put(am, new THREE.CapsuleGeometry(.1, .5, 6, 12), mat(shirt), 0, -.38, 0); ball(am, .1, skin, 0, -.78, 0, {}, 2); this.arms.push(am);
        }
        this.scene.add(g);
      }

      buildFx() {
        this.ring = new THREE.Mesh(new THREE.RingGeometry(.9, 1.2, 40), new THREE.MeshBasicMaterial({ color: 0x7ae5ee, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
        this.ring.rotation.x = -Math.PI / 2; this.scene.add(this.ring);
        this.shieldBubble = new THREE.Mesh(new THREE.SphereGeometry(1.6, 20, 16), new THREE.MeshBasicMaterial({ color: 0x87d2e3, transparent: true, opacity: .16, depthWrite: false, wireframe: true }));
        this.shieldBubble.scale.y = 1.15; this.scene.add(this.shieldBubble);
        const shardGeometry = new THREE.TetrahedronGeometry(.23);
        this.shieldShards = Array.from({ length: 8 }, () => {
          const shard = put(this.scene, shardGeometry, mat(0x9de9f5, { emissive: 0x28738b, transparent: true, opacity: .9, toneMapped: false }), 0, -30, 0, false);
          shard.visible = false; return shard;
        });
        this.magnetAura = new THREE.Mesh(new THREE.RingGeometry(1.8, 1.9, 48), new THREE.MeshBasicMaterial({ color: 0xc47978, transparent: true, opacity: .6, side: THREE.DoubleSide, depthWrite: false }));
        this.magnetAura.rotation.x = -Math.PI / 2; this.scene.add(this.magnetAura);
        this.pickupBurst = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 32), new THREE.MeshBasicMaterial({ color: 0x75ecd6, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
        this.pickupBurst.rotation.x = -Math.PI / 2; this.scene.add(this.pickupBurst);
        this.coinHalo = new THREE.Group();
        const coin = this.makeObject({ kind: 'coin' }).group;
        coin.position.y = -1.4;
        coin.children.forEach(mesh => { mesh.castShadow = false; });
        this.coinHalo.add(coin);
        this.scene.add(this.coinHalo); this.coinHalo.visible = false;
      }

      buildHud() {
        this.hud = new THREE.Scene();
        this.hudCamera = new THREE.OrthographicCamera(0, 1, 0, -1, .1, 240);
        this.hudCamera.position.z = 100;
        const key = new THREE.DirectionalLight(0xfff1dc, 2.2);
        key.position.set(-4, 7, 5);
        this.hud.add(key, new THREE.HemisphereLight(0xfffafa, 0xd1b4ca, 1.7));
        const heart = new THREE.Shape();
        heart.moveTo(0, -.4);
        heart.bezierCurveTo(-.12, -.29, -.44, -.08, -.44, .17);
        heart.bezierCurveTo(-.44, .43, -.14, .49, 0, .27);
        heart.bezierCurveTo(.14, .49, .44, .43, .44, .17);
        heart.bezierCurveTo(.44, -.08, .12, -.29, 0, -.4);
        const shape = new THREE.ExtrudeGeometry(heart, { depth: .1, bevelSize: .058, bevelThickness: .1, bevelSegments: 5, curveSegments: 12 });
        shape.center();
        this.fullHeart = new THREE.MeshPhongMaterial({ color: 0xff1737, emissive: 0x890012, specular: 0xffbaba, shininess: 28, toneMapped: false });
        this.emptyHeart = new THREE.MeshPhongMaterial({ color: 0x597074, specular: 0x172b30, toneMapped: false });
        this.hearts = Array.from({ length: 3 }, () => {
          const mesh = new THREE.Mesh(shape, this.fullHeart);
          mesh.rotation.set(.13, -.21, 0); this.hud.add(mesh); return mesh;
        });
        // Reuse the track models, centered on their actual bounding boxes, without spin or bob.
        this.hudItems = {};
        for (const kind of ['coin', 'shield', 'magnet']) {
          const { group } = this.makeObject({ kind });
          const bounds = new THREE.Box3().setFromObject(group);
          const extent = bounds.getSize(new THREE.Vector3());
          group.position.sub(bounds.getCenter(new THREE.Vector3()));
          const pivot = new THREE.Group(); pivot.add(group); this.hud.add(pivot);
          pivot.rotation.set(.08, -.21, kind === 'magnet' ? -.22 : 0);
          this.hudItems[kind] = { pivot, diameter: Math.max(extent.x, extent.y) };
        }
        this.hudCanvas = document.createElement('canvas');
        this.hudTexture = new THREE.CanvasTexture(this.hudCanvas);
        this.hudTexture.colorSpace = THREE.SRGBColorSpace;
        this.hudTexture.generateMipmaps = false; this.hudTexture.minFilter = THREE.LinearFilter;
        this.hudPanel = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
          map: this.hudTexture, transparent: true, depthWrite: false, toneMapped: false,
        }));
        this.hud.add(this.hudPanel);
      }

      resizeHud(w, h, dpr) {
        const layout = this.layout = hudLayout(w), stripH = layout.lower + 30;
        this.hudCamera.right = w; this.hudCamera.bottom = -h; this.hudCamera.updateProjectionMatrix();
        this.hearts.forEach((heart, i) => {
          heart.scale.setScalar(layout.size); heart.position.set(layout.hearts[i], -layout.y, 0);
        });
        for (const [kind, { pivot, diameter }] of Object.entries(this.hudItems)) {
          const coin = kind === 'coin';
          pivot.position.set(layout[kind], -(coin ? layout.y : layout.lower + 13), 0);
          pivot.scale.setScalar((coin ? layout.size : 20) / diameter);
        }
        this.hudPanel.scale.set(w, stripH, 1); this.hudPanel.position.set(w / 2, -stripH / 2, -30);
        this.hudTexture.dispose();
        this.hudCanvas.width = Math.round(w * dpr); this.hudCanvas.height = Math.round(stripH * dpr);
        this.hudCtx = this.hudCanvas.getContext('2d');
        this.hudCtx.setTransform(this.hudCanvas.width / w, 0, 0, this.hudCanvas.height / stripH, 0, 0);
        this.hudKey = null;
      }

      updateHud(snapshot) {
        const values = hudValues(snapshot), key = JSON.stringify(values);
        if (this.hudKey === key) return;
        this.hudKey = key;
        this.hearts.forEach((mesh, i) => { mesh.material = i < values.lives ? this.fullHeart : this.emptyHeart; });
        this.hudItems.shield.pivot.visible = values.shield;
        this.hudItems.magnet.pivot.visible = values.magnet > 0;
        this.hudCtx.clearRect(0, 0, this.width, this.layout.lower + 30);
        paintHud(this.hudCtx, this.layout, values, false);
        this.hudTexture.needsUpdate = true;
      }

      makeObject(object) {
        const group = new THREE.Group();
        if (object.kind === 'coin') {
          const coin = cyl(group, .48, .48, .14, 0xffbc21, 0, 1.4, 0, { metalness: .22, roughness: .3, emissive: 0x9c4400, toneMapped: false }, 24);
          coin.rotation.x = Math.PI / 2;
          const gold = mat(0xffec8b, { emissive: 0x8f6500, toneMapped: false });
          put(group, geom('coin-rim', () => new THREE.TorusGeometry(.396, .044, 8, 32)), gold, 0, 1.4, .085);
          const star = geom('coin-star', () => {
            const path = new THREE.Shape();
            for (let i = 0; i < 10; i++) {
              const radius = i % 2 ? .135 : .275, angle = Math.PI * i / 5;
              path[i ? 'lineTo' : 'moveTo'](radius * Math.sin(angle), radius * Math.cos(angle));
            }
            path.closePath(); return new THREE.ExtrudeGeometry(path, { depth: .05, bevelEnabled: false });
          });
          put(group, star, gold, 0, 1.4, .075);
        } else if (object.kind === 'shield') {
          const shape = new THREE.Shape();
          shape.moveTo(0, .9); shape.lineTo(.65, .6); shape.lineTo(.5, -.25); shape.lineTo(0, -.75); shape.lineTo(-.5, -.25); shape.lineTo(-.65, .6); shape.closePath();
          const geometry = geom('pickup-shield', () => new THREE.ExtrudeGeometry(shape, { depth: .18, bevelEnabled: true, bevelSize: .05, bevelThickness: .05, bevelSegments: 1, steps: 1 }));
          put(group, geometry, mat(0x79c1d6, { metalness: .35, roughness: .25 }), 0, 1.6, 0);
          box(group, .13, .8, .12, 0xe1fbff, 0, 1.7, .25); box(group, .65, .13, .12, 0xe1fbff, 0, 1.7, .25);
        } else if (object.kind === 'magnet') {
          const arc = geom('pickup-magnet', () => new THREE.TorusGeometry(.5, .17, 10, 20, Math.PI));
          const mesh = put(group, arc, mat(0xb96660), 0, 1.3, 0); mesh.rotation.z = Math.PI;
          for (const side of [-1, 1]) {
            box(group, .34, .5, .34, 0xb96660, side * .5, 1.55, 0);
            box(group, .34, .2, .34, 0xe2f3f4, side * .5, 1.9, 0);
          }
        } else if (object.action === 'lane') {
          box(group, 3.4, 3.8, 1.5, 0xa47b53, 0, 1.9, 0);
          for (const side of [-1, 1]) {
            box(group, .2, 3.8, .14, 0xafbed2, side * 1.5, 1.9, .82);
            box(group, 3.4, .2, .14, 0xafbed2, 0, 1.9 + side * 1.7, .82);
          }
          for (const side of [-1, 1]) box(group, .22, 4.55, .15, 0xe1f4ff, 0, 1.9, .85).rotation.z = side * .67;
          box(group, 3.38, .24, .2, 0xb83727, 0, 3.63, .85);
        } else {
          for (const side of [-1, 1]) box(group, .3, 1.4, .5, 0xd4e6ed, side * 1.65, .7, 0);
          put(group, boxG(3.9, .62, .36), mat(0xe75351, { roughness: .6 }), 0, .95, 0);
        }
        let warning;
        if(object.kind==='obstacle'){
          warning=new THREE.Group();warning.name='lane-warning';
          const back=mat(0xbe3421,{emissive:0x7e160b,toneMapped:false}),white=mat(0xffffff,{emissive:0xd8f7ff,toneMapped:false});
          put(warning,cylG(.56,.56,.12,20),back,0,0,0,false).rotation.x=Math.PI/2;
          put(warning,boxG(.135,.45,.08),white,0,.115,.1,false);
          put(warning,boxG(.15,.15,.08),white,0,-.275,.1,false);
          group.add(warning);warning.visible=false;
        }
        return { group, warning, pickup: object.kind !== 'obstacle', poolKey: object.kind === 'obstacle' ? object.action : object.kind };
      }

      recycleObject(id, entry) {
        this.scene.remove(entry.group); this.objects.delete(id);
        const pool = this.objectPool.get(entry.poolKey) || [];
        if (pool.length < 32) pool.push(entry);
        this.objectPool.set(entry.poolKey, pool);
      }

      syncObjects(snapshot) {
        const seen = new Set((snapshot.objects || []).map(object => object.id)), hazard=incoming(snapshot);
        for (const [id, entry] of this.objects) if (!seen.has(id)) this.recycleObject(id, entry);
        for (const object of snapshot.objects || []) {
          seen.add(object.id);
          let entry = this.objects.get(object.id);
          if (!entry) {
            const key = object.kind === 'obstacle' ? object.action : object.kind;
            entry = this.objectPool.get(key)?.pop() || this.makeObject(object);
            entry.group.rotation.set(0, 0, 0); entry.group.scale.setScalar(1);
            this.objects.set(object.id, entry); this.scene.add(entry.group);
          }
          if(entry.warning){
            entry.warning.visible=object===hazard;
            entry.warning.position.y=object.action==='jump'?2.45:4.7;
          }
          const phase = snapshot.elapsed * 3 + object.id;
          entry.group.position.set((object.lane - 1) * LANE_W, .28 + (entry.pickup ? Math.sin(phase) * .15 : 0), -OBJ_FAR * (1 - clamp(object.z, 0, 1.08)));
          if (object.magnetFlight) {
            const pull = magneticProgress(object, snapshot.elapsed), flight = object.magnetFlight;
            const jumpAge = snapshot.elapsed - snapshot.jumpAt;
            const jump = jumpAge >= 0 && jumpAge < snapshot.jumpDuration ? Math.sin(jumpAge / snapshot.jumpDuration * Math.PI) * 2.6 : 0;
            entry.group.position.set(
              lerp((flight.lane - 1) * LANE_W, this.player.position.x, pull),
              lerp(.28, 1 + jump, pull) + Math.sin(pull * Math.PI) * .8,
              lerp(-OBJ_FAR * (1 - flight.z), 0, pull));
            entry.group.scale.setScalar(1 - pull * .6);
          }
          if (entry.pickup) entry.group.rotation.y = Math.sin(phase) * .55;
        }
      }

      updateScenery(dt, flow) {
        const span = SEG_N * SEG_L;
        this.platform.position.z=this.scroll%SEG_L-SEG_L*.1;
        this.sleepers.position.z = this.scroll % SLEEPER_GAP;
        this.sm.ballast.map.offset.y = (this.scroll / 3) % 1;
        for (let i = 0; i < this.segments.length; i++) this.segments[i].position.z = ((i * SEG_L + this.scroll) % span) - span + SEG_L * .9;
        this.grassTex.offset.y = (this.scroll / 18) % 1;
        this.trainZ += flow * .38; if (this.trainZ > 80) this.trainZ = -360; this.train.position.z = this.trainZ;
        for (const c of this.clouds) { c.position.x += dt * 1.6; if (c.position.x > 320) c.position.x = -320; }
      }

      updatePlayer(snapshot) {
        const g = this.player, a = snapshot.laneAction || snapshot.lastAction, age = a ? (snapshot.elapsed - (a.at || 0)) * 1000 : 99999;
        let lane = snapshot.playerLane, bank = 0;
        if (a && a.type === 'lane' && age >= 0 && age < 220) { const t = clamp(age / 220, 0, 1); lane = lerp(a.fromLane, a.toLane, ease(t)); bank = Math.sin(t * Math.PI) * (a.toLane > a.fromLane ? -1 : 1) * .28; }
        const x = (lane - 1) * LANE_W, phase = snapshot.elapsed * 8 + snapshot.distance * 1.25, running = snapshot.status === 'running';
        let y = 0, lean = -.16, tuck = 0;
        const jumpAge = snapshot.elapsed - snapshot.jumpAt;
        if (jumpAge >= 0 && jumpAge < snapshot.jumpDuration) { const t = jumpAge / snapshot.jumpDuration; y = Math.sin(t * Math.PI) * 2.6; tuck = Math.sin(t * Math.PI); lean = -.05; }
        const impact = snapshot.lastImpact, impactAge = impact ? snapshot.elapsed - impact.at : 10;
        const hitNow = impact?.type === 'hit' && impactAge >= 0 && impactAge < .34;
        const shake = hitNow ? Math.sin(impactAge * 105) * (1 - impactAge / .34) * .16 : 0;
        if (running && y === 0) y = Math.abs(Math.sin(phase)) * .06;
        g.position.set(x + shake, .28 + y, 0); g.rotation.set(lean, 0, bank + shake * 1.4);
        const swing = running ? Math.sin(phase) : 0;
        this.legs[0].rotation.x = swing * (.95 - tuck * .4) + tuck * .9; this.legs[1].rotation.x = -swing * (.95 - tuck * .4) + tuck * .9;
        this.arms[0].rotation.x = -swing * .8 + tuck * 1.4; this.arms[1].rotation.x = swing * .8 + tuck * 1.4;
        const effect = snapshot.lastAction, effectAge = snapshot.elapsed - effect.at;
        if (effect.type !== 'run' && effectAge >= 0 && effectAge < .5) {
          const t = effectAge / .5; this.ring.position.set(x, .4, 0); this.ring.scale.setScalar(1 + t * 2.2); this.ring.material.color.setHex(effect.type === 'jump' ? 0x94f6e4 : 0x76c9fa); this.ring.material.opacity = (1 - t) * .8;
        } else this.ring.material.opacity = 0;
        this.shieldBubble.visible = !!snapshot.shield;
        this.shieldBubble.position.set(x, 1.8 + y, 0);
        this.shieldBubble.rotation.y = snapshot.elapsed;
        const breakAge = impact?.type === 'shield' ? impactAge : 10;
        for (let i = 0; i < this.shieldShards.length; i++) {
          const shard = this.shieldShards[i], t = breakAge;
          shard.visible = t >= 0 && t < .48;
          if (shard.visible) {
            const angle = i * Math.PI / 4, radius = 1.3 + t * 3;
            shard.position.set(x + Math.cos(angle) * radius, 1.8 + y + Math.sin(angle) * radius, Math.cos(angle * 2) * .3);
            shard.rotation.set(t * 8 + i, t * 6, t * 9); shard.material.opacity = 1 - t / .48;
          }
        }
        const coinAge = snapshot.lastCoinAt == null ? 10 : snapshot.elapsed - snapshot.lastCoinAt;
        this.coinHalo.visible = coinAge >= 0 && coinAge < 1.15;
        if (this.coinHalo.visible) {
          this.coinHalo.position.set(g.position.x, 3.95 + y + coinAge * .95, .12);
          this.coinHalo.rotation.set(.12, coinAge * 8, 0);
          this.coinHalo.scale.setScalar(.86 * Math.min(1, (1.15 - coinAge) * 4));
        }
        this.magnetAura.visible = snapshot.magnetRemaining > 0;
        this.magnetAura.position.set(x, .4, 0);
        this.magnetAura.scale.setScalar(1 + Math.sin(snapshot.elapsed * 6) * .2);
        const pickupAge = snapshot.lastPickup ? snapshot.elapsed - snapshot.lastPickup.at : 5;
        this.pickupBurst.position.set(x, .5, 0);
        this.pickupBurst.material.opacity = pickupAge >= 0 && pickupAge < .8 ? 1 - pickupAge / .8 : 0;
        this.pickupBurst.scale.setScalar(1 + Math.max(0, Math.min(1, pickupAge)) * 5);
      }

      render(snapshot) {
        if (!snapshot || this.lost) return;
        const renderStart=performance.now();
        if (!this.width || !this.height) this.resize();
        if (!this.width || !this.height) return;
        const elapsedDelta = Math.max(0, snapshot.elapsed - (this.lastElapsed ?? 0));
        this.lastElapsed = snapshot.elapsed;
        if (snapshot.distance < this.scroll) {
          for (const [id, entry] of this.objects) this.recycleObject(id, entry);
          this.objects.clear(); this.trainZ = -140; this.scroll = 0;
        }
        const flow = snapshot.distance - this.scroll;
        this.scroll = snapshot.distance;
        this.updateScenery(elapsedDelta, flow);
        this.updatePlayer(snapshot); this.syncObjects(snapshot); this.updateHud(snapshot);
        const renderer = this.renderer;
        if(snapshot.elapsed<this.shadowElapsed||snapshot.elapsed-this.shadowElapsed>=.032){
          renderer.shadowMap.needsUpdate=true;this.shadowElapsed=snapshot.elapsed;
        }
        renderer.render(this.scene, this.camera);
        renderer.autoClear = false;
        try {
          renderer.clearDepth(); renderer.render(this.hud, this.hudCamera);
        } finally { renderer.autoClear = true; }
        this.lastRenderMs=performance.now()-renderStart;
      }

      stats(){
        const geometries=new Set(),textures=new Set();let meshCount=0,instances=0,geometryBytes=0,textureBaseBytes=0;
        const visit=o=>{if(o.isMesh){meshCount++;if(o.isInstancedMesh)instances++;if(o.geometry)geometries.add(o.geometry);for(const material of [].concat(o.material||[]))if(material)for(const value of Object.values(material))if(value?.isTexture)textures.add(value);}for(const child of o.children||[])visit(child);};
        visit(this.scene);visit(this.hud);for(const pool of this.objectPool.values())for(const item of pool)visit(item.group);
        for(const geometry of geometries){for(const attr of Object.values(geometry.attributes||{}))geometryBytes+=attr.array?.byteLength||0;if(geometry.index)geometryBytes+=geometry.index.array.byteLength;}
        for(const texture of textures){const image=texture.image||texture.source?.data,w=image?.width||0,h=image?.height||0;if(w&&h)textureBaseBytes+=w*h*4;}
        const frames=[...this.frameSamples].sort((a,b)=>a-b);return {renderer:'Three.js WebGL',mode:'standard-3d',width:this.width,height:this.height,pixelRatio:this.dpr,fps:frames.length?+(1000/(frames.reduce((a,b)=>a+b,0)/frames.length)).toFixed(1):0,lastDrawMs:+this.lastRenderMs.toFixed(2),meshes:meshCount,instancedMeshes:instances,geometries:geometries.size,textures:textures.size,geometryMB:+(geometryBytes/1048576).toFixed(2),textureBaseMB:+(textureBaseBytes/1048576).toFixed(2),rendererGeometries:this.renderer.info.memory.geometries,rendererTextures:this.renderer.info.memory.textures,triangles:this.renderer.info.render.triangles,drawCalls:this.renderer.info.render.calls,segments:this.segments.length,platformBatches:this.platform.children.length,trainBatches:this.train.children.length,activeObjects:this.objects.size};
      }

      resize() {
        const p = this.canvas.parentElement;
        const w = Math.round((p && p.clientWidth) || this.canvas.clientWidth || 0), h = Math.round((p && p.clientHeight) || this.canvas.clientHeight || 0);
        if (w <= 0 || h <= 0) return;
        const dpr = Math.min(root.devicePixelRatio || 1, 1.75);
        if (this.width === w && this.height === h && this.dpr === dpr) return;
        this.width = w; this.height = h; this.dpr = dpr;
        if (this.renderer.getPixelRatio() !== dpr) this.renderer.setPixelRatio(dpr);
        this.renderer.setSize(w, h, false);
        // Constant pitch and FOV. Pull back continuously only if the outer tracks would be cropped.
        this.camera.aspect = w / h;
        const fit = Math.max(1, 1.24 / this.camera.aspect);
        this.camera.position.set(0, .28 + 6.65 * fit, 11.1 * fit);
        this.camera.rotation.x = -.205;
        this.camera.updateProjectionMatrix(); this.resizeHud(w, h, dpr);this.bakeHorizon();
      }

      destroy() {
        this.resizeObserver?.disconnect();
        this.canvas.removeEventListener('webglcontextlost', this.onLost); this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
        if (this.destroyed) return;
        this.destroyed = true;
        const geometries = new Set(), materials = new Set(), textures = new Set();
        const sharedGeometry = new Set(geoCache.values()), sharedMaterial = new Set(matCache.values());
        const collect = o => {
          if (o.userData?.sharedKit) return;
          if (o.geometry && !sharedGeometry.has(o.geometry)) geometries.add(o.geometry);
          for (const m of [].concat(o.material || [])) if (!sharedMaterial.has(m)) materials.add(m);
          for (const child of o.children || []) collect(child);
        };
        collect(this.scene); collect(this.hud);collect(this.horizon);
        this.scene.background?.dispose?.();
        this.scene.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.isLight)o.shadow?.dispose();});
        this.horizon.clear();
        for (const pool of this.objectPool.values()) for (const entry of pool) collect(entry.group);
        materials.add(this.fullHeart); materials.add(this.emptyHeart);
        if (--activeWorlds === 0) {
          for (const g of geoCache.values()) geometries.add(g);
          for (const m of matCache.values()) materials.add(m);
          geoCache.clear(); matCache.clear();
        }
        for (const m of materials) {
          for (const value of Object.values(m)) if (value?.isTexture) textures.add(value);
          m.dispose();
        }
        for (const g of geometries) g.dispose();
        for (const t of textures) t.dispose();
        this.objects.clear(); this.objectPool.clear();
        this.scene.clear(); this.hud.clear(); this.segments.length = 0; this.clouds.length = 0;
        this.renderer.dispose();
        if (!this.lost) this.renderer.forceContextLoss?.();
      }
    }
    return RunnerWorld3D;
  }

  /* Public renderer: same API as before (constructor(canvas), resize, render, destroy). Uses Three.js when WebGL is available. */
  class RunnerWorldRenderer {
    constructor(canvas, lite = isLiteGraphics()) {
      this.canvas = canvas; this.impl = null; this.mode = 'loading'; this.latest = null; this.destroyed = false; this.warned = false;
      const probe = () => { try { const c = document.createElement('canvas'); const gl = c.getContext('webgl2') || c.getContext('webgl'); if (!gl) return false; const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); return true; } catch (e) { return false; } };
      if (typeof document === 'undefined' || !canvas) return;
      if (lite || !probe()) { this.useFallback(false); return; }
      this.load();
    }

    async load() {
      let tainted = false;
      try {
        const THREE = await import('three');
        if (this.destroyed) return;
        let kit = null;
        try { const k = await import('./world-kit.js'); if (this.destroyed) return; kit = { sunnyLights: k.sunnyLights, village: await k.loadVillageKit().then(v => v, () => null) }; } catch (e) { kit = null; }
        if (this.destroyed) return;
        tainted = true;
        const Impl = build3D(THREE, kit);
        this.impl = new Impl(this.canvas);
        this.canvas.addEventListener('webglcontextlost', this.onContextLost = event => {
          event.preventDefault();
          if (this.mode !== '3d' || this.destroyed) return;
          this.useFallback(true);
        }, {once:true});
        this.mode = '3d'; this.canvas.dataset.renderer = 'three';
        this.impl.resize();
        if (this.latest) this.render(this.latest, performance.now());
      } catch (error) {
        if (this.destroyed) return;
        console.warn('Runner 3D unavailable, using 2D renderer', error && error.message);
        this.useFallback(tainted);
      }
    }

    useFallback(tainted) {
      if (this.destroyed) return;
      this.release();
      if (tainted) { const fresh = this.canvas.cloneNode(false); this.canvas.replaceWith(fresh); this.canvas = fresh; }
      this.impl = new RunnerWorld2D(this.canvas); this.mode = '2d'; this.canvas.dataset.renderer = 'canvas2d';
      if (this.latest) this.impl.render(this.latest, performance.now());
    }

    render(snapshot, now = performance.now()) {
      this.latest = snapshot;
      if (!this.impl) return;
      const frameDelta=this.lastFrameNow==null?1000/60:now-this.lastFrameNow;this.lastFrameNow=now;
      try { this.impl.render(snapshot, now);if(this.mode==='3d'){this.impl.frameSamples.push(frameDelta);if(this.impl.frameSamples.length>180)this.impl.frameSamples.shift();} } catch (error) { if (!this.warned) { this.warned = true; console.warn('Runner render error', error); } }
    }

    stats(){return this.impl?.stats?.()||{renderer:this.mode,mode:this.mode==='2d'?'lite-2d':'loading',resolution:this.canvas?.width+'x'+this.canvas?.height};}

    refreshIdentity(){this.impl?.refreshIdentity?.();}

    resize() { if (this.impl && this.impl.resize) this.impl.resize(); }

    release() {
      if (this.onContextLost) this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
      this.onContextLost = null;
      this.impl?.destroy();
      this.impl = null;
    }

    destroy() {
      this.destroyed = true;
      this.latest = null;
      this.release();
    }
  }

  root.RunnerWorldRenderer = RunnerWorldRenderer;
  root.RunnerWorld2D = RunnerWorld2D;
  if (typeof module !== 'undefined' && module.exports) module.exports = { incoming, RunnerWorldRenderer, RunnerWorld2D, build3D, hudLayout, paintSchoolBoard };
})(typeof globalThis !== 'undefined' ? globalThis : this);
