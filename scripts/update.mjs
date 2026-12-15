// Node 22+, no external dependencies. Read only public profile data.
import {writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
const login='Uyoung666', featured='ai-image-manager'
const safe = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const fmt = n => n.toLocaleString('en-US')
async function request(path,body) {
  const response=await fetch('https://api.github.com/'+path,{
    headers:{Authorization:'Bearer '+process.env.GITHUB_TOKEN,'Content-Type':'application/json'},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)
  })
  if(!response.ok)throw Error(path+' '+response.status)
  const result=await response.json()
  if(result.errors)throw Error(result.errors[0].message)
  return result
}
async function pages(path) {
  const rows=[]
  for(let page=1;;page++){
    const part=await request(path+'?per_page=100&page='+page)
    rows.push(...part)
    if(part.length<100)return rows
  }
}
async function readPublic(){
  const repos=(await pages('users/'+login+'/repos')).filter(r=>!r.private)
  const langs={}
  const base='repos/'+login+'/'
  for(const repo of repos.filter(r=>!r.fork&&r.name!==login)){
    const sizes=await request(base+encodeURIComponent(repo.name)+'/languages')
    for(const [k,n] of Object.entries(sizes))langs[k]=(langs[k]||0)+n
  }
  const releases=await pages(base+featured+'/releases')
  const downloads=releases.filter(r=>!r.draft).flatMap(r=>r.assets).reduce((s,a)=>s+a.download_count,0)
  const version=(await request(base+featured+'/releases/latest')).tag_name
  const result=await request('graphql',{query:'query($user:String!){user(login:$user){contributionsCollection{contributionCalendar{totalContributions}}}}',variables:{user:login}})
  const total=result.data.user.contributionsCollection.contributionCalendar.totalContributions
  return {repos,langs,version,downloads,total}
}
export function render({repos,langs,version,downloads,total}){
  const project=repos.find(r=>r.name===featured)
  const stars=repos.filter(r=>!r.fork).reduce((sum,r)=>sum+r.stargazers_count,0)
  const sorted=Object.entries(langs).sort((a,b)=>b[1]-a[1])
  const bytes=sorted.reduce((s,p)=>s+p[1],0)
  if(!project||!version||!bytes||![downloads,total,stars,project.forks_count].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('Incomplete data')
  const values=sorted.slice(0,2)
  if(sorted.length>2)values.push(['Other',sorted.slice(2).reduce((s,p)=>s+p[1],0)])
  const files={}
  for(const mode of ['day','night']){
    const night=mode==='night'
    const [ink,muted,edge,from,to,...colors]=night?
      ['#faf1ff','#c0bce0','#393955','#201f36','#171f32','#ada4ff','#fb9ec9','#65d7ea']:
      ['#363356','#625d7b','#eee2f1','#fff5f8','#f1f6ff','#7868bb','#ed82a7','#53acbf']
    const text=(x,y,s,t,c=ink,w=600)=>'<text x="'+x+'" y="'+y+'" font-weight="'+w+'" font-size="'+s+'" fill="'+c+'">'+safe(t)+'</text>'
    const panel=(h,inner)=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 '+h+'" font-family="Segoe UI,Arial,sans-serif" text-anchor="middle"><defs><linearGradient id="g" x2="1" y2=".35"><stop stop-color="'+from+'"/><stop offset="1" stop-color="'+to+'"/></linearGradient></defs><rect x="1" y="1" width="958" height="'+(h-2)+'" rx="19" fill="url(#g)" stroke="'+edge+'"/>'+inner+'</svg>'
    let bar='',offset=512
    values.forEach(([lang,n],i)=>{
      const width=400*n/bytes
      bar+='<rect x="'+offset+'" y="69" width="'+width+'" height="13" fill="'+colors[i]+'"/>'
      bar+=text([581,732,862][i],114,16,lang+' '+(100*n/bytes).toFixed(1)+'%',muted)
      offset+=width
    })
    const metrics=[[repos.length,'Public repos'],[stars,'Stars earned'],[total,'Contributions · 1 yr']]
    files['activity-'+mode+'.svg']=panel(156,
      metrics.map(([n,k],i)=>text([78,214,374][i],80,42,fmt(n))+text([78,214,374][i],112,i===2?15:17,k,muted)).join('')+
      '<path stroke="'+edge+'" stroke-width="2" d="M482 32v92"/>'+text(712,49,19,'Languages by code size')+bar)
    files['project-'+mode+'.svg']=panel(72,[[version,'Release'],[fmt(project.stargazers_count),'Stars'],[fmt(project.forks_count),'Forks'],[fmt(downloads),'Asset downloads']].map(([n,k],i)=>text([120,348,557,797][i],45,23,k+'  '+n,ink)).join(''))
    const narrow=svg=>svg.replace('0 0 960 ','0 0 480 ').replace('width="958"','width="478"')
    files['activity-small-'+mode+'.svg']=narrow(panel(295,
      metrics.map(([n,k],i)=>text([78,214,374][i],80,42,fmt(n))+text([78,214,374][i],112,i===2?15:17,k,muted)).join('')+
      '<path d="M22 145h436" stroke="'+edge+'"/><g transform="translate(-472 144)">'+text(712,49,21,'Languages by code size')+bar+'</g>'))
    files['project-small-'+mode+'.svg']=narrow(panel(115,[[version,'Release'],[fmt(project.stargazers_count),'Stars'],[fmt(project.forks_count),'Forks'],[fmt(downloads),'Asset downloads']].map(([n,k],i)=>text([106,325][i%2],44+Math.floor(i/2)*45,19,k+'  '+n,ink)).join('')))
  }
  return files
}
export function save(data){
  for(const [name,svg] of Object.entries(render(data)))writeFileSync(new URL('../assets/'+name,import.meta.url),svg)
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(!process.env.GITHUB_TOKEN)throw Error('GITHUB_TOKEN required')
  save(await readPublic())
}



