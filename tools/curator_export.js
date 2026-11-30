// Apple Music の FEELCYCLE キュレーターから apple_programs.json を作る
//
// https://music.apple.com/jp/curator/feelcycle/1345555429 を開き、
// F12 → Console にこのファイルの中身を貼り付けて実行する。
// 300件超を順に取るので3〜5分かかる。タブは閉じないこと。
//
// 重要: appleUrl / previewUrl / artwork も必ず集める。
// これを集め忘れると merge_data.py 側で試聴URLとBPM推定が丸ごと欠ける。
// 最後に取得率を自己チェックして、少なければ警告を出す。

(async()=>{
const dev=(()=>{try{const x=window.MusicKit?.getInstance?.()?.developerToken;if(x)return x}catch(e){}
for(const m of document.querySelectorAll('meta[name*="environment"]')){try{const x=JSON.parse(decodeURIComponent(m.content))?.MEDIA_API?.token;if(x)return x}catch(e){}}})();
if(!dev)return console.warn('トークンが取れません。music.apple.com のページで実行してください');
const B='https://amp-api.music.apple.com',H={Authorization:`Bearer ${dev}`};
const api=async(u,quiet)=>{const r=await fetch(u.startsWith('http')?u:B+u,{headers:H});
 if(!r.ok){if(!quiet)console.warn(r.status,u,(await r.text()).slice(0,160));return null}
 return r.json()};
const sleep=ms=>new Promise(s=>setTimeout(s,ms));
const art=a=>a?.url?a.url.replace('{w}','300').replace('{h}','300'):'';

const CUR='1345555429';
const pls=[];
let u=`/v1/catalog/jp/curators/${CUR}/playlists?limit=10`;
while(u){const j=await api(u);if(!j)break;
 (j.data||[]).forEach(p=>{const a=p.attributes||{};
  pls.push({id:String(p.id),name:(a.name||'').trim(),
   description:(a.description?.short||a.description?.standard||'')
     .replace(/<[^>]+>/g,'').trim(),
   playlistUrl:a.url||''})});
 u=j.next||null;await sleep(120);
 if(pls.length%50===0)console.log('プレイリスト一覧',pls.length,'件')}
console.log('プレイリスト一覧 合計',pls.length,'件');
if(!pls.length)return console.warn('プレイリストが取れませんでした');

const out=[];
for(let i=0;i<pls.length;i++){
 const p=pls[i],tracks=[];
 let lim=100,t=`/v1/catalog/jp/playlists/${p.id}/tracks?limit=${lim}`;
 while(t){let j=await api(t,lim===100);
  if(!j&&lim===100){lim=10;t=`/v1/catalog/jp/playlists/${p.id}/tracks?limit=10`;j=await api(t)}
  if(!j)break;
  (j.data||[]).forEach(x=>{const a=x.attributes||{};
   tracks.push({no:tracks.length+1,id:String(x.id),
    title:(a.name||'').trim(),artist:(a.artistName||'').trim(),
    appleUrl:a.url||'',
    previewUrl:a.previews?.[0]?.url||'',
    artwork:art(a.artwork)})});
  t=j.next||null;await sleep(120)}
 out.push({id:p.id,name:p.name,description:p.description,
  playlistUrl:p.playlistUrl,tracks});
 if(i%20===0||i===pls.length-1)
  console.log(`${i+1}/${pls.length}  ${p.name}  ${tracks.length}曲`)}

const all=out.flatMap(x=>x.tracks);
const pv=all.filter(t=>t.previewUrl).length;
console.log('完了',out.length,'プログラム / 合計',all.length,'曲');
console.log(`  試聴URLあり ${pv}  /  appleUrlあり ${all.filter(t=>t.appleUrl).length}`
 +`  /  アートワークあり ${all.filter(t=>t.artwork).length}`);
if(pv < all.length*0.8)
 console.warn('試聴URLが少なすぎます。この状態で merge_data.py を回すと'
  +'試聴とBPM推定が欠けます。取り直してください。');

const a=document.createElement('a');
a.href=URL.createObjectURL(new Blob([JSON.stringify(out,null,1)],
 {type:'application/json'}));
a.download='apple_programs.json';a.click();})();
