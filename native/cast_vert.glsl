#version 330 core
// The scene as the key light sees it: only its depth is kept.
layout(location=0) in vec3 p;
layout(location=3) in vec4 stuff;
uniform mat4 light_view;
out float emit;
void main(){
    vec4 q=light_view*vec4(p,1.);
    gl_Position=vec4(q.xy,q.z*2.-1.,1.);
    emit=stuff.z*16.;
}
