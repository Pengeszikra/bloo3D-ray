#version 330 core
uniform vec2 size;
uniform float cell;
uniform int hover;
uniform bool playing;
out vec4 pixel;
float box(vec2 p,vec2 extent){
    vec2 d=abs(p)-extent;
    return length(max(d,0.))+min(max(d.x,d.y),0.);
}
float ring(vec2 p,float r){return abs(length(p)-r)-.018;}
void main(){
    vec2 p=vec2(gl_FragCoord.x-size.x*.5,gl_FragCoord.y)/cell-vec2(0.,1.);
    float edge=box(p,vec2(4.78,.31))-.22;
    if(edge>0.)discard;
    int id=int(floor(p.x+5.))+1;
    p.x=fract(p.x)-.5;
    bool accent=id==1;
    vec3 bg=accent?vec3(.86,.12,.23):vec3(.12,.16,.22);
    if(id==hover)bg+=.12;
    vec3 c=mix(vec3(.045,.06,.09),bg,1.-smoothstep(.09,.11,box(p,vec2(.34,.30))));
    float d=1.;
    if(id==1){
        if(playing)d=box(vec2(abs(p.x)-.085,p.y),vec2(.038,.16));
        else d=max(-p.x-.10,abs(p.y)-(.18-p.x)*.58);
    }else if(id==2||id==3){
        if(id==2)p.x=-p.x;
        d=max(-p.x-.18,abs(p.y)-(.19-p.x)*.84);
        d=min(d,max(-p.x-.01,abs(p.y)-(.19-p.x)*.84));
        d=max(d,abs(p.y)-.16);
        if(p.x<0.)d=max(d,p.x+.012);
    }else if(id>=4&&id<=7){
        p.x+=.075;
        if(id<6){
            d=ring(p,.09);
            float a=atan(p.y,p.x);
            d=min(d,max(abs(length(p)-.16)-.028,abs(sin(a*4.))-.30));
        }else{
            d=ring(p,.15);
            d=min(d,max(length(p)-.13,p.x));
        }
        p.x-=.31;
        d=min(d,box(p,vec2(.075,.018)));
        if(id==5||id==7)d=min(d,box(p,vec2(.018,.075)));
    }else if(id==8){
        d=min(length(p+vec2(.12,0.))-.09,length(p-vec2(0.,.045))-.13);
        d=min(d,length(p-vec2(.12,-.005))-.085);
        d=min(d,box(p+vec2(0.,.045),vec2(.12,.048)));
        d=min(d,box(vec2(abs(p.x)-.08,p.y+.17),vec2(.018,.04)));
    }else if(id==9){
        d=max(ring(p,.155),min(p.x,-p.y+.04));
        d=min(d,box(p-vec2(-.04,.105),vec2(.018,.074)));
        d=min(d,box(p-vec2(-.097,.05),vec2(.073,.018)));
    }else{
        d=abs(box(p,vec2(.196,.13)))-.017;
        d=min(d,ring(p,.073));
        d=min(d,box(p-vec2(0.,.16),vec2(.085,.028)));
    }
    pixel=vec4(mix(c,vec3(.97),1.-smoothstep(-.012,.012,d)),1.);
}
