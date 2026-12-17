import * as THREE from 'three';

export const HUMANOID_RIG_VERSION = 1;
export const HUMANOID_SLOTS = Object.freeze(['body', 'head', 'arms', 'legs', 'cape', 'weapon', 'offhand']);

function joint(parent, name, x = 0, y = 0, z = 0) {
  const bone = new THREE.Bone();
  bone.name = name;
  bone.position.set(x, y, z);
  parent.add(bone);
  return bone;
}

function moveJoint(node, parent, name) {
  node.name = name;
  parent.attach(node);
  return node;
}

// Existing sculpted armor is bound in model space. Named joints and wardrobe slots stay stable across skins.
export function bindHumanoid(model, rig, teamColor) {
  model.updateMatrixWorld(true);
  rig.body.name = 'Root';
  const hips = joint(rig.body, 'Hips', 0, 2.35, 0);
  model.updateMatrixWorld(true);
  moveJoint(rig.torso, hips, 'Spine');
  const chest = joint(rig.torso, 'Chest', 0, 1.2, 0);
  const neck = joint(chest, 'Neck', 0, .45, 0);
  model.updateMatrixWorld(true);
  moveJoint(rig.head, neck, 'Head');
  const hands = [], feet = [];
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 'Left' : 'Right';
    model.updateMatrixWorld(true);
    moveJoint(rig.legs[i], hips, side + 'UpperLeg');
    rig.knees[i].name = side + 'LowerLeg';
    feet.push(joint(rig.knees[i], side + 'Foot', 0, -1.02, .08));
    moveJoint(rig.arms[i], chest, side + 'UpperArm');
    rig.elbows[i].name = side + 'LowerArm';
    hands.push(joint(rig.elbows[i], side + 'Hand', 0, -.82, 0));
  }
  model.updateMatrixWorld(true);
  moveJoint(rig.sword, hands[1], 'WeaponSocket');
  moveJoint(rig.shield, hands[0], 'OffhandSocket');
  rig.cloak.name = 'CapeRoot';
  rig.cloakMid.name = 'CapeMiddle';
  rig.cloakTail.name = 'CapeTail';
  model.updateMatrixWorld(true);
  const bones = [], sourceMeshes = [];
  rig.body.traverse(object => {
    if (object.isBone) bones.push(object);
    if (object.isMesh) sourceMeshes.push(object);
  });
  const skeleton = new THREE.Skeleton(bones);
  const boneIndex = new Map(bones.map((bone, index) => [bone, index]));
  const slots = Object.fromEntries(HUMANOID_SLOTS.map(name => [name, []]));
  const roots = new Map([[rig.head, 'head'], [rig.sword, 'weapon'], [rig.shield, 'offhand'], [rig.cloak, 'cape']]);
  for (const bone of rig.arms) roots.set(bone, 'arms');
  for (const bone of rig.legs) roots.set(bone, 'legs');
  for (const source of sourceMeshes) {
    const parent = source.parent;
    let slot = 'body';
    for (let node = parent; node !== model && node; node = node.parent) {
      if (roots.has(node)) { slot = roots.get(node); break; }
    }
    const geometry = source.geometry.clone();
    const count = geometry.attributes.position.count;
    const indices = new Uint16Array(count * 4), weights = new Float32Array(count * 4);
    const next = parent.children.find(child => child.isBone && child.position.y < -.5);
    for (let i = 0; i < count; i++) {
      const blend = next ? THREE.MathUtils.clamp((-geometry.attributes.position.getY(i) - .65) / .6, 0, .7) : 0;
      indices[i * 4] = boneIndex.get(parent);
      indices[i * 4 + 1] = next ? boneIndex.get(next) : 0;
      weights[i * 4] = 1 - blend;
      weights[i * 4 + 1] = blend;
    }
    geometry.applyMatrix4(source.matrixWorld);
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
    const mesh = new THREE.SkinnedMesh(geometry, source.material);
    mesh.name = 'wardrobe_' + slot + '_' + slots[slot].length;
    mesh.castShadow = source.castShadow;
    mesh.receiveShadow = true;
    // Deformed bounds change every frame. Each personal field contains a bounded number of characters.
    mesh.frustumCulled = false;
    mesh.userData.slot = slot;
    mesh.userData.baseColors = geometry.attributes.color.array.slice();
    model.add(mesh);
    mesh.bind(skeleton, new THREE.Matrix4());
    slots[slot].push(mesh);
    parent.remove(source);
  }
  model.userData.humanoid = {
    version: HUMANOID_RIG_VERSION,
    skeleton,
    bones: Object.fromEntries(bones.map(bone => [bone.name, bone])),
    slots,
    sockets: { weapon: rig.sword, offhand: rig.shield, head: rig.head, cape: rig.cloak, body: chest },
    equipment: {},
    appearance: { id: 'daylight-knight', teamColor }
  };
  rig.hips = hips; rig.chest = chest; rig.neck = neck; rig.hands = hands; rig.feet = feet;
  model.name = 'HumanoidKnight';
  return model;
}

export function getHumanoidRig(model) { return model?.userData.humanoid || null; }

export function setHumanoidAppearance(model, appearance = {}) {
  const humanoid = getHumanoidRig(model);
  if (!humanoid) return false;
  const original = new THREE.Color(humanoid.appearance.teamColor);
  const tint = new THREE.Color(appearance.clothColor ?? humanoid.appearance.teamColor);
  const base = new THREE.Color(), delta = new THREE.Vector3();
  for (const meshes of Object.values(humanoid.slots)) for (const mesh of meshes) {
    const attribute = mesh.geometry.attributes.color, colors = mesh.userData.baseColors;
    for (let i = 0; i < attribute.count; i++) {
      base.fromArray(colors, i * 3);
      const ratio = Math.max(base.r, base.g, base.b) / Math.max(original.r, original.g, original.b);
      delta.set(base.r - original.r * ratio, base.g - original.g * ratio, base.b - original.b * ratio);
      if (delta.length() < .13 && ratio > .3 && ratio < 1.3) base.copy(tint).multiplyScalar(ratio);
      attribute.setXYZ(i, base.r, base.g, base.b);
    }
    attribute.needsUpdate = true;
  }
  humanoid.appearance = { ...humanoid.appearance, ...appearance };
  return true;
}

export function equipHumanoidSlot(model, slot, object = null) {
  const humanoid = getHumanoidRig(model), socket = humanoid?.sockets[slot];
  if (!socket) return false;
  const old = humanoid.equipment[slot];
  if (old) socket.remove(old);
  for (const mesh of humanoid.slots[slot] || []) mesh.visible = !object;
  if (object) { socket.add(object); humanoid.equipment[slot] = object; }
  else delete humanoid.equipment[slot];
  return true;
}
