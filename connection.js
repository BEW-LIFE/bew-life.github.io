const go=document.querySelector('#go'),state=document.querySelector('#state')
const scope='https://www.googleapis.com/auth/drive.file'
const client_id='864870917649-c434hham1e8egakuv26jbij1jvae0rel.apps.googleusercontent.com'
if(location.origin==='https://bew-life.github.io' && window.top===window && window.google?.accounts?.oauth2){
 state.textContent='Ready to check. Only your listed test account can sign in.'
 go.disabled=false
 go.onclick=()=>{
  go.disabled=true
  state.textContent='Waiting for Google sign-in…'
  let done=false
  const timer=setTimeout(()=>finish('Sign-in timed out. Try again.'),120000)
  function finish(message){if(done)return;done=true;clearTimeout(timer);state.textContent=message;go.disabled=false}
  try{
  google.accounts.oauth2.initTokenClient({client_id,scope,include_granted_scopes:false,
   error_callback:()=>finish('Sign-in closed or blocked. Try opening this page directly in your browser.'),
   callback:async r=>{
    if(done)return
    if(r.error||!r.access_token||r.scope?.trim()!==scope)return finish('File-specific access was not confirmed.')
    try{
     const response=await fetch('https://www.googleapis.com/drive/v3/files/generateIds?count=1&space=drive',{headers:{Authorization:'Bearer '+r.access_token},credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
     if(!response.ok||!(await response.json()).ids?.[0])throw Error()
     finish('Drive check passed. No files were opened or saved.')
    }catch{finish('Could not confirm Drive access. Sync stays off.')}
    finally{r.access_token=undefined}
   }}).requestAccessToken({prompt:'select_account'})
  }catch{finish('Google sign-in could not start.')}
 }
}else state.textContent='Sign-in unavailable. Open the official BEW-LIFE page online.'
