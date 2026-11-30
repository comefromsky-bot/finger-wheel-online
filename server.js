const http = require('node:http');
const fs = require('node:fs');
const { randomUUID, randomInt, randomBytes } = require('node:crypto');
const QRCode = require('./qr');
const page = fs.readFileSync(__dirname + '/index.html');
const musicFiles=new Map([
 ['/music/victory.mp3','Countdown to Victory.mp3'],
 ['/music/jackpot.mp3','Countdown to Jackpot.mp3']
]);
const rooms = new Map();
const lifetime = 6 * 3600000;
function closeRoom(room) {
  const players = [];
  for (const id of room.order.keys()) {
    if (room.players.has(id)) players.push({...room.players.get(id), joinRank:players.length+1});
  }
  room.total=[...room.players.values()].reduce((sum,vote)=>sum+vote.value,0);
  room.seats = players;
  room.phase = 'closed';
  if (!players.length) return;
  const requested = room.startMode==='random' ? randomInt(players.length)+1 : room.rank;
  const startRank = requested<=players.length ? requested : 1;
  if (room.seating==='random') {
    for (let i=players.length-1; i>0; i--) {
      const j=randomInt(i+1);
      [players[i],players[j]]=[players[j],players[i]];
    }
  }
  room.first=players.findIndex(player=>player.joinRank===startRank);
}
function readPrize(data){
  const presets=["一條龍","100英鎊","100歐元","100美金","櫻花鉤吻鮭","四個小朋友"];
  const choice=data.prize===undefined?presets[0]:data.prize;
  if(presets.includes(choice))return choice;
  const custom=typeof data.customPrize==='string'?data.customPrize.trim():'';
  if(choice==='other' && custom && custom.length<=80)return custom;
  fail('請選擇獎項，或填入 80 字以內的自訂獎項');
}
function expire() {
  for (const [id, room] of rooms) if (Date.now() - room.created > lifetime) rooms.delete(id);
}
setInterval(expire, 60000).unref();
function fail(message, status=400) { throw Object.assign(new Error(message), {status}); }
function qrSvg(url) {
  const code = new QRCode(-1, 1);
  code.addData(url);
  code.make();
  const path = code.modules.flatMap((row,y)=>row.map((on,x)=>on ? 'M'+(x+4)+' '+(y+4)+'h1v1h-1z' : '')).join('');
  const size = code.modules.length+8;
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+size+' '+size+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="'+path+'"/></svg>';
}
http.createServer(async(req,res)=>{
  const send=(value,type='application/json',status=200)=>{
    res.writeHead(status,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff'});
    res.end(type==='application/json'?JSON.stringify(value):value);
  };
  try {
    const url=new URL(req.url,'http://localhost');
    if(req.method==='GET' && url.pathname==='/') return send(page,'text/html; charset=utf-8');
    if(req.method==='GET' && musicFiles.has(url.pathname)){
      const bytes=await fs.promises.readFile(__dirname+'/music/'+musicFiles.get(url.pathname));
      res.writeHead(200,{'content-type':'audio/mpeg','content-length':bytes.length,'cache-control':'public, max-age=86400'});
      return res.end(bytes);
    }
    const post=req.method==='POST';
    let data={};
    if(post){
      if(req.headers['content-type']!=='application/json') fail('格式錯誤');
      let bytes=0, chunks=[];
      for await (const chunk of req){ bytes+=chunk.length;if(bytes>2048) fail('資料太長');chunks.push(chunk); }
      data=JSON.parse(Buffer.concat(chunks).toString());
    }
    const cookie=(req.headers.cookie||'').match(/(?:^|; *)finger=([a-f0-9-]{36})(?:;|$)/);
    const user=cookie?.[1]||randomUUID();
    if(!cookie && !url.pathname.endsWith('/qr')) res.setHeader('Set-Cookie','finger='+user+'; Path=/; HttpOnly; SameSite=Lax'+(req.headers['x-forwarded-proto']==='https'?'; Secure':''));
    if(post && url.pathname==='/rooms'){
      if(![1,2,3,5,10].includes(data.minutes)) fail('請選擇 1、2、3、5 或 10 分鐘');
      const id=randomBytes(8).toString('hex');
      const {seating='joined',direction='cw',startMode='first'}=data;
      const {hostParticipates}=data;
      if(hostParticipates!==undefined && typeof hostParticipates!=='boolean') fail('請選擇房主身分');
      const legacyRole=hostParticipates?'player':'controller';
      const hostRole=data.hostRole??(hostParticipates===undefined?'contributor':legacyRole);
      if(!['player','controller','contributor'].includes(hostRole)) fail('請選擇房主身分');
      const rank=startMode==='rank'?data.rank:1;
      if(!['joined','random'].includes(seating)||!['cw','ccw'].includes(direction)||
        !['first','rank','random'].includes(startMode)||!Number.isSafeInteger(rank)||rank<1) fail('請確認房間設定，順位須為正整數');
      rooms.set(id,{hostRole,prize:readPrize(data),seating,direction,startMode,rank,created:Date.now(),owner:user,order:new Map(hostRole==='player'?[[user,0]]:[]),minutes:data.minutes,phase:'waiting',players:new Map()});
      return send({id});
    }
    const match=/^\/rooms\/([0-9a-f]{16})(?:\/(qr|start|vote|spin))?$/.exec(url.pathname);
    const room=match && rooms.get(match[1]);
    if(!room) fail('找不到房間，請回首頁重新開房。',404);
    const action=match[2],host=room.owner===user;
    const canVote=!host||room.hostRole!=='controller';
    const eligible=!host||room.hostRole==='player';
    if(!post && !action && eligible && ['open','waiting'].includes(room.phase) && !room.order.has(user)) room.order.set(user,room.order.size);
    if(room.phase==='open' && Date.now()>=room.end) closeRoom(room);
    if(!post && action==='qr'){
      const address=url.searchParams.get('url')||'';
      if(address.length>350 || !/^https?:\/\//.test(address)) fail('網址錯誤');
      return send(qrSvg(address),'image/svg+xml');
    }
    if(post){
      if(action==='start' || action==='spin'){if(!host) fail('僅房主可操作',403);}
      if(action==='start' && room.phase==='waiting'){room.end=Date.now()+60000*room.minutes;room.phase='open';}
      else if(action==='vote' && room.phase==='open'){
        if(!canVote) fail('房主本輪只擔任主控者',403);
        const name=String(data.name||'').trim();
        if(!name || name.length>20 || !Number.isInteger(data.value) || data.value<1 || data.value>5) fail('請輸入暱稱並選擇 1～5 指');
        if(eligible && !room.order.has(user)) room.order.set(user,room.order.size);
        if(!room.players.has(user)) room.players.set(user,{name,value:data.value});
      }else if(action==='spin' && room.phase==='closed'){
        if(!room.seats.length) fail('本輪無可抽獎人員');
        room.spinAt=Date.now()+1200;room.phase='spin';
      }else fail('此階段無法執行這個操作。',409);
    }else if(action || req.method!=='GET') fail('無效操作');
    const reveal=['closed','spin'].includes(room.phase);
    const hostVote=room.hostRole==='contributor'?room.players.get(room.owner):undefined;
    send({host,hostRole:room.hostRole,hostParticipates:room.hostRole!=='controller',votes:room.players.size,total:reveal?room.total:undefined,hostValue:reveal?hostVote?.value:undefined,prize:room.prize,phase:room.phase,minutes:room.minutes,end:room.end,now:Date.now(),count:room.players.size-(hostVote?1:0),
      mine:room.players.get(user),seating:room.seating,startMode:room.startMode,rank:room.rank,players:reveal?room.seats:[],first:room.first,direction:room.direction,spinAt:room.spinAt});
  }catch(e){send({error:e.status?e.message:'無法處理要求，請稍後再試。'},'application/json',e.status||400);}
}).listen(process.env.PORT||3000,'0.0.0.0');
