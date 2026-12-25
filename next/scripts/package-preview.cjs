const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),ext=path.join(root,'extension'),manifest=JSON.parse(fs.readFileSync(path.join(ext,'manifest.json'),'utf8'));
const allow=['manifest.json','core.js','content.js','popup.html','popup.css','popup.js','icons/icon-16.png','icons/icon-32.png','icons/icon-48.png','icons/icon-128.png'];
const dir=path.join(root,'dist'),filename='Koe-native-preview-'+manifest.version+'.zip';fs.mkdirSync(dir,{recursive:true});
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'koe-package-'));try{
  const bundle=path.join(scratch,filename);
  execFileSync('zip',['-q','-X',bundle,...allow],{cwd:ext});
  const dest=path.join(dir,filename);fs.copyFileSync(bundle,dest);
  const digest=crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex');
  fs.writeFileSync(dest+'.sha256',digest+'  '+filename+'\n');console.log(dest+'\nSHA256 '+digest);
}finally{fs.rmSync(scratch,{recursive:true,force:true});}
