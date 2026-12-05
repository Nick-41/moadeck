(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const v = $('source-video');
  const frames = {outer:[1398,2034],inner:[1878,2670]};
  const previews = Object.entries(frames).map(([id,size]) => [$(id),size]);
  const controls = ['start','duration','zoom','xpos','ypos'];
  let sourceUrl, outputUrl, ticket=0, playTicket=0, playing=false, busy=false, raf=0, lastStart=0, lastLength=3;
  let ready=false;
  const clamp = (n,min,max) => Math.min(max, Math.max(min,n));
  const format = n => Number(n).toFixed(2);
  const status = text => { $('status').textContent=text; };
  const finite = (input,fallback) => input.value!=='' && Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : fallback;

  function span(write=false) {
    const total=ready?v.duration:0, shortest=Math.min(.1,total);
    const start=clamp(finite($('start'),lastStart),0,Math.max(0,total-shortest));
    const length=clamp(finite($('duration'),lastLength),shortest,Math.min(15,total-start));
    if(write) {
      lastStart=start; lastLength=length;
      $('start').value=format(start); $('duration').value=format(length);
    }
    return {start,length,end:start+length};
  }
  function setEnabled() {
    $('edit').disabled=!ready||busy;
    $('save').disabled=!ready||busy;
    $('pick').disabled=busy;
  }
  function crop() {
    return {zoom:$('zoom').valueAsNumber/100, x:$('xpos').valueAsNumber/100,y:$('ypos').valueAsNumber/100};
  }
  function draw(canvas, size, setting=crop()) {
    if(v.readyState<2||!v.videoWidth) return;
    const ctx=canvas.getContext('2d');
    const scale=Math.max(size[0]/v.videoWidth,size[1]/v.videoHeight)*setting.zoom;
    const sw=size[0]/scale, sh=size[1]/scale;
    ctx.drawImage(v,(v.videoWidth-sw)*setting.x,(v.videoHeight-sh)*setting.y,sw,sh,0,0,canvas.width,canvas.height);
  }
  function render() {
    if (ready) previews.forEach(([canvas,size]) => draw(canvas,size));
    $('position').textContent=format(v.currentTime||0)+'초';
    if (ready) $('scrub').value=String(v.currentTime||0);
  }
  function clearDownload() {
    $('download').hidden=true;
    if(outputUrl) URL.revokeObjectURL(outputUrl);
    outputUrl=undefined;
  }
  function download(blob,ext,label) {
    clearDownload();
    outputUrl=URL.createObjectURL(blob);
    const link=$('download');
    link.href=outputUrl; link.download='moadeck-duo-'+$('target').value+'.'+ext;
    link.textContent=label+' 다운로드'; link.hidden=false;
  }
  function stopPlay() {
    playTicket++; playing=false; v.pause(); cancelAnimationFrame(raf);
    $('play').textContent='반복 재생';
  }
  function waitEvent(target, type, ms=5000) {
    return new Promise((resolve,reject)=>{
      const clean=()=>{clearTimeout(timer);target.removeEventListener(type,ok);target.removeEventListener('error',no);};
      const ok=()=>{clean();resolve();};
      const no=()=>{clean();reject(new Error('미디어를 읽지 못했어요.'));};
      const timer=setTimeout(no,ms);
      target.addEventListener(type,ok,{once:true});
      target.addEventListener('error',no,{once:true});
    });
  }
  async function align(time) {
    if(Math.abs(v.currentTime-time)<.004 && !v.seeking && v.readyState>=2) return;
    const done=waitEvent(v,'seeked');
    v.currentTime=time;
    await done;
  }
  async function load(file) {
    const job=++ticket;
    stopPlay(); clearDownload(); ready=false; setEnabled();
    for(const [c] of previews) c.getContext('2d').clearRect(0,0,c.width,c.height);
    v.removeAttribute('src');v.load();
    if(sourceUrl) URL.revokeObjectURL(sourceUrl);
    sourceUrl=URL.createObjectURL(file);
    $('source').textContent=file.name;
    status('영상을 읽는 중이에요…');
    v.src=sourceUrl;
    try {
      if(v.readyState<2) await waitEvent(v,'loadeddata',20000);
      if(job!==ticket) return;
      if(!Number.isFinite(v.duration)||v.duration<=0||!v.videoWidth) throw new Error();
      ready=true;
      $('start').value='0'; $('duration').value=String(Math.min(3,v.duration));
      $('start').max=String(Math.max(0,v.duration-.1)); $('scrub').max=String(v.duration);
      $('zoom').value='100'; $('xpos').value=$('ypos').value='50';
      span(true);setEnabled();render();
      $('source').textContent=file.name+' · '+v.videoWidth+' × '+v.videoHeight+' · '+format(v.duration)+'초';
      status('시작점과 길이를 고른 뒤 두 화면을 비교해 보세요.');
    } catch {
      if(job!==ticket) return;
      status('이 영상을 열지 못했어요. 이 브라우저에서 재생할 수 있는 MP4 또는 MOV 파일을 골라 주세요.');
    }
  }
  $('pick').onclick=()=>$('file').click();
  $('file').onchange=()=>{const f=$('file').files[0];if(f&&!busy) load(f);$('file').value='';};
  v.addEventListener('seeked',render);
  $('scrub').oninput=()=>{if(!ready||busy)return;stopPlay();v.currentTime=Number($('scrub').value);};
  $('mark').onclick=()=>{$('start').value=String(v.currentTime);span(true);clearDownload();};
  for(const [id,n] of [['two',2],['three',3]]) $(id).onclick=()=>{$('duration').value=String(n);span(true);clearDownload();};
  for(const id of controls) $(id).addEventListener('input',()=>{clearDownload();if(!busy&&ready&&id!=='start'&&id!=='duration')render();});
  for(const id of ['start','duration']) $(id).addEventListener('change',()=>{
    const {start}=span(true);
    if(!playing&&!busy&&ready&&id==='start') v.currentTime=start;
  });
  $('reset').onclick=()=>{$('zoom').value='100';$('xpos').value=$('ypos').value='50'; clearDownload();render();};
  $('overlay').onchange=()=>document.querySelectorAll('.clock,.dock').forEach(el=>el.hidden=!$('overlay').checked);
  $('target').onchange=clearDownload;
  $('play').onclick=async ()=>{
    if(playing){stopPlay();return;}
    const job=++playTicket;
    playing=true;$('play').textContent='일시 정지';
    try {
      const s=span(true);
      v.currentTime=s.start;
      await v.play();
      if(job!==playTicket) return;
      const tick=()=>{
        if(job!==playTicket||!playing) return;
        const {start,end}=span();
        if((v.currentTime>=end||v.ended)&&!v.seeking) {
          v.currentTime=start;
          if(v.paused) v.play().catch(()=>{if(job===playTicket)stopPlay();});
        }
        render();raf=requestAnimationFrame(tick);
      };tick();
    } catch {
      if(job===playTicket) {stopPlay();status('재생이 차단됐어요. 버튼을 다시 눌러 주세요.');}
    }
  };

  function exportCanvas(videoMode) {
    const size=frames[$('target').value];
    const canvas=document.createElement('canvas');
    const ratio=videoMode?Math.min(1,1920/Math.max(...size)):1;
    canvas.width=Math.round(size[0]*ratio/2)*2;canvas.height=Math.round(size[1]*ratio/2)*2;
    return {canvas,size};
  }
  $('still').onclick=async ()=>{
    stopPlay();
    try {
      if(v.seeking) await waitEvent(v,'seeked');
      if(v.readyState<2) throw new Error();
      const {canvas,size}=exportCanvas(false);
      draw(canvas,size);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.93));
      if(!blob?.size) throw new Error();
      download(blob,'jpg','JPG 사진');status('현재 장면을 사진으로 준비했어요.');
    } catch {status('사진을 만들지 못했어요. 영상이 표시된 뒤 다시 눌러 주세요.');}
  };

  async function encode(segment, setting) {
    const {canvas,size}=exportCanvas(true);
    if(typeof MediaRecorder!=='function'||typeof canvas.captureStream!=='function') throw new Error('이 브라우저는 영상 저장을 지원하지 않아요. 현재 화면을 사진으로 저장할 수 있어요.');
    const stream=canvas.captureStream(30);
    let recorder,frameId,timer;
    try {
      for(const mime of ['video/mp4;codecs=avc1.420028','video/mp4','video/webm;codecs=vp8','video/webm']) {
        if(typeof MediaRecorder.isTypeSupported==='function'&&!MediaRecorder.isTypeSupported(mime)) continue;
        try {recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:6000000});break;}catch{}
      }
      if(!recorder) throw new Error('지원되는 영상 저장 형식을 찾지 못했어요.');
      await align(segment.start);
      draw(canvas,size,setting);
      return await new Promise((resolve,reject)=>{
        const chunks=[];
        let cancelled=false;
        const fail=e=>{cancelled=true;reject(e instanceof Error?e:new Error('영상 인코딩을 완료하지 못했어요.'));};
        recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
        recorder.onerror=fail;
        recorder.onstop=()=>{
          const type=chunks[0]?.type||recorder.mimeType;
          const blob=new Blob(chunks,{type});
          if(blob.size>0 && !cancelled) resolve({blob, ext:type.includes('mp4')?'mp4':'webm'});
          else fail(new Error('저장할 영상 데이터가 없어요.'));
        };
        const stop=()=>{if(recorder.state==='recording') recorder.stop();};
        try {recorder.start();}catch(e){fail(e);return;}
        draw(canvas,size,setting);
        const tick=()=>{
          if(document.hidden){fail(new Error('화면을 켜 둔 상태에서 다시 저장해 주세요.'));return;}
          draw(canvas,size,setting);render();
          if(v.currentTime>=segment.end || v.ended) {stop();return;}
          frameId=requestAnimationFrame(tick);
        };
        v.play().then(()=>{if(!cancelled) frameId=requestAnimationFrame(tick);}).catch(fail);
        timer=setTimeout(()=>fail(new Error('영상 저장 시간이 초과됐어요. 짧은 구간으로 다시 시도해 주세요.')),(segment.length+6)*1000);
      });
    } finally {
      clearTimeout(timer);cancelAnimationFrame(frameId);v.pause();
      if(recorder?.state==='recording') recorder.stop();
      stream.getTracks().forEach(track=>track.stop());
    }
  }
  $('export').onclick=async ()=>{
    if(!ready||busy) return;
    stopPlay();clearDownload();
    busy=true;setEnabled();
    try {
      const s=span(true);
      status('영상을 만드는 중이에요. 완료될 때까지 이 화면을 열어 두세요.');
      const result=await encode(s,crop());
      download(result.blob,result.ext,result.ext.toUpperCase()+' 영상');
      status(result.ext==='mp4'?'무음 MP4를 준비했어요. Live Photo 변환은 별도예요.':'이 브라우저에서는 WebM으로 저장했어요. iPhone 사진 앱용으로는 MP4로 변환이 필요할 수 있어요.');
    } catch(e) {
      status(e.message||'영상을 저장하지 못했어요.');
    } finally {busy=false;setEnabled();render();}
  };
})();
