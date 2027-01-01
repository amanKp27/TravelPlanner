export async function thumbnail(file){
  if(!file?.size)return;
  if(file.size>10000000||!/^image\/(jpeg|webp|png)$/.test(file.type))throw Error("Choose a JPEG, PNG or WebP under 10 MB.");
  const src=await createImageBitmap(file);
  try{
    const canvas=document.createElement("canvas");
    const scale=Math.min(1,640/Math.max(src.width,src.height));
    canvas.width=Math.max(1,Math.round(src.width*scale));
    canvas.height=Math.max(1,Math.round(src.height*scale));
    canvas.getContext("2d").drawImage(src,0,0,canvas.width,canvas.height);
    for(const quality of [.8,.6,.4,.25]){
      const data=canvas.toDataURL("image/jpeg",quality);
      if(data.length<=140000)return data;
    }
    throw Error("Try a smaller photo.");
  }finally{src.close();}
}
