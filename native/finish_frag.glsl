#version 330 core
// The picture with its corners darkened and the glow of its lamps added.
uniform sampler2D image, aux, hidden, near_glow, wide_glow;
uniform vec2 with; // corners, bloom
in vec2 uv;
out vec4 pixel;
void main(){
    ivec2 at=ivec2(uv*vec2(textureSize(aux,0))); // (a moving picture is worked out smaller than the window)
    vec3 c=texture(image,uv).rgb;
    vec2 a=texelFetch(aux,at,0).rg;
    if(with.x>0.&&a.r<1e5){
        ivec2 base=(at-3)/2,top=textureSize(hidden,0)-1;
        float sum=0.,all=1e-4;
        for(int y=0;y<4;y++)for(int x=0;x<4;x++){
            vec2 h=texelFetch(hidden,clamp(base+ivec2(x,y),ivec2(0),top),0).rg;
            float w=max(0.,1.-abs(h.g-a.r)/(a.r*.02));
            sum+=h.r*w;all+=w;
        }
        c*=mix(1.,all>.01?sum/all:1.,with.x*(1.-min(a.g,1.)));
    }
    if(with.y>0.){
        vec3 b=texture(near_glow,uv).rgb*.5+texture(wide_glow,uv).rgb*.7;
        c=pow(pow(c,vec3(2.2))+b*with.y,vec3(1./2.2));
    }
    pixel=vec4(min(c,1.),1.);
}
