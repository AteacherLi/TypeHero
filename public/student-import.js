(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.StudentImport=api;})(globalThis,function(){
  function parse(text){
    text=String(text||'').replace(/^\uFEFF/,'').trim();if(!text)throw Error('请导入包含班级、姓名、学号的名单');
    const first=text.split(/\r?\n/)[0],delimiter=first.includes('\t')?'\t':first.includes(',')?',':first.includes('，')?'，':null;
    const rows=[];let row=[],cell='',quoted=false;
    if(!delimiter){for(const line of text.split(/\r?\n/))if(line.trim())rows.push(line.trim().split(/\s+/));}
    else {for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else if(!cell||quoted)quoted=!quoted;else throw Error('CSV 引号格式不正确');}else if(c===delimiter&&!quoted){row.push(cell.trim());cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell='';}else cell+=c;}if(quoted)throw Error('CSV 引号未闭合');row.push(cell.trim());if(row.some(Boolean))rows.push(row);}
    const aliases={className:['班级','班级名称','class','classname'],name:['姓名','学生姓名','name','studentname'],studentNo:['学号','学生学号','studentid','studentno','id']};
    const norm=s=>String(s).replace(/[\s_-]/g,'').toLowerCase(),head=rows[0].map(norm),columns={};
    for(const [key,names]of Object.entries(aliases))columns[key]=head.findIndex(h=>names.some(n=>norm(n)===h));
    const hasHeader=Object.values(columns).some(i=>i>=0);if(hasHeader&&Object.values(columns).some(i=>i<0))throw Error('表头必须同时包含：班级、姓名、学号');
    if(!hasHeader)Object.assign(columns,{className:0,name:1,studentNo:2});
    // Optional explicit year column qualifies short class names so '1班'
    // in different years never shares a login or student record.
    const gradeColumn=hasHeader?head.findIndex(h=>['年级','grade'].includes(h)):-1;
    return validate(rows.slice(hasHeader?1:0).map((cells,i)=>{
      const line=i+(hasHeader?2:1);
      if(cells.length!==(gradeColumn<0?3:4))throw Error('第 '+line+' 行列数有误，请使用班级、姓名、学号，年级列需带表头');
      const row=Object.fromEntries(Object.entries(columns).map(([k,j])=>[k,cells[j]]));
      if(gradeColumn>=0){
        const years='一二三四五六', v=cells[gradeColumn].replace(/年级$/,'');
        if(!/^[1-6一二三四五六]$/.test(v)||!row.className)throw Error('第 '+line+' 行请填写一至六年级和班级');
        const year=Number(v)||years.indexOf(v)+1;
        const prefix=/^([一二三四五六1-6])(?:年级|年|(?=[（(【]))/.exec(row.className);
        if(prefix&&(Number(prefix[1])||years.indexOf(prefix[1])+1)!==year)throw Error('第 '+line+' 行年级和班级不一致');
        if(!prefix)row.className=years[year-1]+'年级'+row.className;
      }
      return row;
    }));
  }
  function validate(rows){if(!Array.isArray(rows)||!rows.length||rows.length>1000)throw Error('每次请导入 1–1000 名学生');const seen=new Set();return rows.map((row,i)=>{const r={className:String(row.className||'').trim(),name:String(row.name||'').trim(),studentNo:String(row.studentNo||'').trim()};if(!r.className||r.className.length>40)throw Error('第 '+(i+1)+' 行：班级需为 1–40 字');if(!r.name||r.name.length>30)throw Error('第 '+(i+1)+' 行：姓名需为 1–30 字');if(!/^[A-Za-z0-9_-]{1,32}$/.test(r.studentNo))throw Error('第 '+(i+1)+' 行：学号需为 1–32 位字母、数字、下划线或短横线，请保留前导零');const key=r.className.toLowerCase()+'|'+r.studentNo.toLowerCase();if(seen.has(key))throw Error('第 '+(i+1)+' 行：同班学号重复（'+r.className+' / '+r.studentNo+'）');seen.add(key);return r;});}
  return {parse,validate};
});
