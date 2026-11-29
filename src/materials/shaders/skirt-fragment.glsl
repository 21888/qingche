void main(){
 vec3 N=normalize(vNormal);if(!gl_FrontFacing)N=-N;
 float d=vUv.y*1.36, p=fract(vUv.x*18.);
 float w=fwidth(d)*.8;
 float ribbon=(smoothstep(.034-w,.034+w,d)-smoothstep(.058-w,.058+w,d))+(smoothstep(.078-w,.078+w,d)-smoothstep(.111-w,.111+w,d));
 float selvage=bell(d,.012,.004)+bell(d,.119,.0025);
 float groove=bell(p,.27,.128)+.24*bell(p,.43,.14);
 float ao=1.-.36*groove*(1.-smoothstep(.78,1.,vUv.y));
 vec3 base=mix(vec3(.163,.170,.189),vec3(.75,.735,.700),ribbon);
 // The sett is laid out in the cut panel, so both yarn directions bend with each pleat.
 base=tailoredDye(vUv*vec2(12.,3.3),base);
 float crest=bell(min(p,1.-p),0.,.13)*(1.-smoothstep(.62,.98,vUv.y));
 base=mix(base,vec3(.65,.73,.77),crestFade*crest);
 float trim=skirtStyle<.5?ribbon:0.;
 vec3 C=shadeSkirt(base,vUv,N,(1.-.40*trim)*(1.-.24*groove),ao);
 if(skirtStyle<.5){
  float ribbonEdge=bell(d,.034,.003)+bell(d,.079,.003);
  C+=.019*ribbonEdge;
  C*=1.-.09*(bell(d,.060,.0035)+bell(d,.114,.0035));
 }
 C+=selvage*(.021+.013*band(vUv.x*460.));
 C*=1.-.075*bell(d,.018,.0055);
 gl_FragColor=vec4(C,1.);
}
