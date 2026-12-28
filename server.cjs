'use strict'
const fs=require('fs'),path=require('path'),http=require('http'),zlib=require('zlib')
const types={css:'text/css; charset=utf-8',html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',json:'application/json',png:'image/png',jpg:'image/jpeg',webp:'image/webp',hdr:'application/octet-stream',bin:'application/octet-stream',ogg:'audio/ogg',mp3:'audio/mpeg'}
const cache=new Map()
// The optional traversal mode is served on first use. Keep fit tools,
// design studies and development scripts out of the static routes.
const kestrel=/^swing\/(?:[a-z]+\.js|blocks\.bin|fitmesh\.bin|sound\/(?:cast[12]|grip1|release1|swish[12])\.ogg)$/
let table=null,packed=null,time=0
// Stop the read when a flight aborts a pending request. An unconsumed
// pipe would otherwise keep a handle to the previous archive on Windows.
function send(res,name,range){
 const file=fs.createReadStream(name,range)
 file.on('error',()=>res.destroy())
 res.once('close',()=>file.destroy())
 file.pipe(res)
}
function tile(id,res){
 const ptr=path.join(__dirname,'data/world-index.json')
 const now=fs.statSync(ptr).mtimeMs
 if(time!==now||!table){
   const next=JSON.parse(fs.readFileSync(ptr))
   const data=fs.readFileSync(path.join(__dirname,'data/world.pak'))
   const [off,len]=Object.values(next).at(-1)
   if(off+len!==data.length)throw Error('Pack update in progress')
   table=next;packed=data;time=now
 }
 if(!Object.hasOwn(table,id)){res.writeHead(404);return res.end('Unknown tile')}
 const [start,length]=table[id]
 res.writeHead(200,{'Content-Type':types.json,'Content-Encoding':'gzip','Cache-Control':'no-cache','Content-Length':length})
 res.end(packed.subarray(start,start+length))
}
const server=http.createServer((req,res)=>{
 try{
 if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);return res.end()}
 const key=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html'
 if(key==='modules.json'){
  const list=fs.readdirSync(__dirname+'/parts').filter(n=>/^[a-zA-Z0-9_-]+\.js$/.test(n)&&n!=='vista.js')
  res.writeHead(200,{'Cache-Control':'no-store','Content-Type':types.json});return res.end(JSON.stringify(list))
 }
 const hit=key.match(/^tiles\/(-?\d+_-?\d+)\.json$/)
 if(hit)return tile(hit[1],res)
 let name=path.join(__dirname,key)
 if(!/^(?:[\w-]+\.(?:html|css|js)|(?:parts|data|districts|city)\/[\w.-]+\.(?:js|jpg|json|png|webp|hdr|mp3|ogg|bin))$/.test(key)&&!kestrel.test(key)||!fs.existsSync(name)){res.writeHead(404);return res.end('Missing')}
 const st=fs.statSync(name),etag='"'+st.size+'_'+st.mtimeMs+'"'
 if(req.headers['if-none-match']===etag){res.writeHead(304);return res.end()}
 const headers={'Content-Type':types[key.split('.').pop()],'Cache-Control':'no-cache','ETag':etag,'Content-Length':st.size}
 if(/\.(js|css|html|json)$/.test(key)&&st.size>2048&&req.headers['accept-encoding']?.includes('gzip')){
  if(cache.get(key)?.etag!==etag)cache.set(key,{etag,buf:zlib.gzipSync(fs.readFileSync(name),{level:2})})
  const b=cache.get(key).buf
  res.writeHead(200,{...headers,'Content-Encoding':'gzip','Content-Length':b.length,Vary:'Accept-Encoding'});return res.end(b)
 }
 res.writeHead(200,headers)
 if(req.method==='HEAD')return res.end()
 send(res,name)
 }catch(e){if(res.headersSent)return res.destroy();res.writeHead(500);res.end('Server error')}
})
const port=Number(process.argv[2]||8876)
server.listen(port,'127.0.0.1',()=>console.log('Manhattan loopback on '+port))
