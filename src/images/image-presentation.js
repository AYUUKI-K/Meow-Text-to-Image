import {sha256} from '../platform/browser-crypto.js';
import {localImagePath} from './image-archives.js';
import {prepareImageExport} from './image-export.js';

export function createImagePresentation({fetchImage,base=()=>location.href,convert=prepareImageExport}){
    return {
        bind(image,url,{lazy=false}={}){
            if(lazy){image.loading='lazy';image.decoding='async';}
            if(image.dataset.miaoOriginalUrl===url)return;
            image.dataset.miaoOriginalUrl=url;
            image.src=url;
        },
        async file({url,name},format){
            const response=await fetchImage(url);
            if(!response.ok)throw Error(name+' · HTTP '+response.status);
            const source=await response.blob();
            const mime=source.type.split(';')[0]||'image/png';
            return {url,...await convert(source.slice(0,source.size,mime),name,format)};
        },
        // Older versions wrote JPEG previews as well as a separate thumbnail cache.
        async legacyCachePaths(url){
            const origin=base();
            const [jpeg,thumbnail]=await Promise.all([
                sha256(new URL(url,origin).pathname),
                sha256(localImagePath(url,origin)),
            ]);
            return [`user/images/miao-nai-jpg/jpg-${jpeg}.jpg`,`user/images/miao-nai-thumbnails/thumb-${thumbnail}.jpg`];
        },
    };
}
