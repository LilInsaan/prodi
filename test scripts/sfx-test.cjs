const fs=require('fs');
const code=fs.readFileSync(process.argv[2],'utf8');
let nodes=0;
const param=()=>({value:0,setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){}});
const node=()=>{nodes++;return {connect(){},start(){},stop(){},frequency:param(),gain:param(),Q:param(),type:'',buffer:null,loop:false,threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()}};
class AC{constructor(){this.sampleRate=44100;this.currentTime=0;this.state='running';this.destination={};}
 createOscillator(){return node()} createGain(){return node()} createBufferSource(){return node()} createBiquadFilter(){return node()} createDynamicsCompressor(){return node()} createConvolver(){return node()}
 createBuffer(ch,len){return {getChannelData(){return new Float32Array(len)}}} resume(){}}
global.window={AudioContext:AC,setTimeout:(f)=>{try{f()}catch(e){errors.push('timeout: '+e.message)}return 1}};
global.performance=performance;
global.It=()=>({settings:{rewardSounds:true,rewardVolume:0.85}});
const errors=[];
const fn=new Function('window','It','errors','nodesRef',code+`
const out={};
const themes=Object.keys(prodiThemes32).concat(['wheel','']);
for(const th of themes){ prodiTheme32=th; const before=nodesRef.n;
  for(const k of Object.keys(prodiSfxBase32)){ try{ prodiSfx32[k](1000+Math.floor(Math.random()*400)); }catch(e){ errors.push(th+'.'+k+': '+e.message); } }
  try{ prodiSfx32.result(0); prodiSfx32.result(1.5); prodiSfx32.result(5);}catch(e){errors.push(th+' result: '+e.message)}
  out[th||'default']=nodesRef.n-before;}
prodiTheme32='';
for(const k of ['scratch','riser','impact']) try{prodiSfx32[k](1.4)}catch(e){errors.push(k+': '+e.message)}
for(const r of ['common','rare','epic','legendary']) try{prodiSfx32.cardHit(r,2)}catch(e){errors.push('cardHit '+r+': '+e.message)}
return out;`);
const nodesRef={n:0};
const origNode=node;
// count via proxy: patch node creation counter
Object.defineProperty(nodesRef,'n',{get(){return nodes}});
const out=fn(global.window,global.It,errors,nodesRef);
console.log('audio nodes scheduled per theme:',JSON.stringify(out));
console.log('errors:',errors.length,errors.slice(0,8));
