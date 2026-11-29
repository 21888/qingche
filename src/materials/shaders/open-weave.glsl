// Projected yarn mass per unit area after the loops open under load.
float fiberRetention(float extension){return 1./(1.+2.65*clamp(extension,0.,5.));}
uniform float patterned,denier;
varying vec3 riseChart;
uniform sampler2D yarnTile;
uniform vec2 yarnRepeat;
float openCoverage(vec2 uv){
 float thread=texture2D(yarnTile,uv*yarnRepeat).r;
 if(riseChart.z>0.)thread=mix(thread,texture2D(yarnTile,riseChart.xy*yarnRepeat).r,riseChart.z);
 return clamp(thread*(.86+.006*denier),0.,1.);
}
