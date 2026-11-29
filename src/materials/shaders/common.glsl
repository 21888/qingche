// A footprint filter fades yarn detail above the pixel sampling frequency.
uniform float inspectionLight; uniform sampler2D edgeTexture; varying vec3 vLocal; varying vec2 vUv; varying vec3 vPoint; varying vec3 vNormal;
const float tau=6.2831853;
float band(float phase){return cos(phase*tau)*exp(-3.2*pow(fwidth(phase),2.));}
float hash(vec2 p){p=fract(p*vec2(.1031,.11369));p+=dot(p,p.yx+19.19);return fract((p.x+p.y)*p.x);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float bell(float x,float center,float radius){float t=(x-center)/radius;return exp(-t*t);}
float hemLight(vec3 p){
 vec2 radial=vec2(p.x,p.z+.048);
 vec2 edge=texture2D(edgeTexture,vec2(atan(radial.x,radial.y)/tau,.5)).rg;
 float hem=2.1+1.9*edge.r,air=clamp(1.95*edge.g-length(radial),0.,.55);
 float below=hem-p.y;
 float legacy=.50+.36*smoothstep(-.018,.11+air*.36,below)+.14*smoothstep(.012,.05+.18*air,below);
 float penumbra=.10+.59*air;
 float opening=.52+.12*air+.43*smoothstep(-penumbra,.25+penumbra,below)+.05*smoothstep(0.,penumbra,below);
 return mix(legacy,min(1.,opening),smoothstep(2.64,2.99,p.y));
}
// Studio lamps stay in world space. Only the viewing vector follows the camera.
vec3 studioDirection(vec3 direction){return normalize(direction*mat3(viewMatrix));}
vec3 keyLight(){return normalize(mix(vec3(-.72,.64,.91),studioDirection(vec3(-1.,.22,.15)),inspectionLight));}
float seatCavity(vec3 p){
 return smoothstep(.14,.39,-p.z)*bell(p.x,0.,.092)*smoothstep(3.02,3.21,p.y)*(1.-smoothstep(3.38,3.78,p.y));
}
float seatContact(vec3 p,vec3 normal){
 float ax=abs(p.x),foldY=3.008+.72*(ax-.275)*(ax-.275)+.035*bell(ax,0.,.11);
 float span=smoothstep(.004,.080,ax)*(1.-smoothstep(.44,.72,ax));
 float contact=.145*bell(p.y,foldY-.006,.049)+.048*bell(p.y,foldY-.032,.12);
 return 1.-.16*seatCavity(p)-span*contact*smoothstep(.18,.70,-normal.z)*(.58+.42*smoothstep(-.1,.6,-normal.y));
}
vec3 edgeLight(){return normalize(vec3(.81,.34,-.91));}
vec3 sightLine(){return studioDirection(vec3(0.,0.,1.));}
