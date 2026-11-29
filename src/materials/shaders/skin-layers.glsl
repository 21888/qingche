uniform sampler2D dermis;
uniform sampler2D grain;
uniform float skinTiles;
uniform vec2 skinOffset;
struct SkinLayer {vec3 color;vec3 normal;float roughness;};
SkinLayer skinAtUV(vec3 outward,float warmth,float golden,float dryness,float u,float tiles,vec2 offset){
 float az=u*tau;
 vec2 coord=vec2(u*tiles,vLocal.y*1.55)+offset;
 coord+=.023*vec2(sin(az*2.+vLocal.y*2.6),cos(az+vLocal.y*3.2));
 vec2 wide=vec2(u,vLocal.y*.61)+offset*.37;
 vec3 field=texture2D(dermis,coord).rgb,broad=texture2D(dermis,wide).rgb;
 float blood=(field.r-.50)*.98+(broad.r-.50)*.78+warmth;
 float pigment=(field.g-.50)*.69+(broad.g-.50)*.42;
 float follicle=max(0.,.535-field.b);
 vec3 albedo=vec3(.931,.745,.660);
 albedo+=blood*vec3(.044,-.076,-.059);
 albedo-=pigment*vec3(.084,.110,.099);
 albedo+=golden*vec3(.021,.011,-.044)-follicle*vec3(.19,.23,.20);
 vec2 grainUv=coord*3.+.032*field.rg;
 vec3 grainSample=texture2D(grain,grainUv).rgb;
 vec2 ridge=vec2(textureOffset(dermis,coord,ivec2(1,0)).b-field.b,
                  textureOffset(dermis,coord,ivec2(0,1)).b-field.b);
 vec2 slope=(grainSample.rg-.502)*.49-ridge*.83;
 vec3 tangent=normalize(cross(vec3(0.,1.,0.),outward));
 vec3 bitangent=normalize(cross(outward,tangent));
 SkinLayer skin;
 skin.normal=normalize(outward+slope.x*tangent+slope.y*bitangent);
 skin.color=albedo+(grainSample.b-.55)*.025;
 skin.roughness=clamp(.48+dryness+(field.b-.52)*.23+(broad.g-.5)*.14,.37,.64);
 return skin;
}
SkinLayer sampleSkin(vec3 N,float warmth,float golden,float dryness){
 return skinAtUV(N,warmth,golden,dryness,vUv.x,skinTiles,skinOffset);
}
SkinLayer pelvicSkin(vec3 N){
 float u=.5+atan(vLocal.x,vLocal.z+.05)/tau;
 return skinAtUV(N,.04,.22,0.,u,5.,vec2(.51,.31));
}
float skinReflection(vec3 N,vec3 V,vec3 L,float roughness){
 vec3 H=normalize(V+L);
 float nl=max(dot(N,L),0.),nv=max(dot(N,V),.025),nh=max(dot(N,H),0.);
 // A dielectric microfacet lobe with a finite softbox footprint. Pores
 // modulate the roughness while the underlying skin colour stays diffuse.
 float a2=pow(roughness,4.)+.017;
 float d=nh*nh*(a2-1.)+1.;
 float distribution=a2/(3.14159*d*d);
 float visibility=.5/max(.001,nv*sqrt(nl*nl*(1.-a2)+a2)+nl*sqrt(nv*nv*(1.-a2)+a2));
 float fresnel=.031+.969*pow(1.-clamp(dot(V,H),0.,1.),5.);
 return distribution*visibility*fresnel*nl;
}
vec3 illuminateSkin(SkinLayer skin,float contact,float cavity){
 vec3 N=skin.normal,V=sightLine(),L=normalize(vec3(-.73,.52,.87)),H=normalize(L+V);
 float nl=dot(N,L),direct=clamp((nl+.18)/1.18,0.,1.),facing=max(0.,dot(N,V));
 vec3 scatter=vec3(.030,.013,.007)*(1.-direct);
 vec3 color=skin.color*(.54+.40*direct*(1.-contact)+.06*facing)+scatter;
 float nh=max(dot(N,H),0.);
 float spec=.044*pow(nh,7.)+2.25*skinReflection(N,V,L,skin.roughness);
 color+=vec3(1.,.954,.905)*spec*(1.-contact);
 color+=vec3(.79,.86,.95)*.80*skinReflection(N,V,normalize(vec3(.76,.25,.79)),skin.roughness+.055)*(1.-contact);
 color+=vec3(.045,.048,.052)*pow(max(dot(N,edgeLight()),0.),3.)*(.55+.45*pow(1.-facing,2.));
 float fill=max(dot(N,normalize(vec3(.59,.62,-.70))),0.);
 color+=skin.color*.22*fill*fill*smoothstep(2.70,3.24,vLocal.y)*(1.-smoothstep(4.24,4.60,vLocal.y));
 // A large rear softbox reveals the continuous planes of the lumbar
 // region and posterior thighs when the model turns away from the key.
 vec3 backLamp=normalize(vec3(-.24,.86,-.88));
 float wrap=clamp((dot(N,backLamp)+.13)/1.13,0.,1.);
 float reflected=pow(max(dot(N,normalize(backLamp+V)),0.),10.);
 color+=(skin.color*.196*wrap+.050*reflected*wrap)*smoothstep(2.54,3.05,vLocal.y);
 return color*cavity;
}
