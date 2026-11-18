
  const ogc=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(type,...r){if(type!=='webgpu')return ogc.call(this,type,...r);const cv=this;
   const ctx={canvas:cv,__t:null,__dev:null,configure(cfg){this.__dev=cfg.device;this.__fmt=cfg.format;this.__cfg=cfg;window.__ctx=this;},unconfigure(){},
    getCurrentTexture(){const w=cv.width,h=cv.height;if(!this.__t||this.__t.width!==w||this.__t.height!==h){this.__t&&this.__t.destroy();this.__t=this.__dev.createTexture({size:[w,h],format:this.__fmt,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC|GPUTextureUsage.TEXTURE_BINDING});}return this.__t;}};
   return ctx;};
  const Q=GPUQueue.prototype;const os=Q.submit;
  Q.submit=function(cbs){const r=os.call(this,cbs);const c=window.__ctx;
   if(window.__want&&c&&c.__t&&c.__dev.queue===this){window.__want=false;const t=c.__t,d=c.__dev,w=t.width,h=t.height,bpr=Math.ceil(w*4/256)*256;
    const buf=d.createBuffer({size:bpr*h,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});const e=d.createCommandEncoder();e.copyTextureToBuffer({texture:t},{buffer:buf,bytesPerRow:bpr},[w,h]);os.call(this,[e.finish()]);
    buf.mapAsync(GPUMapMode.READ).then(()=>{const src=new Uint8Array(buf.getMappedRange());const o=new Uint8Array(w*h*4);const bgra=t.format.startsWith('bgra');for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*bpr+x*4,j=(y*w+x)*4;o[j]=src[i+(bgra?2:0)];o[j+1]=src[i+1];o[j+2]=src[i+(bgra?0:2)];o[j+3]=255;}window.__img={w,h,data:Array.from(o)};});}
   return r;};