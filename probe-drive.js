const files='https://www.googleapis.com/drive/v3/files'
const folderMime='application/vnd.google-apps.folder'
const fields='id,name,shared,trashed,ownedByMe,mimeType,appProperties,parents'
const valid=id=>typeof id==='string' && /^[\w-]+$/.test(id)
const equal=(a,b)=>a.length===b.length && a.every((v,i)=>v===b[i])

// Caller serializes attempts per job and persists the Uint8Array via structured clone.
export async function sendProbe(token,job,save){
  if(typeof token!=='string'||!token.trim()||typeof job.id!=='string'||
    !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(job.id)||
    !(job.bytes instanceof Uint8Array)||!job.bytes.length||typeof save!=='function')
    throw Error('Invalid probe')
  const request=async(url,body)=>{
    const r=await fetch(url,{method:body?'POST':'GET',body,headers:{Authorization:'Bearer '+token},
      credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(60000)})
    if(!r.ok && !(body && r.status===409))throw Error('Drive HTTP '+r.status)
    return r
  }
  const persist=async patch=>{
    const next={...job,...patch}
    await save(next)
    Object.assign(job,patch)
  }
  async function allocate(key){
    if(job[key]===undefined){
      const {ids}=await (await request(files+'/generateIds?count=1&space=drive')).json()
      if(!valid(ids?.[0]))throw Error('Missing Drive ID')
      await persist({[key]:ids[0]})
    }
    if(!valid(job[key]))throw Error('Invalid Drive ID')
    return job[key]
  }
  const privateItem=f=>valid(f?.id)&&f.shared===false&&f.trashed===false&&f.ownedByMe===true
  async function find(){
    const q="'root' in parents and trashed = false and name = 'LIFE Sync' and mimeType = '"+folderMime+"'"
    const page=await (await request(files+'?'+new URLSearchParams({q,spaces:'drive',fields:'nextPageToken,incompleteSearch,files('+fields+')'}))).json()
    if(page.incompleteSearch||page.nextPageToken||!Array.isArray(page.files)||page.files.length>1)
      throw Error('Ambiguous LIFE Sync folder')
    if(!page.files.length)return null
    const f=page.files[0]
    if(!privateItem(f)||f.name!=='LIFE Sync'||f.mimeType!==folderMime||f.appProperties?.lifeProbe!=='v1')
      throw Error('Unsafe LIFE Sync folder')
    return f.id
  }
  let folder=await find()
  if(!folder){
    const id=await allocate('folderId')
    const body=new Blob([JSON.stringify({id,name:'LIFE Sync',mimeType:folderMime,parents:['root'],appProperties:{lifeProbe:'v1'}})],{type:'application/json'})
    const r=await request(files+'?fields=id',body)
    if(r.ok&&(await r.json()).id!==id)throw Error('Unexpected folder ID')
    folder=await find()
    if(folder!==id)throw Error('Folder unconfirmed')
  }
  if(job.folderId===undefined)await persist({folderId:folder})
  if(folder!==job.folderId)throw Error('Folder changed')
  const wait=new TextEncoder().encode('WAIT:'+job.id)
  async function content(id,name){
    const f=await (await request(files+'/'+id+'?fields='+fields)).json()
    if(!privateItem(f)||f.id!==id||f.name!==name||f.parents?.length!==1||f.parents[0]!==folder)
      throw Error('Unexpected probe file')
    return new Uint8Array(await (await request(files+'/'+id+'?alt=media')).arrayBuffer())
  }
  async function upload(key,suffix,bytes){
    const id=await allocate(key)
    const name=job.id+suffix
    if(job[key+'Saved']===true)return
    if(await find()!==folder)throw Error('Folder changed')
    const boundary='life'+crypto.randomUUID()
    const meta=JSON.stringify({id,name,parents:[folder]})
    const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',meta,'\r\n--'+boundary+'\r\nContent-Type: application/octet-stream\r\n\r\n',bytes,'\r\n--'+boundary+'--\r\n'],{type:'multipart/related; boundary='+boundary})
    const r=await request('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',body)
    if(r.status===409){
      if(!equal(await content(id,name),bytes))throw Error('Probe upload conflict')
    }else if((await r.json()).id!==id)throw Error('Unexpected upload ID')
    await persist({[key+'Saved']:true})
  }
  await upload('ackId','.lifeack',wait)
  await upload('probeId','.lifeprobe',job.bytes)
  return async function read(){
    const reply=await content(job.ackId,job.id+'.lifeack')
    return equal(reply,wait)?null:reply
  }
}
