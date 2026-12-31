const files='https://www.googleapis.com/drive/v3/files'
const folderMime='application/vnd.google-apps.folder'
const fields='id,name,shared,trashed,ownedByMe,mimeType,appProperties,parents'
const valid=id=>typeof id==='string' && /^[\w-]+$/.test(id)
const equal=(a,b)=>a.length===b.length && a.every((v,i)=>v===b[i])

// Caller serializes attempts per job and persists the Uint8Array via structured clone.
export async function sendAuto(token,job,save,signal){
  if(typeof token!=='string'||!token.trim()||typeof job.id!=='string'||
    !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(job.id)||
    !(job.bytes instanceof Uint8Array)||!job.bytes.length||typeof save!=='function')
    throw Error('Invalid auto job')
  const request=async(url,body)=>{
    signal?.throwIfAborted()
    const r=await fetch(url,{method:body?'POST':'GET',body,headers:{Authorization:'Bearer '+token},
      credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(45000)]):AbortSignal.timeout(45000)})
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
  const folder=await find()
  if(!folder)throw Error('Missing LIFE Sync folder')
  if(job.folderId===undefined)await persist({folderId:folder})
  if(folder!==job.folderId)throw Error('Folder changed')
  const wait=new TextEncoder().encode('WAIT:'+job.id)
  async function content(id,name){
    const f=await (await request(files+'/'+id+'?fields='+fields)).json()
    if(!privateItem(f)||f.id!==id||f.name!==name||f.parents?.length!==1||f.parents[0]!==folder)
      throw Error('Unexpected auto file')
    return new Uint8Array(await (await request(files+'/'+id+'?alt=media')).arrayBuffer())
  }
  async function upload(key,suffix,bytes){
    if(job[key+'Saved']===true&&!valid(job[key]))throw Error('Missing saved ID')
    const id=await allocate(key)
    const name=job.id+suffix
    if(job[key+'Saved']===true)return
    if(await find()!==folder)throw Error('Folder changed')
    const boundary='life'+crypto.randomUUID()
    const meta=JSON.stringify({id,name,parents:[folder]})
    const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',meta,'\r\n--'+boundary+'\r\nContent-Type: application/octet-stream\r\n\r\n',bytes,'\r\n--'+boundary+'--\r\n'],{type:'multipart/related; boundary='+boundary})
    const r=await request('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',body)
    if(r.status===409){
      if(!equal(await content(id,name),bytes))throw Error('Auto upload conflict')
    }else if((await r.json()).id!==id)throw Error('Unexpected upload ID')
    await persist({[key+'Saved']:true})
  }
  await upload('answerId','.lifeanswer',wait)
  await upload('autoId','.lifeauto',job.bytes)
  return async function read(){
    const reply=await content(job.answerId,job.id+'.lifeanswer')
    return equal(reply,wait)?null:reply
  }
}
