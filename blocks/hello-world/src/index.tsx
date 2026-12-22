import '@notionhq/custom-blocks/nds.css'
import '@notionhq/custom-blocks/scrollbars.css'
import { NotionCustomBlock, useQuerySubscription } from '@notionhq/custom-blocks/react'
import { NotionDataSource, type DataSourceQueryItem } from '@notionhq/custom-blocks/data-sources'
import { createPage } from '@notionhq/custom-blocks/pages'
import {useState} from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'

type Kind='single'|'multiple'|'text'|'likert'|'scale'|'nps'
type Question={id:string,type:Kind,label:string,required:boolean,options:string[]}
type Survey={title:string,description:string,questions:Question[],color:string}
type Answer=string|string[]
type ResponseData={questions:Question[],answers:Record<string,Answer>,submitted:string}
const kinds: Record<Kind,string>={single:'Single choice',multiple:'Multiple choice',text:'Free text',likert:'Likert',scale:'Opinion scale',nps:'NPS'}
const colors=['lavender','sky','plum','mint']
const themeOf:Record<string,string>={lavender:'purple',sky:'blue',plum:'pink',mint:'green'}
const tint=(c?:string)=>{const t=themeOf[c||'']||'purple';return {'data-bg-theme':t,'data-content-theme':t}}
const typeIcon:Record<Kind,string>={single:'◉',multiple:'☑',text:'¶',likert:'≡',scale:'⋯',nps:'#'}
const uid=()=>crypto.randomUUID()
const question=(type:Kind='single'):Question=>({id:uid(),type,label:'',required:true,options:type==='likert'?['Strongly disagree','Disagree','Neutral','Agree','Strongly agree']:['Option 1','Option 2']})
const fresh=():Survey=>({title:'Untitled survey',description:'',questions:[question()],color:'lavender'})
function read(row:DataSourceQueryItem,key:string):string {const p=row.data.getPropertyByKey(key); return p?.type==='title'?(p.title||[]).map(x=>x.plainText).join(''):p?.type==='rich_text'?(p.richText||[]).map(x=>x.plainText).join(''):''}
function checked(row:DataSourceQueryItem,key:string){const p=row.data.getPropertyByKey(key);return p?.type==='checkbox'&&p.checkbox}
function parse<T>(s:string):T|null{try{return JSON.parse(s) as T}catch{return null}}
const chunks=(value:string)=>{const chars=Array.from(value);return Array.from({length:Math.ceil(chars.length/900)},(_,i)=>{const content=chars.slice(i*900,(i+1)*900).join('');return {type:'text' as const,text:{content},plainText:content}})}
const text=(value:string)=>({type:'rich_text' as const,richText:chunks(value)})
const title=(value:string)=>({type:'title' as const,title:chunks(value)})
function check(result:{status:string,error?:unknown}){if(result.status==='error')throw new Error(JSON.stringify(result.error))}
function formatError(e:unknown){return e instanceof Error?e.message:String(e)}
function App(){
 const [selected,setSelected]=useState('')
 const surveys=useQuerySubscription(NotionDataSource.fromKey('surveys').createQuery(),{limit:999}), responses=useQuerySubscription(NotionDataSource.fromKey('responses').createQuery(),{limit:999}), surveyResponses=useQuerySubscription(NotionDataSource.fromKey('responses').createQuery({filter:{key:'survey',richText:{equals:selected}}}),{limit:999})
 const [screen,setScreen]=useState<'home'|'editor'|'respond'|'results'|'preview'|'thanks'>('home')
 const [draft,setDraft]=useState<Survey>(fresh()), [qIndex,setQIndex]=useState(0), [filter,setFilter]=useState(''),[grid,setGrid]=useState(true),[answers,setAnswers]=useState<Record<string,Answer>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[dirty,setDirty]=useState(false),[drag,setDrag]=useState<number|null>(null),[csvText,setCsvText]=useState('')
 const row=surveys.items.find(r=>r.page.target.pageId===selected), published=row?parse<Survey>(read(row,'published')):null
 const relevant=surveyResponses.items.filter(r=>read(r,'survey')===selected).map(r=>parse<ResponseData>(read(r,'answers'))).filter((r):r is ResponseData=>!!r)
 const load=(r:DataSourceQueryItem)=>{const v=parse<Survey>(read(r,'draft'));if(!v){setError('This survey’s draft could not be read.');return}setSelected(r.page.target.pageId);setDraft(v);setQIndex(0);setDirty(false);setError('');setScreen('editor')}
 const save=async(publish=false)=>{if(!row)return; if(!draft.title.trim()){setError('Add a survey title first.');return} if(publish && (!draft.questions.length||draft.questions.some(q=>!q.label.trim() || (['single','multiple','likert'].includes(q.type)&&(q.options.length<2||q.options.some(o=>!o.trim())||new Set(q.options.map(o=>o.trim())).size!==q.options.length))))){setError('Add a question and fill in all question and option labels before publishing.');return}setBusy(true);setError('');try{const data=JSON.stringify(draft);if(data.length>100000)throw Error('Survey is too large to store.');const result=await row.page.updateByKey({properties:{name:title(draft.title),draft:text(data),...(publish?{published:text(data),active:{type:'checkbox' as const,checkbox:true}}:{})}});check(result);setDirty(false)}catch(e){setError(formatError(e))}finally{setBusy(false)}}
 const create=async()=>{setBusy(true);setError('');try{const s=fresh(); const result=await createPage({parent:NotionDataSource.fromKey('surveys'),properties:{name:title(s.title),draft:text(JSON.stringify(s)),active:{type:'checkbox',checkbox:false}}});check(result);if(result.status==='success'){setSelected(result.page.target.pageId);setDraft(s);setQIndex(0);setDirty(false);setScreen('editor')}}catch(e){setError(formatError(e))}finally{setBusy(false)}}
 const edit=(patch:Partial<Survey>)=>{setDraft(d=>({...d,...patch}));setDirty(true)}
 const editQ=(patch:Partial<Question>)=>edit({questions:draft.questions.map((q,i)=>i===qIndex?{...q,...patch}:q)})
 const move=(from:number,to:number)=>{if(to<0||to>=draft.questions.length||from===to)return;const a=[...draft.questions];const [q]=a.splice(from,1);a.splice(to,0,q);edit({questions:a});setQIndex(to)}
 const responseStart=(r:DataSourceQueryItem)=>{setSelected(r.page.target.pageId);setAnswers({});setError('');setScreen('respond')}
 const submit=async()=>{if(!published)return;const missing=published.questions.find(q=>q.required&&(!answers[q.id]||(Array.isArray(answers[q.id])&&!(answers[q.id] as string[]).length)||typeof answers[q.id]==='string'&&!(answers[q.id] as string).trim()));if(missing){setError(`Please answer: ${missing.label}`);return}setBusy(true);setError('');try{const now=new Date().toISOString(),payload:ResponseData={questions:published.questions,answers,submitted:now};const result=await createPage({parent:NotionDataSource.fromKey('responses'),properties:{name:title(`${published.title} · ${now.slice(0,10)}`),survey:text(selected),answers:text(JSON.stringify(payload)),submitted:{type:'date',date:{start:now}}}});check(result);setScreen('thanks')}catch(e){setError(formatError(e))}finally{setBusy(false)}}
 const exportCsv=()=>{if(surveyResponses.hasMore){setError('Export disabled: this survey has more than 999 responses.');return}const cols=['Submitted',...Array.from(new Map(relevant.flatMap(r=>r.questions.map(q=>[q.id,q.label] as [string,string]))).entries())];const csv=[['Submitted',...cols.slice(1).map(x=>Array.isArray(x)?x[1]:x)],...relevant.map(r=>[r.submitted,...cols.slice(1).map(x=>{const a=r.answers[Array.isArray(x)?x[0]:''];return Array.isArray(a)?a.join('; '):a||''})])].map(line=>line.map(v=>'"'+String(v).replace(/^[=+@\-\t\r]/, "'$&").replace(/"/g,'""')+'"').join(',')).join('\r\n');setCsvText(csv);const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`${(published?.title||draft.title).replace(/[^a-z0-9]+/gi,'-')}-responses.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)}
 const topError=(surveys.error||responses.error||surveyResponses.error);const q=draft.questions[qIndex]
 if((surveys.status==='loading'||responses.status==='loading')&&!surveys.items.length)return <main className="app"><div className="page"><p className="loading">Loading surveys…</p></div></main>
 const visible=surveys.items.filter(r=>read(r,'name').toLowerCase().includes(filter.toLowerCase()))
 const leave=(to:'home'|'results')=>{if(!dirty||confirm('Discard unsaved changes?'))setScreen(to)}
 return <main className="app">
  {topError&&<div className="notice" data-bg-theme="red" data-content-theme="red">Could not load the databases. Check access and bindings. {JSON.stringify(topError)}</div>}
  {error&&<div className="notice" data-bg-theme="red" data-content-theme="red" role="alert"><span>{error}</span><button className="ghost sm" onClick={()=>setError('')}>Dismiss</button></div>}
  {(surveys.hasMore||responses.hasMore||surveyResponses.hasMore)&&<div className="notice" data-bg-theme="yellow" data-content-theme="yellow">Only the first 999 rows are shown. Counts and analytics may be incomplete.</div>}

  {screen==='home'&&<div className="page wide">
   <div className="page-head"><div className="page-icon">📋</div><h1 className="page-title">Surveys</h1><p className="page-desc">Create a survey, share it with your workspace, and turn feedback into action.</p></div>
   <div className="view-bar">
    <div className="tabs" role="tablist"><button role="tab" aria-label="Grid view" aria-selected={grid} aria-pressed={grid} className={grid?'tab active':'tab'} onClick={()=>setGrid(true)}>▦ Gallery</button><button role="tab" aria-label="List view" aria-selected={!grid} aria-pressed={!grid} className={!grid?'tab active':'tab'} onClick={()=>setGrid(false)}>☰ List</button></div>
    <div className="spacer"/>
    <label className="search"><span aria-hidden>⌕</span><input aria-label="Search surveys" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Search" /></label>
    <button className="primary" data-theme="blue" onClick={create} disabled={busy}>New survey</button>
   </div>
   {grid?<div className="gallery">{visible.map(r=>{const s=parse<Survey>(read(r,'draft')), active=checked(r,'active'),n=responses.items.filter(x=>read(x,'survey')===r.page.target.pageId).length;return <article className="card" key={r.page.target.pageId}>
     <button className="cover" {...tint(s?.color)} onClick={()=>load(r)} aria-label={`Open ${read(r,'name')||'Untitled survey'}`}><div className="mini"><small>{s?.questions[0]?kinds[s.questions[0].type]:'Start building'}{s?.questions[0]&&!s.questions[0].required?' · Optional':''}</small><b>{s?.questions[0]?.label||'Your first question goes here'}</b><i/><i/><i/></div></button>
     <div className="card-body"><button className="card-title" onClick={()=>load(r)}>{read(r,'name')||'Untitled survey'}</button>
      <div className="card-meta"><span className="tag" data-bg-theme={active?'green':'gray'} data-content-theme={active?'green':'gray'}><i className="dot"/>{active?'Published':'Draft'}</span><span className="muted">{n} {n===1?'response':'responses'}{responses.hasMore?' (partial)':''}</span></div>
      <div className="card-actions"><button className="ghost sm" onClick={()=>load(r)}>Edit</button>{active&&<button className="ghost sm" onClick={()=>responseStart(r)}>Respond</button>}<button className="ghost sm" onClick={()=>{setSelected(r.page.target.pageId);setScreen('results')}}>Results</button></div></div>
    </article>})}</div>
   :visible.length>0&&<div className="table" role="table"><div className="tr th" role="row"><span role="columnheader">Aa Name</span><span role="columnheader">Status</span><span role="columnheader">Questions</span><span role="columnheader">Responses</span><span role="columnheader"/></div>{visible.map(r=>{const s=parse<Survey>(read(r,'draft')), active=checked(r,'active'),n=responses.items.filter(x=>read(x,'survey')===r.page.target.pageId).length;return <div className="tr" role="row" key={r.page.target.pageId}>
     <span role="cell"><button className="row-title" onClick={()=>load(r)}><span className="swatch" {...tint(s?.color)}/>{read(r,'name')||'Untitled survey'}</button></span>
     <span role="cell"><span className="tag" data-bg-theme={active?'green':'gray'} data-content-theme={active?'green':'gray'}><i className="dot"/>{active?'Published':'Draft'}</span></span>
     <span role="cell" className="muted">{s?.questions.length??0}</span>
     <span role="cell" className="muted">{n}{responses.hasMore?' (partial)':''}</span>
     <span role="cell" className="row-actions"><button className="ghost sm" onClick={()=>load(r)}>Edit</button>{active&&<button className="ghost sm" onClick={()=>responseStart(r)}>Respond</button>}<button className="ghost sm" onClick={()=>{setSelected(r.page.target.pageId);setScreen('results')}}>Results</button></span>
    </div>})}</div>}
   {!visible.length&&<div className="empty"><div className="empty-icon">📋</div><h3>{filter?'No matching surveys':'No surveys yet'}</h3><p>{filter?'Try another search.':'Create your first survey to collect feedback from your workspace.'}</p>{!filter&&<button className="primary" data-theme="blue" onClick={create} disabled={busy}>New survey</button>}</div>}
   <p className="footnote">{surveys.items.length} {surveys.items.length===1?'survey':'surveys'} · Workspace-only collection. Respondents need access to both databases and may be able to view responses. Responses are not anonymous.</p>
  </div>}

  {screen==='editor'&&<>
   <header className="topbar"><button className="ghost icon" aria-label="Back to surveys" onClick={()=>leave('home')}>←</button><span className="crumb muted">Surveys</span><span className="crumb-sep muted">/</span><input className="crumb-title" aria-label="Survey title" value={draft.title} onChange={e=>edit({title:e.target.value})}/><span className="save-state muted">{busy?'Saving…':dirty?'Unsaved changes':'Saved'}</span><div className="spacer"/>
    <div className="tabs"><button className="tab active">Editor</button><button className="tab" onClick={()=>leave('results')}>Responses <span className="count">{relevant.length}</span></button></div>
    <button className="ghost" onClick={()=>setScreen('preview')}>Preview</button><button className="ghost" onClick={()=>save()} disabled={busy||!dirty}>Save draft</button><button className="primary" data-theme="blue" onClick={()=>save(true)} disabled={busy}>Publish changes</button></header>
   <div className="editor-layout">
    <aside className="sidebar"><div className="sidebar-head"><span>Questions</span><span>{draft.questions.length}</span></div>
     {draft.questions.map((item,i)=><div key={item.id} className={'q-item '+(i===qIndex?'selected':'')} draggable onDragStart={()=>setDrag(i)} onDragOver={e=>e.preventDefault()} onDrop={()=>{if(drag!==null)move(drag,i);setDrag(null)}}><button onClick={()=>setQIndex(i)}><span className="q-num">{i+1}</span><span className="q-text"><span className="q-label">{item.label||'Untitled question'}</span><span className="q-type">{typeIcon[item.type]} {kinds[item.type]}</span></span></button></div>)}
     <button className="ghost add-question" onClick={()=>{edit({questions:[...draft.questions,question()]});setQIndex(draft.questions.length)}}>+ Add question</button><p className="helper">Drag questions or use the arrows to reorder.</p></aside>
    <section className="editor-main">
     <div className="props">
      <label className="prop"><span className="prop-label">≡ Description</span><input className="prop-value" placeholder="Empty" value={draft.description} onChange={e=>edit({description:e.target.value})}/></label>
      <label className="prop"><span className="prop-label">◐ Color</span><span className="prop-value with-swatch"><span className="swatch" {...tint(draft.color)}/><select value={draft.color} onChange={e=>edit({color:e.target.value})}>{colors.map(c=><option key={c} value={c}>{c[0].toUpperCase()+c.slice(1)}</option>)}</select></span></label>
     </div>
     {q?<div className="question-editor">
      <div className="q-toolbar"><span className="q-index muted">Question {qIndex+1} of {draft.questions.length}</span><div className="spacer"/><label className="select-wrap"><span className="sr-only">Question type</span><select aria-label="Question type" value={q.type} onChange={e=>{const type=e.target.value as Kind;editQ({id:uid(),type,options:type==='likert'?['Strongly disagree','Disagree','Neutral','Agree','Strongly agree']:['Option 1','Option 2']})}}>{Object.entries(kinds).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label><button className="ghost icon" aria-label="Move question up" onClick={()=>move(qIndex,qIndex-1)}>↑</button><button className="ghost icon" aria-label="Move question down" onClick={()=>move(qIndex,qIndex+1)}>↓</button><button className="ghost icon" aria-label="Delete question" onClick={()=>{const a=draft.questions.filter((_,i)=>i!==qIndex);edit({questions:a});setQIndex(Math.max(0,qIndex-1))}}>×</button></div>
      <textarea className="question-title" aria-label="Question label" placeholder="Write your question…" rows={2} value={q.label} onChange={e=>editQ({label:e.target.value})}/>
      {['single','multiple','likert'].includes(q.type)?<><div className="options">{q.options.map((o,i)=><div className="option-edit" key={i}><span className="muted" aria-hidden>{q.type==='multiple'?'☐':'○'}</span><input aria-label={`Option ${i+1}`} value={o} onChange={e=>editQ({options:q.options.map((v,j)=>j===i?e.target.value:v)})}/><button className="ghost icon sm" aria-label={`Remove option ${i+1}`} onClick={()=>editQ({options:q.options.filter((_,j)=>j!==i)})}>×</button></div>)}</div><button className="ghost sm add-option" onClick={()=>editQ({options:[...q.options,`Option ${q.options.length+1}`]})}>+ Add option</button></>:q.type==='text'?<div className="placeholder-answer">Long answer text</div>:<div className="scale-preview">{Array.from({length:q.type==='nps'?11:10},(_,i)=><span key={i}>{q.type==='nps'?i:i+1}</span>)}</div>}
      <div className="question-bottom"><label className="toggle"><input type="checkbox" checked={q.required} onChange={e=>editQ({required:e.target.checked})}/> Mandatory</label><span className="muted">{dirty?'Unsaved changes':'Draft saved'}</span></div>
     </div>:<div className="empty"><h3>No questions yet</h3><button className="primary" data-theme="blue" onClick={()=>{edit({questions:[question()]});setQIndex(0)}}>Add question</button></div>}
    </section></div></>}

  {(screen==='respond'||screen==='preview')&&(()=>{const s=screen==='preview'?draft:published;if(!s)return <div className="page"><div className="empty"><h3>Published survey not found.</h3><button className="ghost" onClick={()=>setScreen('home')}>Back</button></div></div>;return <>
   <header className="topbar"><button className="ghost icon" aria-label="Back" onClick={()=>setScreen(screen==='preview'?'editor':'home')}>←</button><span className="crumb muted">{screen==='preview'?'Editor':'Surveys'}</span><span className="crumb-sep muted">/</span><strong className="crumb-strong">{screen==='preview'?'Preview':s.title}</strong><div className="spacer"/>{screen==='preview'&&<span className="tag" data-bg-theme="gray" data-content-theme="gray">Preview only · answers won’t be saved</span>}</header>
   <div className="page">
    <div className="page-head"><span className="tag" {...tint(s.color)}>{screen==='preview'?'Survey preview':'Workspace survey'}</span><h1 className="page-title">{s.title}</h1>{s.description&&<p className="page-desc">{s.description}</p>}</div>
    {screen==='respond'&&<div className="callout"><span aria-hidden>ℹ️</span><span>Responses are stored in Notion and are not anonymous. People with response database access may be able to view them.</span></div>}
    {s.questions.map((item,i)=><section className="respond-card" {...tint(s.color)} key={item.id}><small className="muted">{i+1} / {s.questions.length}{item.required?' · Required':''}</small><h2>{item.label||'Untitled question'}{item.required&&<span className="req" aria-hidden> *</span>}</h2><AnswerInput q={item} value={answers[item.id]} onChange={value=>setAnswers(a=>({...a,[item.id]:value}))}/></section>)}
    {screen==='respond'&&<button className="primary submit" data-theme="blue" disabled={busy} onClick={submit}>Submit response</button>}
   </div></>})()}

  {screen==='thanks'&&<div className="page"><div className="empty thank-you"><div className="empty-icon">✅</div><h1 className="page-title">Thank you for sharing.</h1><p>Your response has been recorded.</p><button className="primary" data-theme="blue" onClick={()=>setScreen('home')}>Back to surveys</button></div></div>}

  {screen==='results'&&<>
   <header className="topbar"><button className="ghost icon" aria-label="Back to surveys" onClick={()=>setScreen('home')}>←</button><span className="crumb muted">Surveys</span><span className="crumb-sep muted">/</span><strong className="crumb-strong">{read(row!,'name')||'Survey'}</strong><div className="spacer"/><button className="ghost" onClick={()=>row&&load(row)}>Edit survey</button><button className="primary" data-theme="blue" onClick={exportCsv}>Download CSV</button></header>
   <div className="page">
    <div className="page-head"><h1 className="page-title">{read(row!,'name')}</h1><p className="page-desc">Response dashboard</p></div>
    <div className="stats"><div className="stat"><span className="stat-num">{relevant.length}</span><span className="muted">{relevant.length===1?'Response':'Responses'}{surveyResponses.hasMore?' · partial data':''}</span></div><div className="stat"><span className="stat-num">{Array.from(new Set(relevant.flatMap(r=>r.questions.map(q=>q.id)))).length}</span><span className="muted">Questions</span></div>{relevant.length>0&&<div className="stat"><span className="stat-num">{relevant.map(r=>r.submitted).sort().slice(-1)[0]?.slice(0,10)}</span><span className="muted">Latest response</span></div>}</div>
    {csvText&&<section className="result"><h3>CSV export</h3><p className="muted">If the download is blocked, copy the CSV below.</p><textarea className="csv-output" aria-label="CSV export" readOnly value={csvText}/></section>}
    {!relevant.length&&<div className="empty"><h3>No responses yet</h3><p>Responses will appear here once someone submits.</p></div>}
    {Array.from(new Map(relevant.flatMap(r=>r.questions.map(q=>[q.id,q] as [string,Question]))).values()).map(item=>{const vals=relevant.map(r=>r.answers[item.id]).filter(v=>v!==undefined&&v!==''&&(!Array.isArray(v)||v.length));const opts=item.type==='nps'?Array.from({length:11},(_,i)=>String(i)):item.type==='scale'?Array.from({length:10},(_,i)=>String(i+1)):Array.from(new Set([...item.options,...vals.flatMap(x=>Array.isArray(x)?x:[x])]));const nums=vals.map(Number).filter(n=>Number.isFinite(n));const nps=nums.length?Math.round((nums.filter(n=>n>=9).length-nums.filter(n=>n<=6).length)/nums.length*100):0;return <section className="result" key={item.id}>
     <div className="result-head"><span className="muted">{typeIcon[item.type]} {kinds[item.type]}{item.required?' · Mandatory':''}</span><div className="spacer"/><span className="tag" data-bg-theme="gray" data-content-theme="gray">{vals.length} {vals.length===1?'answer':'answers'}</span></div>
     <h3>{item.label}</h3>
     {item.type==='text'?<div className="answer-feed">{vals.map((v,i)=><p key={i}>{String(v)}</p>)}</div>:<>
      {item.type==='nps'&&nums.length>0&&<div className="callout nps"><strong>{nps}</strong><span>NPS score<br/><span className="muted">{nums.filter(n=>n>=9).length} promoters · {nums.filter(n=>n>=7&&n<=8).length} passives · {nums.filter(n=>n<=6).length} detractors</span></span></div>}
      {opts.map(opt=>{const n=vals.filter(v=>Array.isArray(v)?v.includes(opt):v===opt).length,pct=vals.length?Math.round(n/vals.length*100):0;return <div className="bar-row" key={opt}><span className="bar-label">{opt}</span><div className="track" data-content-theme="blue"><div style={{width:`${pct}%`}}/></div><span className="bar-num muted">{n} · {pct}%</span></div>})}</>}
    </section>})}
   </div></>}
 </main>
}
function AnswerInput({q,value,onChange}:{q:Question,value:Answer|undefined,onChange:(v:Answer)=>void}){if(q.type==='text')return <textarea className="answer-text" aria-label={q.label} placeholder="Type your answer here…" value={typeof value==='string'?value:''} onChange={e=>onChange(e.target.value)}/>;const options=q.type==='nps'?Array.from({length:11},(_,i)=>String(i)):q.type==='scale'?Array.from({length:10},(_,i)=>String(i+1)):q.options;return <div className={q.type==='nps'||q.type==='scale'?'scale-input':'respond-options'}>{options.map((option,i)=>{const isMultiple=q.type==='multiple',selected=isMultiple?Array.isArray(value)&&value.includes(option):value===option;return <label key={i} className={selected?'answer-option picked':'answer-option'}><input type={isMultiple?'checkbox':'radio'} name={q.id} checked={selected} onChange={()=>onChange(isMultiple?(selected?(value as string[]).filter(x=>x!==option):[...(Array.isArray(value)?value:[]),option]):option)}/><span>{option}</span></label>})}</div>}
const root=document.getElementById('root');if(!root)throw Error('Missing root');ReactDOM.createRoot(root).render(<NotionCustomBlock><App/></NotionCustomBlock>)
