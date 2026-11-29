uniform sampler2D photo;
uniform sampler2D yarnDepth;
uniform sampler2D yarnCoverage;
uniform mat4 yarnLightMatrix;
uniform float side;
float shadowTap(vec2 uv,float surfaceDepth,float bias){
 float gap=surfaceDepth-texture2D(yarnDepth,uv).r;
 vec2 yarn=texture2D(yarnCoverage,uv).rg;
 float contact=1.-smoothstep(.025,.105,gap*8.75);
 return (yarn.x*.15+yarn.y*.40)*contact*smoothstep(bias,bias+.00025,gap);
}
float yarnShadow(vec3 N,vec3 L){
 vec3 lightCoord=(yarnLightMatrix*vec4(vLocal,1.)).xyz*.5+.5;
 if(any(lessThan(lightCoord,vec3(0.)))||any(greaterThan(lightCoord,vec3(1.))))return 0.;
 float bias=.000075+.00016*(1.-max(dot(N,L),0.));
 float gap=max(0.,lightCoord.z-texture2D(yarnDepth,lightCoord.xy).r);
 float stepSize=clamp(.80+gap*320.,.8,6.)/1024.;
 float sum=0.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
  vec2 offset=vec2(float(i),float(j))*stepSize;
  float weight=(i==0?2.:1.)*(j==0?2.:1.);
  sum+=weight*shadowTap(lightCoord.xy+offset,lightCoord.z,bias);
 }
 return sum/16.;
}
void main(){
 vec3 baseN=normalize(vNormal),L=normalize(vec3(-.73,.52,.87));
 float angle=(vUv.x-.5)*tau,medial=side*sin(angle);
 float kneeY=side>0.?1.608:1.63,dy=vLocal.y-kneeY;
 float front=smoothstep(.08,.83,cos(angle));
 // Diffuse warmth under the skin, feathered beyond the facets of the kneecap.
 float blushWidth=.67+.09*smoothstep(-.12,.13,dy);
 float blush=exp(-pow((dy+.024*medial)/.205,2.)-pow((medial-.055)/blushWidth,2.))*front;
 float innerThigh=smoothstep(-.10,.85,medial)*bell(vLocal.y,2.65,.61);
 float backKnee=bell(dy,0.,.22)*smoothstep(.05,.88,-cos(angle));
 float warmth=.87*blush+.20*innerThigh+.15*backKnee-.13*bell(vLocal.y,1.02,.39)*front;
 float golden=.36+.28*cos(angle-.85)*bell(vLocal.y,2.22,1.13);
 SkinLayer skin=sampleSkin(baseN,warmth,golden,.02*front-.029*blush);
 vec2 coord=vec2(.5+.5*side*sin(angle),clamp((vLocal.y-1.10)/1.70,0.,1.));
 float detail=texture2D(photo,coord).r-.502;
 skin.color+=.25*detail*smoothstep(1.10,1.29,vLocal.y)*(1.-smoothstep(2.68,2.80,vLocal.y));
 float hollow=bell(vLocal.y,kneeY-.106,.087)*bell(medial,-.47,.26)
             +.72*bell(vLocal.y,kneeY-.065,.104)*bell(medial,.56,.23);
 float highThigh=smoothstep(2.72,3.20,vLocal.y);
 float innerContact=.13*highThigh*smoothstep(.60,.97,medial)*(.58+.42*front);
 vec3 C=illuminateSkin(skin,yarnShadow(baseN,L),(1.-.078*hollow*front)*(1.-innerContact));
 if(vLocal.y>3.48){
  SkinLayer hip=pelvicSkin(baseN);
  C=mix(C,lightTorso(illuminateSkin(hip,0.,1.),hip.normal),smoothstep(3.48,3.82,vLocal.y));
 }
 C*=hemLight(vLocal)*seatContact(vLocal,baseN);
 gl_FragColor=vec4(C,1.);
}
