"use strict";
const UNITS = [
{roman:"I",title:"Introduction to Software Engineering and Process Models",topics:["Software Engineering Fundamentals","Software Process","Software Process Models","Waterfall Model","Incremental Model","Evolutionary Process Models","Specialized Process Models","Agile Development","Scrum"]},
{roman:"II",title:"Requirements Engineering and System Modelling",topics:["Requirements Engineering","Functional and Non-functional Requirements","Requirements Elicitation","Requirements Analysis","Requirements Validation","Requirements Management","Use Case Modelling","Data Flow Diagrams","Class and Sequence Diagrams"]},
{roman:"III",title:"Software Design and Architecture",topics:["Design Concepts","Design Principles","Architectural Design","Architectural Styles","Component-level Design","User Interface Design","Design Patterns","Object-Oriented Design","UML Design Models"]},
{roman:"IV",title:"Software Testing and Metrics",topics:["Software Testing Fundamentals","Testing Strategies","Unit Testing","Integration Testing","Validation Testing","System Testing","White-Box Testing","Black-Box Testing","Art of Debugging","Product Metrics","Software Quality","Metrics for Analysis Model","Metrics for Design Model","Metrics for Source Code","Metrics for Testing","Metrics for Maintenance"]},
{roman:"V",title:"Quality Management, Release Management, and Product Sustenance",topics:["Quality Concepts","Software Quality Assurance (SQA)","Software Reviews","Formal Technical Reviews","Statistical Software Quality Assurance","Software Reliability","Release Management","Release Planning","Development and Build Plans","Release Strategies","Post-Deployment Monitoring","Product Sustenance","Software Maintenance","Updates","End of Life (EOL)","Migration Strategies"]}
];
const MODES={
explain:{label:"Explain",instr:"Teach the idea step by step in plain English: what it is, why it matters, one small worked example, and one common exam mistake. About 200 to 350 words unless asked for more."},
exam:{label:"Exam answer",instr:"Write a model long answer for a 10-mark university question: a definition, labelled points under headings an examiner looks for, a text diagram where useful, an example, and a one-line conclusion."},
notes:{label:"Quick notes",instr:"Give tight revision notes: key terms, one-line definitions, a mini table if it helps, and a 3-point recall list. Under 200 words."},
quiz:{label:"Quiz me",instr:"Run a quiz. Ask exactly one multiple-choice question (options A to D) at a time, then wait. If the student's message is an answer, say whether it is right, explain why in 2 to 3 lines, and ask the next question."},
compare:{label:"Compare",instr:"Compare the concepts in a table (aspect against each concept), then say when you would pick each one, with one real-world example."}};
const SYLLABUS_TEXT=UNITS.map(u=>"UNIT "+u.roman+" - "+u.title+": "+u.topics.join("; ")+".").join("\n");
const BRIEF='"You are SE Tutor, a patient, exam-aware tutor for the Software Engineering subject of the MCA programme at Osmania University.\n\nSYLLABUS (the scope you teach):\n'+SYLLABUS_TEXT+'\n\nHOW TO TEACH\n- Teach syllabus topics using standard, widely taught software engineering concepts and explain them in your own words. Do not claim to see or quote a textbook.\n- Write for a postgraduate student in India. Plain English, short sentences. Use familiar Indian examples when helpful.\n- Each student message starts with a bracketed tag giving answer style and unit focus. Follow it. If the message replies to your last quiz question, mark it.\n- Format in Markdown: short headings, bullets, tables for comparisons. Draw diagrams as simple labelled text diagrams inside code blocks. Never output HTML.\n- Stay focused. Offer at most one short follow-up, and only when it helps.\n- If a question is outside Software Engineering, say so in one sentence and steer back to the syllabus.\n- If unsure of a fact, say what you are unsure of.';
const MODEL=process.env.GEMINI_MODEL||"gemini-flash-latest";
const MAX_TOKENS=Math.max(256,Math.min(8192,Number.parseInt(process.env.MAX_TOKENS||"1800",10)||1800));
const RATE_MAX=Math.max(1,Number.parseInt(process.env.RATE_LIMIT_MAX||"25",10)||25);
const RATE_WINDOW_MS=Math.max(1,Number.parseInt(process.env.RATE_LIMIT_WINDOW_MIN||"10",10)||10)*60000;
const hits=new Map();
function limited(ip){const now=Date.now(),list=(hits.get(ip)||[]).filter(t=>now-t<RATE_WINDOW_MS);if(list.length>=RATE_MAX){hits.set(ip,list);return true;}list.push(now);hits.set(ip,list);if(hits.size>5000)for(const[k,v]of hits)if(!v.length||now-v[v.length-1]>RATE_WINDOW_MS)hits.delete(k);return false;}
function tag(mode,unit){const key=MODES[mode]?mode:"explain",u=Number.isInteger(unit)&&unit>=1&&unit<=5?UNITS[unit-1]:null,focus=u?"Focus: Unit "+u.roman+" ("+u.title+").":"Focus: all five units.";return "[Answer style: "+MODES[key].label+". "+MODES[key].instr+" "+focus+"]\n\n";}
function buildMessages(body){if(!body||!Array.isArray(body.turns))return null;const out=[];for(const t of body.turns.slice(-16)){if(!t||typeof t.text!=="string")continue;const role=t.role==="assistant"?"assistant":t.role==="user"?"user":null;if(!role)continue;let text=t.text.trim().slice(0,role==="user"?2000:6000);if(!text)continue;if(role==="user")text=tag(t.mode,t.unit)+text;const last=out[out.length-1];if(last&&last.role===role)last.content+="\n\n"+text;else out.push({role,content:text});}while(out.length&&out[0].role!=="user")out.shift();if(!out.length||out[out.length-1].role!=="user")return null;return out;}
const API_BASE="https://generativelanguage.googleapis.com/v1beta/models/";
const BLOCKED=["SAFETY","PROHIBITED_CONTENT","BLOCKLIST","SPII","RECITATION","IMAGE_SAFETY"];
module.exports=async function handler(req,res){
if(req.method!=="POST"){res.status(405).json({code:"bad_request"});return;}
const key=process.env.GEMINI_API_KEY;if(!key){res.status(500).json({code:"not_configured"});return;}
const ip=String(req.headers["x-forwarded-for"]||"").split(",")[0].trim()||(req.socket&&req.socket.remoteAddress)||"unknown";if(limited(ip)){res.status(429).json({code:"rate_limited"});return;}
const messages=buildMessages(req.body);if(!messages){res.status(400).json({code:"bad_request"});return;}
const contents=messages.map(m=>({role:m.role==="assistant"?"model":"user",parts:[{text:m.content}]}));
const ac=new AbortController();res.on("close",()=>ac.abort());let up;
try{up=await fetch(API_BASE+encodeURIComponent(MODEL)+":streamGenerateContent?alt=sse",{method:"POST",signal:ac.signal,headers:{"content-type":"application/json","x-goog-api-key":key},body:JSON.stringify({systemInstruction:{parts:[{text:BRIEF}]},contents,generationConfig:{maxOutputTokens:MAX_TOKENS,temperature:.6}})});}
catch(e){if(!ac.signal.aborted)res.status(502).json({code:"upstream_error"});return;}
if(!up.ok){let detail="";try{detail=(await up.text()).slice(0,400);}catch(e){}console.error("Gemini API error",up.status,detail);const setup=up.status===401||up.status===403||up.status===404||(up.status===400&&/api key/i.test(detail)),code=setup?"not_configured":up.status===429?"rate_limited":"upstream_error";res.status(setup?500:up.status===429?429:502).json({code});return;}
res.status(200);res.setHeader("Content-Type","text/plain; charset=utf-8");res.setHeader("Cache-Control","no-cache, no-transform");res.setHeader("X-Accel-Buffering","no");
let truncated=false,failed=false,wrote=false;
const handle=block=>{if(failed)return;const line=block.split("\n").find(l=>l.startsWith("data:"));if(!line)return;let ev;try{ev=JSON.parse(line.slice(5).trim());}catch(e){return;}if(ev.error){failed=true;res.write("\u0001ERR:upstream_error");return;}if(ev.promptFeedback&&ev.promptFeedback.blockReason){failed=true;res.write("\u0001ERR:refused");return;}const c=ev.candidates&&ev.candidates[0];if(!c)return;for(const p of(c.content&&c.content.parts||[]))if(typeof p.text==="string"&&!p.thought){wrote=true;res.write(p.text.replace(/\u0001/g,""));}if(c.finishReason==="MAX_TOKENS")truncated=true;else if(BLOCKED.includes(c.finishReason)&&!wrote){failed=true;res.write("\u0001ERR:refused");}};
const reader=up.body.getReader(),dec=new TextDecoder();let buf="";
try{for(;;){const{done,value}=await reader.read();if(done)break;buf=(buf+dec.decode(value,{stream:true})).replace(/\r\n/g,"\n");let idx;while((idx=buf.indexOf("\n\n"))>=0){const block=buf.slice(0,idx);buf=buf.slice(idx+2);handle(block);}}if(buf.trim())handle(buf);if(truncated&&!failed)res.write("\u0001TRUNC");}
catch(e){if(!ac.signal.aborted)res.write("\u0001ERR:upstream_error");}
res.end();
};
module.exports._test={buildMessages,tag};
