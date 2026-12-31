#version 330 core
in vec3 at, normal, color;
in vec4 surface;
in float alpha, away;
uniform vec3 eye;
uniform vec4 key, fill, rim, mat, fx, fog; // w of key: 1 light off, of fill and rim: strength; mat: ambient, diffuse, specular, shininess; fx: exposure (0: no tone mapping), emission, lamps, studio rig
uniform vec4 lamps[32];                    // place and reach, colour
uniform mat4 light_view;
uniform vec4 cast_k;                       // texel of the map, texel in the scene, step, strength
uniform sampler2DShadow dark;
layout(location=0) out vec4 pixel;
layout(location=1) out vec2 aux;           // distance from the eye, light beyond what the picture can show
const vec3 SKY=vec3(1.,.97,.92), GROUND=vec3(.42,.38,.36);
vec3 linear(vec3 c){return mix(pow((c+.055)/1.055,vec3(2.4)),c/12.92,vec3(lessThanEqual(c,vec3(.04045))));}
vec3 srgb(vec3 c){return mix(1.055*pow(max(c,vec3(1e-6)),vec3(1./2.4))-.055,c*12.92,vec3(lessThanEqual(c,vec3(.0031308))));}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
vec3 glow(vec3 n){
    vec3 sum=vec3(0);
    for(int i=0;i<int(fx.z);i++){
        vec4 l=lamps[i*2];
        vec3 d=l.xyz-at;
        float far=max(length(d),1e-5),x=far/l.w,win=clamp(1.-x*x*x*x,0.,1.),s=far/(l.w*.25);
        sum+=lamps[i*2+1].rgb*(win*win/(1.+s*s))*max((dot(n,d/far)+.3)/1.3,0.)*1.6;
    }
    return sum;
}
float shade(vec3 n,float ndl){
    if(cast_k.w<=0.)return 1.;
    float lean=sqrt(max(1.-ndl*ndl,0.));
    vec4 p=light_view*vec4(at+n*cast_k.y*(.7+(2.*cast_k.z+1.)*1.42*lean),1.);
    float m=max(abs(p.x),abs(p.y)),sum=0.;
    if(m>=1.||p.z>=1.)return 1.;
    vec2 uv=p.xy*.5+.5;
    for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++)
        sum+=(3.-abs(float(x)))*(3.-abs(float(y)))*textureLod(dark,vec3(uv+vec2(x,y)*cast_k.z*cast_k.x,p.z),0.);
    return mix(1.,sum/81.,cast_k.w*(1.-smoothstep(.85,1.,m)));
}
void main(){
    vec3 n=normalize(normal),v=normalize(eye-at),c;
    if(!gl_FrontFacing)n=-n;
    float metal=surface.x,rough=surface.y,emit=surface.z,soft=surface.w,over=0.;
    bool film=fx.x>0.;
    vec3 g=fx.z>0.?glow(n)*(1.-metal):vec3(0);
    if(key.w>.5){
        c=film?srgb(aces(linear(color)*(emit*fx.y+g)*fx.x)):clamp(color*(min(emit,1.)+g),0.,1.);
        over=emit;
    }else{
        float ndl=dot(n,key.xyz);
        float sh=mix(shade(n,ndl),1.,soft*(1.-smoothstep(-.1,.25,ndl)));
        float shin=mix(mat.w*7.,mat.w*.15,rough);
        float diff=max((ndl+soft)/(1.+soft),0.)*sh;
        float spec=pow(max(dot(n,normalize(key.xyz+v)),0.),shin)*step(0.,ndl)*sh;
        float scat=soft*exp(-ndl*ndl*5.)*sh;
        if(fx.w>.5){
            float edge=pow(1.-max(dot(n,v),0.),2.5),r=dot(n,rim.xyz);
            diff=diff*.85+max((dot(n,fill.xyz)+soft)/(1.+soft),0.)*fill.w+max(r,0.)*edge*rim.w*2.;
            spec+=pow(max(dot(n,normalize(rim.xyz+v)),0.),shin)*step(0.,r)*rim.w*.6*edge;
        }
        vec3 lo=film?linear(GROUND):GROUND,hi=film?linear(SKY):SKY,own=film?linear(color):color,back=reflect(-v,n);
        vec3 hemi=mix(lo,hi,n.y*.5+.5)*mat.x*(fx.w>.5?.7:1.);
        vec3 env=mix(lo*1.2,hi*1.5,smoothstep(-.25-rough*.5,.25+rough*.5,back.y));
        diff*=mat.y*(film?1.6:1.);
        spec*=mix(mat.z,1.,metal)*mix(1.,.35,rough)*(film?2.5:1.);
        c=own*(hemi+diff)*(1.-metal)+own*env*metal*(1.-.6*rough)+spec*mix(vec3(1),own,metal)
            +own*vec3(1.,.38,.26)*scat*(film?.5:.25)*(1.-metal)+own*g;
        if(film){
            vec3 f0=mix(vec3(.04),own,metal);
            c+=env*(f0+(1.-f0)*pow(1.-max(dot(n,v),0.),5.)*(1.-rough))*(1.-rough)*.5+own*emit*fx.y;
            c*=fx.x;
            over=emit+clamp(dot(c,vec3(.2126,.7152,.0722))-1.,0.,4.);
            c=srgb(aces(c));
        }else{
            over=emit;
            c=clamp(mix(c,color*1.15,min(emit,1.)),0.,1.);
        }
    }
    if(fog.w>0.){
        float d=distance(eye,at)*2./fog.w,k=exp(-d*d);
        c=mix(fog.rgb,c,k);
        over*=k;
    }
    pixel=vec4(c,alpha);
    aux=vec2(away,over);
}
