#version 330 core
uniform sampler2D proof;
in vec2 uv;
out vec4 pixel;
void main(){
    pixel=texture(proof,vec2(uv.x,1.-uv.y));
}
