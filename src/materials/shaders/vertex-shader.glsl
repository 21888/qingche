varying vec2 vUv;
varying vec3 vLocal;
varying vec3 vPoint;
varying vec3 vNormal;
void main(){
 vLocal=position;vUv=uv;
 vec4 p=modelMatrix*vec4(position,1.);
 vPoint=p.xyz;
 vNormal=mat3(modelMatrix)*normal;
 gl_Position=projectionMatrix*viewMatrix*p;
}
