const MONO="ui-monospace,'SFMono-Regular',Menlo,Consolas,'Courier New',monospace";
export const PALETTE="@%#*+=-:.";
export const SP=0.18,LH=1.25; // clean 9-level ramp; extra letter/line spacing // dense -> light
export const OK=["image/jpeg","image/png","image/webp"];

export function charRatio(){
  const c=document.createElement("canvas").getContext("2d");
  c.font="100px "+MONO;
  return c.measureText("M").width/100;
}
export function boxBlur(src,w,h,r){
  const tmp=new Float32Array(w*h),out=new Float32Array(w*h);
  for(let y=0;y<h;y++){let a=0,n=0;
    for(let x=-r;x<=r;x++){if(x>=0&&x<w){a+=src[y*w+x];n++}}
    for(let x=0;x<w;x++){tmp[y*w+x]=a/n;
      const o=x-r,i=x+r+1;
      if(o>=0){a-=src[y*w+o];n--}
      if(i<w){a+=src[y*w+i];n++}}}
  for(let x=0;x<w;x++){let a=0,n=0;
    for(let y=-r;y<=r;y++){if(y>=0&&y<h){a+=tmp[y*w+x];n++}}
    for(let y=0;y<h;y++){out[y*w+x]=a/n;
      const o=y-r,i=y+r+1;
      if(o>=0){a-=tmp[o*w+x];n--}
      if(i<h){a+=tmp[i*w+x];n++}}}
  return out;
}

// Subject / background separation (GrabCut-style, runs in the browser).
// A centred oval is the starting guess for "person". Colour models of person and background
// are learned from it, refined over several passes, smoothed, and cleaned.
function km(S,k){
  S.sort((a,b)=>a[0]+a[1]+a[2]-b[0]-b[1]-b[2]);
  let C=[];for(let i=0;i<k;i++)C.push(S[Math.floor((i+.5)/k*S.length)].slice());
  for(let it=0;it<5;it++){
    const A=C.map(()=>[0,0,0,0]);
    for(const p of S){let bi=0,bv=1e9;for(let i=0;i<k;i++){const c=C[i],v=(c[0]-p[0])**2+(c[1]-p[1])**2+(c[2]-p[2])**2;if(v<bv){bv=v;bi=i}}const a=A[bi];a[0]+=p[0];a[1]+=p[1];a[2]+=p[2];a[3]++}
    C=C.map((c,i)=>A[i][3]?[A[i][0]/A[i][3],A[i][1]/A[i][3],A[i][2]/A[i][3]]:c);
  }
  return C;
}
function dmin(C,r,g,b){let m=1e9;for(const c of C){const v=(c[0]-r)**2+(c[1]-g)**2+(c[2]-b)**2;if(v<m)m=v}return Math.sqrt(m)}
export function cleanup(fg,w,h){
  const lab=new Int32Array(w*h);let best=0,bestN=0,L=0;
  for(let s=0;s<w*h;s++){if(!fg[s]||lab[s])continue;L++;const st=[s];lab[s]=L;let n=0;
    while(st.length){const i=st.pop();n++;const x=i%w,y=(i/w)|0;
      if(x>0&&fg[i-1]&&!lab[i-1]){lab[i-1]=L;st.push(i-1)}
      if(x<w-1&&fg[i+1]&&!lab[i+1]){lab[i+1]=L;st.push(i+1)}
      if(y>0&&fg[i-w]&&!lab[i-w]){lab[i-w]=L;st.push(i-w)}
      if(y<h-1&&fg[i+w]&&!lab[i+w]){lab[i+w]=L;st.push(i+w)}}
    if(n>bestN){bestN=n;best=L}}
  const out=new Uint8Array(w*h),q=[];
  const p=i=>{if(!out[i]&&lab[i]!==best){out[i]=1;q.push(i)}};
  for(let x=0;x<w;x++){p(x);p((h-1)*w+x)}for(let y=0;y<h;y++){p(y*w);p(y*w+w-1)}
  for(let qi=0;qi<q.length;qi++){const i=q[qi],x=i%w,y=(i/w)|0;if(x>0)p(i-1);if(x<w-1)p(i+1);if(y>0)p(i-w);if(y<h-1)p(i+w)}
  const r=new Uint8Array(w*h);for(let i=0;i<w*h;i++)r[i]=out[i]?0:1;return r;
}
export function pack(f,w,h){
  const m=new Uint8Array(w*h);let minx=w,maxx=0,miny=h,maxy=0,c=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){if(f[y*w+x]){m[y*w+x]=1;c++;if(x<minx)minx=x;if(x>maxx)maxx=x;if(y<miny)miny=y;if(y>maxy)maxy=y}}
  if(c<w*h*.1||c>w*h*.92)return null;
  return {w,h,m,box:[minx/w,miny/h,(maxx+1)/w,(maxy+1)/h]};
}
export function ovalMask(img){
  const w=120,h=Math.max(8,Math.round(120*img.naturalHeight/img.naturalWidth)),f=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const u=((x+.5)/w-.5)/.5,v=((y+.5)/h-.5)/.5;f[y*w+x]=(u*u+v*v<=1)?1:0}
  return {w,h,m:f,box:[0,0,1,1]};
}
export function segment(img,T){
  const sc=Math.min(1,260/Math.max(img.naturalWidth,img.naturalHeight));
  const w=Math.max(16,Math.round(img.naturalWidth*sc)),h=Math.max(16,Math.round(img.naturalHeight*sc));
  const cv=document.createElement("canvas");cv.width=w;cv.height=h;
  const ctx=cv.getContext("2d",{willReadFrequently:true});
  ctx.imageSmoothingQuality="high";ctx.drawImage(img,0,0,w,h);
  const d=ctx.getImageData(0,0,w,h).data,n=w*h,E=new Float32Array(n);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const u=((x+.5)/w-.5)/.46,v=((y+.5)/h-.46)/.55;E[y*w+x]=u*u+v*v}
  let lab=new Uint8Array(n);for(let i=0;i<n;i++)lab[i]=E[i]<1?1:0;
  const thr=(T-40)/50;
  // colour features: brightness + warm/cool chroma, so brown hair and skin separate from grey/blue backgrounds
  const ft=i=>{const r=d[i*4],g=d[i*4+1],b=d[i*4+2];return [0.6*(0.299*r+0.587*g+0.114*b),1.6*(r-b),1.2*(g-(r+b)/2)]};
  for(let it=0;it<4;it++){
    const F=[],B=[];
    for(let i=0;i<n;i+=2){if(lab[i]&&E[i]<1.5)F.push(ft(i));else if(!lab[i]&&E[i]>1)B.push(ft(i))}
    if(F.length<20||B.length<20)return null;
    const Cf=km(F,5),Cb=km(B,5),S=new Float32Array(n);
    for(let i=0;i<n;i++){const q=ft(i),df=dmin(Cf,q[0],q[1],q[2]),db=dmin(Cb,q[0],q[1],q[2]);
      S[i]=(db-df)/(db+df+1)+0.3*Math.max(-1,Math.min(1,1-E[i]))}
    const sm=boxBlur(S,w,h,2),nl=new Uint8Array(n);
    for(let i=0;i<n;i++)nl[i]=sm[i]>thr-0.05?1:0;
    lab=cleanup(nl,w,h);
  }
  return pack(lab,w,h);
}

