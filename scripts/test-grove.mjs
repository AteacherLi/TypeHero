import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Match index.html's import map using the checked-in browser build offline.
const threeURL=new URL('../public/vendor/three.module.js',import.meta.url).href;
registerHooks({resolve(specifier,context,nextResolve){
  return specifier==='three'?{url:threeURL,shortCircuit:true}:nextResolve(specifier,context);
}});
const T=await import('three');
const {buildGrove,groveHeight}=await import('../public/battle-grove.mjs');

const close=(actual,expected,message)=>assert(Math.abs(actual-expected)<1e-5,`${message}: ${actual} / ${expected}`);
const matrix=new T.Matrix4();
const ray=new T.Raycaster();
const down=new T.Vector3(0,-1,0);
const signatures=[];

function dispose(scene){
  const geometries=new Set(),materials=new Set();
  scene.traverse(object=>{
    if(object.geometry)geometries.add(object.geometry);
    if(object.material)materials.add(object.material);
    if(object.isInstancedMesh)object.dispose();
  });
  for(const geometry of geometries)geometry.dispose();
  for(const material of materials)material.dispose();
}

for(const level of [1,2,3]){
  for(let z=-100;z<=100;z+=.25){
    const y=groveHeight(level,z);
    assert(Number.isFinite(y)&&y>=1.8,'有限且包含 1.8 基准');
    close(y,groveHeight(level,-z),'双方对称');
    if(level===1)close(y,1.8+(Math.abs(z)<9?1.18*Math.cos(z*Math.PI/18):0),'首关兼容原路面');
    assert(Math.abs(y-groveHeight(level,z+.001))<.001,'高度连续且坡度兼容镜头');
  }
  for(const z of [-82,-60,-30,30,60,82]){
    close(groveHeight(level,z-1),groveHeight(level,z+1),'塔位平台水平');
  }

  const scene=new T.Scene();
  const environment=buildGrove(scene,level);
  assert(environment.world.isGroup);
  assert.deepEqual(environment.world.scale.toArray(),[1,1,1]);
  assert.equal(environment.world.userData.level,level);
  assert.equal(environment.world.name,['','暮星渡口','碧林防线','赤枫高地'][level]);
  assert.equal(scene.fog.near,230);
  assert.equal(scene.fog.far,445);
  environment.world.updateMatrixWorld(true);
  const water=environment.world.getObjectByName('grove:water');
  assert.equal(Boolean(water),level===1,'仅暮星渡口有河流');
  if(level===1){
    assert.equal(water.count,1);
    const lights=environment.world.getObjectByName('grove:light');
    assert(lights.count>200,'渡口保留灯火与水面反光');
  }else{
    assert(environment.world.getObjectByName(level===2?'landmark:ancient-tree':'landmark:summit'));
    if(level===2)assert(environment.world.getObjectByName('landmark:boardwalk'));
    const lane=environment.world.getObjectByName('terrain:lane');
    lane.geometry.computeBoundingBox();
    const bounds=lane.geometry.boundingBox;
    close(bounds.min.x,-10,'路宽左界');close(bounds.max.x,10,'路宽右界');
    close(bounds.min.z,-88,'兵线南界');close(bounds.max.z,88,'兵线北界');
    // Ray tests exercise the actual indexed render geometry on slopes and pads.
    for(const x of [-9.9,-4,0,4,9.9])for(let z=-87.75;z<88;z+=.5){
      ray.set(new T.Vector3(x,40,z),down);
      const hits=ray.intersectObject(lane,false);
      assert(hits.length>0,`路面连续 ${level}/${x}/${z}`);
      close(hits[0].point.y,groveHeight(level,z),'可见路面与导出高度吻合');
    }
    // Include the scene instances to detect camp roofs or scenery in the lane.
    for(const x of [-9,-4,0,4,9])for(const z of [-82,-60,-30,-18,-9,0,9,18,30,60,82]){
      ray.set(new T.Vector3(x,45,z),down);
      const hit=ray.intersectObject(environment.world,true)[0];
      assert(hit&&hit.point.y<=groveHeight(level,z)+.03,`兵线与塔位净空 ${level}/${x}/${z}`);
    }
  }
  let instances=0;
  environment.world.traverse(object=>{
    if(!object.isInstancedMesh)return;
    instances+=object.count;
    for(let i=0;i<object.count;i++){
      object.getMatrixAt(i,matrix);
      assert(matrix.elements.every(Number.isFinite),'实例矩阵有效');
    }
  });
  assert(instances>1000,'实例化景物已生成');
  let forestInstances=0;
  for(const kind of ['grove:trunk','grove:leaf'])forestInstances+=environment.world.getObjectByName(kind)?.count||0;
  signatures.push(instances);
  environment.update(1);
  const dust=environment.world.children.find(object=>object.isPoints);
  assert(dust.position.length()>0);
  assert(Number.isFinite(dust.material.opacity));
  dispose(scene);

  const noop=()=>{},gradient={addColorStop:noop};
  const canvasContext=new Proxy({createLinearGradient:()=>gradient,createRadialGradient:()=>gradient}, {get:(target,key)=>target[key]??noop});
  globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>canvasContext})};
  const flatScene=new T.Scene();
  const flat=buildGrove(flatScene,level,false,true);
  assert(flatScene.background?.isTexture,'high-quality solo renders far woods from a panorama texture');
  assert.equal(flatScene.background.mapping,T.EquirectangularReflectionMapping);
  let flatForest=0;for(const kind of ['grove:trunk','grove:leaf'])flatForest+=flat.world.getObjectByName(kind)?.count||0;
  assert(flatForest<forestInstances*.3,`solo panorama cuts nearby forest instances by >70% (${forestInstances} → ${flatForest})`);
  console.log(`PASS high-quality solo panorama L${level}: forest instances ${forestInstances} → ${flatForest}, 1536×768 backdrop texture`);
  dispose(flatScene);
  delete globalThis.document;

  const reducedScene=new T.Scene();
  const reduced=buildGrove(reducedScene,level,true);
  reduced.update(10);
  const reducedDust=reduced.world.children.find(object=>object.isPoints);
  assert.deepEqual(reducedDust.position.toArray(),[0,0,0]);
  assert.equal(reducedDust.geometry.attributes.position.count,80);
  dispose(reducedScene);
  console.log(`PASS 第 ${level} 关地形、地标、净空、高度与低动态模式`);
}

assert.equal(new Set(signatures).size,3,'三关景物布局独立');
assert(groveHeight(3,82)-groveHeight(3,0)>=10,'高地有明显十米高差');
assert(groveHeight(2,30)>groveHeight(2,60),'密林有林间起伏');
for(const level of [0,4,NaN,undefined])close(groveHeight(level,0),groveHeight(1,0),'未知关卡回退首关');
for(const z of [NaN,Infinity,-Infinity])assert(Number.isFinite(groveHeight(2,z)));
close(groveHeight('3',82),11.8,'兼容数字关卡字符串');
close(groveHeight(3,1000),11.8,'越界延伸高台');
console.log('ALL GROVE CHECKS PASSED');
