import * as THREE from 'three';

// Assemble in local space, keeping the source indices (including UV/normal seams).
// A part owns its transform, never the cached primitive it references.
export function mergeParts(parts, {uv=false, colors=false}={}) {
  let vertices=0, indices=0;
  for(const {geometry:g} of parts){
    vertices+=g.attributes.position.count;
    indices+=g.index?.count ?? g.attributes.position.count;
  }
  const pos=new Float32Array(vertices*3), norm=new Float32Array(vertices*3);
  const idx=vertices>65535?new Uint32Array(indices):new Uint16Array(indices);
  const tex=uv?new Float32Array(vertices*2):null, rgb=colors?new Float32Array(vertices*3):null;
  const v=new THREE.Vector3(), normal=new THREE.Matrix3();
  let base=0, at=0;
  for(const {geometry:g,matrix,color} of parts){
    const {position:p,normal:n}=g.attributes;
    normal.getNormalMatrix(matrix);
    for(let i=0;i<p.count;i++){
      const offset=(base+i)*3;
      v.fromBufferAttribute(p,i).applyMatrix4(matrix).toArray(pos,offset);
      v.fromBufferAttribute(n,i).applyNormalMatrix(normal).toArray(norm,offset);
      if(rgb && color)color.toArray(rgb,offset);
    }
    if(rgb && !color)rgb.set(g.attributes.color.array,base*3);
    if(tex)tex.set(g.attributes.uv.array,base*2);
    if(g.index){for(const i of g.index.array)idx[at++]=base+i;}
    else{for(let i=0;i<p.count;i++)idx[at++]=base+i;}
    base+=p.count;
  }
  const out=new THREE.BufferGeometry();
  out.setIndex(new THREE.BufferAttribute(idx,1));
  out.setAttribute('position',new THREE.BufferAttribute(pos,3));
  out.setAttribute('normal',new THREE.BufferAttribute(norm,3));
  if(rgb)out.setAttribute('color',new THREE.BufferAttribute(rgb,3));
  if(tex)out.setAttribute('uv',new THREE.BufferAttribute(tex,2));
  out.computeBoundingSphere();
  return out;
}

const matte=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.82,metalness:.02});

// Only pass rigid subtrees. Animated groups, hit targets and changeable sign faces
// stay separate. Keep texture, emissive, metallic and two-sided materials intact.
export function batchRigid(root, castShadow=true){
  const groups=new Map();
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert();
  root.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const m=mesh.material;
    const tint=m.isMeshStandardMaterial && !m.map && !m.vertexColors && !m.transparent &&
      !m.emissive.getHex() && m.metalness<.1 && m.roughness>=.65 && m.side===THREE.FrontSide;
    const material=tint?matte:m;
    if(!groups.has(material))groups.set(material,[]);
    groups.get(material).push({geometry:mesh.geometry,matrix:new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld),color:tint?m.color:null});
  });
  root.clear();
  for(const [material,parts] of groups){
    const geometry=mergeParts(parts,{uv:!!material.map,colors:material.vertexColors});
    const mesh=new THREE.Mesh(geometry,material);
    mesh.castShadow=castShadow;
    mesh.receiveShadow=material.isMeshStandardMaterial===true;
    mesh.updateMatrix();mesh.matrixAutoUpdate=false;
    root.add(mesh);
  }
}