// Convert real image pixels to ASCII
export function toAscii(img,cols,cw,o){
  const seg=o.seg||null;
  let x0=0,y0=0,x1=1,y1=1;
  if(seg){const p=o.mode==="oval"?0:.06;const [a,b,c,e]=seg.box;
    x0=Math.max(0,a-(c-a)*p);x1=Math.min(1,c+(c-a)*p);y0=Math.max(0,b-(e-b)*p);y1=Math.min(1,e+(e-b)*p)}
  const sx=x0*img.naturalWidth,sy=y0*img.naturalHeight,sw=(x1-x0)*img.naturalWidth,sh=(y1-y0)*img.naturalHeight;
  const rows=Math.max(1,Math.round(cols*(sh/sw)*((cw+SP)/LH)));
  const cv=document.createElement("canvas");cv.width=cols;cv.height=rows;
  const ctx=cv.getContext("2d",{willReadFrequently:true});
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
  ctx.drawImage(img,sx,sy,sw,sh,0,0,cols,rows);
  const d=ctx.getImageData(0,0,cols,rows).data,n=cols*rows;
  let L=new Float32Array(n);
  for(let i=0;i<n;i++)L[i]=0.2126*d[i*4]+0.7152*d[i*4+1]+0.0722*d[i*4+2];
  // local contrast / unsharp mask brings out eyes, nose, lips, hair strands
  const bl=boxBlur(L,cols,rows,2),bl2=boxBlur(L,cols,rows,Math.max(6,Math.round(cols/22)));
  for(let i=0;i<n;i++){const v=L[i]+0.8*(L[i]-bl[i])+0.35*(L[i]-bl2[i]);L[i]=v<0?0:v>255?255:v}
  const fgm=new Uint8Array(n).fill(1);
  if(seg){for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    const ix=Math.min(seg.w-1,Math.floor((x0+(x+.5)/cols*(x1-x0))*seg.w)),iy=Math.min(seg.h-1,Math.floor((y0+(y+.5)/rows*(y1-y0))*seg.h));
    fgm[y*cols+x]=seg.m[iy*seg.w+ix]}}
  const hist=new Uint32Array(256);let cnt=0;
  for(let i=0;i<n;i++)if(fgm[i]){hist[L[i]|0]++;cnt++}
  let acc=0,lo=0,hi=255;
  for(let i=0;i<256;i++){acc+=hist[i];if(acc>=cnt*.015){lo=i;break}}
  acc=0;for(let i=255;i>=0;i--){acc+=hist[i];if(acc>=cnt*.015){hi=i;break}}
  if(hi-lo<20){lo=0;hi=255}
  const last=PALETTE.length-1;let out="";
  for(let y=0;y<rows;y++){let line="";
    for(let x=0;x<cols;x++){const i=y*cols+x;
      if(!fgm[i]){line+=" ";continue}
      let t=(L[i]-lo)/(hi-lo);t=t<0?0:t>1?1:t;t=Math.pow(t,o.invert?0.6:0.9);
      if(o.invert)t=0.3+0.7*t;else t=Math.min(t,0.85); // shadows stay visible, no blank spots
      line+=PALETTE[Math.round((o.invert?1-t:t)*last)];}
    out+=line.replace(/\s+$/,"")+"\n";}
  return {text:out,cols,rows};
}

