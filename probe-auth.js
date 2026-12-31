const scope = 'https://www.googleapis.com/auth/drive.file'

// Load https://accounts.google.com/gsi/client separately. Call connect from a click.
export function createDriveAuth({clientId, env = globalThis}) {
  if (typeof clientId !== 'string' || !/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(clientId))
    throw new Error('Invalid Google web client ID')
  let token, expires, cancel
  function disconnect() {
    token = expires = undefined
    cancel?.()
  }
  function isConnected() {
    if (token && Date.now() < expires) return true
    token = expires = undefined
    return false
  }
  function connect() {
    return new Promise((resolve,reject) => {
      if (!env.isSecureContext || !env.navigator?.userActivation?.isActive)
        return reject(new Error('Tap Connect in a secure browser'))
      disconnect()
      let done = false
      const timeout = setTimeout(() => finish(), 120000)
      function finish(result) {
        if (done) return
        done = true
        clearTimeout(timeout)
        cancel = undefined
        const ttl = Number(result?.expires_in)
        if (!result || result.error || result.scope?.trim?.() !== scope ||
            typeof result.access_token !== 'string' || !/^[A-Za-z0-9._~+\/=-]+$/.test(result.access_token) ||
            !Number.isFinite(ttl) || ttl <= 30)
          return reject(new Error('Drive authorization unavailable'))
        token = result.access_token
        expires = Date.now() + (Math.min(ttl,3600)-30)*1000
        resolve()
      }
      cancel = () => finish()
      try {
        env.google.accounts.oauth2.initTokenClient({
          client_id:clientId, scope, include_granted_scopes:false,
          callback:finish, error_callback:cancel
        }).requestAccessToken({prompt:'select_account'})
      } catch { finish() }
    })
  }
  function takeToken(){if(!isConnected())throw Error();const t=token;disconnect();return t}
  return {connect,disconnect,takeToken}
}
