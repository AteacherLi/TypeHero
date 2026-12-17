import * as THREE from 'three';
import {mergeParts} from './farm-geometry.js';

// Keep one exact, untextured copy per interactive silhouette. The visible
// scenery is still batched across all buildings; picking and glow use the
// same triangles, including chimneys, overhangs and the moving mill sails.
export function createFarmOutline(){
  const maskScene=new THREE.Scene(),overlay=new THREE.Scene();
  const solid=new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide,toneMapped:false});
  const groups=new Map(),size=new THREE.Vector2(),box=new THREE.Box3(),point=new THREE.Vector3();
  maskScene.background=new THREE.Color(0x000000);
  let cached=null,mask,revision=0,lastRevision=-1,rect;
  const uniforms={silhouette:{value:null},stepUV:{value:new THREE.Vector2()},strength:{value:1}};
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    uniforms,transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:`
      varying vec2 vUV;
      void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:`
      varying vec2 vUV;
      uniform sampler2D silhouette;
      uniform vec2 stepUV;
      uniform float strength;
      float sampleMask(vec2 uv){return texture2D(silhouette,uv).r;}
      void main(){
        float inside=sampleMask(vUV),rim=0.,halo=0.,inner=1.;
        for(int i=0;i<12;++i){
          float angle=float(i)*0.5235987756;
          vec2 axis=vec2(cos(angle),sin(angle))*stepUV;
          float edge=sampleMask(vUV+axis*2.1);
          rim=max(rim,edge);inner=min(inner,edge);
          halo+=edge*.48+sampleMask(vUV+axis*4.7)*.35+sampleMask(vUV+axis*8.)*.17;
        }
        float border=max(rim-inside,0.)+.28*max(inside-inner,0.);
        float a=border+inside*.066+(1.-inside)*halo*.121;
        vec3 glow=mix(vec3(1.,.66,.09),vec3(1.,1.,.8),border);
        gl_FragColor=vec4(glow,clamp(a,0.,1.)*strength);
      }
    `
  }));
  quad.frustumCulled=false;overlay.add(quad);

  function add(id,group,dynamic=false){
    group.updateWorldMatrix(true,true);
    const inverse=dynamic?group.matrixWorld.clone().invert():new THREE.Matrix4();
    const parts=[];
    group.traverse(m=>{
      if(m.isMesh)parts.push({geometry:m.geometry,matrix:new THREE.Matrix4().multiplyMatrices(inverse,m.matrixWorld)});
    });
    const mesh=new THREE.Mesh(mergeParts(parts),solid);
    mesh.matrixAutoUpdate=false;mesh.userData.key=id;mesh.visible=false;
    mesh.geometry.computeBoundingBox();
    if(dynamic)mesh.userData.source=group;
    maskScene.add(mesh);if(!groups.has(id))groups.set(id,[]);
    groups.get(id).push(mesh);
    mesh.updateMatrixWorld(true);
    return mesh;
  }
  function updateRotors(){
    for(const mesh of groups.get('mill')||[]){
      const source=mesh.userData.source;
      if(!source)continue;
      source.updateWorldMatrix(true,false);mesh.matrix.copy(source.matrixWorld);mesh.updateMatrixWorld(true);
    }
  }
  function render(renderer,camera,key,width,height,opacity){
    if(!groups.has(key))return;
    renderer.getDrawingBufferSize(size);
    if(!mask){
      mask=new THREE.WebGLRenderTarget(size.x,size.y,{depthBuffer:false,stencilBuffer:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
      uniforms.silhouette.value=mask.texture;
    }
    if(mask.width!==size.x||mask.height!==size.y){mask.setSize(size.x,size.y);revision++;}
    const before=renderer.autoClear;
    try{
      if(cached!==key||revision!==lastRevision||key==='mill'){
        const objects=groups.get(key);
        box.makeEmpty();
        for(const m of objects){m.visible=true;box.expandByObject(m);}
        renderer.setRenderTarget(mask);renderer.autoClear=true;renderer.render(maskScene,camera);
        for(const m of objects)m.visible=false;
        let x0=width,x1=0,y0=height,y1=0;
        for(let i=0;i<8;i++){
          point.set((i&1?box.max:box.min).x,(i&2?box.max:box.min).y,(i&4?box.max:box.min).z).project(camera);
          const x=(point.x+1)*width/2,y=(point.y+1)*height/2;
          x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
        }
        rect=[Math.floor(x0)-10,Math.floor(y0)-10,Math.ceil(x1-x0)+22,Math.ceil(y1-y0)+22];
        cached=key;lastRevision=revision;
        renderer.setRenderTarget(null);
      }
      uniforms.strength.value=opacity;uniforms.stepUV.value.set(1/width,1/height);
      renderer.autoClear=false;
      renderer.setScissor(...rect);renderer.setScissorTest(true);
      renderer.render(overlay,camera);
      return rect[1]+rect[3];
    }finally{
      renderer.setScissorTest(false);renderer.autoClear=before;
      if(renderer.getRenderTarget()===mask)renderer.setRenderTarget(null);
    }
  }
  return {add,render,updateRotors,invalidate(){revision++;}};
}
