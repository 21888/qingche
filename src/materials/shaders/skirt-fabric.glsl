uniform float skirtStyle;
uniform sampler2D skirtTile;
uniform vec3 skirtDye;
uniform float napAmount,skirtSheen,crestFade;
uniform sampler2D woolTile;
vec3 tailoredDye(vec2 uv,vec3 original){
 if(skirtStyle<.5)return original;
 if(skirtStyle>1.5)return skirtDye;
 return texture2D(skirtTile,uv).rgb;
}
vec2 pileUV(vec2 cloth){
 return cloth*vec2(14.,2.6)+.058*vec2(sin(tau*(cloth.x*3.+cloth.y*.71)),cos(tau*(cloth.x*4.-cloth.y*.67)));
}
// Diffuse light within the dyed yarn, plus soft grazing light from the raised nap.
vec3 shadeSkirt(vec3 dye,vec2 chart,vec3 N,float pile,float occlusion){
 pile*=napAmount;
 vec2 uv=pileUV(chart);
 vec3 fibres=texture2D(woolTile,uv).rgb;
 vec2 slope=vec2(textureOffset(woolTile,uv,ivec2(1,0)).g,textureOffset(woolTile,uv,ivec2(0,1)).g)-fibres.gg;
 vec3 across=normalize(cross(vec3(0.,1.,0.),N)+vec3(.00001)),along=normalize(cross(N,across));
 N=normalize(N-pile*.46*(slope.x*across+slope.y*along));
 float loft=texture2D(woolTile,uv*vec2(.5,.53)+vec2(.37,.21)).r-.45;
 float marl=(fibres.r-.45)*1.60+loft*.68;
 float az=tau*chart.x;
 float tufts=noise(vec2(cos(az)*32.+sin(az)*8.,sin(az)*30.+chart.y*22.))-.5;
 float lambert=dot(N,keyLight()),facing=abs(dot(N,sightLine()));
 float light=.48+.49*max((lambert+.18)/1.18,0.)+.11*max(dot(N,normalize(vec3(.71,.48,.42))),0.);
 float grazing=pow(1.-clamp(facing,0.,1.),2.)*(.27+.73*max(lambert,0.));
 // Undyed, pale yarn shows its nap mainly through relief and occlusion.
 // Dark mélange yarn also scatters lighter individual fibres into the dye.
 float pale=smoothstep(.18,.80,dot(dye,vec3(.24,.63,.13)));
 vec3 wool=dye*(1.+pile*(marl*mix(.70,.23,pale)+tufts*mix(.13,.047,pale)));
 wool+=vec3(.063,.061,.057)*pile*(marl+.82*fibres.b)*(1.-.65*pale);
 vec3 color=wool*light+pile*grazing*(.64+dye*.35)*(.050+.13*fibres.b+.033*tufts);
 if(skirtSheen>0.){
  vec3 H=normalize(keyLight()+sightLine());
  float acrossYarn=dot(H,across),alongYarn=dot(H,along);
  float reflection=exp(-26.*acrossYarn*acrossYarn-4.*alongYarn*alongYarn);
  color+=skirtSheen*reflection*max(dot(N,H),0.)*(vec3(.26,.12,.13)+.55*dye);
 }
 return color*occlusion;
}
