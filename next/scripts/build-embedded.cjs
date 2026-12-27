const fs=require('node:fs'), path=require('node:path');
const base=path.resolve(__dirname,'..');
const read=(name,encoding='utf8')=>fs.readFileSync(path.join(base,name),encoding);
const html=read('fixture/embedded.html').replace(/\{\{([a-z0-9./_-]+)\}\}/g,(_,name)=>{
  if (!name.endsWith('.js')) return read(name,'base64');
  const code=read(name);
  if (/<\/script/i.test(code)) throw Error('Unexpected end tag');
  return code;
});
fs.mkdirSync(path.join(base,'dist'),{recursive:true});
fs.writeFileSync(path.join(base,'dist/Koe-CC-Try.html'),html);
