/* The team AWS project ended on 2026-12-23. data/status.json holds the
   last values read from AWS; always show them as frozen and point dashboard
   links to the saved copy on the personal site. */
(function(){
  var SAVED='https://flight.kimchaeyeon.dev/airport';
  fetch('/arch/status.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():null}).then(function(j){
    if(!j||!j.updated_at)return;
    var t=new Date(j.updated_at.length===16?j.updated_at+':00+09:00':j.updated_at);
    if(isNaN(t))return;
    var k=j.updated_at.slice(5,16).replace('T',' '),md=(+k.slice(0,2))+'/'+(+k.slice(3,5))+' '+k.slice(6);
    function fix(){
      var ue=document.getElementById('upd-eyebrow');
      var msg='AWS 마지막 확인 '+md+' · 프로젝트 종료 후 그때 값으로 고정';
      if(ue&&ue.textContent!==msg)ue.textContent=msg;
      document.querySelectorAll('.fl').forEach(function(x){if(x.textContent.indexOf('지금 값')===0)x.textContent=x.textContent.replace('지금 값','마지막 확인 값');});
      document.querySelectorAll('.stag.live').forEach(function(x){if(x.textContent.indexOf('(매시)')>=0)x.textContent=x.textContent.replace('(매시)','(마지막 확인 '+md+')');});
      document.querySelectorAll('a[href^="https://assac.cloud"]').forEach(function(a){
        if(a.dataset.saved)return;a.dataset.saved='1';a.href=SAVED;a.title='팀 서비스 종료 후 개인 사이트 저장본';});
    }
    fix();new MutationObserver(fix).observe(document.body,{subtree:true,childList:true,characterData:true});
  }).catch(function(){});
})();
