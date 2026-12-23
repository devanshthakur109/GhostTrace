// Assemble the static demo without touching the local dashboard or database.
import {cp,copyFile,mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {build} from 'vite'
import react from '@vitejs/plugin-react'

const root=resolve('.portfolio')
const outDir=resolve('dist-demo')
await mkdir(root,{recursive:true})
for (const dir of ['src','public']) {
  await cp('client/'+dir,resolve(root,dir),{recursive:true,
    filter:path=>!path.endsWith('.tgz') || path.endsWith('ghosttrace-sdk-0.11.0.tgz')})
  await cp('portfolio/'+dir,resolve(root,dir),{recursive:true})
}
await copyFile('client/demo.html',resolve(root,'demo.html'))
await copyFile('portfolio/index.html',resolve(root,'index.html'))
const store=resolve(root,'src/demo/store.ts')
await writeFile(store,"import '../portfolio.js'\n"+await readFile(store,'utf8'))
const labels={
  'sessions.tsx':[['Reading compressed events','Reading events'],['Gzip size','JSON size'],["'Gzip'","'JSON'"]],
  'privacy.tsx':[['GhostTrace checks at startup and hourly while running','The demo checks on access']],
}
for (const [name,changes] of Object.entries(labels)) {
  const path=resolve(root,'src',name)
  let source=await readFile(path,'utf8')
  for (const [from,to] of changes) source=source.replaceAll(from,to)
  await writeFile(path,source)
}
await build({root,configFile:false,plugins:[react()],build:{
  outDir,emptyOutDir:true,rolldownOptions:{input:{main:resolve(root,'index.html'),demo:resolve(root,'demo.html')}}
}})
await build({configFile:false,publicDir:false,build:{
  emptyOutDir:false,outDir:resolve(outDir,'sdk'),
  lib:{entry:resolve(root,'src/portfolio.js'),name:'GhostTraceDemo',formats:['iife'],fileName:()=> 'portfolio.js'}
}})
