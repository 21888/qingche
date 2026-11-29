varying float elongation;
uniform float ivory,silkPhase,yarnSheen;
uniform vec3 yarnDye;
varying vec3 yarnAxis;
uniform sampler2D integrity;
// Elongated studio reflections follow the knit direction, even on a lifted flap.
float stripReflection(vec3 L,vec3 V,vec3 N,vec3 wale,vec3 course,float width,float lengthwise){
 vec3 H=normalize(L+V);
 vec2 slope=vec2(dot(H,course)/width,dot(H,wale)/lengthwise);
 return exp(-dot(slope,slope))*smoothstep(-.15,.30,dot(N,L))*smoothstep(.16,.70,dot(N,H));
}
vec4 knitDetail(vec2 uv){
 vec2 yarn=uv*vec2(242.,660.);
 float knit=band(yarn.y+.24*cos(tau*yarn.x))*.55+band(2.*yarn.x+abs(fract(yarn.y)-.5))*.45;
 vec2 footprint=fwidth(yarn);
 float resolved=1.-smoothstep(.19,.58,max(footprint.x,footprint.y));
 float course=fract(yarn.y),needle=abs(fract(yarn.x+.5)-.5);
 float yarnPath=.09+.27*sin(3.14159*course);
 float filament=exp(-pow((needle-yarnPath)/.090,2.));
 float slub=(noise(vec2(uv.x*47.,uv.y*1160.))-.5)*exp(-fwidth(uv.y)*410.);
 return vec4(knit,resolved*(filament-.30),slub,band(uv.x*157.+.10*sin(tau*uv.y*12.)));
}
void main(){
 vec3 N=normalize(vNormal),V=sightLine();
 float facing=abs(dot(N,V));
 vec3 damage=texture2D(integrity,vUv).rgb;
 float intact=damage.r;
 if(intact<.015) discard;
 // Gathered yarn is denser on the intact side of a tear. Derive the moving lip
 // from the union of the openings so an overlapping tear leaves no old outline.
 vec2 texel=vec2(1./1024.,1./1536.);
 float cutL=1.-smoothstep(.045,.48,texture2D(integrity,vUv-vec2(2.4*texel.x,0.)).g);
 float cutR=1.-smoothstep(.045,.48,texture2D(integrity,vUv+vec2(2.4*texel.x,0.)).g);
 float cutD=1.-smoothstep(.045,.48,texture2D(integrity,vUv-vec2(0.,2.4*texel.y)).g);
 float cutU=1.-smoothstep(.045,.48,texture2D(integrity,vUv+vec2(0.,2.4*texel.y)).g);
 float lip=max(max(cutL,cutR),max(cutU,cutD))*smoothstep(.18,.70,damage.g);
 vec4 detail=knitDetail(vUv);
 if(riseChart.z>0.)detail=mix(detail,knitDetail(riseChart.xy),riseChart.z);
 float knit=detail.x,loops=detail.y,slub=detail.z,wale=detail.w;
 float base=.246+.0060*denier;
 float density=1.-pow(1.-base,1./max(.20,pow(facing,.71)));
 float pull=clamp(elongation,0.,5.),retained=fiberRetention(pull);
 density+=.039*knit+.083*slub+.115*loops;
 density=mix(density,.93,lip*(.50+.13*knit));
 vec3 Nlight=faceforward(N,-V,N);
 vec3 dpdx=dFdx(vPoint),dpdy=dFdy(vPoint);
 vec2 du=dFdx(vUv),dv=dFdy(vUv);
 vec3 tangent=du.x*dpdy-dv.x*dpdx;
 tangent*=sign(du.x*dv.y-du.y*dv.x);
 tangent-=Nlight*dot(tangent,Nlight);
 vec3 W=tangent/max(length(tangent),1.e-12);
 vec3 restAxis=yarnAxis-Nlight*dot(yarnAxis,Nlight);
 float relaxed=smoothstep(2.85,3.12,vLocal.y)*(1.-smoothstep(.03,.30,elongation));
 if(length(restAxis)>.1)W=normalize(mix(W,normalize(restAxis)*(dot(restAxis,W)<0.?-1.:1.),relaxed));
 vec3 T=cross(W,Nlight);
 vec3 softbox=normalize(mix(vec3(-.57+.29*sin(silkPhase),.44,.96),keyLight(),inspectionLight));
 vec3 rimBox=normalize(vec3(.92,.24,-.58));
 float soft=stripReflection(softbox,V,Nlight,W,T,.48,.86);
 float silk=stripReflection(softbox,V,Nlight,W,T,.215,.72);
 float rim=stripReflection(rimBox,V,Nlight,W,T,.24,.76);
 float grazing=pow(1.-facing,2.3);
 vec3 C=yarnDye*(.75+.25*max(dot(Nlight,keyLight()),0.));
 C+=mix(vec3(.105,.10,.115),vec3(.074,.07,.068),ivory)*grazing;
 C+=vec3(.053,.086,.106)*pow(max(dot(Nlight,edgeLight()),0.),3.6);
 vec3 B=cross(Nlight,T);
 float litLip=(cutR-cutL)*dot(T,keyLight())+(cutU-cutD)*dot(B,keyLight());
 C+=vec3(.074,.070,.067)*lip*clamp(litLip,-.46,1.);
 C+=.059*loops+knit*.045+slub*.063+min(pull,1.)*vec3(.050,.056,.055)*wale;
 C+=vec3(.023,.023,.026)*pow(1.-facing,3.6);
 C+=vec3(.032,.049,.050)*min(pull,1.4);
 if(patterned>.5){
  float yarnCover=openCoverage(vUv);
  // The centimetre-scale repeat has a sub-millimetre thread relief. Screen derivatives
  // of its filtered coverage keep that relief stable when the fabric recedes.
  vec3 across=cross(dFdy(vPoint),Nlight),along=cross(Nlight,dFdx(vPoint));
  float area=dot(dFdx(vPoint),across);
  vec3 slope=(across*dFdx(yarnCover)+along*dFdy(yarnCover))*sign(area)/max(abs(area),1.e-10);
  slope*=.0014/max(1.,length(slope)*.0035);
  vec3 fiberN=normalize(Nlight-slope);
  float fill=mix(.013,.034,ivory)+.008*denier/60.;
  density=mix(fill,.97,yarnCover);
  density=mix(density,max(density,.70),lip*.48);
  C=yarnDye*(.65+.34*max(dot(fiberN,keyLight()),0.));
  C+=.032*grazing+.032*loops+.025*knit;
 }
 // Thin the membrane and its contact shadow together; surviving yarn still catches the light.
 float rib=band(vUv.x*189.+.13*cos(tau*vUv.y*82.));
 if(riseChart.z>0.)rib=mix(rib,band(riseChart.x*189.+.13*cos(tau*riseChart.y*82.)),riseChart.z);
 float stretchedKnit=mix(.53*knit+.47*rib,rib,.55*smoothstep(.65,1.8,pull));
 float thinSheet=1.-pow(1.-clamp(density,.001,.992),retained);
 float thinPattern=density*mix(retained,sqrt(retained),.40);
 density=mix(thinSheet,thinPattern,patterned);
 density+=.094*stretchedKnit*(1.-retained)*sqrt(retained)*(1.-patterned);
 C+=.090*stretchedKnit*(1.-retained);
 float glints=clamp(1.+.40*knit+.85*loops+.34*slub,.52,1.55);
 float fray=(1.-damage.b)*intact;
 float gloss=mix(1.,.48,ivory)*(1.-.26*patterned);
 C+=gloss*((1.-.48*smoothstep(2.77,3.26,vLocal.y)*smoothstep(.18,.80,N.z))*(vec3(.213,.201,.207)*soft+vec3(.154,.147,.148)*silk)*glints+vec3(.10,.26,.29)*rim);
 C+=yarnSheen*vec3(.56,.41,.23)*silk*silk*glints;
 C+=fray*(vec3(.072,.069,.071)+vec3(.24,.22,.21)*(soft+rim+.40*grazing)*glints);
 C*=hemLight(vLocal)*seatContact(vLocal,N);
 gl_FragColor=vec4(C,clamp(density*intact,0.,.98));
}
