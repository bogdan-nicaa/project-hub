import {readFileSync as read, writeFileSync} from 'node:fs';
import {createParser} from '@openuidev/lang-core';
const defs={Stack:'children:array',Header:'label title',Scenarios:'items:array',Scenario:'title input:number output:number',Controls:'budget value:number',Estimate:'label',Ranking:'title',Note:'text'};
const $defs=Object.fromEntries(Object.entries(defs).map(([k,v])=>[k,{type:'object',properties:Object.fromEntries(v.split(' ').map(item=>{const [key,type='string']=item.split(':');return [key,{type}]}))}]));
const {root,meta}=createParser({$defs},'Stack').parse(read('dispatcher.openui','utf8'));if(meta.errors.length||meta.incomplete||meta.unresolved.length||root.props.children.length!==6)throw Error(JSON.stringify(meta));
const data=JSON.stringify({tree:root.props.children,models:JSON.parse(read('catalog.json','utf8'))}).replaceAll('<','\\u003c');
writeFileSync('simulator.html',read('template.html','utf8').replace('/*DATA*/',()=>data));
