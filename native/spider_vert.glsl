#version 330 core
// The editor's everyday light: Spider-Paint's own (engine/gl.js), so a model looks the same in both programs.
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec4 paint;
layout(location=3) in vec4 stuff;
uniform vec3 eye;
uniform mat3 basis;
uniform vec2 lens, slab;
out vec3 at, normal, color;
out vec4 surface; // metal, rough, emission, soft
out float alpha, away;
void main(){
    vec3 v=transpose(basis)*(p-eye), c=paint.rgb*paint.rgb;
    gl_Position=vec4(v.xy/lens,slab.x*v.z-slab.y,v.z);
    at=p; normal=n; away=v.z; alpha=paint.a;
    color=mix(1.055*pow(max(c,vec3(1e-6)),vec3(1./2.4))-.055,c*12.92,vec3(lessThanEqual(c,vec3(.0031308))));
    surface=vec4(stuff.xy,stuff.z*16.,stuff.w);
}
