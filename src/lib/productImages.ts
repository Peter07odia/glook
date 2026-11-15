/** Restore product-sized, uncropped renditions of the same known CDN assets.
 * Never alter arbitrary retailer URLs or signed image URLs. */
export function productPhotoUrl(value: string): string {
 const raw=value.trim();
 try {
  const u=new URL(raw);
  if(/(?:signature|token|X-Amz-)/i.test(u.search))return raw;
  if(u.hostname==='static.nike.com' && u.pathname.includes('/a/images/t_default/'))return raw.replace('/t_default/','/t_PDP_1728_v1/');
  if(u.hostname==='us.balmain.com' && u.pathname.startsWith('/cdn/shop/') && u.pathname.includes('_grande.'))return raw.replace('_grande.','.');
  const shopify=(u.hostname==='cdn.shopify.com'&&u.pathname.startsWith('/s/files/'))||u.pathname.startsWith('/cdn/shop/');
  if(!shopify)return raw;
  const width=Number(u.searchParams.get('width')),height=Number(u.searchParams.get('height'));
  if(u.searchParams.has('crop') || (width>0&&width<1200) || (height>0&&height<1200)){
   for(const name of ['width','height','crop','crop_left','crop_top','crop_width','crop_height','pad_color'])u.searchParams.delete(name);
   u.searchParams.set('width','1600');
   return u.toString();
  }
 }catch{}
 return raw;
}
export function productPhotoIdentity(value: string): string {
 try{
  const u=new URL(value);
  if((u.hostname==='cdn.shopify.com'&&u.pathname.startsWith('/s/files/'))||u.pathname.startsWith('/cdn/shop/')){
   for(const name of ['width','height','crop','crop_left','crop_top','crop_width','crop_height','pad_color'])u.searchParams.delete(name);
   return u.toString();
  }
 }catch{}
 return value;
}
export function productPhotoGallery(values: unknown[]): string[] {
 const photos=new Map<string,string>();
 for(const value of values){
  if(typeof value!=='string' || !/^(https?:\/\/|file:\/\/|content:\/\/)/i.test(value.trim()))continue;
  const url=productPhotoUrl(value),identity=productPhotoIdentity(url);
  if(!photos.has(identity))photos.set(identity,url);
 }
 return [...photos.values()];
}
export function withProductPhotos<T extends { image?: string; enrichedData?: { images: string[] } }>(product:T):T {
 if(!product)return product;
 const images=productPhotoGallery([product.image,...(product.enrichedData?.images||[])]);
 return {...product,image:images[0],...(product.enrichedData?{enrichedData:{...product.enrichedData,images}}:{})};
}
