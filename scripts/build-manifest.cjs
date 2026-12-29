// Usage: node scripts/build-manifest.cjs <reference-directory> <version> [https-base-url]
const fs=require('node:fs/promises');
const path=require('node:path');
const {catalog,validate}=require('../app/builds');
async function main() {
  const [, ,folder,version,baseUrl]=process.argv;
  if(!folder||!version) throw Error('Укажите путь к эталонной копии и версию.');
  const {files,dir}=await catalog(null,{file:path.resolve(folder)},()=>{});
  const manifest={version,baseUrl,files};
  validate(manifest);
  const target=path.join(dir,'prime-'+version+'.json');
  await fs.writeFile(target,JSON.stringify(manifest,null,2),{flag:'wx'});
  console.log(target,files.length);
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
