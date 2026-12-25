import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import * as whorl from '../src/index.js'

// The pages that go out with the package, and the README.
const root=new URL('..',import.meta.url)
const pages=['README.md','AGENTS.md',...readdirSync(new URL('docs',root)).filter(f=>f.endsWith('.md')).map(f=>'docs/'+f)]

test("what the docs import from 'whorl-three' is what the package exports",()=>{
  let seen=0
  for(const page of pages){
    const text=readFileSync(new URL(page,root),'utf8')
    for(const [,names] of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*'whorl-three'/g))
      for(const name of names.split(',').map(s=>s.trim().split(/\s+as\s+/)[0]).filter(Boolean)){
        seen++;assert.ok(name in whorl,`${page} imports ${name}, which whorl-three does not export`)
      }
    for(const [,names] of text.matchAll(/^Other exports:(.*)$/gm))
      for(const [,name] of names.matchAll(/`([^`]+)`/g)){
        seen++;assert.ok(name in whorl,`${page} lists ${name} under "Other exports", which whorl-three does not export`)
      }
  }
  // The pages do show imports: a pattern that matched nothing would pass for the wrong reason.
  assert.ok(seen>=20,`only ${seen} names were found in the docs`)
})
