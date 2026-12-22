// An ordered, bounded channel over the local pairing service. Keys are distinct per
// direction and per negotiation. Retries resend the original authenticated ciphertext.
import {secretbox} from './nacl.mjs'
import {sign} from './hmac.mjs'

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder('utf-8', {fatal:true})
const batch = 8
const hardLimit = 4 * 1024 * 1024
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
export const lanPrefix = 'nexa-local-channel/1 '
export const isLan = s => typeof s === 'string' && /^nexa-local-channel\/1 [a-f0-9]{40}$/.test(s)

function bytesFromHex(value) {
  return Uint8Array.from(value.match(/../g), pair => parseInt(pair, 16))
}
function nonceFor(seq) {
  const nonce = new Uint8Array(24)
  new DataView(nonce.buffer).setBigUint64(16, BigInt(seq))
  return nonce
}
function seal(value, seq, key) {
  const binary = typeof value !== 'string'
  const bytes = binary ? (value instanceof ArrayBuffer ? new Uint8Array(value) : value) : textEncoder.encode(value)
  if (bytes.byteLength > 49152) throw Error('Message exceeds local channel limit')
  const payload = new Uint8Array(bytes.byteLength + 1)
  payload[0] = Number(binary)
  payload.set(bytes, 1)
  const box = secretbox(payload, nonceFor(seq), key)
  return box.toBase64 ? box.toBase64() : btoa(String.fromCharCode(...box))
}
function unseal(encoded, seq, key) {
  const sealed = Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded) : Uint8Array.from(atob(encoded), c => c.charCodeAt(0))
  const bytes = secretbox.open(sealed, nonceFor(seq), key)
  if (!bytes || bytes[0] > 1) throw Error('Local channel authentication failed')
  return bytes[0] ? bytes.slice(1).buffer : textDecoder.decode(bytes.subarray(1))
}

export class LocalChannel {
  constructor({key, nonce, offer, answer, host, post}) {
    if (!isLan(offer) || !isLan(answer)) throw Error('Invalid local channel negotiation')
    this.id = sign(key, [nonce,offer,answer].join('|'))
    this.role = host ? 'host' : 'phone'
    const other = host ? 'phone' : 'host'
    this.rpcKey = sign(key, this.id+'|rpc|'+this.role)
    this.outKey = bytesFromHex(sign(key, this.id+'|data|'+this.role))
    this.inKey = bytesFromHex(sign(key, this.id+'|data|'+other))
    this.post = post
    this.pending = []
    this.sent = this.read = this.rpc = this.bufferedAmount = 0
    this.readyState = 'connecting'
  }
  start() {
    this.readyState = 'open'
    this.onopen?.()
    this.loop().catch(()=>this.close())
  }
  send(value) {
    if(this.readyState !== 'open') throw Error('Channel closed')
    const packet = seal(value,this.sent+this.pending.length,this.outKey)
    if(this.bufferedAmount + packet.length > hardLimit) throw Error('Transfer queue full')
    this.pending.push(packet)
    this.bufferedAmount += packet.length
    this.wake?.()
  }
  async loop() {
    let failures = 0
    while(this.readyState === 'open') {
      const frames = this.pending.slice(0,batch)
      const body = {id:this.id,role:this.role,rpc:++this.rpc,first:this.sent,read:this.read,frames}
      body.proof = sign(this.rpcKey,[body.rpc,body.first,body.read,frames.length].join('|'))
      let response
      try {
        response = await this.post('relay',body)
        failures = 0
      } catch (error) {
        if(++failures >= 5 || ['403','409'].includes(error.message)) throw error
        await sleep(400)
        continue
      }
      if(this.readyState !== 'open') return
      if(response.forgotten){
        if(response.proof!==sign(this.rpcKey,'retired|'+body.rpc))throw Error('Invalid revocation notice')
        this.onmessage?.({data:JSON.stringify({op:'forget'})})
        return
      }
      const {ack,first,messages,proof} = response
      if(!Array.isArray(messages) || messages.length > batch || !Number.isSafeInteger(ack) ||
          ack < this.sent || ack > this.sent+frames.length || first !== this.read ||
          sign(this.rpcKey,[body.rpc,ack,first,messages.length].join('|')) !== proof) {
        throw Error('Invalid local channel response')
      }
      for(const frame of this.pending.splice(0,ack-this.sent)) this.bufferedAmount -= frame.length
      this.sent = ack
      for(const frame of messages) {
        const data = unseal(frame,this.read++,this.inKey)
        this.onmessage?.({data})
        if(this.readyState !== 'open') return
      }
      // Drain a full incoming batch immediately. Keep idle polling unchanged.
      if(messages.length === batch || (this.pending.length && (ack > body.first || messages.length))) continue
      await new Promise(resolve=>{
        const timer = setTimeout(done, this.pending.length || messages.length ? 30 : 350)
        const self=this
        function done(){clearTimeout(timer);self.wake=null;resolve()}
        this.wake=done
      })
    }
  }
  async revoke() {
    // Keep only the signed one-use request while the local pairing is cleared.
    const expected=sign(this.rpcKey,'forgot|'+this.id)
    const command={id:this.id,role:this.role,forget:true,proof:sign(this.rpcKey,'forget|'+this.id)}
    for(let attempt=0;attempt<2;attempt++){
      try{
        const response=await this.post('relay',command)
        if(response.proof!==expected)throw Error('Invalid revocation response')
        return
      }catch(error){if(attempt||['403','409'].includes(error.message))throw error}
    }
  }
  close() {
    if(this.readyState === 'closed') return
    this.readyState = 'closed'
    this.wake?.()
    this.pending.length = this.bufferedAmount = 0
    this.outKey.fill(0);this.inKey.fill(0);this.rpcKey=''
    this.onclose?.()
  }
}
