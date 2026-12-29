// A chat of `turns` exchanges, each followed by what the app runs after a reply.
import fs from 'node:fs';
const [,, mode, turnsArg='6'] = process.argv; // plain | followups | prime
const lorem = (n, s) => Array.from({length:n},(_,i)=>['The','ferry','to','Belém','leaves','every','twenty','minutes','from','pier',String(s*7+i),'and','costs','about','three','euros.'][i%16]).join(' ');
const tool = (name, d) => ({type:'function',function:{name,description:d+' '+lorem(30,1),parameters:{type:'object',properties:{query:{type:'string',description:lorem(12,2)},limit:{type:'number',description:lorem(8,3)}},required:['query']}}});
const tools = [tool('web_search','Search the web.'),tool('read_url','Read a page.'),tool('calculator','Compute.'),tool('save_memory','Save.'),tool('create_document','Make a file.'),tool('search_tools','Find tools.')];
const system = {role:'system',content:'You are AntiChat, a helpful assistant.\n\n'+lorem(420,4)};
const history=[]; const out=[];
for (let t=1;t<=+turnsArg;t++){
  const text=`Question ${t}: `+lorem(24,t);
  const reply=`Answer ${t}. `+lorem(230,t+40);
  const sent=[system,...history,{role:'user',content:text+`\n\n[It is Friday, 25 December 2026, 14:0${t}.]`}];
  out.push({label:`turn ${t}`,messages:sent,tools,reply:reply+(process.env.EOT??'')});
  history.push({role:'user',content:text},{role:'assistant',content:reply});
  if (mode!=='plain') out.push({label:'followups',messages:[{role:'system',content:'You suggest what the user could ask next. '+lorem(70,5)},{role:'user',content:`User message:\n${text}\n\nAssistant reply:\n${reply.slice(0,900)}`}]});
  if (mode.startsWith('prime')) out.push({label:'prime',messages:[system,...history,{role:'user',content:'.'}],tools,add_generation_prompt:mode==='primegen',...(process.env.ABORT?{abort_after:+process.env.ABORT}:{})});
}
console.log(out.map(x=>JSON.stringify(x)).join('\n'));
