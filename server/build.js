import {build} from 'esbuild';
import {builtinModules} from 'node:module';
const modules = [...new Set(builtinModules.filter(x=>!x.startsWith('_')&&!x.startsWith('node:')))];
// CommonJS dependencies are bundled, with native Worker Node modules imported as ESM.
const used = ['assert','buffer','crypto','events','net','stream','string_decoder','timers','tls','url','util','zlib','path','fs','process','os'];
const banner = used.map((x,i)=>`import * as m${i} from 'node:${x}';`).join('\n')+
  '\nconst require=(id)=>{const modules={'+used.map((x,i)=>JSON.stringify(x)+':m'+i).join(',')+
  '};const v=modules[id.replace(/^node:/,"")];if(!v)throw Error("Unsupported module "+id);return v.default??v;};';
await build({entryPoints:['worker.js'],bundle:true,minify:true,platform:'node',format:'esm',target:'es2022',external:modules,banner:{js:banner},outfile:'dist/server/index.js'});
