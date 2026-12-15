import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {setTimeout as pause} from 'node:timers/promises'
import {campuses,compare,evidence,parse,duration} from './core.ts'
import {plan,search,normalize} from './provider.ts'
test('IST intent and comparison including unknown fares',async()=>{
const q=parse('Get me to MSRIT before 9 am for under ₹50')
assert.equal(q.to,'MSRIT')
assert.equal(q.when,'Arrive by')
assert.equal(q.clock.slice(-5),'09:00')
assert.equal(q.budget,'49.99')
const [a]=await search('indira'),[b]=campuses,[c]=await search('MG Road')
for(const [x,y] of [[a,b],[b,a],[c,a]]){
const opts=await plan(x,y,1800000000000,true,'Quickest',true)
assert(opts.every(r=>r.end===1800000000000))
assert.equal(duration(opts[0]),33*60000)
const modes=['Bus','Metro','Walk','Auto']
assert.equal(compare(opts,'',modes,'')[1].labels,'Cheapest')
assert.deepEqual(compare(opts,q.budget,modes,q.order),compare(opts,'49.99',modes,'Quickest'))
assert.equal(compare(opts,'49.99',modes,'').length,2)
}
})
test('Google transit response contract and connection wait',()=>{
const t=1800000000000
const step=(n:number)=>({travelMode:'TRANSIT',polyline:{encodedPolyline:'_p~iF~ps|U'},transitDetails:{stopDetails:{departureTime:new Date(t+n).toISOString(),arrivalTime:new Date(t+n+60000).toISOString(),departureStop:{name:'A'},arrivalStop:{name:'B'}},transitLine:{nameShort:'T',vehicle:{type:'BUS'}}}})
const v=normalize({legs:[{steps:[step(0),step(180000)]}],travelAdvisory:{transitFare:{currencyCode:'INR',units:'20',nanos:500000000}}},t,false)
assert.equal(v.fare,20.5);assert.equal(v.changes,1);assert.equal(duration(v),240000)
assert.equal(v.legs[0].mode,'Bus')
})
test('held out intervals require independent evidence',()=>{
const rows=Array.from({length:8},(_,i)=>({user:i%3,at:Date.now()-(8-i)*600000}))
assert.equal(evidence(rows).wait,5)
assert.equal(evidence(rows.map(r=>({...r,user:1}))).score,undefined)
})
test('private data, voting, deduplication, share expiry and revocation',async t=>{
const proc=spawn(process.execPath,['server.ts'],{env:{...process.env,DB:':memory:',PORT:'39473',PROVIDER:'fixture'}})
t.after(()=>{proc.kill()})
const url='http://127.0.0.1:39473/api/'
for(let i=0;i<60;i++){try{await fetch(url);break}catch{await pause(50)}}
let cookie=''
async function post(path:string,b:unknown={},ok=true){
const res=await fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',cookie},body:JSON.stringify(b)})
cookie=res.headers.get('set-cookie')?.split(';')[0]||cookie
const data=await res.json();assert.equal(res.ok,ok,path+JSON.stringify(data));return data
}
const password='sample-login-123',campus='MSRIT',service=['B','north','A']
await post('register',{email:'one@example.org',password})
const first=cookie
await post('save',{home:campuses[0],campus,service})
await post('expense',{mode:'Bus',day:'2025-01-01',paise:2500})
await post('tip',{topic:'Campus',campus,body:'Board here'})
await post('report',{service});await post('report',{service},false)
assert.equal((await post('evidence',{service})).count,1)
const trip=await post('start'),link=await post('share',trip)
await post('register',{email:'two@example.org',password})
assert.deepEqual(await post('me'),{expenses:[]})
await post('remove',{id:1});await post('delete',{id:1})
await post('share',trip,false)
await post('vote',{id:1});await post('vote',{id:1})
assert.equal((await post('tips',{campus}))[0].votes,1)
await post('vote',{id:1,undo:true})
assert.equal((await post('shared',link)).status,'On trip')
cookie=first
assert.equal((await post('me')).expenses[0].paise,2500)
assert.equal((await post('me')).pref.campus,campus)
await post('revoke',trip);await post('shared',link,false)
await post('end',trip)
})
