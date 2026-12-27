#version 330 core
uniform float seconds;
in vec2 uv;
out vec4 pixel;
void main(){
    float wet=0.;
    for(int i=1;i<=3;i++){
        float layer=float(i);
        vec2 p=vec2(uv.x-.12*uv.y,uv.y)*vec2(140.,6.)*layer;
        p.y+=seconds*(7.+layer);
        float column=fract(sin(floor(p.x)*42.19)*7198.);
        p.y+=column*29.;
        float strength=fract(sin(floor(p.y)*75.+column)*683.);
        float drop=1.-smoothstep(.0,.11,abs(fract(p.x)-.5));
        wet+=drop*step(.81,strength)*max(0.,1.-fract(p.y)*4.)/layer;
    }
    pixel=vec4(.74,.87,1.,wet*.55);
}
