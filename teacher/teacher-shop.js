(function(root){
  'use strict';
  let items=[],grade=0,originalStock={};
  const changed=new Set();
  function tabs(){
    const nav=byId('shop-years');if(!nav)return;
    nav.replaceChildren();
    for(let g=0;g<=6;g++){
      const b=document.createElement('button');b.type='button';
      b.setAttribute('aria-pressed',String(g===grade));b.dataset.grade=g;
      b.textContent=(g?'一二三四五六'[g-1]+'年级':'全校通用')+' · '+items.filter(i=>(i.grade||0)===g).length;
      b.onclick=()=>{grade=g;draw();};
      nav.append(b);
    }
  }
  const pending=new WeakSet();
  const MAX_IMAGE_BYTES=60*1024;
  const MAX_SOURCE_BYTES=15*1024*1024;
  const byId=id=>document.getElementById(id);
  const validImage=value=>typeof value==='string'&&value.length<=MAX_IMAGE_BYTES&&
    (value.startsWith('data:image/png;base64,')||value.startsWith('data:image/jpeg;base64,'))&&
    /^[A-Za-z0-9+/]+={0,2}$/.test(value.slice(value.indexOf(',')+1));

  async function normalizeImage(file){
    if(!file||!['image/png','image/jpeg'].includes(file.type))throw Error('请选择 PNG 或 JPEG 图片。');
    if(file.size>MAX_SOURCE_BYTES)throw Error('原图不能超过 15 MB。');
    if(!root.createImageBitmap)throw Error('当前浏览器暂不支持图片处理，请换用新版浏览器。');
    const bitmap=await root.createImageBitmap(file);
    try{
      const fit=Math.min(1,512/Math.max(bitmap.width,bitmap.height));
      for(const factor of [1,.875,.75,.625,.5]){
        const canvas=document.createElement('canvas');
        canvas.width=Math.max(1,Math.round(bitmap.width*fit*factor));
        canvas.height=Math.max(1,Math.round(bitmap.height*fit*factor));
        const context=canvas.getContext('2d');
        if(!context)throw Error('无法处理这张图片。');
        context.fillStyle='#fff';
        context.fillRect(0,0,canvas.width,canvas.height);
        context.drawImage(bitmap,0,0,canvas.width,canvas.height);
        const png=canvas.toDataURL('image/png');
        if(validImage(png))return png;
        for(const quality of [.9,.82,.74,.66,.58,.5,.42]){
          const jpeg=canvas.toDataURL('image/jpeg',quality);
          if(validImage(jpeg))return jpeg;
        }
      }
      throw Error('图片压缩后仍超过 60 KB，请换一张更简单的图片。');
    }finally{bitmap.close?.();}
  }

  function sync(){
    const textarea=byId('classroom-shop-json');
    if(textarea)textarea.value=JSON.stringify(items.map(item=>({...item,cost:Number(item.cost),stock:Number(item.stock)})));
  }
  function status(message){changed.add(grade);root.desk?.mark('shop');const el=byId('goods-status');if(el)el.textContent=message;}
  function inputField(row,item,key,title,type,max){
    const label=document.createElement('label'),input=document.createElement('input');
    label.textContent=title;input.type=type;input.dataset.shopField=key;
    if(type==='checkbox')input.checked=!!item[key];
    else {input.value=item[key]??'';if(type==='number'){input.min='0';input.max=String(max);input.step='1';}else input.maxLength=max;}
    const update=()=>{item[key]=type==='checkbox'?input.checked:input.value;sync();status('商品有修改，请保存兑换商品。');};
    input.addEventListener('input',update);input.addEventListener('change',update);
    label.append(input);row.append(label);
  }
  function imageEditor(row,item){
    const wrap=document.createElement('div');wrap.className='teacher-shop-image';wrap.inert=pending.has(item);
    const preview=document.createElement('img');
    preview.alt=item.title?item.title+'的商品图片':'商品图片预览';
    preview.className='teacher-shop-image-preview';
    preview.src=validImage(item.image)?item.image:'../assets/lobby/panda-practice.svg';
    const controls=document.createElement('div');controls.className='teacher-shop-image-controls';
    const label=document.createElement('label');label.className='teacher-shop-image-upload';
    label.textContent=item.image?'替换图片':'上传图片';
    const file=document.createElement('input');file.type='file';file.accept='image/png,image/jpeg';file.setAttribute('aria-label','上传商品图片，支持 PNG 或 JPEG');
    file.addEventListener('change',async()=>{
      const chosen=file.files?.[0];if(!chosen)return;
      pending.add(item);file.disabled=remove.disabled=true;label.setAttribute('aria-disabled','true');status('正在缩放并压缩商品图片…');
      try{
        const image=await normalizeImage(chosen);
        if(!items.includes(item))return;
        changed.add(item.grade||0);item.image=image;preview.src=image;label.firstChild.nodeValue='替换图片';remove.hidden=false;sync();
        status('图片已更新，请保存兑换商品。');
      }catch(error){status(error.message||'图片处理失败，原图保持不变。');}
      finally{pending.delete(item);file.disabled=remove.disabled=false;if(!row.isConnected&&items.includes(item))draw();label.removeAttribute('aria-disabled');file.value='';}
    });
    label.append(file);
    const remove=document.createElement('button');remove.type='button';remove.className='teacher-shop-image-remove';remove.textContent='删除图片';remove.hidden=!item.image;
    remove.addEventListener('click',()=>{delete item.image;preview.src='../assets/lobby/panda-practice.svg';label.firstChild.nodeValue='上传图片';remove.hidden=true;sync();status('商品图片已删除，请保存兑换商品。');});
    controls.append(label,remove);
    const note=document.createElement('small');note.textContent='PNG / JPEG · 自动缩至最长 512 px · 不超过 60 KB';
    controls.append(note);wrap.append(preview,controls);row.append(wrap);
  }
  function draw(){
    const list=byId('teacher-shop-items');if(!list)return;list.replaceChildren();
    tabs();const visible=items.filter(i=>(i.grade||0)===grade);
    if(!visible.length){const empty=document.createElement('p');empty.className='hint';empty.textContent='还没有商品，点击“添加商品”开始设置。';list.append(empty);}
    for(const item of visible){
      const row=document.createElement('article');row.className='teacher-shop-item';
      imageEditor(row,item);
      inputField(row,item,'title','商品名称','text',80);
      inputField(row,item,'description','商品说明','text',300);
      inputField(row,item,'cost','所需积分','number',10000000);
      inputField(row,item,'stock','当前库存','number',1000000);
      inputField(row,item,'enabled','上架','checkbox');
      const remove=document.createElement('button');remove.type='button';remove.className='btn ghost small';remove.textContent='移除';
      remove.addEventListener('click',()=>{items=items.filter(other=>other!==item);sync();draw();status('商品有修改，请保存兑换商品。');});row.append(remove);list.append(row);
    }
  }
  root.normalizeRewardImage=normalizeImage;
  root.renderTeacherShop=shop=>{changed.clear();originalStock=Object.fromEntries((shop||[]).map(i=>[i.id,i.stock]));items=(shop||[]).map(item=>({...item}));sync();draw();};
  root.readTeacherShop=()=>{
    for(const [index,item]of items.entries()){
      if(pending.has(item))throw Error('请等待图片处理完成。');
      if(!String(item.title||'').trim())throw Error('请填写第 '+(index+1)+' 件商品的名称。');
      for(const [key,title,max]of [['cost','所需积分',10000000],['stock','当前库存',1000000]]){
        const value=Number(item[key]);if(String(item[key]).trim()===''||!Number.isSafeInteger(value)||value<0||value>max)throw Error('第 '+(index+1)+' 件商品的'+title+'需为 0–'+max+' 的整数。');
      }
      if(item.image&&!validImage(item.image))throw Error('第 '+(index+1)+' 件商品图片格式无效或超过 60 KB，请重新上传。');
    }
    sync();return items.map(item=>({...item,title:String(item.title).trim(),cost:Number(item.cost),stock:Number(item.stock)}));
  };
  root.readShelves=()=>{
    const grades=changed.size?[...changed]:[grade];
    return {grades,originalStock,items:root.readTeacherShop().filter(i=>grades.includes(i.grade||0))};
  };
  const add=byId('teacher-shop-add');
  if(add)add.addEventListener('click',()=>{
    if(items.length>=500){status('最多可设置 500 件商品。');return;}
    const id=root.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
    items.push({id:'reward-'+id,...(grade?{grade}:{}),title:'',description:'',cost:10,stock:1,enabled:true});sync();draw();status('已添加商品，请填写名称并保存兑换商品。');
    byId('teacher-shop-items')?.lastElementChild?.querySelector('input[data-shop-field="title"]')?.focus();
  });
  const stylesheet=document.createElement('link');stylesheet.rel='stylesheet';stylesheet.href='reward-ui.css';document.head?.append(stylesheet);
  const accountHandler=root.accountAdminMessage;
  root.accountAdminMessage=function(message){
    if(message.type==='admin_account_error')root.classroomAdminMessage?.(message);
    return accountHandler?.call(this,message)||false;
  };
})(window);
