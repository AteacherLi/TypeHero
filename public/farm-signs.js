import * as THREE from 'three';

// Single shared, transparent glyph face. Attached to the selected world
// position, never a permanent sign or a DOM element following the mouse.
export function createHoverName(invalidate){
  const scene=new THREE.Scene();
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=384;
  const ctx=canvas.getContext('2d'),texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;texture.generateMipmaps=false;
  texture.minFilter=THREE.LinearFilter;
  const label=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({
    map:texture,transparent:true,depthWrite:false,depthTest:false,toneMapped:false
  }));
  label.name='farm-hover-name';label.visible=false;label.renderOrder=120;
  scene.add(label);
  let current='',measured=0,height=0;
  const font='700 64px "Noto Sans SC Variable", "Microsoft YaHei", sans-serif';
  function paint(){
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.font=font;ctx.textAlign='center';ctx.textBaseline='alphabetic';ctx.lineJoin='round';
    const lines=current.split('\n');
    const metrics=lines.map(line=>ctx.measureText(line));
    measured=Math.max(...metrics.map(m=>Math.max(m.width,2*m.actualBoundingBoxLeft,2*m.actualBoundingBoxRight)));
    const fit=Math.min(1,(canvas.width-48)/Math.max(1,measured));
    ctx.save();ctx.translate(canvas.width/2,canvas.height/2);ctx.scale(fit,1);
    ctx.strokeStyle='#133628';ctx.lineWidth=15;ctx.fillStyle='#ffffee';
    lines.forEach((line,i)=>{
      const m=metrics[i],y=(i-(lines.length-1)/2)*90+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
      ctx.strokeText(line,0,y);ctx.fillText(line,0,y);
    });
    ctx.restore();
    measured*=fit;
    height=lines.length*90;
    texture.needsUpdate=true;invalidate();
  }
  const pos=new THREE.Vector3();
  function render(renderer,text,anchor,camera,w,h,top){
    label.visible=!!text;
    if(!text)return;
    if(text!==current){
      current=text;paint();
      if(document.fonts&&!document.fonts.check(font,text))
        document.fonts.load(font,text).then(()=>{if(current===text)paint();}).catch(()=>{});
    }
    const units=(camera.top-camera.bottom)/(h*camera.zoom);
    const px=Math.max(1,Math.min(16,(w-30)*64/Math.max(measured,1),(h-16)*64/height));
    const scale=px/64*units;
    label.scale.set(canvas.width*scale,canvas.height*scale,1);
    label.quaternion.copy(camera.quaternion);
    pos.copy(anchor).project(camera);
    const safeX=Math.max(0,1-(measured*px/64+18)/w);
    pos.x=THREE.MathUtils.clamp(pos.x,-safeX,safeX);
    // The outline scissor is measured upward from the bottom of the canvas.
    const edge=Number.isFinite(top)?top*2/h-1:pos.y;
    const margin=(height*px/64+14)/h;
    pos.y=THREE.MathUtils.clamp(edge+margin,-1+margin,1-margin);
    label.position.copy(pos.unproject(camera));
    const clear=renderer.autoClear;
    try{renderer.autoClear=false;renderer.render(scene,camera);}
    finally{renderer.autoClear=clear;}
  }
  return {render};
}

// Solid geometry with a dark rim, readable against both wheat and soil.
export function makeAlertGeometry(){
  const shape=new THREE.Shape();
  shape.moveTo(-.16,.19);shape.lineTo(-.24,.81);
  shape.quadraticCurveTo(-.24,.94,-.09,.94);shape.lineTo(.09,.94);
  shape.quadraticCurveTo(.24,.94,.24,.81);shape.lineTo(.16,.19);shape.closePath();
  const dot=new THREE.Shape();dot.absarc(0,-.17,.18,0,Math.PI*2);
  return new THREE.ExtrudeGeometry([shape,dot],{depth:.08,bevelThickness:.03,bevelSize:.025,bevelSegments:2,curveSegments:8});
}
