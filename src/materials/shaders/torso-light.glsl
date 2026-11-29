vec3 lightTorso(vec3 color,vec3 N){
 float windowLight=dot(N,normalize(vec3(-.92,.36,.60)));
 color*=.85+.16*smoothstep(-.50,.67,windowLight);
 color+=vec3(.068,.063,.060)*pow(max(0.,windowLight),2.);
 return color+vec3(.036,.040,.047)*pow(max(dot(N,edgeLight()),0.),4.);
}
